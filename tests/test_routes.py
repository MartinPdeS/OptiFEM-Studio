"""Studio HTTP and WebSocket integration tests."""

import asyncio
from time import monotonic, sleep
from importlib.util import find_spec
from fastapi.testclient import TestClient
import numpy as np
from OptiFEM import ModeTracker
import pytest
from optifem_studio.builder import calculate
from optifem_studio.refinement import refine_study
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
    energy = float(dict(result["metrics"])["Stored energy"].split()[0])
    assert energy == pytest.approx(3 * 8.8541878128e-12, rel=1e-5, abs=0)
    assert set(result["labels"]) == {0, 1}
    np.testing.assert_allclose(result["fields"][1]["values"], 1e6, rtol=1e-9)
    blank_project["items"][0]["x"] = 1
    assert client.post("/api/section/mesh", json=blank_project).status_code == 400
    blank_project["items"][0].update(x=0, op="union")
    assert client.post("/api/section/mesh", json=blank_project).status_code == 400


def test_quality_pass(blank_project):
    """Refine interface slivers locally and preserve a uniform electric field."""
    blank_project["physics"] = dict(optical=False, electric="static", heat=False)
    blank_project["items"] = [dict(kind="circle", w=0.45, h=0.45, x=0, y=0, op="layer", mat=blank_project["bg"])]
    original = calculate(project=blank_project, solve=False)
    assert min(original["quality"]) > 0.2
    # A more finely sampled, offset circle still needs a local pass.
    blank_project["study"]["res"] = 48
    blank_project["items"][0].update(w=0.52, h=0.52, x=0.07, y=-0.04)
    original = calculate(project=blank_project, solve=False)
    assert min(original["quality"]) < 0.1
    blank_project["qualityPasses"] = 1
    refined = calculate(project=blank_project, solve=False)
    assert min(refined["quality"]) > min(original["quality"])
    assert len(original["cells"]) < len(refined["cells"]) < 2 * len(original["cells"])
    retained = set(map(tuple, refined["cells"]))
    assert all(tuple(cell) not in retained for cell, quality in zip(original["cells"], original["quality"]) if quality < 0.1)
    assert set(refined["labels"]) == {0, 1}
    solved = calculate(project=blank_project, solve=True)
    assert solved["cells"] == refined["cells"]
    np.testing.assert_allclose(solved["fields"][1]["values"], 1e6, rtol=1e-8)
    for invalid in (-1, 9, True, 0.5):
        with pytest.raises(ValueError, match="quality passes"):
            calculate(project=dict(blank_project, qualityPasses=invalid), solve=False)


def test_editor_voltage_scaling(blank_project):
    """Doubling bias quadruples Joule power and raises the optical index."""
    mesh = calculate(project=blank_project, solve=False)
    assert mesh["fields"] == []
    metrics = []
    for voltage in (2, 4):
        blank_project["bc"]["electric"][0]["value"] = voltage
        result = calculate(project=blank_project, solve=True)
        assert result["cells"] == mesh["cells"]
        assert all(len(field["values"]) == len(mesh["cells"]) for field in result["fields"])
        values = dict(result["metrics"])
        assert float(values["Joule power"].split()[0]) == pytest.approx(2 * voltage**2)
        assert values["Resistance × depth"] == "0.5 Ω m"
        metrics.append(values)
    assert float(metrics[1]["Mode 1 · Re(nₑff)"]) > float(metrics[0]["Mode 1 · Re(nₑff)"])


def test_studio_field_samples(blank_project):
    """Recover normalized centroid intensity from the exported E phasors."""
    blank_project["physics"] = dict(optical=True, electric="off", heat=False)
    blank_project["bg"]["tensor"] = np.diag([2.25, 2.24, 2.25]).tolist()
    stages = []
    out = calculate(project=blank_project, solve=True, progress=lambda *, stage: stages.append(stage))
    assert len([stage for stage in stages if "residual" in stage]) == len(out["diagnostics"]["residuals"])
    phasors = np.asarray(out["phasors"][0])
    assert phasors.shape == (len(out["cells"]), 12)
    loss = float(dict(out["metrics"])["Mode 1 · loss"].split()[0])
    imaginary = float(dict(out["metrics"])["Mode 1 · Im(nₑff)"])
    assert loss == pytest.approx(40 * np.pi * imaginary / (1.55e-6 * np.log(10)), rel=0.001)
    np.testing.assert_allclose(np.sum(phasors[:, :6] ** 2, axis=1), out["fields"][0]["values"])
    assert 0 < min(out["quality"]) <= max(out["quality"]) <= 1 + 1e-12
    assert out["diagnostics"]["unknowns"] > 0
    assert out["diagnostics"]["residuals"][-1] < 1e-6
    blank_project["bg"]["tensor"][0][0] = -1
    with pytest.raises(ValueError, match="positive definite"):
        calculate(project=blank_project, solve=True)


def test_device_response():
    """Verify SI conversion, Cartesian sampling and the MEMS stability guard."""
    client = TestClient(create_app())
    endpoint = "/api/section/device"
    response = client.post(endpoint, json=dict(study="mzi", x=[0, 0.5e-6, 1e-6], y=[1e-6, 2e-6]))
    np.testing.assert_allclose(response.json(), [[1, 0, 1], [1, 0.5, 0]], atol=1e-12)
    assert client.post(endpoint, json=dict(study="mems", x=[12], y=[2e-6])).status_code == 400
    assert client.post(endpoint, json=dict(study="mzi", x=[1] * 102, y=[1])).status_code == 400


def test_section_feedback(blank_project):
    """Check the integrated field directions and signs against a uniform conductor."""
    blank_project["physics"]["optical"] = False
    base = calculate(project=blank_project, solve=True)
    field = next(field for field in base["fields"] if field["name"] == "Electric field")
    np.testing.assert_allclose(np.array(field["planar"])[:, 0], 1e6)
    coupled = calculate(project=dict(blank_project, feedback=0.01, featureResolution=2), solve=True)
    assert dict(coupled["observables"])["Joule power (W/m)"] < dict(base["observables"])["Joule power (W/m)"]
    assert float(dict(coupled["metrics"])["Temperature defect"].split()[0]) <= 1e-4

    assert len(coupled["temperatureDefects"]) == int(dict(coupled["metrics"])["Feedback iterations"])
    assert coupled["temperatureDefects"][-1] <= 1e-4
    assert coupled["heatImbalance"] < 1e-6
    disconnected = calculate(project=dict(blank_project, coupling={"joule": False}), solve=True)
    assert dict(disconnected["observables"])["Peak temperature (K)"] == pytest.approx(293.15)
    assert dict(disconnected["observables"])["Joule power (W/m)"] > 0


