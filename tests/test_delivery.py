"""Exercise the browser wire contract against unprojected numerical results."""

import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from optifem_studio.batch import read_project
from optifem_studio.execution import Model
from optifem_studio.studio import create_app


@pytest.mark.parametrize("kind", ["section", "volume"])
def test_delivery(kind):
    project = read_project(path=Path(__file__).parent / "compatibility" / "v1.0" / f"{kind}.ofem")
    reference = Model(project=project).solve()
    field = reference.data["fields"][0]
    sizes = {}
    with TestClient(create_app()) as client:
        for mode in ("full", "metrics", "preview"):
            with client.websocket_connect("/api/run") as socket:
                socket.send_json(dict(action="solve", project=project, delivery=mode, fields=[field["name"]]))
                header = socket.receive_json()
                while "stage" in header:
                    header = socket.receive_json()
                assert header["profile"]["mode"] == mode
                raw = socket.receive_bytes()
                assert socket.receive()["type"] == "websocket.close"
                assert len(raw) == header["binary"]
                sizes[mode] = len(raw)
                offset = 8 + int.from_bytes(raw[:8], "little")
                envelope = json.loads(raw[8:offset])
                result = envelope["result"]
                assert result["verification"]["passed"]
                assert not result["verification"]["meshChecked"]
                view = result.get("view", result)
                for path, key, shape in envelope["arrays"]:
                    obj = view
                    for segment in path:
                        obj = obj[segment]
                    array = np.frombuffer(raw, "<f8", np.prod(shape), offset)
                    obj[key] = array.reshape(shape).tolist()
                    offset += array.nbytes
                assert offset == len(raw)
                if mode != "full":
                    for name, value in reference.observables.items():
                        assert result["readings"][name] == pytest.approx(value)
                if mode == "metrics":
                    assert "cells" not in result and "view" not in result
                else:
                    assert view["cells"] == reference.data["cells"]
                    np.testing.assert_allclose(view["fields"][0]["values"], field["values"], atol=1e-10)
    assert sizes["metrics"] < sizes["preview"] < sizes["full"]


def test_preview_reuse_and_invalidation():
    project = read_project(path=Path(__file__).parent / "compatibility/v1.0/volume.ofem")
    previous = None
    with TestClient(create_app()) as client:
        for i in range(3):
            project["voltage"] = 1 + i
            if i == 2:
                project["size"][0] *= 2
            with client.websocket_connect("/api/run") as socket:
                socket.send_json(
                    dict(
                        action="solve", project=project, delivery="preview", fields=["Potential"], previousMesh=previous
                    )
                )
                header = socket.receive_json()
                while "stage" in header:
                    header = socket.receive_json()
                profile = header["profile"]
                raw = socket.receive_bytes()
                envelope = json.loads(raw[8 : 8 + int.from_bytes(raw[:8], "little")])
                assert bool(profile.get("shared")) == (i == 1)
                assert ("points" in envelope["result"]["view"]) == (i != 1)
                previous = profile["geometry"]
                assert socket.receive()["type"] == "websocket.close"


def test_delivery_budget(monkeypatch):
    monkeypatch.setenv("OPTIFEM_BROWSER_MIB", "1")
    project = read_project(path=Path(__file__).parent / "compatibility/v1.0/section.ofem")
    project["study"]["res"] = 96
    with TestClient(create_app()) as client:
        for mode in ("full", "metrics"):
            with client.websocket_connect("/api/run") as socket:
                socket.send_json(dict(action="solve", project=project, delivery=mode))
                header = socket.receive_json()
                while "stage" in header:
                    header = socket.receive_json()
                if mode == "full":
                    assert "exceeds" in header["error"]
                else:
                    assert len(socket.receive_bytes()) == header["binary"] < 4096
                assert socket.receive()["type"] == "websocket.close"


@pytest.mark.parametrize("physics,quantity", [("current", "Joule power (W)"), ("static", "Stored energy (J)")])
def test_uniform_reference(physics, quantity):
    project = read_project(path=Path(__file__).parent / "compatibility/v1.0/volume.ofem")
    project.update(physics=physics, electrodes="y")
    run = Model(project=project).solve()
    mismatch = "DC power mismatch" if physics == "current" else "Electrostatic energy mismatch"
    assert run.data["physicalChecks"][mismatch]["value"] < 1e-6
    assert run.data["physicalChecks"]["Potential outside electrode range"]["value"] < 1e-8
    label = quantity + " relative error against uniform field"
    assert run.verify()["checks"][label]["status"] == "pass"
    # Perturb just the observable. Low solver residuals must not hide this discrepancy.
    run.data["metrics"] = [(k, 1.01 * v if k == quantity else v) for k, v in run.data["metrics"]]
    report = run.verify()
    assert not report["passed"]
    assert report["checks"][label]["value"] == pytest.approx(0.01, abs=1e-7)
