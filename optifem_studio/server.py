"""Loopback HTTP and WebSocket transport for the packaged Studio application."""

import asyncio
import os
from contextlib import asynccontextmanager
import numpy as np
import OptiFEM
from OptiFEM import laboratory
from .background import Background
from .bands import study_bands
from .limits import STEP_BYTES, SWEEP_MAX, setting
from .splitter import splitter_report
from .diagnostics import solver_failure
import subprocess
from tempfile import TemporaryDirectory
from .environment import runtime_manifest
import json
from pathlib import Path
import sys
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from optifem_studio.execution import Model, Study
from .studio import preset_view, _PRESETS, _PARAMETERS, _COEFFICIENTS, _symmetries

_ASSETS = Path(__file__).parent / "assets"
_LIMIT = 131072


def application():
    """Serve the local workspace with a configurable native job pool."""
    idle = []
    reaping = set()
    running = False

    async def stop(process):
        """Reap even a cancelled worker blocked writing a large field."""
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
        while await process.stdout.read(1024 * 1024):
            pass
        await process.wait()

    def worker_revision():
        """Pair cached workers with the browser bundle and Studio solver sources."""
        files = [_ASSETS / "app.js", *Path(__file__).parent.glob("*.py")]
        stamps = {}
        for path in files:
            try:
                info = path.stat()
            except FileNotFoundError:
                # A rebuild may temporarily remove an asset before replacing it.
                continue
            stamps[path.name] = (info.st_mtime_ns, info.st_size)
        return stamps

    async def new_worker():
        return await asyncio.create_subprocess_exec(
            sys.executable, "-m", "optifem_studio.worker",
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        )

    @asynccontextmanager
    async def lifespan(app):
        """Keep subprocesses local to this server and event loop."""
        nonlocal running
        running = True
        try:
            if os.environ.get("OPTIFEM_WARM_WORKER") == "1":
                revision = await run_in_threadpool(worker_revision)
                idle.append((await new_worker(), 0, revision))
            yield
        finally:
            running = False
            await background.close()
            if reaping:
                await asyncio.gather(*reaping)
            while idle:
                process, _, _ = idle.pop()
                await stop(process)

    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])
    app.mount("/assets", StaticFiles(directory=_ASSETS), name="assets")
    maximum = setting("MAX_JOBS", 2, 64)
    condition = asyncio.Condition()
    active = reserved = 0

    @asynccontextmanager
    async def slot(share=40):
        """Keep combined admission requests within 80 percent, including tracked sweeps."""
        nonlocal active, reserved
        async with condition:
            await condition.wait_for(lambda: active < maximum and reserved + share <= 80)
            active += 1
            reserved += share
        try:
            yield
        finally:
            async with condition:
                active -= 1
                reserved = 0 if not active else reserved - share
                condition.notify_all()

    background = Background(slot)
    app.include_router(background.router)

    study_timeout = setting("CAD_STUDY_SECONDS", 120, 86400)
    cad_timeout = setting("CAD_SECONDS", 60, 86400)
    response_bytes = setting("BROWSER_MIB", 256, 2048) * 1024**2
    from .materials import catalog
    path = os.environ.get("OPTIFEM_MATERIAL_LIBRARY")
    extra = catalog(path)[len(catalog()):] if path else []

    result_path = os.environ.get("OPTIFEM_RESULT_FILE")
    if result_path:
        from .storage import result_router
        app.include_router(result_router(Path(result_path).resolve(strict=True)))

    @app.get("/api/materials")
    async def materials():
        """Serve the validated institutional records without exposing paths."""
        return extra


    @app.get("/")
    @app.get("/examples")
    async def workspace(request: Request):
        """Load the compiled workspace for either entry point."""
        page = "result.html" if "result" in request.query_params else "index.html"
        return FileResponse(_ASSETS / page, headers={"Cache-Control": "no-store"})

    @app.get("/api/runtime")
    async def runtime():
        """Identify the numerical environment for portable study archives."""
        return await run_in_threadpool(runtime_manifest)

    @app.get("/api/devices")
    async def devices():
        """List experiment inputs and default settings."""
        from .flagships import STUDIES
        return {
            "flagships": STUDIES, "laboratory": laboratory.catalog(),
            "materialResponse": True,
            "projectedDesign": True,
        }

    @app.get("/api/examples")
    async def presets():
        """Use the same preset defaults and reductions as the solver."""
        geometry = {"EME cavity": "cavity", "Step-index fiber": "fiber", "Directional coupler": "coupler"}
        coupling = {"Heated strip": "thermal", "Pockels strip": "electrostatic"}
        return {
            name: dict(
                settings=dict(preset=name, **dict(zip(_PARAMETERS, values, strict=True)), wavelength=1550, order=2, symmetry="Full domain", **_COEFFICIENTS),
                symmetries=_symmetries(preset=name),
                geometry=geometry.get(name, "strip"),
                coupling=coupling.get(name, "none"),
                resolutions=[3, 5, 8, 10] if name == "Step-index fiber" else [6, 12, 24, 36, 48],
            )
            for name, values in _PRESETS.items()
        }

    async def heat_stream(payload, options):
        """Forward completed refinement levels, then one final mesh and nodal field."""
        async with slot():
            with TemporaryDirectory() as folder:
                output = Path(folder) / "heat.json"
                output.with_suffix(".options").write_text(options, encoding="utf-8")
                process = await asyncio.create_subprocess_exec(
                    sys.executable, "-m", "optifem_studio.assembly", str(output), "--heat-step",
                    stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
                )
                try:
                    async with asyncio.timeout(study_timeout):
                        process.stdin.write(payload)
                        await process.stdin.drain()
                        process.stdin.close()
                        while line := await process.stdout.readline():
                            if line.startswith(b"@level "):
                                yield b'{"level":' + line[7:].strip() + b'}\n'
                        if await process.wait() or not output.is_file():
                            yield b'{"error":"CAD worker failed. Review the assembly and use a coarser mesh."}\n'
                        else:
                            yield output.read_bytes() + b"\n"
                except TimeoutError:
                    yield json.dumps({"error": f"Study exceeded {study_timeout} seconds. Increase spacing or use fewer levels."}).encode() + b"\n"
                finally:
                    await asyncio.shield(stop(process))

    @app.post("/api/cad/heat-step")
    @app.post("/api/cad/mesh-step")
    @app.post("/api/cad/sew-step")
    @app.post("/api/cad/inspect-step")
    async def inspect_step(request: Request):
        """Inspect one bounded STEP exchange file without accepting a client path."""
        if request.headers.get("content-type", "").split(";")[0] != "model/step":
            return JSONResponse({"error": "Select a STEP file."}, status_code=415)
        async with slot():
            payload = bytearray()
            async for chunk in request.stream():
                if len(payload) + len(chunk) > STEP_BYTES:
                    return JSONResponse({"error": "Select a STEP file up to 8 MiB."}, status_code=413)
                payload.extend(chunk)
            if not payload.lstrip().startswith(b"ISO-10303-21;") or not payload.rstrip().endswith(b"END-ISO-10303-21;") or b"\0" in payload:
                return JSONResponse({"error": "Expected a complete text STEP file. Check the file format and export again."}, status_code=400)
            # Only self-contained exchange files can be reviewed from one upload.
            content = payload.upper()
            if content.count(b"ISO-10303-21;") != 2 or any(
                marker in content for marker in (b"EXTERNAL_SOURCE", b"DOCUMENT_FILE", b"REFERENCE;")
            ):
                return JSONResponse({"error": "Export a single self-contained STEP file without external references."}, status_code=400)
            with TemporaryDirectory() as folder:
                output = Path(folder) / "inspection.json"
                action = "--inspect-step"
                if request.url.path.endswith("/sew-step"):
                    tolerance = request.headers.get("x-tolerance-nm", "")
                    if not tolerance or len(tolerance) > 24:
                        return JSONResponse({"error": "Supply a sewing tolerance in nm."}, status_code=400)
                    output.with_suffix(".options").write_text(tolerance, encoding="utf-8")
                    action = "--sew-step"
                if request.url.path.endswith(("/mesh-step", "/heat-step")):
                    options = request.headers.get("x-step-options", "")
                    if not options or len(options) > 4096:
                        return JSONResponse({"error": "Supply STEP mesh settings."}, status_code=400)
                    if request.url.path.endswith("/heat-step"):
                        return StreamingResponse(heat_stream(payload, options), media_type="application/x-ndjson")
                    output.with_suffix(".options").write_text(options, encoding="utf-8")
                    action = "--mesh-step"
                try:
                    process = await run_in_threadpool(
                        subprocess.run, [sys.executable, "-m", "optifem_studio.assembly", str(output), action],
                        input=bytes(payload), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=cad_timeout,
                    )
                except subprocess.TimeoutExpired:
                    return JSONResponse({"error": "STEP inspection timed out. Export fewer solids and retry."}, status_code=408)
                if process.returncode or not output.is_file():
                    return JSONResponse({"error": "The CAD reader failed. Check the file in the source CAD application."}, status_code=400)
                report = json.loads(output.read_text(encoding="utf-8"))
                if action == "--sew-step" and "error" not in report:
                    sewn = output.with_name("sewn.step")
                    if not sewn.is_file() or not 0 < sewn.stat().st_size <= STEP_BYTES:
                        return JSONResponse({"error": "Sewn STEP exceeds the exchange limit."}, status_code=400)
                    return Response(sewn.read_bytes(), media_type="model/step")
                return JSONResponse(report, status_code=400 if "error" in report else 200)

    @app.post("/api/section/{action}")
    async def section(action: str, request: Request):
        """Keep the original single-request mesh and solve contract."""
        try:
            if action not in ("study", "mesh", "solve", "preset", "device", "ring", "laboratory", "focus", "bands", "assembly", "step", "design", "fit", "inverse", "propagation") or request.headers.get("content-type", "").split(";")[0] != "application/json" or not 0 < int(request.headers.get("content-length", 0)) <= _LIMIT:
                raise ValueError("Expected a JSON project under 128 KiB.")
            project = await request.json()
            async with slot():
                if action in ("assembly","step","design"):
                    # Gmsh owns process-global native state and requires the main thread.
                    with TemporaryDirectory() as folder:
                        output=Path(folder)/("model.step" if action in ("step", "design") else "report.json")
                        try:
                            process = await run_in_threadpool(subprocess.run,[sys.executable,"-m","optifem_studio.assembly",str(output),action],input=json.dumps(project),text=True,capture_output=True,timeout=cad_timeout)
                        except subprocess.TimeoutExpired as error:
                            raise ValueError("Geometry processing timed out. Simplify the assembly.") from error
                        if process.returncode:
                            message=process.stderr.splitlines()
                            raise ValueError(message[-1][:250] if process.returncode==1 and message else "Geometry processing failed. Check the solids and CAD installation.")
                        result=output.read_bytes() if action in ("step", "design") else json.loads(output.read_text(encoding="utf-8"))
                    if action in ("step", "design"):
                        if len(result) > STEP_BYTES:
                            raise ValueError("Reduce the feature count to export under 8 MiB.")
                        return Response(result,media_type="model/step",headers={"Content-Disposition":"attachment; filename=assembly.step"})
                elif action == "study":
                    if not isinstance(project,dict) or set(project)!={"model","study"} or not isinstance(project["study"],dict):
                        raise ValueError("Provide a model and a study definition.")
                    study = Study(**project["study"])
                    source = Model(project=project["model"], specimen=study.operation=="inverse")
                    run = await run_in_threadpool(study.run, source)
                    result = run.record()
                elif action == "inverse":
                    if not isinstance(project, dict):
                        raise ValueError("Expected a specimen and design controls.")
                    source = Model(project={"kind": project.get("kind")}, specimen=True)
                    study = Study("inverse", controls={k:v for k,v in project.items() if k != "kind"})
                    run = await run_in_threadpool(study.run, source)
                    result = run.data
                    result["runtime"] = await runtime()
                elif action == "propagation":
                    from .propagation import propagation_report

                    result = await run_in_threadpool(propagation_report, project=project)
                elif action == "fit":
                    from OptiFEM.devices import fit_circuit

                    data = np.asarray(project["matrices"], dtype=float)
                    if data.ndim != 4 or data.shape[-1] != 2 or data.shape[1] != data.shape[2] or not 1 <= data.shape[1] <= 24 or type(project["count"]) is not int or not 1 <= project["count"] <= 8:
                        raise ValueError("Use square S matrices and 1–8 poles.")
                    circuit = await run_in_threadpool(fit_circuit, frequency=project["frequency"],
                        scattering=data[..., 0] + 1j * data[..., 1], count=project["count"])
                    result = dict(convention="exp(-i omega t), Hz, S = direct + sum(residues / (f - poles))",
                                  band=circuit.band, quality=circuit.quality.tolist(), relativeError=circuit.relative_error)
                    for key in ("poles", "residues", "direct"):
                        values = getattr(circuit, key)
                        result[key] = np.stack((values.real, values.imag), axis=-1).tolist()
                elif action == "focus":
                    if not isinstance(project,dict):
                        raise ValueError("Provide flow design inputs.")
                    for key,low,high in (("sample",2,4),("limit",.1,10),("target",0,100)):
                        if type(project[key]) not in (int,float) or not low<=project[key]<=high:
                            raise ValueError("Invalid focusing parameters.")
                    pairs=[(a*1e-12,b*1e-12) for a in (1,2,3) for b in (1,2,3)]
                    result=await run_in_threadpool(OptiFEM.design_focus,sample_rate=project["sample"]*1e-12,candidates=pairs,target=project["target"]*1e-6,max_drop=project["limit"],level=1)
                elif action == "bands":
                    result = await run_in_threadpool(study_bands, project=project)
                elif action == "laboratory":
                    if not isinstance(project, dict):
                        raise ValueError("Provide a laboratory study.")
                    if project["study"] == "splitter":
                        result = await run_in_threadpool(splitter_report, parameters=project.get("parameters"))
                    else:
                        result = await run_in_threadpool(laboratory.run_experiment, study=project["study"], parameters=project.get("parameters"))
                elif action == "ring":
                    from OptiFEM import Microring
                    if not isinstance(project, dict):
                        raise ValueError("Provide microring parameters.")
                    for key, low, high in (("radius", 2, 30), ("width", 200, 900), ("gap", 50, 600), ("power", 0, 2), ("tolerance", 0, 45)):
                        value = project[key]
                        if type(value) not in (int, float) or not low <= value <= high:
                            raise ValueError(f"Check microring {key}.")
                    ring = Microring(radius=project["radius"]*1e-6, width=project["width"]*1e-9, gap=project["gap"]*1e-9)
                    result = await run_in_threadpool(ring.study, power=project["power"]*1e-3, tolerance=project["tolerance"]*1e-9)
                elif action == "device":
                    from OptiFEM.experiments import response

                    x, y = (np.asarray(project[key],dtype=float) for key in ("x","y"))
                    if any(axis.ndim != 1 or not 1 <= len(axis) <= 101 for axis in (x,y)):
                        raise ValueError("Use 1–101 samples per axis.")
                    result = response(study=project["study"],x=x[None,:],y=y[:,None]).tolist()
                elif action == "preset":
                    result = await run_in_threadpool(preset_view, request=project)
                else:
                    run = await run_in_threadpool(Study(action).run, Model(project=project))
                    result = run.data
                return JSONResponse(result)
        except (ValueError, TypeError, KeyError, IndexError, ArithmeticError, RuntimeError, RecursionError) as error:
            return JSONResponse(solver_failure(error=error), status_code=400)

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
                    request = json.loads(payload) if len(payload.encode()) <= SWEEP_MAX * _LIMIT else {}
                    batch = request["project"]
                    if (request["action"] != "track" or not isinstance(batch, list) or not 2 <= len(batch) <= SWEEP_MAX
                            or any(len(json.dumps(m, ensure_ascii=False, separators=(",", ":")).encode()) > _LIMIT for m in batch)):
                        raise ValueError
                except (KeyError, ValueError, TypeError, RecursionError):
                    await socket.close(code=1009)
                    return

            async def stream():
                """Isolate a calculation so a native factorization can be interrupted."""
                try:
                    # Re-encode to prevent embedded newlines becoming extra jobs.
                    job_data = json.loads(payload)
                    frame = json.dumps(job_data, separators=(",", ":"), allow_nan=False).encode() + b"\n"
                    models = job_data["project"]
                    if job_data["action"] == "refine":
                        models = models["model"]
                    if not isinstance(models,list):
                        models = [models]
                    shares = [m.get("ramPercent",40) for m in models if isinstance(m,dict)]
                    if any(type(s) not in (int,float) or not 5 <= s <= 80 for s in shares):
                        raise ValueError
                except (KeyError, TypeError, ValueError, RecursionError):
                    await socket.send_json({"error": "Invalid JSON solver request or RAM share."})
                    return
                async with slot(max(shares,default=40)):
                    # Never interrupt an active solve. A worker spawned before a
                    # rebuild retains its old revision when it re-enters the pool.
                    revision = await run_in_threadpool(worker_revision)
                    while idle and (idle[-1][0].returncode is not None or idle[-1][2] != revision):
                        await stop(idle.pop()[0])
                    if idle:
                        process, completed, _ = idle.pop()
                    else:
                        process = await new_worker()
                        completed = 0
                    recycle = False
                    try:
                        process.stdin.write(frame)
                        await process.stdin.drain()
                        pending = bytearray()
                        remaining = response_bytes
                        if job_data.get("delivery") and job_data["action"] == "solve":
                            try:
                                while line := await process.stdout.readline():
                                    remaining -= len(line)
                                    if remaining < 0:
                                        break
                                    message = json.loads(line)
                                    if "binary" in message:
                                        size = message["binary"]
                                        if size > remaining:
                                            break
                                        await socket.send_text(line.decode())
                                        # Backpressure bounds relay memory, including multi-field histories.
                                        chunk = 1024 * 1024 if job_data.get("stream") is True else size
                                        while size:
                                            part = await process.stdout.readexactly(min(size, chunk))
                                            await socket.send_bytes(part)
                                            size -= len(part)
                                        recycle = running and completed < 31
                                        return
                                    await socket.send_text(line.decode())
                                    if "error" in message:
                                        return
                                else:
                                    raise ValueError
                                await socket.send_json({"error": "Result exceeds OPTIFEM_BROWSER_MIB. Reduce output or run the study in Python."})
                            except (asyncio.IncompleteReadError, ValueError):
                                await socket.send_json({"error": "Incomplete solver frame. Check mesh and memory."})
                            return
                        while chunk := await process.stdout.read(1024 * 1024):
                            *frames, remainder = chunk.split(b"\n")
                            for part in frames:
                                pending.extend(part)
                                if len(pending) > remaining:
                                    await socket.send_json({"error": "Result exceeds OPTIFEM_BROWSER_MIB. Reduce output or run the study in Python."})
                                    return
                                remaining -= len(pending)
                                await socket.send_text(pending.decode())
                                # Only a complete terminal message releases a worker.
                                if pending.startswith((b'{"result":', b'{"error":')):
                                    recycle = running and completed < 31 and pending.startswith(b'{"result":')
                                    return
                                pending.clear()
                            pending.extend(remainder)
                            if len(pending) > remaining:
                                await socket.send_json({"error": "Result exceeds OPTIFEM_BROWSER_MIB. Reduce output or run the study in Python."})
                                return
                        await socket.send_json({"error": "Solver worker exited unexpectedly. Check the mesh and materials."})
                    finally:
                        if recycle:
                            idle.append((process, completed + 1, revision))
                        else:
                            # A second disconnect may cancel this task during pipe draining.
                            cleanup = asyncio.create_task(stop(process))
                            reaping.add(cleanup)
                            cleanup.add_done_callback(reaping.discard)
                            await asyncio.shield(cleanup)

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