def test_bend_controls(blank_project):
    """Check attenuation units against the imaginary effective index."""
    blank_project.update(physics=dict(optical=True, electric="off", heat=False), bend=dict(radius=5, absorber=0.15))
    result = calculate(project=blank_project, solve=True)
    index = float(dict(result["metrics"])["Mode 1 · Im(nₑff)"])
    assert dict(result["observables"])["Mode 1 attenuation (dB/m)"] == pytest.approx(40 * np.pi * index / 1.55e-6 / np.log(10), rel=1e-4)


@pytest.mark.parametrize("lumped", [True, False])
def test_transient_section(blank_project, lumped):
    """Uniform heating has a linear temperature history in an insulated film."""
    project = blank_project
    project["physics"] = dict(heat=True, optical=False, electric="off")
    project["bg"].update(q=2e15, capacity=4e6)
    project["bc"]["heat"] = [dict(type="free", value=0)] * 4
    project["transient"] = dict(duration=20, steps=4, initial=300, profile="uniform", lumped=lumped)
    result = calculate(project=project, solve=True)
    check = result["physicalChecks"]["Transient heat balance"]
    assert check["value"] < 1e-6 and check["powerUnit"] == "W/m"
    assert check["stored"] == pytest.approx(4000)
    for index, values in enumerate(result["timeline"]["samples"][0]):
        np.testing.assert_allclose(values, 300 + index * 2.5, atol=1e-8, rtol=0)
    assert result["fields"][0]["values"] == result["timeline"]["samples"][0][-1]
    run = refine_study(project=dict(project, adaptiveMesh=True), quantity="Final peak temperature (K)", levels=3)
    report = run["data"]["refinement"]
    assert report["passed"] and report["temporal"][0]["steps"] == 8
    assert report["temporal"][0]["change"] < 1e-5
    assert run["model"]["transient"]["steps"] == 4
    project["transient"]["profile"] = "pulses"
    project["bg"]["q"] = 0
    result = calculate(project=project, solve=True)
    frames = result["timeline"]["samples"][0]
    assert max(frames[0]) > max(frames[-1]) > 300
    project["transient"]["steps"] = 0
    with pytest.raises(ValueError, match="steps"):
        calculate(project=project, solve=True)
    project["physics"]["optical"] = True
    with pytest.raises(ValueError, match="alone"):
        calculate(project=project, solve=True)


def test_layer_mesh_preview_and_modes(blank_project):
    """The preview and mode solve must use identical fitted optical layers."""
    project = blank_project
    project["physics"] = dict(optical=True, electric="off", heat=False)
    project["study"].update(res=20, target=2.7)
    core = dict(kind="rectangle", w=2, h=0.2, x=0, y=0, op="layer", mat=dict(project["bg"], n=3.45))
    project["items"].append(core)
    project["layerGrading"] = dict(growth=1.5, layers=3)
    preview = calculate(project=project, solve=False)
    solved = calculate(project=project, solve=True)
    for key in ("points", "cells", "labels", "quality", "layerMesh"):
        assert solved[key] == preview[key]
    assert len(solved["cells"]) == 400
    assert solved["labels"].count(1) == 80
    assert solved["layerMesh"]["shape"] == (20, 10)
    heights = np.diff(np.unique(np.asarray(preview["points"])[:, 1]))
    np.testing.assert_allclose(heights, [0.08, 0.12, 0.12, 0.08, 0.1, 0.1, 0.08, 0.12, 0.12, 0.08])
    assert solved["layerMesh"]["minNm"] == pytest.approx(80)
    assert solved["layerMesh"]["maxNm"] == pytest.approx(120)
    assert 1.5 < dict(solved["observables"])["Mode 1 Re(neff)"] < 3.45
    assert len(solved["phasors"][0]) == len(solved["cells"])
    refined = refine_study(project=project, quantity="Mode 1 Re(neff)", levels=3)
    assert refined["model"]["layerGrading"] == project["layerGrading"]
    assert refined["data"]["layerMesh"]["shape"][0] > 20
    assert "adaptiveStrips" not in refined["model"]


@pytest.mark.parametrize("grading", [None, {}, dict(growth=0, layers=1), dict(growth=True, layers=4),
                                     dict(growth=1.2, layers=0), dict(growth=1.5, layers=1.5)])
def test_invalid_layer_grading(blank_project, grading):
    with pytest.raises(ValueError):
        calculate(project=dict(blank_project, layerGrading=grading), solve=False)


def test_layer_mesh_preflight(blank_project, monkeypatch):
    """Only preview may lower a requested density, and only on request."""
    monkeypatch.setattr("optifem_studio._resources.available_memory", lambda: (512, False))
    project = dict(blank_project, layerGrading=dict(growth=1.3, layers=3), fitDensity=True)
    project["study"]["res"] = 100
    with pytest.raises(ValueError, match="Optical mesh exceeds"):
        calculate(project=project, solve=True)
    preview = calculate(project=project, solve=False)
    assert preview["resolution"] < 100 and len(preview["cells"]) <= preview["triangleLimit"]
    assert preview["layerMesh"]["shape"][0] == preview["resolution"]



def test_incompatible_layer_grading(blank_project):
    project = dict(blank_project, layerGrading=dict(growth=1.3, layers=3))
    for setting in (dict(adaptiveMesh=True), dict(qualityPasses=1), dict(featureResolution=2)):
        with pytest.raises(ValueError, match="fixed density"):
            calculate(project=dict(project, **setting), solve=False)
    project["items"] = [dict(kind="circle", w=0.5, h=0.5, x=0, y=0, op="layer", mat=project["bg"])]
    with pytest.raises(ValueError, match="rectangular layers"):
        calculate(project=project, solve=False)
    project["items"][0].update(kind="rectangle", op="subtract")
    with pytest.raises(ValueError, match="rectangular layers"):
        calculate(project=project, solve=False)


