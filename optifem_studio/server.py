"""Loopback HTTP and WebSocket transport for the packaged Studio application."""

import asyncio
import numpy as np
import OptiFEM
from ._version import __version__
import json
from pathlib import Path
import sys
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware
from optifem_studio.builder import calculate
from .studio import preset_view, _PRESETS, _PARAMETERS, _COEFFICIENTS, _symmetries

_ASSETS = Path(__file__).parent / "assets"
_LIMIT = 131072


def application():
    """Serve the local workspace with at most two simultaneous native jobs."""
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])
    app.mount("/assets", StaticFiles(directory=_ASSETS), name="assets")
    slots = asyncio.Semaphore(2)

    @app.get("/")
    @app.get("/examples")
    async def workspace():
        """Load the compiled workspace for either entry point."""
        return FileResponse(_ASSETS / "index.html", headers={"Cache-Control": "no-store"})

    @app.get("/api/runtime")
    async def runtime():
        """Identify the numerical environment for portable study archives."""
        return {"engine": OptiFEM.__version__, "studio": __version__, "python":sys.version.split()[0]}

    @app.get("/api/examples")
    async def presets():
        """Use the same preset defaults and reductions as the solver."""
        return {name: dict(settings=dict(preset=name, **dict(zip(_PARAMETERS, values)), wavelength=1550, order=2, symmetry="Full domain", **{k: v for k, _, v in _COEFFICIENTS}), symmetries=_symmetries(preset=name)) for name, values in _PRESETS.items()}

    @app.post("/api/section/{action}")
    async def section(action: str, request: Request):
        """Keep the original single-request mesh and solve contract."""
        try:
            if action not in ("mesh", "solve", "preset", "device") or request.headers.get("content-type", "").split(";")[0] != "application/json" or not 0 < int(request.headers.get("content-length", 0)) <= _LIMIT:
                raise ValueError("Expected a JSON project under 128 KiB.")
            project = await request.json()
            async with slots:
                if action == "device":
                    try:
                        from OptiFEM.experiments import response
                    except ImportError as error:
                        raise RuntimeError("Install the matching OptiFEM engine checkout for device experiments.") from error

                    x, y = (np.asarray(project[key],dtype=float) for key in ("x","y"))
                    if any(axis.ndim != 1 or not 1 <= len(axis) <= 101 for axis in (x,y)):
                        raise ValueError("Use 1–101 samples per axis.")
                    result = response(study=project["study"],x=x[None,:],y=y[:,None]).tolist()
                elif action == "preset":
                    result = await run_in_threadpool(preset_view, request=project)
                else:
                    result = await run_in_threadpool(calculate, project=project, solve=action == "solve")
                return JSONResponse(result)
        except (ValueError, TypeError, KeyError, IndexError, ArithmeticError, RuntimeError, RecursionError) as error:
            return JSONResponse({"error": str(error)}, status_code=400)

    @app.websocket("/api/run")
    async def run(socket: WebSocket):
        """Stream real solver stages. Disconnecting cancels only this native worker."""
        if socket.headers.get("origin") not in (None, "http://" + socket.headers.get("host", "")):
            await socket.close(code=1008)
            return
        await socket.accept()
        try:
            payload = await socket.receive_text()
            if len(payload.encode()) > _LIMIT:
                try:
                    request = json.loads(payload) if len(payload.encode()) <= 41 * _LIMIT else {}
                    batch = request["project"]
                    if (request["action"] != "track" or not isinstance(batch, list) or not 2 <= len(batch) <= 41
                            or any(len(json.dumps(m, ensure_ascii=False, separators=(",", ":")).encode()) > _LIMIT for m in batch)):
                        raise ValueError
                except (KeyError, ValueError, TypeError, RecursionError):
                    await socket.close(code=1009)
                    return

            async def stream():
                """Isolate a calculation so a native factorization can be interrupted."""
                async with slots:
                    process = await asyncio.create_subprocess_exec(sys.executable, "-m", "optifem_studio.worker", stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)
                    try:
                        process.stdin.write(payload.encode())
                        await process.stdin.drain()
                        process.stdin.close()
                        # A fitted scattering result can exceed StreamReader's
                        # line limit. Preserve one JSON message per worker line.
                        pending = bytearray()
                        while chunk := await process.stdout.read(1024 * 1024):
                            for part in chunk.splitlines(keepends=True):
                                pending.extend(part)
                                if part.endswith(b"\n"):
                                    await socket.send_text(pending.decode())
                                    pending.clear()
                        if pending:
                            await socket.send_json({"error": "Solver returned an incomplete result."})
                        if await process.wait():
                            await socket.send_json({"error": "Solver worker exited unexpectedly. Check the mesh and materials."})
                    finally:
                        if process.returncode is None:
                            try:
                                process.kill()
                            except ProcessLookupError:
                                pass
                            # A cancelled sweep may have paused the pipe transport
                            # halfway through a large sample. Drain it before wait.
                            while await process.stdout.read(1024 * 1024):
                                pass
                            await process.wait()

            job = asyncio.create_task(stream())
            disconnect = asyncio.create_task(socket.receive())
            try:
                await asyncio.wait((job, disconnect), return_when=asyncio.FIRST_COMPLETED)
                if job.done():
                    await job
                    await socket.close()
            finally:
                for task in (job, disconnect):
                    task.cancel()
                await asyncio.gather(job, disconnect, return_exceptions=True)
        except WebSocketDisconnect:
            return

    return app
