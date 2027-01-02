"""Independent references for the Studio volume models and 3D Maxwell edge solver."""

import gzip
import json
import numpy as np
from optifem_studio.batch import read_project, solve_archive
import pytest
import OptiFEM as fem
from optifem_studio.builder import calculate
from optifem_studio.refinement import refine_study


@pytest.fixture
def volume():
    """Return a homogeneous 3D conductor with two opposite electrodes."""
    return dict(
        format=3,
        physics="joule",
        size=[4, 3, 2],
        grid=[8, 6, 4],
        items=[],
        bg=dict(sigma=2, k=1, eps=1, n=1, loss=0, q=0),
        voltage=2,
        electrodes="x",
        sink="z_min",
        temperature=300,
    )


@pytest.mark.parametrize("backend", fem.available_backends())
def test_joule_compute(volume, backend):
    """Match both electrical and thermal stages to direct LU."""
    direct = calculate(project=volume, solve=True)
    data = calculate(project=dict(volume, compute=backend, workers=2), solve=True)
    assert data["compute"].startswith(backend.upper())
    assert dict(data["metrics"]) == pytest.approx(dict(direct["metrics"]), rel=1e-8)


def test_invalid_backend(volume):
    """Reject an invalid compute backend rather than silently selecting CPU."""
    with pytest.raises(ValueError):
        calculate(project=dict(volume, compute="unknown"), solve=True)


def test_refine_poor_tetrahedra(volume):
    """Preserve domain volume and Ohmic power after a targeted split."""
    volume["size"][2] = 0.048
    original = calculate(project=volume, solve=False)
    marked = np.flatnonzero(np.asarray(original["ratios"]) < 0.1)
    assert 0 < len(marked) == original["quality"]["histogram"][0] <= 1500
    volume["bisections"] = [dict(mesh=original["meshId"], cells=marked.tolist())]
    refined = calculate(project=volume, solve=True)
    assert len(refined["cells"]) > len(original["cells"])
    assert sum(refined["volumes"]) == pytest.approx(4 * 3 * 0.048)
    assert dict(refined["metrics"])["Joule power (W)"] == pytest.approx(12e-6 * 0.048 / 2, rel=1e-7)


def test_joule_volume(volume):
    """Check uniform Ohmic power and one-dimensional temperature rise."""
    data = calculate(project=volume, solve=True)
    metrics = dict(data["metrics"])
    assert metrics["Joule power (W)"] == pytest.approx(12e-6)
    assert metrics["Terminal current (A)"] == pytest.approx(6e-6)
    assert metrics["Resistance (Ω)"] == pytest.approx(4 / 12e-6)
    assert metrics["Peak above sink (K)"] == pytest.approx(metrics["Peak temperature (K)"] - 300)
    # The exact temperature profile is quadratic. Test P1 peak convergence.
    errors = [abs(metrics["Peak temperature (K)"] - 301)]
    for n in (2, 3):
        refined = dict(volume, grid=[8 * n, 6 * n, 4 * n])
        peak = dict(calculate(project=refined, solve=True)["metrics"])["Peak temperature (K)"]
        errors.append(abs(peak - 301))
    assert errors[2] < errors[1] < errors[0]
    assert errors[2] < 0.006
    assert len(data["cells"]) == 6 * 8 * 6 * 4
    assert len(data["points"]) == 9 * 7 * 5
    volume["physics"] = "static"
    capacitor = calculate(project=volume, solve=True)
    expected_energy = 0.5 * 8.8541878128e-12 * (5e5)**2 * 24e-18
    assert dict(capacitor["metrics"])["Stored energy (J)"] == pytest.approx(expected_energy, rel=1e-7, abs=0)
    assert dict(capacitor["metrics"])["Capacitance (pF)"] == pytest.approx(8.8541878128 * 6e-12 / 4e-6, rel=1e-7)
    fields = capacitor["fields"]
    np.testing.assert_allclose(fields[1]["values"], 5e5, rtol=1e-10)


def test_construction(volume, monkeypatch):
    """Check extrusion, subtraction, material ordering and the interactive budget."""
    solid = dict(
        kind="extrusion",
        center=[0, 0, 0],
        size=[3, 2, 2],
        points=[[-0.5, -0.5], [0.5, -0.5], [0, 0.5]],
        op="layer",
        mat=volume["bg"],
    )
    volume["items"] = [solid]
    initial = calculate(project=volume, solve=False)
    assert "primitiveBits" not in initial
    original = np.dot(initial["volumes"], initial["labels"])
    volume["items"].append(dict(solid, kind="cylinder", size=[1, 1, 2], op="subtract"))
    perforated = calculate(project=volume, solve=False)
    masks = np.asarray(perforated["primitiveBits"])
    assert np.any(masks == 3)
    np.testing.assert_array_equal(perforated["labels"], masks == 1)
    assert 0 < np.dot(perforated["volumes"], perforated["labels"]) < original
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (1024, False))
    volume["grid"] = [48, 48, 48]
    with pytest.raises(ValueError, match="Reduce"):
        calculate(project=volume, solve=True)


@pytest.mark.parametrize("method", ["direct","fgmres","matrix_free","auxiliary"])
def test_wave_volume(volume,method):
    """Exclude computational absorber cells from the physical display grid."""
    volume.update(physics="wave", size=[0.3, 0.25, 1], wavelength=1, pml=8, grid=[4, 4, 16],linearSolver=method)
    result = calculate(project=volume, solve=True)
    assert len(result["points"]) == 5 * 5 * 17
    assert max(map(max, result["cells"])) < len(result["points"])
    assert abs(complex(*result["ports"]["S11"])) < 0.01


def test_large_guide_budget(volume, monkeypatch):
    """Large iterative guides retain the preview and memory safety checks."""
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8000, False))
    volume.update(physics="wave", size=[0.3, 0.25, 1], wavelength=1, pml=0, grid=[10, 10, 28], linearSolver="matrix_free")
    assert len(calculate(project=volume, solve=False)["cells"]) == 16800
    direct = calculate(project=volume | {"linearSolver":"direct"}, solve=False)
    assert direct["tetrahedronLimit"] >= len(direct["cells"]) == 16800
    with pytest.raises(ValueError, match="Automatic"):
        calculate(project=volume | {"linearSolver":"direct", "ramPercent":20}, solve=False)
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (512, False))
    with pytest.raises(ValueError,match="memory allowance"):
        calculate(project=volume, solve=False)


def test_fitted_box(volume):
    """Check all six off-grid faces, exact material volume and conforming refinement."""
    center = np.array([0.13, -0.17, 0.07])
    width = 1.1
    solid = dict(kind="box", center=center.tolist(), size=[width] * 3, op="layer", mat=volume["bg"])
    volume["items"] = [solid]
    count = 0
    for target in (0, 0.21):
        solid["meshSize"] = target
        result = calculate(project=volume, solve=True)
        assert len(result["cells"]) > count
        count = len(result["cells"])
        points = np.asarray(result["points"])
        cells = np.asarray(result["cells"])
        tetrahedra = points[cells]
        inside = np.asarray(result["labels"]) == 1
        assert np.all(np.abs(tetrahedra[inside] - center) <= width / 2 + 1e-12)
        outside = tetrahedra[~inside] - center
        assert np.all(((outside.min(axis=1) >= width / 2 - 1e-12) | (outside.max(axis=1) <= -width / 2 + 1e-12)).any(axis=1))
        assert np.dot(result["labels"], result["volumes"]) == pytest.approx(width**3, abs=1e-11)
        assert sum(result["volumes"]) == pytest.approx(24)
        assert dict(result["metrics"])["Joule power (W)"] == pytest.approx(12e-6)
        quality = result["quality"]
        assert sum(quality["histogram"]) == count == quality["total"]
        assert 0 < quality["minimum"] <= quality["median"] <= 1
        assert quality["aspect"] >= 1
        # Every face with a single owner must lie on the exterior.
        faces = np.concatenate([np.delete(cells, i, axis=1) for i in range(4)])
        unique, counts = np.unique(np.sort(faces, axis=1), axis=0, return_counts=True)
        assert counts.max() == 2
        boundary = points[unique[counts == 1]]
        assert np.all(((np.ptp(boundary, axis=1) < 1e-12) & np.isclose(abs(boundary[:, 0]), np.array(volume["size"]) / 2)).any(axis=1))


def test_boolean_materials(volume):
    """Subtraction reveals the layer underneath a group of off-grid boxes."""
    base = dict(kind="box", center=[0, 0, 0], size=[1.7] * 3, op="layer", mat=volume["bg"])
    volume["items"] = [base, dict(base, size=[1.3] * 3), dict(base, size=[0.6] * 3, op="subtract")]
    result = calculate(project=volume, solve=False)
    measures = np.bincount(result["labels"], weights=result["volumes"])
    np.testing.assert_allclose(measures, [24 - 1.7**3, 1.7**3 - 1.3**3 + 0.6**3, 1.3**3 - 0.6**3])