def test_region_refinement(blank_project):
    """Refine the projected grid around a rectangle and reject invalid factors."""
    item = dict(kind="rectangle", w=0.5, h=0.3, x=0, y=0, op="layer", mat=blank_project["bg"])
    blank_project["items"].append(item)
    base = calculate(project=blank_project, solve=False)
    item["refinement"] = 2
    refined = calculate(project=blank_project, solve=False)
    assert len(refined["cells"]) > len(base["cells"])
    item["refinement"] = 5
    with pytest.raises(ValueError, match="refinement"):
        calculate(project=blank_project, solve=False)


def test_verify_section(blank_project, monkeypatch):
    """Check the streamed refinement history against the uniform 8 W/m conductor."""
    blank_project["physics"]["optical"] = False
    client = TestClient(create_app())
    with client.websocket_connect("/api/run") as socket:
        socket.send_json({"action": "refine", "project": {"model": blank_project, "quantity": "Joule power (W/m)", "tolerance": 1}})
        message = socket.receive_json()
        while "stage" in message:
            message = socket.receive_json()
        assert socket.receive()["type"] == "websocket.close"
    result = message["result"]["data"]
    assert result["currentImbalance"] < 1e-7
    assert result["fields"][-1]["name"] == "Flux jump indicator"
    assert len(result["fields"][-1]["values"]) == len(result["cells"])
    assert result["refinement"]["reason"] == "Target met"
    assert [row["value"] for row in result["refinement"]["history"]] == pytest.approx([8, 8, 8])
    monkeypatch.setattr("optifem_studio.refinement.SCALAR_RESOLUTION_MAX", 256)
    blank_project["study"]["res"] = 256
    blank_project["physics"] = dict(heat=False, electric="static", optical=False)
    data = refine_study(project=blank_project, quantity="Stored energy (J/m)")["data"]
    assert data["chargeImbalance"] < 1e-6
    assert data["refinement"]["reason"] == "Resolution limit reached"


def test_single_mode_dimer_sweep(blank_project):
    """Follow the initial dimer field even when the nearest index changes."""
    blank_project.update(w=4, h=3, physics=dict(optical=True, electric="off", heat=False))
    blank_project["bg"]["n"] = 1.44
    blank_project["items"] = [
        dict(kind="circle", w=1.2, h=1.2, x=x, y=0, op="layer", mat={**blank_project["bg"], "n": 3.48})
        for x in (-0.66, 0.66)
    ]
    blank_project["study"].update(res=32, target=0)
    branch = ModeTracker()
    for wavelength in (1395, 1472.5):
        blank_project["study"]["wavelength"] = wavelength
        result = calculate(project=blank_project, solve=True, branch=branch)
        assert len(result["phasors"]) == 1
        assert result["tracking"]["confidence"][0] > 0.99
    blank_project["study"]["count"] = 4
    reference = ModeTracker()
    calculate(project=blank_project, solve=True, branch=reference)
    indices = reference.previous.effective_indices.real
    assert indices[0] > indices.min() + 1e-4
    np.testing.assert_allclose(branch.previous.effective_indices.real, [indices.min()], atol=1e-7)


def test_tracked_optical_sweep(blank_project):
    """Repeating one section gives unit field overlap and preserves branch order."""
    blank_project["physics"] = dict(optical=True, electric="off", heat=False)
    blank_project["study"].update(count=2, target=1.35)
    with TestClient(create_app()).websocket_connect("/api/run") as socket:
        socket.send_json({"action": "track", "project": [blank_project, blank_project]})
        samples = []
        while True:
            message = socket.receive_json()
            assert "error" not in message, message
            if "sample" in message:
                samples.append(message["sample"])
            if "result" in message:
                assert message["result"]["count"] == len(samples) == 2
                break
        assert socket.receive()["type"] == "websocket.close"
    np.testing.assert_allclose(samples[1]["tracking"]["confidence"], [1, 1], atol=1e-6)
    assert samples[1]["tracking"]["recycled"] == 2
    for (name, initial), (_, repeated) in zip(samples[0]["observables"], samples[1]["observables"], strict=True):
        # Nearly degenerate splitting is a difference of two order-one indices.
        np.testing.assert_allclose(initial, repeated, atol=1e-12 if name == "Mode splitting" else 0)


def test_worker_session(monkeypatch, tmp_path):
    """Reuse workers across jobs, but retire stale ones after a Studio rebuild."""
    from optifem_studio import server

    monkeypatch.setattr(server, "_ASSETS", tmp_path)
    bundle = tmp_path / "app.js"
    bundle.write_text("first build")
    model = dict(format=3, physics="heat", grid=[6, 4, 4], size=[4, 3, 2], items=[],
                 bg=dict(k=1, q=1e12), temperature=300, sink="z_min")
    with TestClient(create_app()) as client:
        for index in range(5):
            if index == 3:
                bundle.write_text("updated Studio build")
            with client.websocket_connect("/api/run") as socket:
                if index == 1:
                    socket.send_text("{bad json")
                    assert "error" in socket.receive_json()
                    continue
                model["bg"]["q"] = (index + 1) * 1e12
                socket.send_json({"action": "solve", "project": model})
                message = socket.receive_json()
                while "stage" in message:
                    message = socket.receive_json()
                data = message["result"]
                assert socket.receive()["type"] == "websocket.close"
                assert bool(data.get("reusedThermalSystem")) == (index in (2, 4))
                cold = calculate(project=model, solve=True)
                assert dict(data["metrics"])["Peak above sink (K)"] == pytest.approx(dict(cold["metrics"])["Peak above sink (K)"], abs=1e-8)


def test_ring_study():
    """Solve a ring, export a spectrum and reject unsafe study dimensions."""
    with TestClient(create_app()) as client:
        project = dict(radius=5, width=450, gap=200, power=.2, tolerance=10)
        result=client.post("/api/section/ring", json=project)
        assert result.status_code==200
        report=result.json()
        assert len(report["section"]["triangles"]) == 48
        assert report["hot"]>report["cold"]
        assert report["quality"]>1000
        assert report["thermal_balance"]<1e-12
        assert client.post("/api/section/ring", json=dict(project, radius=-1)).status_code==400


def test_laboratory_controls():
    """Only supported studies can run, and overrides reach the engine."""
    with TestClient(create_app()) as client:
        studies = client.get("/api/devices").json()["laboratory"]
        route = "/api/section/laboratory"
        assert client.post(route, json={"study": "missing"}).status_code == 400
        assert len(studies) >= 8
        assert client.post(route, json={"study": "trap", "parameters": {"power": -1}}).status_code == 400
        result = client.post(route, json={"study": "trap", "parameters": {"power": 30}}).json()
        assert result["parameters"]["power"] == 30
        assert result["metrics"]["Depth (kBT)"] == pytest.approx(3.42632, rel=1e-5)


