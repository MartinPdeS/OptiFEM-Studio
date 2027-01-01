"""Loopback development servers and opt-in replay of successful binary solves."""

import argparse
import asyncio
from contextlib import contextmanager, ExitStack
from hashlib import sha256
from importlib.metadata import version
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / "build" / "dev-results"
CASES = {
    "heat": ("Thermal vias", True),
    "motor": ("EV traction motor", True),
    "rotor": ("Jet turbine rotor", True),
    "optics": ("Plasmonic bowtie nanoantenna", True),
    "mixer": ("Two-stream mixer", False),
    "waveguide": ("Rib waveguide", False),
    "metamaterial": ("Split-ring metamaterial", True),
}


def example_url(case):
    name, volume = CASES[case]
    return "/?" + ("volume&" if volume else "") + urlencode({"example": name})


def solver_revision():
    import OptiFEM

    digest = sha256(str((sys.version, version("OptiFEM"), version("numpy"), version("scipy"))).encode())
    for directory in (Path(OptiFEM.__file__).parent, ROOT / "optifem_studio"):
        for path in sorted(directory.rglob("*")):
            if path.suffix in {".py", ".so", ".dll", ".pyd", ".dylib", ".json"} and "assets" not in path.parts:
                digest.update(str(path.relative_to(directory)).encode())
                digest.update(path.read_bytes())
    return digest.digest()


class Replay:
    """Preserve server origin checks and store complete streamed results only."""

    def __init__(self, app, directory):
        self.app = app
        self.directory = directory
        self.revision = solver_revision()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "websocket" or scope["path"] != "/api/run" or scope["query_string"] != b"devResult":
            return await self.app(scope, receive, send)

        path = pending = None
        remaining = None

        async def read():
            nonlocal path
            event = await receive()
            if event.get("text") and path is None:
                raw = event["text"]
                try:
                    job = json.loads(raw)
                except ValueError:
                    return event
                if isinstance(job, dict) and job.get("action") == "solve" and job.get("stream") and job.get("delivery"):
                    if self.revision != await asyncio.to_thread(solver_revision):
                        print("Solver changed. Restart the dev server to resume caching.", flush=True)
                        return event
                    path = self.directory / sha256(self.revision + raw.encode()).hexdigest()
                    if path.exists():
                        with path.open("rb") as data:
                            header = data.readline()
                            try:
                                size = json.loads(header)["binary"]
                            except (ValueError, KeyError, TypeError):
                                return event
                            if size == os.fstat(data.fileno()).st_size - len(header):
                                print("Replaying development result", path.name[:12], flush=True)
                                await send({"type": "websocket.send", "text": header.decode()})
                                while part := data.read(1024 * 1024):
                                    await send({"type": "websocket.send", "bytes": part})
                                await send({"type": "websocket.close", "code": 1000})
                                return {"type": "websocket.disconnect", "code": 1000}
            return event

        async def write(event):
            nonlocal pending, remaining
            await send(event)
            if path is None:
                return
            if event.get("text"):
                header = json.loads(event["text"])
                if "binary" in header:
                    remaining = header["binary"]
                    path.parent.mkdir(parents=True, exist_ok=True)
                    pending = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
                    pending.write(event["text"].rstrip().encode() + b"\n")
            elif pending and event.get("bytes"):
                remaining -= pending.write(event["bytes"])
                if remaining == 0:
                    pending.close()
                    os.replace(pending.name, path)
                    print("Saved development result", path.name[:12], flush=True)
                    pending = None

        try:
            await self.app(scope, read, write)
        finally:
            if pending:
                pending.close()
                Path(pending.name).unlink(missing_ok=True)


@contextmanager
def backend(cache=False):
    import uvicorn
    from optifem_studio.server import application

    app = application()
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{listener.getsockname()[1]}"
        server = uvicorn.Server(
            uvicorn.Config(Replay(app, CACHE) if cache else app, ws="websockets-sansio", log_level="warning")
        )
        thread = threading.Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()
        try:
            for _ in range(300):
                if server.started:
                    break
                if not thread.is_alive():
                    raise RuntimeError("Studio backend exited")
                time.sleep(0.1)
            else:
                raise TimeoutError("Studio backend startup")
            yield url
        finally:
            server.should_exit = True
            thread.join(10)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    shortcuts = parser.add_mutually_exclusive_group()
    shortcuts.add_argument("--case", choices=CASES)
    shortcuts.add_argument("--warm", nargs="*")
    parser.add_argument("--port", type=int, default=5173)
    args = parser.parse_args()
    route = example_url(args.case) + "&devResult" if args.case else "/"
    if args.warm is not None and set(args.warm) - CASES.keys():
        parser.error("Choose from " + ", ".join(CASES))
    with (
        backend(cache=args.warm is not None or (bool(args.case) and os.getenv("FRESH") != "1")) as url,
        ExitStack() as stack,
    ):
        for command in (
            [
                "tsc",
                "--watch",
                "--incremental",
                "--tsBuildInfoFile",
                "../build/watch.tsbuildinfo",
                "--preserveWatchOutput",
            ],
            ["vite", "--port", str(args.port)],
        ):
            script = "typescript/bin/tsc" if command[0] == "tsc" else "vite/bin/vite.js"
            command[:1] = ["node", str(ROOT / "frontend/node_modules" / script)]
            process = stack.enter_context(
                subprocess.Popen(
                    command, cwd=ROOT / "frontend", env={**os.environ, "STUDIO_BACKEND": url, "STUDIO_ROUTE": route}
                )
            )
            stack.callback(process.terminate)
        if args.case:
            print(f"Open http://127.0.0.1:{args.port}{route}", flush=True)
        if args.warm is not None:
            from playwright.sync_api import sync_playwright

            origin = f"http://127.0.0.1:{args.port}"
            for _ in range(100):
                if process.poll() is not None:
                    sys.exit("Vite stopped before startup")
                try:
                    with urlopen(origin + "/@vite/client", timeout=1):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                sys.exit("Timed out waiting for Vite")
            with sync_playwright() as pw:
                browser = pw.chromium.launch(args=["--enable-unsafe-swiftshader"])
                for case in args.warm or CASES:
                    start = time.monotonic()
                    page = browser.new_page()
                    page.goto(origin + example_url(case) + "&devResult", timeout=90000)
                    page.locator(".plot-inspector:visible").wait_for(timeout=240000)
                    print(f"{case}: opened in {time.monotonic() - start:.2f}s", flush=True)
                    page.close()
                browser.close()
            sys.exit(0)
        try:
            sys.exit(process.wait())
        except KeyboardInterrupt:
            pass