def test_sphere_refinement(volume, monkeypatch):
    """Measure geometric convergence against the analytical sphere volume."""
    sphere = dict(kind="sphere", center=[0, 0, 0], size=[1.6] * 3, op="layer", mat=volume["bg"])
    volume["items"] = [sphere]
    errors = []
    for target in (0.4, 0.2):
        sphere["meshSize"] = target
        result = calculate(project=volume, solve=False)
        errors.append(abs(np.dot(result["labels"], result["volumes"]) / (4 * np.pi * 0.8**3 / 3) - 1))
    assert errors[1] < errors[0]
    assert errors[1] < 0.05
    sphere["meshSize"] = 1e-6
    # 40% of 1280 MiB, minus 128 MiB reserved, allows 49,152 cells at 8 KiB each.
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (1280, False))
    with pytest.raises(ValueError, match="49,152 tetrahedra"):
        calculate(project=volume, solve=False)


def test_fitted_pml(volume):
    """Keep the PML plane fixed when slab interfaces lie between grid lines."""
    slab = dict(kind="box", center=[0, 0, 0.017], size=[0.3, 0.25, 0.23], op="layer", mat=volume["bg"])
    volume.update(physics="wave", size=[0.3, 0.25, 1], wavelength=1, pml=8, grid=[4, 4, 16], items=[slab])
    result = calculate(project=volume, solve=True)
    assert np.dot(result["labels"], result["volumes"]) == pytest.approx(0.3 * 0.25 * 0.23)
    assert np.max(np.array(result["points"])[:, 2]) == pytest.approx(0.5)
    assert result["quality"]["total"] > len(result["cells"])
    assert abs(complex(*result["ports"]["S11"])) < 0.01


def test_selected_contact(volume):
    """Ground a buried plane. Check the exact piecewise-linear voltage in volts."""
    volume.update(physics="static", items=[dict(kind="box", center=[1, 0, 0], size=[2, 3, 2], op="layer", mat=volume["bg"])])
    mesh = calculate(project=volume, solve=False)
    points = np.array(mesh["points"])
    cells = np.array(mesh["cells"])
    faces = np.concatenate([np.delete(cells, i, axis=1) for i in range(4)])
    interior = faces[np.all(np.isclose(points[faces, 0], 0), axis=1)]
    volume["contacts"] = {"ground": {"meshId": mesh["meshId"], "faces": np.unique(np.sort(interior, axis=1), axis=0).tolist()}}
    result = calculate(project=volume, solve=True)
    np.testing.assert_allclose(result["fields"][0]["values"], np.maximum(-points[:, 0], 0), atol=1e-10)
    with pytest.raises(ValueError, match="Mesh changed"):
        calculate(project=dict(volume, grid=[10, 6, 4]), solve=True)
    volume["contacts"]["ground"]["faces"] = [[0, 0, 0]]
    with pytest.raises(ValueError, match="interface triangles"):
        calculate(project=volume, solve=True)


def test_rotated_box(volume):
    """Compare fitted volume in µm³ for a box rotated about its local z axis."""
    volume["items"] = [dict(kind="box", angle=30, center=[0, 0, 0], size=[1.6, 1, 1.1], meshSize=0.13, op="layer", mat=volume["bg"])]
    result = calculate(project=volume, solve=False)
    assert np.dot(result["labels"], result["volumes"]) == pytest.approx(1.76, rel=0.08)


def test_bridge_refinement(volume):
    """Check that the Studio presets resolve the conductor near its bore progressively."""
    bridge = dict(kind="box", center=[0, 0, 0], size=[4, 1.5, 0.4], op="layer", mat=dict(volume["bg"], sigma=50))
    bore = dict(bridge, kind="cylinder", size=[0.95, 0.95, 1], op="subtract")
    volume.update(items=[bridge, bore], bg=dict(volume["bg"], sigma=0.01))
    previous_count = previous_local = 0
    previous_size = np.inf
    for grid in ([8, 6, 6], [16, 12, 10], [24, 18, 14]):
        result = calculate(project=dict(volume, grid=grid), solve=False)
        centers = np.asarray(result["points"])[result["cells"]].mean(axis=1)
        near_bore = (np.asarray(result["labels"]) == 1) & (np.linalg.norm(centers[:, :2], axis=1) < 0.65)
        size = np.median(np.cbrt(np.asarray(result["volumes"])[near_bore]))
        assert len(result["cells"]) > previous_count
        assert near_bore.sum() > previous_local
        assert size < previous_size
        previous_count, previous_local, previous_size = len(result["cells"]), near_bore.sum(), size


def test_parallel_conductor_samples(volume):
    """Preserve the current jump in A/m² for parallel conductors under uniform bias."""
    volume.update(physics="current", items=[dict(kind="box", center=[0, 0.9, 0], size=[4, 1.2, 2], op="layer", mat=dict(volume["bg"], sigma=5))])
    data = calculate(project=volume, solve=True)
    current = next(field for field in data["fields"] if field["name"] == "Current density")
    expected = np.where(np.asarray(data["labels"]) == 1, 5, 2) * 2 / 4e-6
    np.testing.assert_allclose(current["cellValues"], expected, rtol=1e-10)
    interface = np.isclose(np.asarray(data["points"])[:, 1], 0.3)
    blended = np.asarray(current["values"])[interface]
    assert blended.size and np.all((blended > 1e6) & (blended < 2.5e6))


def test_feedback_and_heat_balance(volume):
    """Resistive feedback lowers fixed-voltage power and preserves heat balance."""
    initial = calculate(project=volume, solve=True)
    result = calculate(project=dict(volume, feedback=0.004), solve=True)
    fixed = calculate(project=dict(volume, feedback=0.004, bg=dict(volume["bg"], alpha=0)), solve=True)
    assert dict(fixed["metrics"])["Joule power (W)"] == pytest.approx(dict(initial["metrics"])["Joule power (W)"])
    assert result["heatImbalance"] < 1e-6
    assert len(result["temperatureDefects"]) == dict(result["metrics"])["Feedback iterations"]
    assert result["temperatureDefects"][-1] == dict(result["metrics"])["Temperature defect (K)"] <= 1e-4
    assert dict(result["metrics"])["Joule power (W)"] < dict(initial["metrics"])["Joule power (W)"]


def test_named_plane_on_remesh(volume):
    """Keep the sink on the upper surface of the same embedded box."""
    body = dict(name="Plate", op="layer", kind="box", center=[0, 0, 0], size=[2, 1, 1], mat=dict(volume["bg"], q=1e14))
    volume.update(physics="heat", items=[body], contacts={"sink": {"body": "Plate", "plane": "z_max"}})
    for grid in ([8, 6, 4], [12, 9, 8]):
        result = calculate(project=dict(volume, grid=grid), solve=True)
        nodes = np.unique(result["selections"]["sink"])
        assert len(nodes) > 3
        np.testing.assert_allclose(np.asarray(result["points"])[nodes, 2], 0.5)
        np.testing.assert_allclose(np.asarray(result["fields"][0]["values"])[nodes], 300)
        assert max(result["fields"][0]["values"]) > 300
    body["name"] = "Different"
    with pytest.raises(ValueError, match="unique named"):
        calculate(project=volume, solve=True)


@pytest.mark.parametrize("kind", ["sphere", "cylinder", "box"])
def test_entire_surface_on_remesh(volume, kind):
    """Fix all and only exterior facets of the embedded region at both resolutions."""
    body = dict(name="Core", op="layer", kind=kind, center=[0, 0, 0], size=[1, 1, 1], mat=dict(volume["bg"], q=1e14))
    volume.update(physics="heat", items=[body], contacts={"sink": {"body": "Core", "surface": True}})
    for grid in ([8, 6, 4], [12, 9, 8]):
        result = calculate(project=dict(volume, grid=grid), solve=True)
        cells = np.asarray(result["cells"])[np.asarray(result["labels"]) == 1]
        boundary = set()
        for cell in cells:
            for index in range(4):
                boundary.symmetric_difference_update([tuple(sorted(np.delete(cell, index)))])
        assert boundary == {tuple(face) for face in result["selections"]["sink"]}
        nodes = np.unique(result["selections"]["sink"])
        assert len(nodes) > 3
        np.testing.assert_allclose(np.asarray(result["fields"][0]["values"])[nodes], 300)


def test_cylinder_cap_and_invalid_face(volume):
    """Select a cylinder cap without including its curved wall."""
    body = dict(name="Core", op="layer", kind="cylinder", center=[0, 0, 0], size=[1, 1, 1], mat=volume["bg"])
    target = {"body": "Core", "plane": "z_max"}
    volume.update(physics="heat", items=[body], contacts={"sink": target})
    result = calculate(project=volume, solve=False)
    nodes = np.unique(result["selections"]["sink"])
    np.testing.assert_allclose(np.asarray(result["points"])[nodes, 2], 0.5)
    target["plane"] = "x_max"
    with pytest.raises(ValueError, match="cylinder cap"):
        calculate(project=volume, solve=False)
    body["kind"] = "sphere"
    with pytest.raises(ValueError, match="flat face|cylinder cap"):
        calculate(project=volume, solve=False)