def test_periodic_bands():
    """Check cubic dispersion, field shape and bounded inputs."""
    with TestClient(create_app()) as client:
        route = "/api/section/bands"
        for invalid in [{"cell":"missing"}, {"index":-1}, {"point":21}, {"cutoff":20}]:
            assert client.post(route, json=invalid).status_code == 400
        report = client.post(route, json={"index":1}).json()
        assert report["frequency"][4][0] == pytest.approx(.5)
        assert len(report["fields"]["H"]) == 24**3
        assert client.post(route, json={"index":1,"point":0}).json()["fields"] == {}


def test_step_upload_validation():
    """Only self-contained STEP bytes reach the native worker."""
    headers = {"Content-Type": "model/step"}
    route = "/api/cad/inspect-step"
    with TestClient(create_app()) as client:
        assert client.post(route, json={"path": "model.step"}).status_code == 415
        for payload in (b"", b"ISO-10303-21;", b"ISO-10303-21;\x00END-ISO-10303-21;",
                        b"ISO-10303-21;REFERENCE;END-ISO-10303-21;"):
            assert client.post(route, content=payload, headers=headers).status_code == 400
        assert client.post(route, content=b"x" * (8 * 1024**2 + 1), headers=headers).status_code == 413


def test_checked_step_inspection():
    """Keep distinct solid records even for repeated names and reject overlap."""
    pytest.importorskip("gmsh")
    from optifem_studio.assembly import inspect_assembly

    box = dict(name="Plate", op="layer", kind="box", center=[0, 0, 0], size=[2, 2, 1])
    hole = dict(box, op="subtract", size=[1, 1, 2])
    rib = dict(box, center=[2, 0, 0], size=[1, 1, 1])
    with TestClient(create_app()) as client:
        def inspect(items):
            payload = inspect_assembly(items=items, export=True)
            return client.post("/api/cad/inspect-step", content=payload, headers={"Content-Type": "model/step"})

        response = inspect([box, hole, rib])
        assert response.status_code == 200, response.text
        solids = sorted(response.json()["solids"], key=lambda item: item["volume"])
        assert [part["volume"] for part in solids] == pytest.approx([1, 3])
        assert [part["faces"] for part in solids] == [6, 10]
        assert solids[0]["box"] == {"center": [2, 0, 0], "size": [1, 1, 1]}
        assert solids[1]["box"] is None
        response = inspect([box, hole, dict(rib, center=[1, 0, 0])])
        assert response.status_code == 400 and "overlap" in response.json()["error"]
        assert "solids" not in response.json()
        broken = b"ISO-10303-21;\nHEADER;\nENDSEC;\nEND-ISO-10303-21;"
        response = client.post("/api/cad/inspect-step", content=broken, headers={"Content-Type": "model/step"})
        assert response.status_code == 400
        assert response.json()["error"] and "/tmp/" not in response.json()["error"]


def test_editable_step_boxes(tmp_path):
    """Use actual vertices, including scaled B-splines, but reject rotated or curved parts."""
    pytest.importorskip("gmsh")
    from optifem_studio.assembly import inspect_assembly, inspect_step

    box = dict(name="Box", op="layer", kind="box", center=[-0.65, 0, 0], size=[1, 1.5, 0.8])
    source = tmp_path / "parts.stp"
    source.write_bytes(inspect_assembly(items=[
        box, dict(box, center=[2, 0, 0], angle=11), dict(box, kind="cylinder", center=[4, 0, 0], size=[1, 1, 1]),
    ], export=True))
    solids = inspect_step(source=source)["solids"]
    assert len(solids) == 3
    editable = [s["box"] for s in solids if s["box"] is not None]
    assert len(editable) == 1
    assert editable[0]["center"] == pytest.approx(box["center"])
    assert editable[0]["size"] == pytest.approx(box["size"])


def test_checked_step_meshing(tmp_path):
    """Undeclared contacts and undersized settings cannot become a mesh."""
    import json
    pytest.importorskip("gmsh")
    from OptiFEM import CAD

    source = tmp_path / "pair.step"
    with CAD(unit=1e-3) as cad:
        cad.occ.addBox(0, 0, 0, 1, 1, 1)
        cad.occ.addBox(1, 0, 0, 1, 1, 1)
        cad.export_step(path=source)
    with TestClient(create_app()) as client:
        def submit(**overrides):
            options = dict(spacing=400, curvature=24, tolerance=1, bonds=[[1, 2]]) | overrides
            return client.post("/api/cad/mesh-step", content=source.read_bytes(),
                               headers={"Content-Type": "model/step", "X-Step-Options": json.dumps(options)})

        for invalid in [dict(spacing=0.01), dict(tolerance=0), dict(curvature=False), dict(bonds=[[1, 1]]),
                        dict(bonds=[[1, 3]]), dict(bonds=[[1, 2], [2, 1]]), dict(bonds=[])]:
            reply = submit(**invalid)
            assert reply.status_code == 400
            assert reply.json()["error"] and "mesh" not in reply.json()
        result = submit().json()["mesh"]
        assert set(result["labels"]) == {1, 2}
        assert len(result["cells"]) == len(result["labels"])
        assert result["contacts"][0] == pytest.approx([1, 2, 1e6])
        vertices = np.asarray(result["points"])[result["cells"]]
        volumes = np.linalg.det(vertices[:, 1:] - vertices[:, :1]) / 6
        assert np.all(volumes > 0) and result["minimum"] > 0
        np.testing.assert_allclose(np.bincount(result["labels"], weights=volumes)[1:], [1e-9, 1e-9])


def test_step_reader_unavailable(monkeypatch, tmp_path):
    """Offer installation guidance instead of falling back to unchecked import."""
    import sys
    from optifem_studio.assembly import inspect_step

    monkeypatch.setitem(sys.modules, "OptiFEM.cad_import", None)
    with pytest.raises(ValueError, match="checked_import"):
        inspect_step(source=tmp_path / "example.step")


