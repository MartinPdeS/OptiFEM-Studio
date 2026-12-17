"""Studio HTTP and WebSocket integration tests."""

import numpy as np
import pytest
from optifem_studio.studio import create_app


@pytest.fixture
def blank_project():
    """Uniform 2 µm by 1 µm domain with a conductive background."""
    fixed = dict(type="fixed", value=0)
    free = dict(type="free", value=0)
    return dict(
        format=2,
        w=2,
        h=1,
        bg=dict(n=1.5, k=2, sigma=4, eps=3, dn=1e-4, r=0, q=0),
        items=[],
        study=dict(res=12, order=2, count=1, wavelength=1550, target=1.45),
        physics=dict(electric="current", heat=True, optical=True),
        bc=dict(electric=[dict(type="fixed", value=2), fixed, free, free], heat=[free, free, dict(type="fixed", value=293.15), free], left=None, bottom=None),
    )


def test_builder_routes(blank_project):
    """Load an empty canvas, open examples and solve an actual drawing."""
    pytest.importorskip("fastapi")
    pytest.importorskip("httpx")
    pytest.importorskip("plotly")
    from fastapi.testclient import TestClient

    client = TestClient(create_app())
    assert b"/assets/app.js" in client.get("/").content
    assert client.get("/examples").status_code == 200
    blank_project["physics"] = dict(optical=False, electric="static", heat=False)
    blank_project["items"] = [dict(kind="circle", w=0.4, h=0.4, x=0, y=0, op="layer", mat=blank_project["bg"])]
    result = client.post("/api/section/solve", json=blank_project).json()
    with client.websocket_connect("/api/run") as socket:
        socket.send_json({"action": "solve", "project": blank_project})
        assert socket.receive_json()["stage"] == "Generating mesh"
        assert socket.receive_json()["stage"] == "Electrical field"
        assert socket.receive_json()["result"]["observables"] == result["observables"]
        assert socket.receive()["type"] == "websocket.close"
    assert result["observables"][0][1] == pytest.approx(1e6)
    assert set(result["labels"]) == {0, 1}
    np.testing.assert_allclose(result["fields"][1]["values"], 1e6, rtol=1e-9)
    blank_project["items"][0]["x"] = 1
    assert client.post("/api/section/mesh", json=blank_project).status_code == 400
    blank_project["items"][0].update(x=0, op="union")
    assert client.post("/api/section/mesh", json=blank_project).status_code == 400
