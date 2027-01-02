"""Physical checks for the catalogue's fitted hardware designs."""

import json
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
import pytest

from optifem_studio.automation import read_solution
from optifem_studio.batch import read_project
from optifem_studio.builder import calculate

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
engineering = json.loads((root / "frontend/src/engineeringHardware.json").read_text())
# Multiple studies can share a CAD part. Use its named reference project
# for geometry and transport checks, independent of gallery ordering.
models = {
    key: row["model"] for name, row in catalog.items()
    if (key := row["model"].get("hardware")) and (key not in engineering or name == engineering[key]["title"])
}


@pytest.mark.parametrize(
    "key,totals",
    [
        ("rdimm", [21702, 56880, 88446]),
        ("picooler", [3000, 4404, 14400]),
        ("stellarator", [13500, 43200, 76800]),
        ("ada", [6374, 9783, 15849]),
        ("webb", [5337, 9725, 18236]),
        ("violin", [9468, 13914, 18552]),
        ("rover", [6909, 10041, 20400]),
    ],
)
def test_hardware_design(key, totals):
    """Check all levels, the medium solve and the delivered archive."""
    model = models[key]
    archive = root / "showcase/hardware" / (key + ".ofem")
    assert read_project(path=archive) == model
    saved = read_solution(archive)
    grid = ElementTree.parse(archive.with_suffix(".vtu")).find("UnstructuredGrid/Piece")
    assert int(grid.get("NumberOfCells")) == totals[1]
    np.testing.assert_array_equal(
        np.fromstring(grid.find("Cells/DataArray[@Name='connectivity']").text, dtype=int, sep=" "),
        np.ravel(saved["cells"]),
    )
    for n, total in zip([8, 10, 13], totals, strict=True):
        result = calculate(project=dict(model, grid=[n] * 3), solve=True)
        assert len(result["cells"]) == total
        assert min(result["ratios"]) > 0
        assert all(np.isfinite(field["values"]).all() for field in result["fields"])
        patches = result["hardwarePatches"]
        assert len(patches) == (2 if key in ("ada", "rover") else 1)
        for faces in patches.values():
            assert faces and np.shape(faces)[1] == 3
            assert np.min(faces) >= 0 and np.max(faces) < len(result["points"])
        values = dict(result["metrics"])
        if n == 10:
            assert values == pytest.approx(dict(saved["metrics"]), rel=1e-6)
            assert result["meshId"] == saved["meshId"]
            assert patches == saved["hardwarePatches"]
        if key in ("rdimm", "picooler", "stellarator"):
            assert result["heatImbalance"] < 1e-5
            labels = np.asarray(result["labels"])
            assert set(labels) == set(range(1, len(model["fittedRegions"]) + 1))
            if key == "rdimm":
                volumes = np.bincount(labels, weights=result["volumes"]) / 1e9
                np.testing.assert_allclose(
                    volumes[1:], [8 * 99 * 1.3 * 38, 118.8 * 31.4 * 2, 8 * 139 * 2.5 * 34,
                                  8 * 139 * 0.4 * 34, 4 * 139 * 1.6 * 34], rtol=1e-6
                )
            temperature = np.asarray(next(f["values"] for f in result["fields"] if f["name"] == "Temperature"))
            nodes = np.unique(patches["z_max"])
            np.testing.assert_allclose(temperature[nodes], model["temperature"], atol=1e-7)
            power = values["Volumetric source power (W)"]
            if key == "stellarator":
                assert power == pytest.approx(26330, rel=0.02)
            else:
                volume_mm3 = 4 * 139 * 7.4 * 34 if key == "rdimm" else 15 * 16 * 2
                assert power == pytest.approx(model["bg"]["q"] * volume_mm3 * 1e-9)
            assert values["Peak above sink (K)"] > 0
            if n == 10:
                medium = values["Peak above sink (K)"]
            elif n == 13:
                assert values["Peak above sink (K)"] == pytest.approx(medium, rel=0.02)
        elif key == "ada":
            assert values["Clamp reaction (N)"] == pytest.approx(0.262, rel=0.01)
            assert values["Peak displacement (nm)"] > 0
        elif key == "webb":
            assert values["Peak above sink (K)"] == pytest.approx(2.6, abs=0.1)
            assert values["Peak displacement (nm)"] > 0
        elif key == "rover":
            assert result["currentImbalance"] < 1e-5
            assert values["Resistance (Ω)"] == pytest.approx(0.052, rel=0.01)
            assert values["Peak temperature (K)"] > model["temperature"]
        else:
            assert values["Natural frequency (Hz)"] > 0
            assert max(result["fields"][0]["values"]) == pytest.approx(1)
    with pytest.raises(ValueError, match="hardware mesh"):
        calculate(project=dict(model, grid=[12] * 3), solve=False)