def test_assembly_export():
    """Preserve subtraction, physical size and overlapping layers in STEP."""
    if find_spec("gmsh") is None:
        pytest.skip("Optional Gmsh")
    box=dict(name="Plate",op="layer",kind="box",center=[0,0,0],size=[2,2,1])
    hole=dict(box,op="subtract",center=[0,0,0],size=[1,1,2])
    rib=dict(box,name="Rib",center=[1,0,0],size=[1,1,1])
    with TestClient(create_app()) as client:
        route="/api/section/"
        for bad in ([],[hole],[dict(box,kind="bad")]):
            assert client.post(route+"assembly",json=bad).status_code==400
        report=client.post(route+"assembly",json=[box,hole,rib]).json()
        assert report["volumes"]==pytest.approx([3.,1.])
        assert report["overlaps"][0]==pytest.approx([0,1,.5])
        contact = client.post(route+"assembly", json=[box, dict(rib, center=[1.5, 0, 0])]).json()
        assert contact["contacts"][0] == pytest.approx([0, 1, 1.0])
        output=client.post(route+"step",json=[box,hole,rib])
        assert output.headers["content-type"]=="model/step"
        assert output.content.startswith(b"ISO-10303-21;")


def test_modal_experiment():
    """Expose the complex port matrix when installed with the new engine."""
    with TestClient(create_app()) as client:
        response=client.post("/api/section/laboratory",json={"study":"converter","parameters":{"contrast":0}})
        assert response.status_code==200
        report=response.json()
        assert report["scattering"]["left"]==2
        assert len(report["scattering"]["beta"])==4
        assert abs(report["metrics"]["Power sum (%)"]-100)<1e-7



def test_add_drop_spectrum():
    """Check that the temperature slice is exported at full resolution."""
    with TestClient(create_app()) as client:
        response = client.post("/api/section/laboratory", json={"study": "add_drop", "parameters": {"rise": 12}})
        assert response.status_code == 200
        report = response.json()
        spectrum = report["spectrum"]
        assert len(spectrum["wavelength_nm"]) == 8001
        assert max(spectrum["drop_percent"]) == pytest.approx(report["metrics"]["Peak drop (%)"])


def test_scalar_density_and_preview_limits(blank_project, monkeypatch):
    """Check Joule power against sigma * voltage² * height / width."""
    blank_project["physics"] = dict(heat=False, electric="current", optical=False)
    for resolution in (64, 128, 256):
        blank_project["study"]["res"] = resolution
        data = calculate(project=blank_project, solve=True)
        assert len(data["cells"]) == resolution**2
        assert dict(data["observables"])["Joule power (W/m)"] == pytest.approx(8.0, rel=1e-8)
    monkeypatch.setattr("optifem_studio._resources.available_memory", lambda: (4096, False))
    blank_project["physics"]["optical"] = True
    blank_project["fitDensity"] = True
    preview = calculate(project=blank_project, solve=False)
    assert 4 < preview["resolution"] < 256
    assert 6500 < len(preview["cells"]) <= preview["triangleLimit"]
    assert preview["opticalBudget"]["estimatedMiB"] <= preview["opticalBudget"]["limitMiB"] == 1638
    with pytest.raises(ValueError, match="triangles"):
        calculate(project=blank_project, solve=True)


def test_optical_memory_plan(blank_project, monkeypatch):
    """Scale optical limits with headroom, mode count, order and manual share."""
    monkeypatch.setattr("optifem_studio._resources.available_memory", lambda: (8192, False))
    blank_project["study"].update(order=1, res=270)
    preview = calculate(project=blank_project, solve=False)
    assert len(preview["cells"]) == 270**2
    assert preview["opticalBudget"]["seconds"] > 0
    blank_project["study"]["res"] = 20
    blank_project["study"]["count"] = 3
    more = calculate(project=blank_project, solve=False)
    assert more["triangleLimit"] < preview["triangleLimit"]
    blank_project["study"]["order"] = 2
    quadratic = calculate(project=blank_project, solve=False)
    assert quadratic["triangleLimit"] < more["triangleLimit"]
    override = calculate(project=dict(blank_project, ramPercent=60), solve=False)
    assert override["triangleLimit"] > quadratic["triangleLimit"]
    for invalid in [0, 81, True, float("nan")]:
        with pytest.raises(ValueError):
            calculate(project=dict(blank_project, ramPercent=invalid), solve=False)
    monkeypatch.setattr("optifem_studio._resources.available_memory", lambda: (256, False))
    with pytest.raises(ValueError, match="Available RAM share"):
        calculate(project=blank_project, solve=True)


def test_adaptive_optics(blank_project):
    """Preserve the fundamental branch on a homogeneous rectangular guide."""
    blank_project["physics"].update(heat=False, electric="off")
    run = refine_study(project=dict(blank_project, adaptiveMesh=True), quantity="Mode 1 Re(neff)", levels=3)
    report = run["data"]["refinement"]
    assert report["passed"]
    for row in report["history"][1:]:
        assert row["change"] == max(row["changes"].values())
        assert row["changes"]["Mode 1 Re(neff)"] == pytest.approx(100 * row["indexChanges"]["Mode 1 Re(neff)"] / abs(row["value"]))
    assert report["history"][-1]["overlap"] > 0.9
    assert report["history"][-1]["value"] == pytest.approx(np.sqrt(1.5**2 - (1.55 / 4)**2), rel=0.001)
    assert calculate(project=run["model"], solve=False)["cells"] == run["data"]["cells"]


def test_adaptive_checks_other_mode(blank_project, monkeypatch):
    """A stable first mode must not mask movement of a second mode."""
    from optifem_studio import refinement

    blank_project["physics"].update(heat=False, electric="off")
    indices = iter([1.4, 1.41, 1.43])

    def solve(**options):
        result = calculate(**options)
        result["observables"].append(["Mode 2 Re(neff)", next(indices)])
        return result

    monkeypatch.setattr(refinement, "calculate", solve)
    run = refine_study(project=blank_project, quantity="Mode 1 Re(neff)", tolerance=0.5, levels=3)
    report = run["data"]["refinement"]
    assert not report["passed"]
    changes = report["history"][-1]["changes"]
    assert changes["Mode 1 Re(neff)"] < 0.5 < changes["Mode 2 Re(neff)"]


