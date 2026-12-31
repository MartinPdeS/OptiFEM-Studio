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


@pytest.mark.parametrize("compact", [False, True])
def test_index_frame(compact):
    """Odd-length packed rows preserve alignment for the next field."""
    from io import BytesIO
    from optifem_studio.delivery import write_frame

    stream = BytesIO()
    cells = np.arange(195).reshape(-1, 3)
    write_frame(stream, dict(cells=cells.tolist(), labels=list(range(65)), values=list(range(65))), {}, compact=compact)
    stream.seek(0)
    size = json.loads(stream.readline())["binary"]
    data = stream.read()
    assert len(data) == size
    end = 8 + int.from_bytes(data[:8], "little")
    meta = json.loads(data[8:end])
    assert meta["arrays"][0][3:] == (["u32"] if compact else [])
    dtype = "<u4" if compact else "<f8"
    np.testing.assert_array_equal(np.frombuffer(data, dtype, 195, end), cells.ravel())
    np.testing.assert_array_equal(np.frombuffer(data[-65*8:], "<f8"), np.arange(65))


def test_study_preview_preserves_feedback_and_companion():
    """Selecting the primary thermal field keeps its arrows and feedback history without the full timeline."""
    from types import SimpleNamespace
    from optifem_studio.delivery import project_result

    data = {
        "cells": [[0, 1, 2]],
        "fields": [
            {"name": "Temperature", "unit": "K", "values": [302]},
            {"name": "Heat flux", "unit": "W/m²", "values": [10], "planar": [[10, 0]]},
            {"name": "Potential", "unit": "V", "values": [1]},
        ],
        "metrics": [],
        "temperatureDefects": [0.7, 0.00001],
        "timeline": {"samples": []},
    }
    run = SimpleNamespace(data=data, verify=lambda: {"passed": True})
    view = project_result(run, "preview", [""])["view"]
    assert view["fields"] == data["fields"][:2]
    assert view["fieldNames"] == ["Temperature", "Heat flux", "Potential"]
    assert view["temperatureDefects"] == data["temperatureDefects"]
    assert "timeline" not in view


def test_volume_projection_keeps_physical_samples_and_node_order():
    """Two unequal cells share a face. An absorbing cell and its extra node stay out of the viewer."""
    from optifem_studio._volume_context import VolumeStudy

    context = VolumeStudy(
        project={},
        mesh=None,
        labels=np.array([0, 1, 0]),
        cells=np.array([[0, 1, 2, 3], [0, 1, 2, 4]]),
        points=np.zeros((6, 3)),
        keep=np.array([True, False, True, True, True, True]),
        centers=np.zeros((3, 3)),
        physical=np.array([True, False, True]),
        volumes=np.array([1.0, 3.0]),
        size=np.ones(3),
        spacing=np.ones(3),
        media=[{"k": 3}, {"k": 1}],
        progress=None,
        result={"fields": []},
    )
    np.testing.assert_array_equal(context.coefficient(key="k"), [3, 1, 3])
    context.display(name="Heat flux", unit="W/m²", values=[2, 900, 6], vectors=np.eye(3))
    context.display(name="Current", unit="A", values=[4, 800, 8])
    context.display(name="Temperature", unit="K", values=[300, 999, 301, 302, 303, 304], nodal=True)
    flux, current, temperature = context.result["fields"]
    assert flux["values"] == [5, 5, 5, 2, 6]
    assert flux["cellValues"] == [2, 6]
    assert flux["vectors"] == [[1, 0, 0], [0, 0, 1]]
    assert current["values"] == [7, 7, 7, 4, 8]
    assert temperature["values"] == [300, 301, 302, 303, 304]
    assert "cellValues" not in temperature