def test_hardware_scaling():
    """Check squared voltage heating, thermal expansion and modal stiffness scaling."""
    for key in ("rover", "webb", "violin"):
        model = models[key]
        saved = dict(read_solution(root / "showcase/hardware" / (key + ".ofem"))["metrics"])
        if key == "rover":
            model = dict(model, voltage=model["voltage"] / 2)
            metric, ratio = "Joule power (W)", 0.25
        elif key == "webb":
            model = dict(model, bg=dict(model["bg"], q=model["bg"]["q"] / 2))
            metric, ratio = "Peak displacement (nm)", 0.5
        else:
            model = dict(model, solid=dict(model["solid"], young=model["solid"]["young"] * 4))
            metric, ratio = "Natural frequency (Hz)", 2
        changed = dict(calculate(project=model, solve=True)["metrics"])
        assert changed[metric] == pytest.approx(ratio * saved[metric], rel=1e-5)

@pytest.mark.parametrize("key", ["rdimm", "picooler", "stellarator"])
def test_fitted_materials(key):
    """Changing each region affects temperature without moving the heat source."""
    project = dict(models[key], grid=[8] * 3)
    reference = calculate(project=project, solve=True)
    metrics = dict(reference["metrics"])
    for i, region in enumerate(project["fittedRegions"]):
        regions = project["fittedRegions"].copy()
        regions[i] = dict(region, mat=dict(region["mat"], k=region["mat"]["k"] / 2))
        solved = calculate(project=dict(project, fittedRegions=regions), solve=True)
        changed = dict(solved["metrics"])
        assert changed["Volumetric source power (W)"] == pytest.approx(metrics["Volumetric source power (W)"])
        assert changed["Peak above sink (K)"] > metrics["Peak above sink (K)"]
        assert solved["meshId"] == reference["meshId"]
    with pytest.raises(ValueError, match="fitted mesh regions"):
        calculate(project=dict(project, fittedRegions=[]), solve=False)


@pytest.mark.parametrize("key,metric,ratio", [
    ("ada", "Clamp reaction (N)", 4),
    ("rover", "Resistance (Ω)", 0.5),
    ("violin", "Natural frequency (Hz)", 0.5),
])
def test_resize_preserves_patches(key, metric, ratio):
    model = dict(models[key], grid=[8]*3)
    reference = calculate(project=model, solve=True)
    scaled = calculate(project=dict(model, size=[2*x for x in model["size"]]), solve=True)
    assert scaled["hardwarePatches"] == reference["hardwarePatches"]
    assert dict(scaled["metrics"])[metric] == pytest.approx(ratio*float(dict(reference["metrics"])[metric]), rel=2e-5)
    with pytest.raises(ValueError, match="dimension"):
        calculate(project=dict(model, size=[x/5 for x in model["size"]]), solve=False)