def test_network_extraction():
    """Recover two lossy poles from a complex network through the public route."""
    frequency = np.linspace(190e12, 200e12, 31)
    poles = np.array([193e12-1e11j, 197e12-2e11j])
    response = 1 + np.sum(-1e11j/(frequency[:, None]-poles), axis=1)
    data = dict(count=2, frequency=frequency.tolist(), matrices=np.stack((response.real, response.imag), axis=1)[:, None, None].tolist())
    result = TestClient(create_app()).post("/api/section/fit", json=data).json()
    assert np.allclose(result["quality"], -poles.real/(2*poles.imag))
    assert result["relativeError"] < 1e-10


def test_contact_route():
    """Verify CAD labels, refinement and the unit conversion at the Studio boundary."""
    pytest.importorskip("gmsh")
    pytest.importorskip("scipy")
    items = [dict(name=str(i),center=[i,0,0],size=[1,1,1],kind="box",op="layer") for i in range(2)]
    study = dict(physics="thermal",properties=[1,2],laws=[1e-6],axis=0,load=1,slide=0,refine=True)
    client = TestClient(create_app())
    cells = []
    for refine in (False, True):
        result = client.post("/api/section/assembly", json=dict(items=items,study=study | dict(refine=refine))).json()["solution"]
        assert result["reaction"] == pytest.approx(4e-7)
        cells.append(result["cells"])
    assert cells[1] > cells[0]


def test_adaptive_disk(blank_project):
    """Solve on a graded disk mesh and compare with a uniform electrostatic field."""
    blank_project.update(adaptiveMesh=True,physics=dict(optical=False,electric="static",heat=False))
    blank_project["study"]["res"]=32
    blank_project["items"]=[dict(kind="circle", w=.45, h=.45, x=.1, y=0, op="layer", mat=blank_project["bg"])]
    result=calculate(project=blank_project,solve=True)
    assert min(result["quality"])>.1
    assert set(result["labels"])=={0,1}
    np.testing.assert_allclose(result["fields"][1]["values"],1e6,rtol=1e-8)


def test_curved_splitting(blank_project):
    """Refine the index gap directly on a two-polarization elliptical guide."""
    blank_project.update(adaptiveMesh=True, w=6, h=5)
    blank_project["physics"].update(heat=False, electric="off")
    blank_project["study"].update(count=2, target=1.47)
    blank_project["bg"].update(n=1.44)
    blank_project["items"] = [dict(kind="ellipse", w=2.2, h=1.7, x=0, y=0, op="layer", mat=dict(blank_project["bg"], n=1.5))]
    run = refine_study(project=blank_project, quantity="Mode splitting", levels=3)
    result = run["data"]
    assert dict(result["metrics"])["Optical interfaces"] == "Quadratic"
    assert 0 < dict(result["observables"])["Mode splitting"] < 0.01
    history = result["refinement"]["history"]
    assert len(history) == 3
    for earlier, later in zip(history, history[1:]):
        assert later["indexChanges"]["Mode splitting"] == pytest.approx(abs(later["value"] - earlier["value"]))
        assert "Mode 1 Re(neff)" in later["indexChanges"]
    assert "Mode splitting · max change over last two refinements" in dict(result["metrics"])


def test_cubic_optical_study(blank_project):
    """Expose the cubic field option only on capable engines."""
    blank_project["physics"].update(heat=False, electric="off")
    blank_project["study"].update(order=3, res=8)
    result = calculate(project=blank_project, solve=True)
    assert 3 in result["opticalOrders"]
    assert dict(result["observables"])["Mode 1 Re(neff)"] == pytest.approx(np.sqrt(1.5**2 - (1.55 / 4)**2), rel=1e-6)


def test_worker_recycling_and_cancellation(monkeypatch):
    """Cross the 32-job lifetime, then disconnect a busy client and check reaping."""
    created = []
    spawn = asyncio.create_subprocess_exec

    async def record_process(*args, **kwargs):
        process = await spawn(*args, **kwargs)
        created.append(process)
        return process

    monkeypatch.setattr(asyncio, "create_subprocess_exec", record_process)
    model = dict(format=3, physics="heat", grid=[4, 4, 4], size=[4, 3, 2], items=[],
                 bg=dict(k=1, q=1e12), temperature=300, sink="z_min")
    with TestClient(create_app()) as client:
        for index in range(33):
            with client.websocket_connect("/api/run") as socket:
                socket.send_json({"action": "solve", "project": model})
                message = socket.receive_json()
                while "stage" in message:
                    message = socket.receive_json()
                assert "result" in message
                assert bool(message["result"].get("reusedThermalSystem")) == (index % 32 != 0)
                assert socket.receive()["type"] == "websocket.close"
        assert len(created) == 2 and created[0].returncode is not None
        with client.websocket_connect("/api/run") as socket:
            socket.send_json({"action": "solve", "project": dict(model, grid=[24, 24, 24], compute="cpu")})
            assert "stage" in socket.receive_json()
            socket.close()
            deadline = monotonic() + 10
            while created[-1].returncode is None and monotonic() < deadline:
                sleep(0.01)
            assert created[-1].returncode is not None
        with client.websocket_connect("/api/run") as socket:
            socket.send_json({"action": "solve", "project": model})
            message = socket.receive_json()
            while "stage" in message:
                message = socket.receive_json()
            assert "result" in message
            assert socket.receive()["type"] == "websocket.close"
    assert len(created) == 3
    assert all(process.returncode is not None for process in created)


def test_solver_failure_contract(monkeypatch, capsys):
    """HTTP and worker clients receive identical guidance on a missed tolerance."""
    from OptiFEM import ConvergenceError
    import json
    from optifem_studio import worker

    def fail(**settings):
        raise ConvergenceError("Residual 0.02 exceeds 1e-6")

    monkeypatch.setattr("optifem_studio.execution.calculate", fail)
    with TestClient(create_app()) as client:
        response = client.post("/api/section/solve", json={"format": 2})
    assert response.status_code == 400
    cache = {"key": "discard"}
    worker.execute(request={"action": "solve", "project": {"format": 2}}, cache=cache)
    assert not cache
    assert response.json() == json.loads(capsys.readouterr().out)
    assert response.json()["diagnostic"]["parameter"] == "resolution"