def test_refine_temperature(volume):
    """The quadratic temperature rise tends to 1 K and independent balances close."""
    readings = []
    verified = refine_study(project=volume, quantity="Peak above sink (K)", on_level=readings.append)
    data = verified["data"]
    history = data["refinement"]["history"]
    assert readings == [{key: row[key] for key in ("step", "value", "elements", "change")} for row in history]
    errors = [abs(row["value"] - 1) for row in history]
    assert errors[-1] < errors[0] and errors[-1] < 0.02
    assert data["refinement"]["reason"] == "Target met"
    assert len(history) >= 3 and all(row["change"] <= 1 for row in history[-2:])
    assert data["currentImbalance"] < 1e-7 and data["heatImbalance"] < 1e-7
    assert max(data["boundaryError"].values()) < 1e-8
    assert max(data["scaledResidual"].values()) < 1e-6
    assert volume["grid"] == [8, 6, 4]
    assert calculate(project=verified["model"], solve=False)["meshId"] == data["meshId"]


def test_refine_regions(volume):
    """Refine the source and verify globally before accepting a stable value."""
    volume.update(physics="heat", items=[
        dict(name="Core", kind="box", size=[3, 2, 1.5], center=[0, 0, 0], op="layer", mat=dict(volume["bg"], q=1e15))
    ])
    study = refine_study(project=volume, quantity="Peak above sink (K)")["data"]["refinement"]
    assert [row["step"] for row in study["history"][:3]] == ["Baseline", "Local · Core", "Global"]
    assert "meshSize" not in volume["items"][0]
    volume["contacts"] = {"sink": {"meshId": "old"}}
    with pytest.raises(ValueError, match="named surfaces"):
        refine_study(project=volume, quantity="Peak above sink (K)")


def test_zero_power_refinement(volume):
    """Identical zeros have no defined relative change."""
    volume.update(voltage=0)
    study = refine_study(project=volume, quantity="Joule power (W)", levels=3)["data"]["refinement"]
    assert study["reason"] == "Level limit reached"
    assert all(row["change"] is None for row in study["history"])


def test_transient_heat_reference(volume):
    """Match the 1D insulated-tip slab solution at 2 µs and check step refinement."""
    volume.update(physics="heat", grid=[8, 6, 6], transient=dict(initial=300, duration=2000, steps=4))
    volume["bg"].update(q=5e11, capacity=2e6)
    # Exact thickness-averaged rise for a step source, fixed bottom and insulated top.
    roots = (np.arange(100) + 0.5) * np.pi
    reference = 2/3 - 4 * np.sum(np.exp(-0.25 * roots**2) / roots**4)
    errors = []
    for steps in (4, 8, 16):
        volume["transient"]["steps"] = steps
        result = calculate(project=volume, solve=True)
        history = np.array(result["timeline"]["samples"][0])
        assert history.shape == (steps + 1, len(result["points"]))
        np.testing.assert_allclose(history[0], 300)
        np.testing.assert_allclose(history[:, np.array(result["points"])[:, 2] == -1], 300)
        assert np.allclose(history[-1], result["fields"][0]["values"])
        mean = np.average(history[-1][result["cells"]].mean(axis=1), weights=result["volumes"])
        errors.append(abs(mean - 300 - reference))
    assert errors[0] > errors[1] > errors[2] and errors[-1] < 0.01
    volume["bg"]["thermalSlope"] = 0.02
    hotter_conductor = calculate(project=volume, solve=True)
    assert max(hotter_conductor["fields"][0]["values"]) < history[-1].max()
    volume["bg"]["thermalSlope"] = -0.5
    with pytest.raises(ValueError, match="nonpositive"):
        calculate(project=volume, solve=True)


def test_transient_joule(volume):
    """Validate electrical power, feedback direction and independence from the heat-only path."""
    volume["transient"] = dict(initial=300, duration=2000, steps=8)
    base = calculate(project=volume, solve=True)
    assert dict(base["metrics"])["Joule power (W)"] == pytest.approx(12e-6)
    volume["feedback"] = 0.01
    coupled = calculate(project=volume, solve=True)
    assert 0 < dict(coupled["metrics"])["Joule power (W)"] < 12e-6
    assert 300 < max(coupled["fields"][0]["values"]) < max(base["fields"][0]["values"])
    volume["bg"]["alpha"] = 0
    override = calculate(project=volume, solve=True)
    np.testing.assert_allclose(override["timeline"]["samples"], base["timeline"]["samples"])
    volume["transient"]["steps"] = 0
    with pytest.raises(ValueError, match="time steps"):
        calculate(project=volume, solve=True)


def test_adaptive_indicator(volume):
    """Reject spurious hotspots for uniform current and resolve two symmetric sources."""
    data = refine_study(project=volume, quantity="Joule power (W)", levels=3)["data"]
    field = data["fields"][-1]
    assert field["name"] == "Flux jump indicator"
    assert np.max(field["cellValues"]) == 0
    volume.update(physics="heat", items=[
        dict(name=name, kind="box", size=[1.5, 2, 1.5], center=[x, 0, 0], op="layer", mat=dict(volume["bg"], q=1e15))
        for name, x in (("Left", -1), ("Right", 1))
    ])
    data = refine_study(project=volume, quantity="Peak above sink (K)", levels=3)["data"]
    step = data["refinement"]["history"][1]["step"]
    assert "Left" in step and "Right" in step
    field = data["fields"][-1]
    assert len(field["values"]) == len(data["points"])
    assert len(field["cellValues"]) == len(data["cells"])
    assert min(field["cellValues"]) >= 0 and max(field["cellValues"]) == 100


def test_adaptive_budget_retry(volume, monkeypatch):
    """Fit an intermediate mesh under a synthetic cap using real electrical solves."""
    def limited_solve(*, project, solve, progress):
        """Impose a small test budget before tetrahedralization."""
        if project["grid"][0] > 9:
            raise ValueError("Exceeded the test mesh budget.")
        return calculate(project=project, solve=solve, progress=progress)

    monkeypatch.setattr("optifem_studio.refinement.calculate", limited_solve)
    out = refine_study(project=volume, quantity="Joule power (W)")
    assert out["model"]["grid"] == [9, 7, 4]
    assert out["data"]["refinement"]["reason"] == "Mesh limit reached"
    assert out["data"]["refinement"]["stopDetail"] == "Exceeded the test mesh budget."
    rows = out["data"]["refinement"]["history"]
    assert len(rows) == 2 and rows[1]["elements"] > rows[0]["elements"]
    assert rows[-1]["value"] == pytest.approx(12e-6, rel=1e-7)


@pytest.mark.parametrize("backend", ["cpu", "direct"])
def test_worker_thermal_reuse(volume, backend):
    """Reuse a fixed thermal operator across loads and invalidate changed physics."""
    cache = {}
    volume.update(compute=backend, physics="joule")
    for voltage in (2, 1, 2):
        volume["voltage"] = voltage
        warm = calculate(project=volume, solve=True, cache=cache)
        cold = calculate(project=volume, solve=True)
        assert dict(warm["metrics"])["Peak above sink (K)"] == pytest.approx(dict(cold["metrics"])["Peak above sink (K)"], abs=1e-8)
    assert warm["reusedThermalSystem"]
    volume["bg"]["k"] = 2
    assert "reusedThermalSystem" not in calculate(project=volume, solve=True, cache=cache)
    volume["sink"] = "x_max"
    assert "reusedThermalSystem" not in calculate(project=volume, solve=True, cache=cache)
    volume["grid"][0] += 1
    assert "reusedThermalSystem" not in calculate(project=volume, solve=True, cache=cache)


