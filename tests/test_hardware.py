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
models = {row["model"]["hardware"]: row["model"] for row in catalog.values() if row["model"].get("hardware")}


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
                assert power == pytest.approx(53, rel=0.02)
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


engineering = json.loads((root / "frontend/src/engineeringHardware.json").read_text())


@pytest.mark.parametrize("key", list(engineering))
def test_engineering_cad_family(key):
    """Check each preset, CAD source, gallery surface and five selectable densities agree."""
    from optifem_studio.mesh import HARDWARE

    description = engineering[key]
    model = models[key]
    assert model["name"] == description["title"]
    assert model["size"] == HARDWARE[key]["size"]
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