@pytest.mark.parametrize("key", list(models))
def test_hardware_refinement_inherits_geometry(key):
    """Refinement preserves volume, thermal regions and loaded boundary area."""
    from optifem_studio.mesh import fitted_mesh

    model = models[key]
    size = np.array(model["size"])
    previous = 0
    for n in (13, 17, 22):
        grid = np.full(3, n)
        space, *_ = fitted_mesh(
            project=dict(model, grid=grid.tolist()), extent=size, size=size, grid=grid, spacing=size/grid,
            mode=model["physics"], layers=0, order=1, solids=[], budget=1000000, resources=None, cache=None,
        )
        assert space.cell_quality.min() > 0
        measurements = [space.measures.sum()]
        if space.heated is not None:
            measurements.append(space.measures[space.heated].sum())
            measurements.extend(np.bincount(space.regions, weights=space.measures))
        for face in space.patch_names:
            facets = space.boundary_facets[space.face_indices(name=face)]
            a, b, c = space.points[facets].transpose(1, 0, 2)
            measurements.append(np.linalg.norm(np.cross(b-a, c-a), axis=1).sum()/2)
        if n == 13:
            baseline = measurements
        else:
            assert len(space.cells) > previous
            np.testing.assert_allclose(measurements, baseline, atol=0, rtol=1e-8)
        previous = len(space.cells)


@pytest.mark.parametrize("key", list(engineering))
def test_engineering_cad_family(key):
    """Check each preset, CAD source, gallery surface and five selectable densities agree."""
    from optifem_studio.mesh import HARDWARE

    description = engineering[key]
    model = models[key]
    assert model["name"] == description["title"]
    scale = {"tunedtower": 400, "windwheel": 200, "fanjet": 10}.get(key, 1)
    np.testing.assert_allclose(model["size"], np.asarray(HARDWARE[key]["size"]) * scale)
    assert set(description["faces"]) == set(HARDWARE[key]["faces"])
    extension = "stl" if key == "lattice" else "step"
    assert (root / "showcase/engineering" / f"{key}.{extension}").stat().st_size > 0
    assets = root / "optifem_studio/assets"
    previous = 0
    for level, count in zip((8, 10, 13, 17, 22), description["cells"], strict=True):
        with np.load(assets / f"{key}-{level}.npz") as mesh:
            assert len(mesh["cells"]) == count > previous
            previous = count
            for face in description["faces"]:
                assert mesh["patch_" + face].any()
            if "cooling" in description:
                assert 0 < mesh["heated"].sum() < count
            if model.get("fittedRegions"):
                assert set(mesh["regions"]) == set(range(len(model["fittedRegions"])))
            if level == 10:
                assert (assets/f"{key}.f32").stat().st_size == 36*len(mesh["patch_"+next(iter(description["faces"]))])


def test_violin_mode_bank():
    """Keep the monitored eigenpair and provide every solved shape for the viewer."""
    project = dict(models["violin"], grid=[8]*3)
    options = dict(project["analysis"]["options"], mode=2, modeCount=4)
    project["analysis"] = dict(kind="modes", options=options)
    result = calculate(project=project, solve=True)
    modes = result["eigenmodes"]
    assert len(modes) == 4
    assert np.all(np.diff([mode["frequency"] for mode in modes]) > 0)
    assert result["activeMode"] == 2
    assert dict(result["metrics"])["Natural frequency (Hz)"] == modes[1]["frequency"]
    fixed = np.unique(result["hardwarePatches"]["x_min"])
    for mode in modes:
        shape = np.asarray(mode["shape"])
        assert shape.shape == (len(result["points"]), 3)
        assert np.linalg.norm(shape, axis=1).max() == pytest.approx(1)
        np.testing.assert_allclose(shape[fixed], 0, atol=1e-10)
    np.testing.assert_allclose(result["displacementNm"], np.asarray(modes[1]["shape"]) * max(project["size"]) * 10)
    options["modeCount"] = 9
    with pytest.raises(ValueError, match="Eigenmodes"):
        calculate(project=project, solve=True)