def test_large_steady_budget(volume, monkeypatch):
    """Use a larger iterative mesh and reject solves without sufficient headroom."""
    volume.update(grid=[32, 25, 22], compute="cpu", physics="heat")
    data = calculate(project=volume, solve=False)
    assert len(data["cells"]) == 105600 and data["planningMiB"] > 400
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (1024, False))
    with pytest.raises(ValueError, match="available RAM"):
        calculate(project=volume, solve=True)
    preview = calculate(project=dict(volume,ramPercent=70),solve=False)
    assert preview["tetrahedronLimit"] == (1024*70//100-128)*256
    with pytest.raises(ValueError, match="memory allowance|scalar budget"):
        calculate(project=dict(volume, compute="direct"), solve=False)


def test_elastic_heating(volume):
    """Check zero-load equilibrium and linear response to heat."""
    volume.update(physics="heat", structural=dict(young=70, poisson=.3, expansion=20, clamp="z_min"))
    peaks = []
    for power in (0, 1e14, 2e14):
        volume["bg"]["q"] = power
        data = calculate(project=volume, solve=True)
        peaks.append(dict(data["metrics"])["Peak displacement (nm)"])
        assert "Von Mises stress" in [field["name"] for field in data["fields"]]
    assert peaks[0] == pytest.approx(0, abs=1e-9)
    assert peaks[1] > 0
    assert peaks[2] == pytest.approx(2*peaks[1])


def test_element_replay(volume):
    """Replay the accepted element splits, rejecting changed parent meshes."""
    volume.update(physics="heat", adaptiveTarget=1)
    volume["bg"]["q"] = 1e14
    accepted = refine_study(project=volume, quantity="Peak above sink (K)", levels=3)
    model = accepted["model"]
    assert accepted["data"]["refinement"]["history"][0]["marking"] == "Peak temperature adjoint"
    assert isinstance(model["bisections"][0]["cells"], list)
    assert model["bisections"][1]["cells"] == "all"
    record = model["bisections"][0]
    assert np.shape(record["metric"]) == (len(record["cells"]), 6)
    original = record["metric"][0]
    record["metric"][0] = [-1,0,0,1,0,1]
    with pytest.raises(ValueError,match="positive definite"):
        calculate(project=model, solve=False)
    record["metric"][0] = original
    assert calculate(project=model, solve=False)["meshId"] == accepted["data"]["meshId"]
    model["grid"][0] += 1
    with pytest.raises(ValueError, match="base mesh"):
        calculate(project=model, solve=False)


def test_batch_archive(volume, tmp_path):
    """Preserve project inputs and full numerical fields for off-line viewing."""
    path = tmp_path / "source.json"
    volume["name"] = "Source"
    path.write_text(json.dumps(volume))
    target = tmp_path / "result.ofem"
    data = solve_archive(project=read_project(path=path), output=target)
    assert read_project(path=target) == volume
    with gzip.open(target) as stream:
        saved = json.load(stream)
    assert saved["state"]["runs"][0]["data"]["fields"] == data["fields"]
    with pytest.raises(FileExistsError):
        solve_archive(project=volume, output=target)
    reused=solve_archive(project=volume,output=target,resume=True)
    assert reused["metrics"]==saved["state"]["runs"][0]["data"]["metrics"]
    with pytest.raises(ValueError,match="revision"):
        solve_archive(project={**volume,"name":"Changed"},output=target,resume=True)


def test_mesh_features(volume):
    """Resolve a thin film with conforming layers and reject invalid wall depths."""
    volume.update(physics="heat", featureSizing=True, wallLayers=dict(first=.01, count=3, face="z_max"))
    volume["items"]=[dict(name="Film",kind="box",op="layer",center=[0,0,0],size=[4,3,.03],mat=volume["bg"])]
    result=calculate(project=volume,solve=False)
    depth=np.unique(np.asarray(result["points"])[:,2])
    np.testing.assert_allclose(depth[-4:],[.9564,.976,.99,1])
    assert len(depth[np.abs(depth)<.015001]) == 4
    volume["wallLayers"]["first"]=1
    with pytest.raises(ValueError,match="inside"):
        calculate(project=volume,solve=False)


def test_unit_bias(volume):
    """Reuse the voltage response, invalidating changed material properties."""
    cache={}
    for voltage in [2,-1,.3]:
        volume["voltage"]=voltage
        data=calculate(project=volume,solve=True,cache=cache)
        assert bool(data.get("reusedElectricField")) == (voltage != 2)
        assert dict(data["metrics"]) == pytest.approx(dict(calculate(project=volume,solve=True)["metrics"]))
    volume["bg"]["sigma"]=3
    assert "reusedElectricField" not in calculate(project=volume,solve=True,cache=cache)


def test_large_thermal_expansion(volume):
    """Exercise the matrix-free displacement path beyond the old direct limit."""
    volume.update(physics="heat", grid=[17]*3, workers=2,compute="cpu",
                  structural=dict(young=70,poisson=.3,expansion=20,clamp="z_min"))
    volume["bg"]["q"]=1e12
    data=calculate(project=volume,solve=True)
    assert data["structuralSolver"]=="Block Jacobi CG"
    displacement=np.asarray(data["displacementNm"])
    assert displacement.shape==np.shape(data["points"])
    magnitude=next(field["values"] for field in data["fields"] if field["name"]=="Displacement")
    np.testing.assert_allclose(np.linalg.norm(displacement,axis=1),magnitude)
    np.testing.assert_allclose(displacement[np.asarray(data["points"])[:,2]==-1],0,atol=1e-10)
    assert dict(data["metrics"])["Peak displacement (nm)"]>0


def test_adaptive_caps(volume):
    """Thin cylinders and the gap between them get three axial intervals."""
    volume.update(physics="static", featureSizing=True, adaptiveTarget=1,items=[
        dict(name=str(i),kind="cylinder",op="layer",center=[0,0,i*.05],size=[1,1,.06],mat=volume["bg"])
        for i in (-1,1)])
    data=calculate(project=volume,solve=False)
    depth=np.asarray(data["points"])[:,2]
    for start,end in ((-.08,-.02),(-.02,.02),(.02,.08)):
        for coordinate in np.linspace(start,end,4):
            assert np.any(np.isclose(depth,coordinate,atol=1e-10))
    assert set(data["labels"])=={0,1,2}
    assert sum(data["volumes"])==pytest.approx(24)


def test_verified_wave(volume):
    """Retain physical PML thickness and verify the complex change independently."""
    volume.update(physics="wave",size=[0.25,0.2,0.5],wavelength=1.5,pml=4,grid=[3,3,8],adaptiveTarget=5)
    result=refine_study(project=volume, quantity="Transmission", tolerance=5)
    study=result["data"]["refinement"]
    assert study["passed"] and len(study["history"])==3
    a,b,c=study["history"]
    assert all(row["pml"]/row["grid"][2]==0.5 for row in [a,b,c])
    assert c["change"]==pytest.approx(100*max(abs(complex(*b["ports"][p])-complex(*c["ports"][p])) for p in ["S11","S21"]))
    assert volume["grid"]==[3,3,8]


def test_imported_heating(volume):
    """Check energy transfer and the analytical insulated-top slab."""
    volume.update(physics="heat",grid=[4,3,8],deposition=dict(watts=1.2e-5,shape=[2,2,2],samples=[1.0]*8))
    for nz in [8,16]:
        volume["grid"][2]=nz
        data=calculate(project=volume,solve=True)
        assert dict(data["metrics"])["Imported heat (W)"]==pytest.approx(1.2e-5,abs=1e-16)
        temperature=next(f["values"] for f in data["fields"] if f["name"]=="Temperature")
        assert max(temperature)-300==pytest.approx(1,rel=0.03)
    volume["deposition"]["samples"][0]=-1
    with pytest.raises(ValueError,match="nonnegative"):
        calculate(project=volume,solve=True)


@pytest.mark.parametrize("kind", ["box", "extrusion"])
def test_rotated_cap(volume, kind):
    """The named top cap follows a changed thickness after remeshing."""
    body = dict(name="Prism", op="layer", kind=kind, center=[0, 0, 0], size=[2, 1, 1], angle=18, mat=volume["bg"], points=[[-0.5,-0.5],[0.5,-0.5],[0,0.5]])
    volume.update(physics="heat", items=[body], contacts={"sink":{"body":"Prism", "plane":"z_max"}})
    for count, thickness in [(8, 1.0), (12, 0.6)]:
        body["size"][2] = thickness
        data = calculate(project=dict(volume, grid=[count, count, 6]), solve=False)
        nodes = np.unique(data["selections"]["sink"])
        assert len(nodes) > 2
        np.testing.assert_allclose(np.asarray(data["points"])[nodes,2], thickness/2)


def test_extended_cpu_grid(volume, monkeypatch):
    """Match the current in a uniform bar and reject oversized previews before assembly."""
    volume.update(physics="current", compute="cpu", grid=[60, 6, 4])
    result = calculate(project=volume, solve=True)
    assert len(result["cells"]) == 60 * 6 * 4 * 6
    assert dict(result["metrics"])["Joule power (W)"] == pytest.approx(2 * 2**2 * 3e-6 * 2e-6 / 4e-6, rel=1e-7)
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (2048, False))
    volume["grid"] = [64, 52, 48]
    with pytest.raises(ValueError, match="available RAM"):
        calculate(project=volume, solve=False)


def test_automatic_wave_plan(volume, monkeypatch):
    """Use the engine plan for slender guides and memory-bound volumes."""
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8000, False))
    volume.update(physics="wave", size=[0.3, 0.25, 1], wavelength=1, pml=0, grid=[7, 7, 60])
    preview = calculate(project=volume, solve=False)
    assert len(preview["cells"]) == 17640
    from importlib.util import find_spec

    assert preview["solverPlan"] == ("auxiliary" if find_spec("scipy") else "direct")
    volume.update(grid=[14, 14, 20])
    assert calculate(project=volume, solve=False)["solverPlan"] == "Matrix-free GMRES"
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (256, False))
    with pytest.raises(ValueError, match="memory allowance"):
        calculate(project=volume, solve=False)