def test_step_thermal_refinement(tmp_path):
    """Two one-millimetre slabs in series have a known resistance and nodal field."""
    import json
    pytest.importorskip("gmsh")
    from OptiFEM import CAD

    source = tmp_path / "slabs.step"
    with CAD(unit=1e-3) as cad:
        cad.occ.addBox(0, 0, 0, 1, 1, 1)
        cad.occ.addBox(1, 0, 0, 1, 1, 1)
        cad.export_step(path=source)
    with TestClient(create_app()) as client:
        def solve(**overrides):
            thermal = dict(start=300, end=310, axis=0, k=[1, 2], levels=4, target=0.01) | overrides
            options = dict(spacing=400, curvature=24, tolerance=1, bonds=[[1, 2]], thermal=thermal)
            response = client.post("/api/cad/heat-step", content=source.read_bytes(),
                                   headers={"Content-Type": "model/step", "X-Step-Options": json.dumps(options)})
            return [json.loads(line) for line in response.text.splitlines()]

        for invalid in [dict(levels=42), dict(k=[1]), dict(k=[True, 1]), dict(end=300)]:
            assert solve(**invalid)[-1]["error"]
        events = solve()
        mesh = events[-1]["mesh"]
        result = mesh["thermal"]
        assert result["status"] == "Resistance target met"
        assert len(result["history"]) == 3
        assert [row["level"] for row in events[:-1]] == result["history"]
        assert result["resistance"] == pytest.approx(1500)
        assert result["heat"] == pytest.approx(10/1500)
        assert result["imbalance"] < 1e-8
        x = np.asarray(mesh["points"])[:, 0]
        np.testing.assert_allclose(result["values"], np.interp(x, [0, 0.001, 0.002], [300, 300+20/3, 310]))


def test_step_heat_refinement_stops(monkeypatch, tmp_path):
    """Repeated mesh sizes and a rejected refinement cannot certify convergence."""
    from optifem_studio import assembly
    source = tmp_path / "study.step"
    options = dict(spacing=300, curvature=24, tolerance=1, bonds=[],
                   thermal=dict(start=300, end=310, axis=0, k=[1], levels=4, target=1))
    seen = []

    def inspect(**kwargs):
        seen.append(kwargs["settings"]["spacing"])
        if len(seen) == 4:
            raise ValueError(f"{source} exceeds cell limit.")
        return dict(solids=[1], mesh=dict(cells=[1], points=[0], minimum=1,
                    parts=[dict(error=0, areaError=0)], thermal=dict(heat=10, resistance=1, imbalance=0)))

    monkeypatch.setattr(assembly, "inspect_step", inspect)
    result = assembly._study_step(source, options)["mesh"]["thermal"]
    assert seen == pytest.approx([300/1.35**i for i in range(4)])
    assert len(result["history"]) == 3
    assert result["status"] == "Stopped before level 4. STEP file exceeds cell limit."


def test_step_fit_and_bounds(tmp_path):
    """A cone requires a real profile retry before any thermal result is valid."""
    import json
    pytest.importorskip("gmsh")
    from OptiFEM import CAD

    source = tmp_path / "cone.step"
    with CAD(unit=1e-3) as cad:
        cad.occ.addCone(0, 0, 0, 0, 0, 1, 1, 0.75)
        cad.export_step(path=source)
    original = source.read_bytes()
    options = dict(spacing=800, curvature=8, tolerance=2, bonds=[])
    controls = dict(profile=0, rim=12, trim=0, passes=3, verification="strict", witness=1)
    with TestClient(create_app()) as client:
        def submit(action, settings):
            return client.post("/api/cad/" + action + "-step", content=original,
                               headers={"Content-Type": "model/step", "X-Step-Options": json.dumps(settings)})

        heat = dict(start=300, end=310, axis=2, k=[10], levels=1, target=1)
        reply = submit("heat", dict(options, fit=controls, thermal=heat))
        row, event = [json.loads(line) for line in reply.text.splitlines()]
        mesh = event["mesh"]
        assert mesh["intersections"] and 0 < mesh["parts"][0]["bound"] <= mesh["limit"] == pytest.approx(200000)
        assert row["level"]["passes"] == 2 and row["level"]["bound"] == mesh["parts"][0]["bound"]
        assert mesh["attempts"][0]["geometry"] > 2 >= mesh["attempts"][1]["geometry"]
        assert row["level"]["spacing"] == pytest.approx(192)
        assert len(mesh["thermal"]["values"]) == len(mesh["points"])
        manual = dict(controls, profile=2, trim=1, passes=1, verification="intersections")
        mesh = submit("mesh", dict(options, fit=manual)).json()["mesh"]
        assert mesh["intersections"] and mesh["parts"][0]["bound"] is None
        assert len(mesh["attempts"]) == 1
        assert mesh["attempts"][0]["geometry"] <= 2
    assert source.read_bytes() == original


def test_step_fit_validation():
    """Reject malformed advanced settings without silently reducing verification."""
    from optifem_studio.step_meshing import _fit_controls

    controls = dict(profile=0, rim=12, trim=0, passes=3, verification="strict", witness=1)
    for override in [dict(gap=True), dict(optimize=6), dict(profile=13), dict(trim=True), dict(rim=-1), dict(passes=4), dict(witness=0),
                     dict(verification="typo"), dict(witness=250), dict(unrecognized=1)]:
        with pytest.raises(ValueError):
            _fit_controls(controls | override, 1e-6)
    args, passes = _fit_controls(controls | dict(gap=3, optimize=2), 1e-6)
    assert args["local_gaps"] and args["gap_intervals"] == 3 and args["optimize_passes"] == 2 and passes == 3
    assert _fit_controls(None, 1e-6) == ({}, 1)


def test_run_record(blank_project):
    blank_project["physics"]["optical"] = False
    with TestClient(create_app()) as client:
        for operation in ("mesh","solve"):
            request = dict(model=blank_project, study={"operation":operation})
            response = client.post("/api/section/study", json=request)
            assert response.status_code == 200, response.text[:300]
            record = response.json()
            assert record["schema"]=="studio-run/1" and record["kind"]=="section"
            assert record["inputs"]==blank_project
            if operation=="solve":
                assert record["observables"]["Joule power (W/m)"]==pytest.approx(8)
        for study in ({"operation":"inverse"},{"operation":"unknown"},{"operation":"solve","invalid":True}):
            assert client.post("/api/section/study", json=dict(model=blank_project,study=study)).status_code==400


