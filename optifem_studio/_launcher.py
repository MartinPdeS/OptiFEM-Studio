"""Entry point for a packaged OptiFEM application."""

import argparse
import multiprocessing
from pathlib import Path
import runpy
import sys
import webbrowser
import uvicorn
from fastapi.responses import FileResponse
from optifem_studio.server import application


if __name__ == "__main__":
    multiprocessing.freeze_support()
    if (
        len(sys.argv) > 2
        and sys.argv[1] == "-m"
        and sys.argv[2] in ("optifem_studio.worker", "optifem_studio.assembly")
    ):
        sys.argv = sys.argv[2:]
        runpy.run_module(sys.argv[0], run_name="__main__")
        raise SystemExit
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8050)
    parser.add_argument("--no-browser", action="store_true")
    options = parser.parse_args()
    if not 1 <= options.port <= 65535:
        parser.error("Specify a valid port.")
    app = application()

    @app.get("/model.ofapp")
    async def bundled_model():
        """Serve the embedded model as data."""
        return FileResponse(Path(__file__).with_name("model.ofapp"), media_type="application/json")

    class LocalServer(uvicorn.Server):
        """Open the app only after binding the loopback socket."""

        async def startup(self, sockets=None):
            await super().startup(sockets=sockets)
            if self.started and not options.no_browser:
                webbrowser.open(f"http://127.0.0.1:{options.port}/?application")

    LocalServer(
        uvicorn.Config(app, host="127.0.0.1", port=options.port, ws="websockets-sansio", access_log=False)
    ).run()