def test_matched_network(volume):
    """Check independent complex transmissions and reject a one-sided absorber."""
    volume.update(physics="wave", size=[0.3, 0.25, 1], wavelength=1, pml=0, grid=[4, 4, 16], twoPort=True)
    data = calculate(project=volume, solve=True)
    assert data["networkCheck"]["passed"]
    assert complex(*data["ports"]["S12"]) == pytest.approx(complex(*data["ports"]["S21"]), abs=1e-8)
    assert abs(complex(*data["ports"]["S22"])) < 0.01
    with pytest.raises(ValueError, match="matched ends"):
        calculate(project=volume | {"pml":4}, solve=False)


def test_modal_network(volume):
    """Compare two-mode power conservation and check cutoff handling."""
    volume.update(physics="wave", size=[1.2, 0.4, 0.6], wavelength=1, pml=0, grid=[8, 3, 6], guidedMode=1,
                  modeMix=dict(mode=2, amplitude=1, phase=90))
    result = calculate(project=volume, solve=True)
    assert result["modal"]["left"] == 2 and result["networkCheck"]["passed"]
    assert np.allclose(result["modal"]["incident"][:2], np.eye(2) / np.sqrt(2))
    metrics = dict(result["metrics"])
    assert metrics["Reflection"] + metrics["Transmission"] == pytest.approx(1)
    assert metrics["Relative residual"] < 1e-10
    with pytest.raises(ValueError, match="Only 2"):
        calculate(project=volume | {"guidedMode":3}, solve=True)


def test_volume_snapshot_is_independent(volume):
    """Keep the saved mesh and field arrays independent of later solves."""
    snapshot = calculate(project=volume, solve=True)
    wire = json.dumps(snapshot, allow_nan=False)
    restored = json.loads(wire)
    assert restored["meshId"] == snapshot["meshId"]
    assert restored["fields"] == snapshot["fields"]
    changed = calculate(project=dict(volume, voltage=1), solve=True)
    assert changed["meshId"] == restored["meshId"]
    assert dict(changed["metrics"])["Joule power (W)"] == pytest.approx(dict(restored["metrics"])["Joule power (W)"] / 4)
    assert json.dumps(snapshot, allow_nan=False) == wire


def test_loaded_ends(volume):
    core = dict(name="core", kind="box", center=[-0.1875, 0, 0], size=[0.375, 0.4, 0.6], op="layer", mat=dict(volume["bg"], n=1.05))
    volume.update(physics="wave", size=[0.75, 0.4, 0.6], wavelength=1, pml=0, grid=[4, 4, 6], guidedMode=1, items=[core])
    assert calculate(project=volume, solve=True)["networkCheck"]["passed"]


def test_revolved_sleeve(volume):
    """The axial void should survive meshing and preserve the annular volume."""
    sleeve = dict(name="Sleeve", kind="extrusion", center=[0,0,0], size=[2,2,1], op="layer", revolved=True, mat=volume["bg"], points=[[0,-.5],[.5,-.5],[.5,.5],[0,.5]])
    volume.update(items=[sleeve],grid=[24,20,12])
    data = calculate(project=volume, solve=False)
    cells = np.array(data["cells"])[np.array(data["labels"])==1]
    vertices = np.array(data["points"])[cells]
    assert np.min(np.linalg.norm(vertices.mean(1)[:,:2],axis=1)) >= .5-1e-9
    assert np.abs(np.linalg.det(vertices[:,1:]-vertices[:,:1])).sum()/6 == pytest.approx(.75*np.pi,rel=.04)


def test_guided_dispersion(volume):
    """The first tracked slice matches the driven guide and carries finite derivatives."""
    volume.update(physics="wave", size=[1.2, 0.4, 0.6], wavelength=1, pml=0, grid=[8, 3, 6], guidedMode=1,
                  portSweep=dict(stop=1.02, count=5))
    modal = calculate(project=volume, solve=True)["modal"]
    sweep = modal["sweep"]
    assert np.allclose(sweep["matrices"][0], modal["matrix"], atol=1e-7)
    assert np.all(np.diff(sweep["frequency"]) < 0)
    assert np.all(np.isfinite(sweep["beta2"]))
    assert 2e8 < sweep["velocity"][2][0] < 3e8


