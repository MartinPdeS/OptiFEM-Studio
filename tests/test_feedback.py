"""Development feedback must keep fresh solves independent from replay."""

from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.testclient import TestClient


def test_feedback_plan(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).parents[1] / "tools"))
    import feedback

    plot = feedback.plan(["frontend/src/resultsPanel.css"], True)
    assert any("tools/visual.py" in cmd for cmd in plot)
    assert not any("pytest" in cmd for cmd in plot)
    wave = feedback.plan(["frontend/src/Wavefield.tsx"], True)
    assert any("test_split_ring_wavefield" in " ".join(cmd) for cmd in wave)
    materials = feedback.plan(["frontend/src/materials/library.ts"], False)
    assert any("tests/test_material_catalog.py" in cmd for cmd in materials)
    assert ["make", "check"] in feedback.plan(["unknown"], False)
    assert ["make", "test-parallel"] in feedback.plan(["optifem_studio/worker.py"], False)
    monkeypatch.setenv("WORKERS", "1")
    assert feedback.parallel() == []
    monkeypatch.setenv("WORKERS", "8")
    monkeypatch.setattr(feedback.psutil, "virtual_memory", lambda: type("Memory", (), {"available": 1024**3}))
    assert feedback.parallel(True) == []


def test_dev_replay(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).parents[1] / "tools"))
    import studio_dev

    monkeypatch.setattr(studio_dev, "solver_revision", lambda: b"first")
    app = FastAPI()
    jobs = []

    @app.websocket("/api/run")
    async def solve(socket: WebSocket):
        await socket.accept()
        try:
            request = await socket.receive_json()
        except WebSocketDisconnect:
            return
        jobs.append(request)
        await socket.send_json({"binary": 4})
        await socket.send_bytes(b"ab")
        if request["project"]:
            await socket.send_bytes(b"cd")
        await socket.close()

    with TestClient(studio_dev.Replay(app, tmp_path)) as client:
        for iteration, power in enumerate([1, 1, 2, 2, 2, 0]):
            if iteration == 4:
                monkeypatch.setattr(studio_dev, "solver_revision", lambda: b"changed")
            if iteration == 5:
                monkeypatch.setattr(studio_dev, "solver_revision", lambda: b"first")
            url = "/api/run" if iteration == 3 else "/api/run?devResult"
            with client.websocket_connect(url) as socket:
                socket.send_json({"action": "solve", "project": power, "delivery": "full", "stream": True})
                assert socket.receive_json() == {"binary": 4}
                data = socket.receive_bytes()
                if power and len(data) < 4:
                    data += socket.receive_bytes()
                assert data == (b"abcd" if power else b"ab")
                assert socket.receive()["type"] == "websocket.close"
        assert [job["project"] for job in jobs] == [1, 2, 2, 2, 0]
        assert len(list(tmp_path.iterdir())) == 2