def test_step_gap_sizing(tmp_path):
    """Refine facing solids and reject excessive refinement before generation."""
    pytest.importorskip("gmsh")
    from OptiFEM import CAD
    from optifem_studio.assembly import inspect_step

    if not hasattr(CAD, "clearances"):
        pytest.skip("Requires local gap sizing")
    fit = dict(profile=0, rim=0, trim=0, passes=1, verification="sampled", witness=0, gap=2, optimize=1)
    options = dict(spacing=400, curvature=12, tolerance=1, bonds=[], fit=fit)
    for gap in (0.25, 0.01):
        source = tmp_path / f"gap-{gap}.step"
        with CAD(unit=1e-3) as cad:
            for x in (0, 1 + gap):
                cad.occ.addBox(x, 0, 0, 1, 1, 1)
            cad.export_step(path=source)
        if gap == 0.25:
            mesh = inspect_step(source=source, settings=options)["mesh"]
            assert set(mesh["labels"]) == {1, 2} and not mesh["contacts"]
            assert mesh["minimum"] > 0
        else:
            with pytest.raises(ValueError, match="Gap target"):
                inspect_step(source=source, settings=options)


def test_step_physics(tmp_path):
    """Match real CAD apertures after remeshing and extract a fluid subdomain."""
    pytest.importorskip("gmsh")
    from OptiFEM import CAD
    from optifem_studio.assembly import inspect_step

    source = tmp_path / "guide.step"
    with CAD(unit=1e-3) as cad:
        cad.occ.addBox(0, 0, 0, .75, .4, .65)
        cad.export_step(path=source)
    options = dict(spacing=140, curvature=24, tolerance=1, bonds=[])
    mesh = inspect_step(source=source, settings=options)["mesh"]
    faces = [f for f in mesh["patches"] if abs(f["area"]-300000)<1]
    assert len(faces) == 2
    ports = dict(kind="ports", faces=faces, wavelength=1000, index=1, mode=1)
    result = inspect_step(source=source, settings=dict(options, analysis=ports))["mesh"]["solution"]
    assert result["network"]["passed"]
    assert sum(dict(result["metrics"]).values()) == pytest.approx(1, abs=1e-7)
    assert len(result["values"]) == len(mesh["points"])
    for kind in ("static", "modes", "harmonic"):
        solid = dict(kind=kind, part=1, inlet="x_min", outlet="x_max", young=200, poisson=0,
                     mode=1, traction=1, density=7800, frequency=1000, loss=.01)
        state = inspect_step(source=source, settings=dict(options, analysis=solid))["mesh"]["solution"]
        assert len(state["values"]) == len(mesh["points"])
        assert max(state["values"]) > 0
        if kind == "static":
            assert max(state["values"]) == pytest.approx(3.75)
    flow = dict(kind="flow", part=1, inlet="x_min", outlet="x_max", speed=.001, density=1000, viscosity=.001)
    result = inspect_step(source=source, settings=dict(options, analysis=flow))["mesh"]["solution"]
    assert dict(result["metrics"])["Flux imbalance (%)"] < 1e-4


def test_expanded_planar_limits(blank_project, monkeypatch):
    """Check real solver output and preview a scalar mesh beyond the old cap."""
    monkeypatch.setattr("optifem_studio._resources.available_memory", lambda: (128*1024,False))
    blank_project["physics"].update(heat=False,electric="off")
    blank_project["study"].update(count=7,order=1,res=16,target=0)
    assert len(calculate(project=blank_project,solve=True)["phasors"]) == 7
    blank_project["physics"].update(optical=False,electric="static")
    blank_project["study"]["res"] = 430
    preview = calculate(project=blank_project,solve=False)
    assert len(preview["cells"]) == 430**2 > 180000
    monkeypatch.setenv("OPTIFEM_MAX_MEMORY_MIB","100")
    with pytest.raises(ValueError):
        calculate(project=blank_project,solve=False)


def test_browser_response_budget(blank_project, monkeypatch):
    """Reject an oversized result without constraining a subsequent small preview."""
    monkeypatch.setenv("OPTIFEM_BROWSER_MIB", "1")
    blank_project["physics"].update(optical=False)
    with TestClient(create_app()) as client:
        for resolution in [200, 8]:
            blank_project["study"]["res"] = resolution
            with client.websocket_connect("/api/run") as socket:
                socket.send_json({"action":"mesh", "project":blank_project})
                message = socket.receive_json()
                while "stage" in message:
                    message = socket.receive_json()
                assert socket.receive()["type"] == "websocket.close"
                if resolution == 200:
                    assert "OPTIFEM_BROWSER_MIB" in message["error"]
                else:
                    assert message["result"]["resolution"] == 8


@pytest.mark.parametrize("offset,key,expected", [(1,"contacts",1e6), (0.9,"overlaps",1e8), (1.01,"gaps",10)])
def test_step_preflight(tmp_path, offset, key, expected):
    pytest.importorskip("gmsh")
    from OptiFEM import CAD
    from optifem_studio.assembly import inspect_step

    source = tmp_path / "pair.step"
    with CAD(unit=1e-3) as cad:
        for x in (0, offset):
            cad.occ.addBox(x, 0, 0, 1, 1, 1)
        cad.export_step(path=source)
    original = source.read_bytes()
    if key == "overlaps":
        with pytest.raises(ValueError, match="overlap"):
            inspect_step(source=source)
        assert source.read_bytes() == original
        return
    report = inspect_step(source=source)["preflight"]
    assert report[key][0] == pytest.approx([1, 2, expected])
    assert report["minSpacing"] > 0
    assert source.read_bytes() == original


@pytest.mark.parametrize("kind", ["harmonic", "pulse"])
def test_optical_propagation(kind):
    data = dict(kind=kind, power=4, length=1, tolerance=1e-8, coupling=.5, mismatch=0,
                beta2=0, beta3=0, beta4=0, gamma=1000, width=1)
    with TestClient(create_app()) as client:
        route = "/api/section/propagation"
        response = client.post(route, json=data)
        assert response.status_code == 200
        result = response.json()
        assert result["drift"] < 1e-7
        samples = np.asarray(result["samples"])
        if kind == "harmonic":
            assert samples[-1, 2] == pytest.approx(4*np.tanh(1)**2)
        else:
            np.testing.assert_allclose(samples[:,1],samples[:,2],atol=1e-10)
            assert result["edge"] < 1e-10
            assert np.argmax(np.asarray(result["spectrum"])[:,1]) == 256
        assert client.post(route, json=dict(data,length=1e5)).status_code == 400