def test_swept_cylinder(volume, monkeypatch):
    """Preserve both cap heights and integrate the exact cylinder volume under refinement."""
    # Keep the resolution study independent of concurrent builds and browser sessions.
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8000, False))
    volume.update(physics="static", compute="cpu", featureSizing=True, items=[
        dict(name="Core", kind="cylinder", op="layer", center=[.2,-.12,.11], size=[1.,1.,.8], mat=volume["bg"])
    ])
    errors=[]
    for n in (10,20,40):
        volume["grid"]=[n,n,n//2]
        data=calculate(project=volume,solve=False)
        assert data["quality"]["total"] <= data["tetrahedronLimit"] == (8000 * 40 // 100 - 128) * 256
        z=np.array(data["points"])[np.array(data["cells"]),2]
        for cap in (-.29,.51):
            assert not np.any((z.min(axis=1)<cap-1e-10)&(z.max(axis=1)>cap+1e-10))
        actual=np.sum(np.array(data["volumes"])[np.array(data["labels"])==1])
        errors.append(abs(actual/(np.pi*.25*.8)-1))
    assert errors[0]>=errors[1]>errors[2] and errors[-1]<.005
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (3072, False))
    with pytest.raises(ValueError, match="Increase local spacing"):
        calculate(project=volume, solve=False)


def test_section_reuse(volume):
    """Reuse the fitted cross section only for compatible axial edits."""
    solid = dict(name="Core", kind="cylinder", op="layer", center=[.2,-.12,.11], size=[1.,1.,.8], mat=volume["bg"])
    volume.update(physics="heat", featureSizing=True, items=[solid])
    cache={}
    original=calculate(project=volume, solve=False, cache=cache)
    first=cache["sectionMesh"]
    solid["center"][2]=.04
    moved=calculate(project=volume, solve=False, cache=cache)
    assert first is cache["sectionMesh"] and original["meshId"]!=moved["meshId"]
    assert calculate(project=volume,solve=False)["meshId"]==moved["meshId"]
    solid["center"][0]=.12
    calculate(project=volume,solve=False,cache=cache)
    assert first is not cache["sectionMesh"]


def test_archive_contract(volume, tmp_path):
    """Reject obsolete versions, inconsistent dimensions and truncated resume data."""
    target = tmp_path / "study.ofem"
    solve_archive(project=volume, output=target)
    with gzip.open(target) as stream:
        document = json.load(stream)
    assert document["schema"] == "ofem/2"
    for patch in ({"schema": "ofem/1"}, {"kind": "section"}, {"runtime": {}}, {"state": []}):
        with gzip.open(target, "wt") as stream:
            json.dump({**document, **patch}, stream)
        with pytest.raises(ValueError):
            read_project(path=target)
        with pytest.raises(ValueError):
            solve_archive(project=volume, output=target, resume=True)
    missing_study = document.copy()
    del missing_study["study"]
    for invalid in (missing_study, {**document, "runtime": {"studio": "other", "engine": "other"}}):
        with gzip.open(target, "wt") as stream:
            json.dump(invalid, stream)
        with pytest.raises(ValueError, match="Inputs or runtime"):
            solve_archive(project=volume, output=target, resume=True)
    document["state"]["runs"][0]["data"].pop("fields")
    with gzip.open(target, "wt") as stream:
        json.dump(document, stream)
    with pytest.raises(ValueError, match="Missing batch"):
        solve_archive(project=volume, output=target, resume=True)


def test_adaptive_transient_volume(volume):
    """Distinguish a stable temperature excursion from an unchecked time grid."""
    volume.update(physics="heat", grid=[4]*3, adaptiveTarget=5, transient=dict(initial=300, duration=2000, steps=8))
    volume["bg"].update(q=5e11, capacity=2e6)
    result = refine_study(project=volume, quantity="Final peak temperature (K)", tolerance=5, levels=3)
    study = result["data"]["refinement"]
    assert study["temporal"][0]["steps"] == 16
    assert result["model"]["transient"]["steps"] == 8
    first, second = study["history"][:2]
    assert second["change"] == pytest.approx(100*abs(second["value"]-first["value"])/(max(first["value"],second["value"])-300))
    assert "bisections" not in result["model"]
    volume["transient"]["steps"]=101
    study=refine_study(project=volume,quantity="Final peak temperature (K)",tolerance=25,levels=3)["data"]["refinement"]
    assert not study["passed"] and study["reason"]=="Time check exceeds budget"


def test_contact_identity_across_remesh(volume):
    """Tie a named face to its original layer even when another layer reuses the name."""
    plate = dict(name="Plate", selectionId="A", kind="box", op="layer", center=[-1, 0, 0], size=[1, 1, 1], mat=volume["bg"])
    other = dict(plate, name="Support", selectionId="B", center=[1, 0, 0])
    sink = dict(body="Plate", bodyId="A", plane="z_max")
    volume.update(physics="heat", items=[plate, other], contacts={"sink": sink})
    for grid in ([8, 6, 4], [12, 9, 8]):
        volume["items"].reverse()
        result = calculate(project=dict(volume, grid=grid), solve=True)
        nodes = np.unique(result["selections"]["sink"])
        assert np.all(np.asarray(result["points"])[nodes, 0] < 0)
        np.testing.assert_allclose(np.asarray(result["fields"][0]["values"])[nodes], 300)
        ratios = np.asarray(result["ratios"])
        assert result["quality"]["mean"] == pytest.approx(ratios.mean())
        for q in (1, 5):
            assert result["quality"][f"p{q}"] == pytest.approx(np.percentile(ratios, q))
    other["selectionId"] = "A"
    with pytest.raises(ValueError, match="Reselect sink"):
        calculate(project=volume, solve=False)
    plate["selectionId"] = "B"
    with pytest.raises(ValueError, match="Reselect sink"):
        calculate(project=volume, solve=True)
    sink["bodyId"] = "B"
    sink["meshId"] = "stale"
    with pytest.raises(ValueError, match="either a solid or a triangle"):
        calculate(project=volume, solve=False)


def test_study_execution(volume):
    from optifem_studio.execution import Model, Study

    snapshot = Model(project=volume)
    volume["voltage"] = 4
    study = Study("refine", "Peak above sink (K)", 1)
    result = study.run(snapshot)
    record = result.record()
    assert record["inputs"]["voltage"] == 2
    assert record["model"]["grid"] != record["inputs"]["grid"] or record["model"].get("bisections")
    assert record["data"]["refinement"]["passed"]
    assert record["observables"]["Peak above sink (K)"] == pytest.approx(1, abs=0.02)
    assert Study(**record["study"]) == study
    with pytest.raises(ValueError):
        Study("solve", "Peak above sink (K)", 1)
    with pytest.raises(ValueError):
        Study("inverse").run(snapshot)


def test_schwarz_volume(volume):
    cache = {}
    for voltage in (2, 1):
        volume["voltage"] = voltage
        direct = calculate(project=volume, solve=True)
        result = calculate(project=dict(volume, compute="schwarz"), solve=True, cache=cache)
        assert "Two-level Schwarz" in result["compute"]
        for key in ("Joule power (W)", "Peak above sink (K)"):
            assert dict(result["metrics"])[key] == pytest.approx(dict(direct["metrics"])[key], rel=1e-7)


def test_study_roundtrip(volume, tmp_path):
    from optifem_studio.automation import grid, read_table, run_design, write_table
    from optifem_studio.batch import read_project
    from optifem_studio.execution import Model
    import csv
    import numpy as np

    source = Model(project=volume)
    design = grid(source, {"voltage": [1, 2], "grid.0": [8, 10]})
    assert source.inputs() == volume
    write_table(design, tmp_path / "design.json")
    progress = []

    def stop(i, total, readings):
        progress.append((i, total))
        if i == 2:
            raise InterruptedError

    with pytest.raises(InterruptedError):
        run_design(design, tmp_path, progress=stop)
    assert progress == [(1, 4), (2, 4)]
    checkpoint = tmp_path / "sample-00002.ofem"
    assert read_project(path=checkpoint)["grid"][0] == 10
    saved = checkpoint.stat().st_mtime_ns
    table = run_design(read_table(tmp_path / "design.json"), tmp_path, resume=True)
    assert checkpoint.stat().st_mtime_ns == saved
    assert len(table["rows"]) == 4
    first, _, third, _ = table["rows"]
    assert third["metrics"]["Joule power (W)"] == pytest.approx(4 * first["metrics"]["Joule power (W)"])
    for ext in ["json", "csv", "npz"]:
        path = tmp_path / ("results." + ext)
        write_table(table, path)
        with pytest.raises(FileExistsError):
            write_table(table, path)
    assert read_table(tmp_path / "results.json") == table
    report = tmp_path / "report.json"
    report.write_text(json.dumps({"run": {"plan": {"version": 1, "title": "Test"}}, "rows": table["rows"]}))
    assert read_table(report)["title"] == "Test"
    report.write_text(json.dumps({"plan": {"version": 1, "title": "Test"}, "rows": [dict(point={}, metrics={"x": "bad"})]}))
    with pytest.raises(ValueError, match="finite"):
        read_table(report)
    with np.load(tmp_path / "results.npz", allow_pickle=False) as data:
        assert data["values"][:, 0].tolist() == [1, 1, 2, 2]
    with (tmp_path / "results.csv").open(encoding="utf-8") as file:
        assert len(list(csv.DictReader(file))) == 4
    design["cases"][0]["model"]["voltage"] = 4
    with pytest.raises(ValueError, match="Inputs or runtime"):
        run_design(design, tmp_path, resume=True)
    for path in ["missing", "grid.-1", "physics", "grid.22"]:
        with pytest.raises(ValueError):
            grid(source, {path: [2]})


def test_portable_fields(volume, tmp_path):
    from optifem_studio.automation import read_solution, mesh_arrays, write_vtu
    from xml.etree import ElementTree

    archive = tmp_path / "conductor.ofem"
    solve_archive(project=volume, output=archive)
    with pytest.raises(ValueError, match="exactly one"):
        read_solution(archive, run=5)
    data = read_solution(archive, run=1)
    arrays = mesh_arrays(data)
    assert arrays["point_data"]["Temperature [K]"].shape == (len(data["points"]),)
    assert arrays["cell_data"]["Volume [µm³]"].sum() == pytest.approx(24)
    section = dict(points=[[0,0],[1,0],[0,2]],cells=[[0,1,2]],labels=[7],
                   fields=[dict(name="A & B",unit="V",values=[5],planar=[[2,3]])])
    path = tmp_path / "section.json"
    path.write_text(json.dumps(section))
    for payload, kind in [(data,10),(read_solution(path),5)]:
        out = tmp_path / f"case-{kind}.vtu"
        write_vtu(payload, out)
        piece = ElementTree.parse(out).find("UnstructuredGrid/Piece")
        assert int(piece.get("NumberOfCells")) == len(payload["cells"])
        assert set(piece.find("Cells/DataArray[@Name='types']").text.split()) == {str(kind)}
        assert len(piece.find("Points/DataArray").text.split()) == 3*len(payload["points"])
        if kind == 5:
            vector = piece.find("CellData/DataArray[@Name='A & B [V] · vector']")
            assert list(map(float,vector.text.split())) == [2,3,0]
        with pytest.raises(FileExistsError):
            write_vtu(payload, out)
    section["cells"] = [[0,1,3]]
    with pytest.raises(ValueError):
        mesh_arrays(section)



def test_phase_storage_and_relaxation(volume):
    """Latent storage delays heating. At one time constant the conductivity is known."""
    from OptiFEM import materials
    if not hasattr(materials,"thermal_transition"):
        pytest.skip("Requires the thermal transition law")
    volume.update(physics="heat", transient=dict(initial=300,duration=500,steps=6))
    law = dict(midpoint=300,width=2,latent_heat=2e6,hot_ratio=1,relaxation_time=500,relaxed_ratio=.5)
    volume["bg"].update(q=1e12,capacity=2e6,transition=law)
    data = calculate(project=volume, solve=True)
    assert data["fields"][0]["name"] == "Temperature"
    fields = {f["name"]:f for f in data["fields"]}
    np.testing.assert_allclose(fields["Conductivity"]["cellValues"], .5+.5/np.e)
    assert 0.5 < max(fields["Liquid fraction"]["cellValues"]) < 1
    law["latent_heat"] = 0
    plain = calculate(project=volume, solve=True)
    assert max(plain["fields"][0]["values"]) > max(fields["Temperature"]["values"])
    law["width"] = 0
    with pytest.raises(ValueError):
        calculate(project=volume, solve=True)


def test_ac_pressure(volume):
    """Peak phasor, capacitive sign, cycle average and inward pressure on a clamped block."""
    volume.update(ac=dict(frequency=1e9, lossTangent=0.25),
                  structural=dict(young=70, poisson=0, expansion=0, clamp="z_min", loadedFace="z_max", pressure=1))
    result = calculate(project=volume, solve=True)
    metrics = dict(result["metrics"])
    susceptance = 2*np.pi*1e9*8.8541878128e-12
    factor = 0.5*2**2*(3*2/4)*1e-6
    assert metrics["Active power (W)"] == pytest.approx((2 + 0.25*susceptance)*factor)
    assert metrics["Reactive power (var)"] == pytest.approx(-susceptance*factor)
    assert metrics["Clamp reaction (N)"] == pytest.approx(12e-6)
    assert metrics["Peak von Mises (MPa)"] == pytest.approx(1)
    assert np.min(np.array(result["displacementNm"])[:,2]) == pytest.approx(-2000/70000)
    assert result["heatImbalance"] < 1e-5
    assert result["currentImbalance"] < 1e-5
    assert "Resistance (Ω)" not in metrics
    with pytest.raises(ValueError,match="pressure face"):
        calculate(project=dict(volume,structural=dict(volume["structural"],loadedFace="z_min")),solve=True)
    with pytest.raises(ValueError,match="AC heating"):
        calculate(project=dict(volume,feedback=0.004),solve=True)


def test_side_port_balance(volume):
    volume.update(physics="wave", pml=0, size=[.75,.4,.85], grid=[6,3,7], guidedMode=1, wavelength=1,
                  portFaces=["z_min","z_max","x_max"])
    data = calculate(project=volume, solve=True)
    metrics = dict(data["metrics"])
    assert data["modal"]["names"] == ["z_min · 1","z_max · 1","x_max · 1"]
    assert sum(metrics[f"Outgoing {face} (W)"] for face in volume["portFaces"]) == pytest.approx(1, abs=1e-8)
    assert .3 < metrics["Outgoing x_max (W)"] < .4
    assert data["networkCheck"]["passed"]
    volume["portFaces"][2] = "z_min"
    with pytest.raises(ValueError, match="distinct"):
        calculate(project=volume, solve=True)


def test_tetrahedral_flow(volume):
    volume.update(physics="fluid",grid=[5,4,4],fluid=dict(inlet="x_min",outlet="z_max",density=1000,
        viscosity=.001,model="newtonian",scale=.1,drag=0,speed=.02,duration=0,steps=1))
    data = calculate(project=volume, solve=True)
    metrics = dict(data["metrics"])
    assert metrics["Inflow (m³/s)"] > 0
    assert metrics["Flux imbalance (%)"] < 1e-5
    assert metrics["Peak viscosity ratio"] == pytest.approx(1)
    assert np.asarray(data["fields"][0]["vectors"]).shape == (len(data["cells"]),3)
    assert "timeline" not in data
    volume["fluid"].update(model="wale",steps=2,duration=1,outlet=None)
    metrics = dict(calculate(project=volume,solve=True)["metrics"])
    assert metrics["Peak viscosity ratio"] > 1
    assert "Inflow (m³/s)" not in metrics
    volume["fluid"].update(model="sst", duration=0.0001)
    metrics = dict(calculate(project=volume,solve=True)["metrics"])
    assert metrics["Peak viscosity ratio"] > 1


@pytest.mark.parametrize("tolerance", [None, .05])
def test_volume_speed_playback(volume, tolerance):
    """Keep initial rest and final speed on the same display grid for either integrator."""
    volume.update(physics="fluid", grid=[5,4,4], fluid=dict(inlet="x_min", outlet=None, density=1000,
        viscosity=.001, model="newtonian", scale=.1, drag=0, speed=.02, duration=30, steps=6, timeTolerance=tolerance))
    data = calculate(project=volume, solve=True)
    timeline = data["timeline"]
    assert timeline["duration"] == 30000
    speed, = np.asarray(timeline["samples"])
    assert speed.shape == (7, len(data["points"]))
    assert not speed[0].any()
    assert np.any(speed[1] > 0)
    np.testing.assert_array_equal(speed[-1], data["fields"][0]["values"])
    assert timeline["ranges"] == [[0, speed.max()]]


@pytest.mark.parametrize("persistent", [False, True])
def test_refine_solid_retries_newton(volume, monkeypatch, persistent):
    """Retry a failed mesh at full load and count only converged solutions."""
    volume.update(physics="solid", grid=[4, 3, 3], solid=dict(
        young=.001, poisson=0., face="x_max", clamp="x_min",
        contrast=1, traction=.1, stop=None, steps=3))
    attempts = []

    def limited_solve(*, project, solve, progress):
        attempts.append(project["grid"].copy())
        if len(attempts) == 3 or (persistent and len(attempts) > 3):
            failure = fem.ConvergenceError("Finite strain Newton iteration did not converge")
            failure.history = [dict(method="load", start=.9, load=1., accepted=False, residuals=[.05], damping=[])]
            raise failure
        return calculate(project=project, solve=solve, progress=progress)

    monkeypatch.setattr("optifem_studio.refinement.calculate", limited_solve)
    readings = []
    run = refine_study(project=volume, quantity="Peak displacement (nm)", levels=3, on_level=readings.append)
    report = run["data"]["refinement"]
    assert attempts == [[4, 3, 3], [5, 4, 4], [7, 5, 5], [6, 4, 4]]
    assert volume["grid"] == [4, 3, 3]
    assert run["model"]["solid"] == volume["solid"]
    assert report["passed"] == (not persistent)
    assert len(readings) == len(report["history"]) == (2 if persistent else 3)
    if persistent:
        assert "Newton" in report["reason"]
        assert run["model"]["grid"] == [5, 4, 4]
        assert run["data"]["failedNewtonHistory"][0]["residuals"] == [.05]
    else:
        assert "failedNewtonHistory" not in run["data"]
        assert "intermediate" in readings[-1]["step"]
        assert run["model"]["grid"] == [6, 4, 4]
    for row in readings:
        assert row["value"] == pytest.approx(4000 * (.1 + np.sqrt(1.01) - 1), rel=1e-7)


def test_solid_continuation_history(volume):
    """Keep the iteration history serializable and separate from mesh measurements."""
    from inspect import signature
    from OptiFEM.device_physics import loaded_solid

    volume.update(physics="solid", grid=[4, 3, 3], solid=dict(
        young=.001, poisson=0., face="x_max", clamp="x_min",
        contrast=1, traction=-.1, stop=None, steps=3, continuation="arc"))
    if "continuation" not in signature(loaded_solid).parameters:
        with pytest.raises(ValueError, match="Update OptiFEM"):
            calculate(project=volume, solve=True)
        return
    result = calculate(project=volume, solve=True)
    history = json.loads(json.dumps(result["newtonHistory"], allow_nan=False))
    assert any(step["method"] == "arc" for step in history)
    assert history[-1]["load"] == 1 and history[-1]["accepted"]
    assert history[-1]["residuals"][-1] <= 1e-9
    assert dict(result["metrics"])["Clamp reaction (N)"] == pytest.approx(6e-7)


def test_adaptive_solid_replay(volume):
    """Rebuild the same locally marked solid and preserve its material volumes."""
    from inspect import signature
    from OptiFEM.device_physics import loaded_solid

    if "indicators" not in signature(loaded_solid).parameters:
        pytest.skip("This engine predates traction indicators")
    volume.update(physics="solid", grid=[4, 3, 3], adaptiveTarget=1, solid=dict(
        young=.001, poisson=.27, face="x_max", clamp="x_min",
        contrast=3, traction=.01, stop=None, steps=2, smooth=True))
    volume["items"] = [dict(kind="box", center=[0, 0, 0], size=[2, 1, 1], op="layer", mat=volume["bg"])]
    base = calculate(project=volume, solve=False)
    run = refine_study(project=volume, quantity="Peak displacement (nm)", levels=3)
    history = run["data"]["refinement"]["history"]
    assert history[1]["step"].startswith("Traction jump")
    assert history[2]["step"] == "Global"
    assert run["data"]["fields"][-1]["name"] == "Traction jump indicator"
    replay = calculate(project=run["model"], solve=False)
    assert replay["meshId"] == run["data"]["meshId"]
    np.testing.assert_allclose(np.bincount(replay["labels"], weights=replay["volumes"]),
                               np.bincount(base["labels"], weights=base["volumes"]))
    assert "bisections" not in volume


def test_quadratic_solid_monitor(volume):
    """Report edge unknowns and stability while retaining the four-node display mesh."""
    from inspect import signature
    from OptiFEM.device_physics import loaded_solid

    volume.update(physics="solid", grid=[3, 3, 2], solid=dict(
        young=.001, poisson=0., face="x_max", clamp="x_min", order=2, tangentSolver="gmres",
        contrast=1, traction=.01, stop=None, steps=2, stability=True))
    if "linear_solver" not in signature(loaded_solid).parameters:
        with pytest.raises(ValueError, match="Update OptiFEM"):
            calculate(project=volume, solve=True)
        return
    data = calculate(project=volume, solve=True)
    assert data["solidDofs"] > 3 * len(data["points"])
    assert len(data["displacementNm"]) == len(data["points"])
    assert all(len(field["values"]) == len(data["points"]) for field in data["fields"])
    assert all(a["lowestStiffness"] > 0 and a["linearIterations"] for a in data["newtonHistory"] if a["accepted"])
    assert dict(data["metrics"])["Peak displacement (nm)"] == pytest.approx(4000 * (.01 + np.sqrt(1.0001) - 1))


def test_stop_units(volume):
    volume.update(physics="solid",grid=[4,3,3],solid=dict(young=.001,poisson=0.,face="x_max",clamp="x_min",
        contrast=1,traction=.1,stop=None,gap=.2,penalty=50,steps=3))
    free = dict(calculate(project=volume, solve=True)["metrics"])
    assert free["Peak displacement (nm)"] == pytest.approx(4000*(.1+np.sqrt(1.01)-1),rel=1e-7)
    volume["solid"]["stop"]="x_max"
    data = calculate(project=volume,solve=True)
    metrics = dict(data["metrics"])
    assert metrics["Stop reaction (N)"] > 0
    assert metrics["Clamp reaction (N)"]+metrics["Stop reaction (N)"] == pytest.approx(6e-7,rel=1e-7)
    assert 0 < metrics["Penetration (nm)"] < 2
    assert np.max(np.array(data["displacementNm"])[:,0]) == pytest.approx(200+metrics["Penetration (nm)"])


def test_natural_convection(volume):
    properties = dict(capacity=4.18e6, conductivity=.6, expansion=.0002, hot=301, cold=300, tolerance=1e-5)
    volume.update(physics="fluid", size=[3000]*3, grid=[4]*3,
                  fluid=dict(inlet="x_min", outlet=None, density=1000, speed=.01, viscosity=.001, model="newtonian",
                             scale=.1, drag=0, steps=1, duration=0, buoyancy=properties))
    data = calculate(project=volume, solve=True)
    metrics = dict(data["metrics"])
    assert metrics["Coupling residual"] <= properties["tolerance"]
    assert metrics["Peak speed (m/s)"] > 0
    assert data["fields"][0]["name"] == "Temperature"


def test_loaded_modes(volume):
    volume.update(physics="solid", grid=[4, 3, 3], solid=dict(young=.001, poisson=0., face="x_max", clamp="x_min",
                  contrast=1, traction=-.01, stop=None, steps=1, modalDensity=1000))
    metrics = dict(calculate(project=volume, solve=True)["metrics"])
    assert metrics["Buckling load factor"] > 1
    assert metrics["Prestressed frequency (Hz)"] > 0


def test_patch_port(volume):
    insert = dict(name="Core", op="layer", kind="box", center=[0,0,0], size=[.8,.4,.85], mat=volume["bg"])
    volume.update(physics="wave", pml=0, size=[1,.4,.85], grid=[10,4,8], guidedMode=1, wavelength=1,
                  items=[insert], portFaces=["z_min","z_max"], portPatches={"z_min":"Core","z_max":"Core"})
    data = calculate(project=volume, solve=True)
    assert data["networkCheck"]["passed"]
    assert sum(dict(data["metrics"])[f"Outgoing {face} (W)"] for face in volume["portFaces"]) == pytest.approx(1)
    volume["portPatches"]["z_min"] = "Missing"
    with pytest.raises(ValueError, match="uniquely named"):
        calculate(project=volume, solve=True)


@pytest.mark.parametrize("physics", ["solid", "heat"])
def test_filtered_compliance(volume, physics):
    volume.update(physics=physics, grid=[6, 4, 3], sink="x_min",
                  topology=dict(fill=40, radius=.8, iterations=4, face="z_max", flux=1e6))
    if physics == "solid":
        volume["solid"] = dict(young=70, poisson=.3, face="z_max", clamp="x_min", traction=-1, stop=None)
    data = calculate(project=volume, solve=True)
    metrics = dict(data["metrics"])
    assert metrics["Material fraction (%)"] == pytest.approx(40)
    assert metrics["Compliance reduction (%)"] > 5
    assert metrics["Seed gradient max absolute error"] < 1e-6
    assert np.ptp(data["fields"][0]["cellValues"]) > 1
    volume["topology"]["iterations"] = 0
    seed = calculate(project=volume, solve=True)
    np.testing.assert_allclose(seed["fields"][0]["cellValues"], 40)
    volume.pop("topology")
    volume["complianceLoad"] = dict(face="z_max", flux=1e6)
    forward = calculate(project=volume, solve=True)
    assert "Material fraction" not in [f["name"] for f in forward["fields"]]
    key = "Compliance (J)" if physics == "solid" else "Thermal compliance (W K)"
    baseline = dict(seed["metrics"])[key]
    assert dict(forward["metrics"])[key] / baseline == pytest.approx(.01 + .99 * .4**3)
    assert metrics[key] / baseline == pytest.approx(1 - metrics["Compliance reduction (%)"]/100)


def test_wave_residual(volume, monkeypatch):
    """The penultimate solve must also resolve the two-port response."""
    volume.update(physics="wave", size=[0.25, 0.2, 0.5], wavelength=1.5, pml=0, twoPort=True, grid=[3, 3, 8], adaptiveTarget=5)
    calls = 0

    def poor_second_solve(**kwargs):
        nonlocal calls
        calls += 1
        data = calculate(**kwargs)
        if calls == 2:
            data["networkCheck"]["reverseResidual"] = 0.06
            for entry in data["metrics"]:
                if entry[0] == "Reverse residual":
                    entry[1] = 0.06
        return data

    monkeypatch.setattr("optifem_studio.refinement.calculate", poor_second_solve)
    report = refine_study(project=volume, quantity="Transmission", tolerance=5, levels=3)["data"]["refinement"]
    assert not report["passed"]
    assert report["history"][1]["residual"] == pytest.approx(0.06)

@pytest.mark.parametrize("options", [
    {"compute": "direct"}, {"compute": "metal"}, {"compute": "cuda"},
    {"physics": "solid", "solid": {}}, {"physics": "fluid"},
    {"physics": "wave", "linearSolver": "direct", "pml": 0},
])
def test_volume_ram_share(volume, monkeypatch, options):
    """Changing the allowance alone preserves the fitted mesh across solver families."""
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8192, False))
    volume.update(options, grid=[50, 2, 2])
    low, high = [calculate(project=dict(volume, ramPercent=n), solve=False) for n in (40, 80)]
    assert low["meshId"] == high["meshId"]
    assert low["tetrahedronLimit"] < high["tetrahedronLimit"]
    assert low["planningMiB"] == high["planningMiB"] <= low["budgetMiB"]
    assert high["limitReason"] == "available RAM"