def test_turbofan_heat_paths(monkeypatch):
    """The gas heats the solid, coolant and shaft remove heat, and the bore stays fixed."""
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8192, False))
    model = models["fanjet"]
    result = calculate(project=model, solve=True)
    metrics = dict(result["metrics"])
    temperatures = result["filmTemperatures"]
    assert [temperatures[f"stage{i}"] for i in range(1, 6)] == [335, 415, 495, 1120, 850]
    assert metrics["Combustor liner into solid (W)"] > 0
    assert metrics["Turbine 1 into solid (W)"] > 0
    assert metrics["Blade coolant into solid (W)"] < 0
    assert metrics["Shaft into solid (W)"] < 0
    assert result["heatImbalance"] < 1e-6
    fixed = np.unique(result["hardwarePatches"]["z_max"])
    np.testing.assert_allclose(np.asarray(result["displacementNm"])[fixed], 0, atol=1e-7)
    assert metrics["Peak displacement (nm)"] > 0
    assert metrics["Peak von Mises (MPa)"] > 0
    warmer = dict(model, turbofan=dict(model["turbofan"], coolant=550))
    changed = calculate(project=warmer, solve=True)
    assert dict(changed["metrics"])["Blade coolant into solid (W)"] > metrics["Blade coolant into solid (W)"]
    with pytest.raises(ValueError, match="compression"):
        calculate(project=dict(model, turbofan=dict(model["turbofan"], discharge=200)), solve=False)


