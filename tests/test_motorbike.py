"""Geometry and flow regression checks for the imported OpenFOAM motorcycle."""

import json
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
from OptiFEM import FunctionSpace
import pytest

from optifem_studio.automation import read_solution
from optifem_studio.batch import read_project
from optifem_studio.builder import calculate


@pytest.fixture
def motorcycle():
    catalog = Path(__file__).resolve().parents[1] / "frontend/src/generated-examples.json"
    return json.loads(catalog.read_text(encoding="utf-8"))["Motorcycle wind tunnel"]["model"]


@pytest.mark.parametrize("grid, cells, faces", [([16, 6, 6], 4884, 1200), ([20, 8, 8], 10738, 2400), ([25, 10, 10], 21861, 4400),
    ([32, 13, 13], 29772, 6600), ([40, 17, 17], 41700, 9200)])
def test_motorbike_air_domain(motorcycle, grid, cells, faces, monkeypatch):
    """Check that the internal wall closes and the stationary bike excludes air."""
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (16384, False))
    result = calculate(project=dict(motorcycle, grid=grid), solve=faces == 1200)
    mesh = FunctionSpace(points=np.asarray(result["points"]) * 1e-6, cells=np.asarray(result["cells"]))
    assert len(mesh.cells) == cells
    assert min(mesh.cell_quality) > 0.03
    extent = np.array([5.0, 2.0, 2.0])
    np.testing.assert_allclose(np.ptp(mesh.points, axis=0), extent)
    assert 0.96 < mesh.measures.sum() / np.prod(extent) < 0.98
    boundary = mesh.boundary_facets
    wall = boundary[(np.abs(mesh.points[boundary]) < extent / 2 - 1e-10).all(axis=(1, 2))]
    assert len(wall) == faces
    edges = np.sort(wall[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), axis=1)
    assert np.all(np.unique(edges, axis=0, return_counts=True)[1] == 2)
    if faces == 1200:
        speed = next(field for field in result["fields"] if field["name"] == "Speed")
        assert np.max(np.abs(np.asarray(speed["values"])[wall])) < 1e-12
        metrics = dict(result["metrics"])
        assert metrics["Flux imbalance (%)"] < 0.001
        assert metrics["Pressure span (Pa)"] == pytest.approx(7.612e-8, rel=0.01)


def test_motorbike_memory_limit(motorcycle, monkeypatch):
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8192, False))
    project = dict(motorcycle, grid=[40, 17, 17], ramPercent=5)
    with pytest.raises(ValueError, match="41,700 tetrahedra"):
        calculate(project=project, solve=False)
    result = calculate(project={**project, "ramPercent": 80}, solve=False)
    assert len(result["cells"]) == 41700


def test_motorbike_unsupported_grid(motorcycle):
    with pytest.raises(ValueError, match="motorcycle mesh"):
        calculate(project=dict(motorcycle, grid=[18, 8, 8]), solve=False)


def test_motorbike_archive(motorcycle):
    """The saved Studio solution and portable grid must match the editable preset."""
    archive = Path(__file__).resolve().parents[1] / "showcase/motorbike-3d/motorbike.ofem"
    assert read_project(path=archive) == motorcycle
    result = read_solution(archive)
    assert dict(result["metrics"])["Pressure span (Pa)"] == pytest.approx(7.6484e-8, rel=0.001)
    assert {"Speed", "Pressure"} <= {field["name"] for field in result["fields"]}
    piece = ElementTree.parse(archive.with_suffix(".vtu")).find("UnstructuredGrid/Piece")
    assert int(piece.get("NumberOfCells")) == len(result["cells"]) == 10738
    connectivity = piece.find("Cells/DataArray[@Name='connectivity']")
    np.testing.assert_array_equal(np.fromstring(connectivity.text, dtype=int, sep=" "), np.ravel(result["cells"]))


def test_editable_tunnel_wall(motorcycle):
    """Removing the bike restores the full volume. Replacement solids displace air."""
    del motorcycle["windTunnel"]
    motorcycle["wallObjects"] = True
    motorcycle["grid"] = [12, 6, 6]
    capacity = np.prod(motorcycle["size"], dtype=float)
    empty = calculate(project=motorcycle, solve=False)
    assert sum(empty["volumes"]) == pytest.approx(capacity)
    motorcycle["items"] = [
        dict(kind="box", op="layer", name="Replacement", center=[0, 0, 0], size=[1e6] * 3, mat=motorcycle["bg"])
    ]
    result = calculate(project=motorcycle, solve=True)
    assert sum(result["volumes"]) == pytest.approx(capacity - 1e18)
    assert dict(result["metrics"])["Drag (N)"] > 0
    points = np.asarray(result["points"])
    wall = np.max(abs(points), axis=1) <= 5e5 + 1e-6
    assert wall.any()
    speed = next(field for field in result["fields"] if field["name"] == "Speed")
    np.testing.assert_allclose(np.asarray(speed["values"])[wall], 0, atol=1e-12)


def test_motorcycle_instances(motorcycle):
    """Rigid poses preserve volume and uniform scale changes it cubically."""
    pytest.importorskip("gmsh")
    motorcycle["grid"] = [16, 6, 6]
    capacity = np.prod(motorcycle["size"], dtype=float)
    displaced = capacity - sum(calculate(project=motorcycle, solve=False)["volumes"])
    motorcycle["bodyInstances"] = [
        dict(offset=[0, side * 480000, 0], angle=8, scale=0.45) for side in (-1, 1)
    ]
    result = calculate(project=motorcycle, solve=False)
    assert capacity - sum(result["volumes"]) == pytest.approx(2 * 0.45**3 * displaced, rel=1e-8)
    motorcycle["bodyInstances"][1]["offset"] = [0, -480000, 0]
    with pytest.raises(ValueError, match="Separate"):
        calculate(project=motorcycle, solve=False)
