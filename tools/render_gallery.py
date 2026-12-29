"""Start an isolated server for the native gallery capture pass."""

from pathlib import Path
import socket
import subprocess
import sys
import time
from urllib.request import urlopen

root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]

# Wheel checks start outside the source tree to exercise the installed application.
server_root = Path.cwd() if "--check-studies" in sys.argv else root
server = subprocess.Popen([sys.executable, "-m", "optifem_studio", "--port", str(port)], cwd=server_root)
try:
    for _ in range(120):
        if server.poll() is not None:
            raise SystemExit("Preview server exited")
        try:
            with urlopen(f"http://127.0.0.1:{port}/", timeout=1):
                break
        except OSError:
            time.sleep(0.25)
    else:
        raise SystemExit("Preview server did not start")
    subprocess.run([sys.executable, "frontend/previews.py", "--port", str(port), *sys.argv[1:]], cwd=root, check=True)
finally:
    server.terminate()
    server.wait(timeout=15)