def test_turbofan_passage_meshes():
    """All five meshes retain the 28 separate passage walls and disjoint film patches."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    from OptiFEM import FunctionSpace

    for level in (8, 10, 13, 17, 22):
        with np.load(root / "optifem_studio/assets" / f"fanjet-{level}.npz") as data:
            space = FunctionSpace(points=data["points"], cells=data["cells"])
            assert space.cell_quality.min() >= 0.1
            assert np.sum([data[key] for key in data if key.startswith("patch_")], axis=0).max() == 1
            triangles = space.boundary_facets[data["patch_coolant"]]
            _, ids = np.unique(triangles.ravel(), return_inverse=True)
            edges = ids.reshape(-1, 3)
            graph = coo_matrix((np.ones(ids.size), (ids, np.roll(edges, 1, axis=1).ravel())))
            assert connected_components(graph, directed=False, return_labels=False) == 28


def test_axial_turbine_operating_points():
    """Check torque balance, shaft loading and the stationary limit."""
    model = next(
        row["model"] for row in catalog.values() if row["model"].get("analysis", {}).get("kind") == "axialStage"
    )
    settings = model["analysis"]["options"]
    result = calculate(project=model, solve=True)
    free = result["rotor"]
    omega = free["rpm"] * np.pi / 30
    assert free["torque"] == pytest.approx(settings["shaftDrag"] * omega)
    assert free["power"] * 1000 == pytest.approx(free["torque"] * omega)
    assert free["stall"] == pytest.approx(omega * free["inertia"] / free["timeConstant"])
    assert free["thrust"] == pytest.approx(280)
    fixed = np.unique(result["hardwarePatches"]["y_min"])
    np.testing.assert_allclose(np.asarray(result["displacementNm"])[fixed], 0, atol=1e-8)
    loaded = calculate(
        project=dict(model, analysis=dict(kind="axialStage", options=dict(settings, shaftDrag=0.28))), solve=True
    )
    assert 0 < loaded["rotor"]["rpm"] < free["rpm"]
    locked = calculate(
        project=dict(model, analysis=dict(kind="axialStage", options=dict(settings, prescribeSpeed=1, rpm=0))),
        solve=True,
    )
    assert locked["rotor"]["torque"] == pytest.approx(free["stall"])
    assert result["metricSources"]["Rotor speed (rpm)"] == "Shaft balance"
    assert locked["metricSources"]["Rotor speed (rpm)"] == "Prescribed"
    assert locked["metricSources"]["Rotor inlet swirl (m/s)"] == "Stator FEM"
    assert locked["rotor"]["power"] == 0
    assert "timeConstant" not in locked["rotor"]
    assert dict(locked["metrics"])["Peak displacement (nm)"] < dict(result["metrics"])["Peak displacement (nm)"]


def test_stator_turning():
    """Axial inflow acquires angular momentum only when the stator turns it."""
    from optifem_studio.rotor import stator_passage

    inputs = dict(span=0.32327, edge=0.0253, axial=180)
    straight = stator_passage(**inputs, angle=0, resolution=10)
    assert abs(straight["moment"]) < 1e-7
    for trace in straight["traces"]:
        assert np.ptp(np.array(trace["points"])[:, :2], axis=0).max() < 1e-4
    turned = stator_passage(**inputs, angle=54, resolution=10)
    refined = stator_passage(**inputs, angle=54, resolution=17)
    assert turned["flux"] == pytest.approx(straight["flux"])
    assert turned["moment"] > 0
    assert turned["moment"] == pytest.approx(refined["moment"], rel=0.02)
    for trace in turned["traces"]:
        points = np.array(trace["points"])
        assert np.all(np.diff(points[:, 2]) > 0)
        assert points[-1, 1] > 20000
    model = next(
        row["model"] for row in catalog.values() if row["model"].get("analysis", {}).get("kind") == "axialStage"
    )
    settings = dict(model["analysis"]["options"], vaneAngle=0)
    still = calculate(project=dict(model, analysis=dict(kind="axialStage", options=settings)), solve=True)["rotor"]
    assert still["rpm"] == still["torque"] == 0
    settings.pop("vaneAngle")
    settings.pop("rpm")
    settings.pop("prescribeSpeed")
    settings["density"] = settings.pop("rotorDensity")
    model = model.copy()
    del model["analysis"]
    legacy = calculate(project=dict(model, rotor=dict(settings, swirl=260)), solve=True)["rotor"]
    assert legacy["rpm"] == pytest.approx(9211.412, abs=0.1)


@pytest.mark.parametrize(
    "design,control,ratios",
    [
        ("windwheel", "windVelocity", {"Rotor speed (rpm)": 2, "Wind power captured (W)": 8, "Axial thrust (N)": 4}),
        ("tractioncore", "phaseCurrent", {"Electromagnetic torque (N·m)": 2, "Copper loss (W)": 4}),
        ("torsionmirror", "biasVolts", {"Mirror tilt (°)": 4, "Peak displacement (nm)": 4}),
    ],
)
def test_machine_response(design, control, ratios):
    model = models[design]
    settings = model["analysis"]
    options = settings["options"].copy()
    baseline = calculate(project=model, solve=True)
    options[control] *= 2
    changed = calculate(project=dict(model, analysis=dict(settings, options=options)), solve=True)
    readings = dict(changed["metrics"])
    for key, factor in ratios.items():
        assert readings[key] == pytest.approx(factor * dict(baseline["metrics"])[key], rel=1e-5)
    anchors = np.unique(changed["hardwarePatches"]["y_min"])
    np.testing.assert_allclose(np.asarray(changed["displacementNm"])[anchors], 0, atol=1e-7)
    if design == "windwheel":
        assert readings["Clamp reaction (N)"] == pytest.approx(readings["Axial thrust (N)"])
    if design == "torsionmirror":
        assert readings["Beam deflection (°)"] == pytest.approx(2 * readings["Mirror tilt (°)"])
        options.update(electrodeGap=2, biasVolts=200)
        with pytest.raises(ValueError, match="fixed-gap"):
            calculate(project=dict(model, analysis=dict(settings, options=options)), solve=True)


@pytest.mark.parametrize("design,source", [("tractioncore", "phaseCurrent"), ("windwheel", "windVelocity")])
def test_unpowered_shaft(design, source):
    model = models[design]
    analysis = model["analysis"]
    options = dict(analysis["options"], **{source: 0})
    result = calculate(project=dict(model, analysis=dict(analysis, options=options)), solve=True)
    shaft = result["rotor"]
    assert shaft["motion"] == "torque"
    assert shaft["rpm"] == shaft["startingTorque"] == 0
    assert np.isfinite([value for _, value in result["metrics"]]).all()
    np.testing.assert_allclose(result["displacementNm"], 0)


@pytest.mark.parametrize("load", [40, 100])
def test_motor_load_and_stall(load):
    model = models["tractioncore"]
    analysis = model["analysis"]
    options = dict(analysis["options"], loadTorque=load)
    result = calculate(project=dict(model, analysis=dict(analysis, options=options)), solve=True)
    shaft = result["rotor"]
    torque = dict(result["metrics"])["Electromagnetic torque (N·m)"]
    assert shaft["startingTorque"] == pytest.approx(max(0, torque - load))
    assert shaft["timeConstant"] == pytest.approx(shaft["inertia"] / options["motorDrag"])
    assert shaft["rpm"] * np.pi / 30 == pytest.approx(shaft["startingTorque"] / options["motorDrag"])


@pytest.mark.parametrize("design,source", [
    ("voicecoil", "coilAmps"), ("tunedtower", "groundAccel"), ("facemirror", "piezoVoltage"),
    ("chargepad", "primaryAmps"), ("recuperator", "benchTorque"), ("fluxgear", "loadAngle"),
])
def test_assembly_drives(design, source):
    """Check zero excitation, power balances and the quantities used for motion."""
    from copy import deepcopy

    model = deepcopy(models[design])
    options = model["analysis"]["options"]
    result = calculate(project=model, solve=True)
    metrics = dict(result["metrics"])
    assert metrics["Peak displacement (nm)"] > 0
    if design == "recuperator":
        speed = result["rotor"]["rpm"] * np.pi / 30
        assert options["benchTorque"] * speed == pytest.approx(
            metrics["Recovered power (W)"] + metrics["Generator loss (W)"] + options["bearingDrag"] * speed**2
        )
    elif design == "fluxgear":
        assert metrics["Input speed (rpm)"] == pytest.approx(-4 * result["rotor"]["rpm"])
        assert metrics["Output power (W)"] == pytest.approx(
            metrics["Output torque (N·m)"] * metrics["Rotor speed (rpm)"] * np.pi / 30
        )
    elif design == "chargepad":
        assert metrics["Link efficiency (%)"] == pytest.approx(
            100 * metrics["Delivered power (W)"] / (metrics["Delivered power (W)"] + metrics["Copper loss (W)"])
        )
        assert metrics["Clamp reaction (N)"] == pytest.approx(abs(metrics["Mean axial force (N)"]))
    elif design == "facemirror":
        assert metrics["Reflected wavefront PV (nm)"] == pytest.approx(
            options["lightNm"] * metrics["Wavefront PV (waves)"]
        )
    elif design == "tunedtower":
        assert metrics["Roof amplitude (mm)"] < metrics["Bare roof amplitude (mm)"]
        roof, real, imag = result["assemblyResponse"]
        assert np.hypot(real - roof, imag) == pytest.approx(1000 * metrics["Damper stroke (mm)"])
        options["massRatio"] = 0
        bare = dict(calculate(project=model, solve=True)["metrics"])
        assert bare["Roof amplitude (mm)"] == pytest.approx(metrics["Bare roof amplitude (mm)"])
    else:
        assert result["driveFrequency"] == options["excitationHz"]
        assert result["assemblyResponse"][0] == pytest.approx(metrics["Coil stroke (µm)"])
        assert metrics["Coil force (N)"] == pytest.approx(options["forceFactor"] * options[source])
    options[source] = 0
    idle = calculate(project=model, solve=True)
    assert idle.get("rotor", {}).get("rpm", 0) == 0
    assert "driveFrequency" not in idle
    assert not np.any(idle["displacementNm"])


@pytest.mark.parametrize("level", [8, 10, 13, 17, 22])
def test_chargepad_boundaries(level):
    """Check that the support and winding follow the intended CAD rings."""
    from OptiFEM import FunctionSpace

    with np.load(root / "optifem_studio" / "assets" / f"chargepad-{level}.npz") as data:
        mesh = FunctionSpace(points=data["points"], cells=data["cells"])
        faces = mesh.points[mesh.boundary_facets] * 1000
        fixed, driven = data["patch_y_min"], data["patch_z_min"]
        assert not (fixed & driven).any()
        assert np.allclose(faces[driven, :, 2], -4)
        # Uniform refinement bisects the chords of the circular boundary.
        radii = np.linalg.norm(faces[:, :, :2], axis=2)
        assert radii[fixed].min() > 76.8
        assert radii[driven].min() > 21.7
        assert radii[driven].max() <= 62.0001
        areas = mesh.boundary_measures * 1e6
        assert areas[fixed].sum() == pytest.approx(np.pi * (2 * (80**2 - 77**2) + 2 * 80 * 8), rel=0.01)
        assert areas[driven].sum() == pytest.approx(np.pi * (62**2 - 22**2), rel=0.01)


@pytest.mark.parametrize("mode", ["heat", "current", "static", "joule"])
def test_fitted_transport(mode):
    """Reuse a rotor mesh with the shaft and tip patches in different roles."""
    project = dict(models["blisk"], name="User solid", grid=[8]*3, physics=mode, sink="z_min")
    project.pop("analysis", None)
    if mode != "heat":
        project["contacts"] = {"terminal": "y_min", "ground": "z_min"}
    if mode == "heat":
        project["bg"] = dict(project["bg"], q=1000)
    if mode == "joule":
        project["structural"] = dict(young=205, poisson=0.3, clamp="y_min", expansion=12)
    result = calculate(project=project, solve=True)
    shaft, tips = (np.unique(result["hardwarePatches"][key]) for key in ("y_min", "z_min"))
    fields = {field["name"]: np.asarray(field["values"]) for field in result["fields"]}
    if mode != "heat":
        np.testing.assert_allclose(fields["Potential"][shaft], project["voltage"], atol=1e-8)
        np.testing.assert_allclose(fields["Potential"][tips], 0, atol=1e-8)
    if mode in ("heat", "joule"):
        np.testing.assert_allclose(fields["Temperature"][tips], project["temperature"], atol=1e-7)
        assert fields["Temperature"].max() > project["temperature"]
    if mode == "joule":
        np.testing.assert_allclose(np.asarray(result["displacementNm"])[shaft], 0, atol=1e-7)
        assert np.max(np.abs(result["displacementNm"])) > 0


def test_fitted_incompatible_boundaries():
    project = dict(models["blisk"], physics="current", contacts={"terminal":"y_min", "ground":"y_min"})
    project.pop("analysis", None)
    with pytest.raises(ValueError, match="different fitted surfaces"):
        calculate(project=project, solve=False)
    # The wind rotor has shared nodes between the support and loading patches.
    project.update(hardware="windwheel", contacts={"terminal":"y_min", "ground":"z_min"})
    with pytest.raises(ValueError, match="hardware physics"):
        calculate(project=project, solve=False)


def test_rotating_thermal_strain():
    """Combine the two vector loads before evaluating equivalent stress."""
    project = dict(catalog["Jet turbine rotor"]["model"], grid=[8]*3)
    load = dict(power=1e5, conductivity=15, reference=300, expansion=12)
    cold = calculate(project=project, solve=True)
    hot = calculate(project=dict(project, thermalLoad=load), solve=True)
    passive = calculate(project=dict(project, thermalLoad=dict(load, expansion=0)), solve=True)
    temperature = np.asarray(next(f["values"] for f in hot["fields"] if f["name"] == "Temperature"))
    shaft = np.unique(hot["hardwarePatches"]["y_min"])
    np.testing.assert_allclose(temperature[shaft], 300)
    assert temperature.max() > 300
    np.testing.assert_allclose(passive["displacementNm"], cold["displacementNm"])
    np.testing.assert_allclose(np.asarray(hot["displacementNm"])[shaft], 0, atol=1e-8)
    assert dict(hot["metrics"])["Peak temperature (K)"] == pytest.approx(temperature.max())
    assert dict(hot["metrics"])["Peak von Mises (MPa)"] != pytest.approx(dict(cold["metrics"])["Peak von Mises (MPa)"])
    with pytest.raises(ValueError):
        calculate(project=dict(project, thermalLoad=dict(load, conductivity=-1)), solve=False)