def test_volume_caps(volume, monkeypatch):
    """Explain a plateau when the deployment or a coupled solver sets the limit."""
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8192, False))
    coupled = calculate(project=dict(volume, compute="cpu", structural={}), solve=False)
    assert coupled["tetrahedronLimit"] == 120000
    assert coupled["limitReason"] == "Thermal expansion"
    monkeypatch.setenv("OPTIFEM_MAX_MEMORY_MIB", "512")
    for share in (40, 80):
        mesh = calculate(project=dict(volume, compute="cpu", ramPercent=share), solve=False)
        assert mesh["limitReason"] == "Server RAM cap"
        assert mesh["budgetMiB"] == 512
        assert mesh["tetrahedronLimit"] == (512 - 128) * 256


def test_principal_stress_display(volume):
    """Sampled principal values reproduce the solver's von Mises invariant in MPa."""
    volume.update(physics="solid", grid=[4, 3, 3], solid=dict(
        young=.001, poisson=0., face="x_max", clamp="x_min",
        contrast=1, traction=-.1, stop=None, steps=3))
    result = calculate(project=volume, solve=True)
    samples = np.asarray(result["principalMPa"])
    assert samples.shape == (min(512, len(result["cells"])), 13)
    assert np.all(np.diff(samples[:, 1:4], axis=1) <= 0)
    axes = samples[:, 4:].reshape(-1, 3, 3)
    assert np.allclose(axes @ axes.transpose(0, 2, 1), np.eye(3))
    field = next(f for f in result["fields"] if f["name"] == "Von Mises stress")
    first, second, third = samples[:, 1:4].T
    equivalent = np.sqrt(((first-second)**2 + (second-third)**2 + (third-first)**2) / 2)
    assert np.allclose(equivalent, np.asarray(field["cellValues"])[samples[:, 0].astype(int)])


@pytest.mark.parametrize("method", ["direct", "anderson", "segregated", "newton_krylov"])
def test_joule_drives_coupled_fields(volume, method):
    """The uniform conductor produces σ(V/L)² = 5e11 W/m³ everywhere."""
    from optifem_studio.execution import Model

    baseline = Model(project=volume)
    first = dict(name="A", unit="K", diffusion=1, reaction=2e12, source=0, regions={},
                 faces=[dict(kind="flux", value=0)] * 6, drift=[0] * 3, coupling=[0, -1e12],
                 inputs=[{"from": "model", "field": "Joule heating", "unit": "W/m³", "gain": 1, "reference": 0}])
    second = dict(first, name="B", coupling=[-1e12, 0], inputs=[])
    if method != "direct":
        first["iteration"] = dict(method=method, tolerance=1e-11, iterations=80, relaxation=1)
    solved = baseline.with_fields(first, second).solve()
    assert solved.data["physicsPlan"]["stages"][0]["method"] == method
    for field, expected in zip(solved.data["fields"][-2:], [1/3, 1/6], strict=True):
        np.testing.assert_allclose(field["values"], expected, atol=1e-10, rtol=0)
    assert solved.data["physicsPlan"]["stages"][0]["inputs"][0]["location"] == "cell"
    for before, after in zip(baseline.solve().data["fields"], solved.data["fields"][:-2], strict=True):
        np.testing.assert_allclose(before["values"], after["values"])
