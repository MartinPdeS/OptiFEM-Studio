"""Check the distributed projects and grids against the editable gallery."""

import json
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
import pytest

from optifem_studio.automation import read_solution
from optifem_studio.batch import read_project

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
tunnels = [entry for entry in catalog.values() if "mesh_reference" in entry]


@pytest.mark.parametrize("entry", tunnels, ids=[entry["name"] for entry in tunnels])
def test_wind_tunnel_archive(entry):
    (study,) = entry["studies"]
    assert entry["verified"]
    assert study["plan"]["axes"][0]["count"] == 8
    slug = study["id"].removesuffix("-drag")
    archive = root / "showcase/wind-tunnels" / f"{slug}.ofem"
    assert read_project(path=archive) == entry["model"]
    result = read_solution(archive)
    assert result["verification"]["passed"]
    assert min(result["quality"]) > 0
    coarse, preset, fine = entry["mesh_reference"]
    assert coarse["triangles"] < preset["triangles"] < fine["triangles"]
    assert result["resolution"] == preset["resolution"]
    assert len(result["cells"]) == preset["triangles"]
    values = dict(result["observables"])
    assert values["Flux mismatch (%)"] < 0.01
    for label in ("Drag", "Lift"):
        assert values[f"{label} (µN/m)"] == pytest.approx(preset[label.lower()], abs=1e-5)

    piece = ElementTree.parse(archive.with_suffix(".vtu")).find("UnstructuredGrid/Piece")
    assert int(piece.get("NumberOfCells")) == len(result["cells"])
    assert int(piece.get("NumberOfPoints")) == len(result["points"])
    indices = piece.find("Cells/DataArray[@Name='connectivity']")
    np.testing.assert_array_equal(np.fromstring(indices.text, dtype=int, sep=" "), np.ravel(result["cells"]))
    # Thin inclined parts can break into pieces even when flux balances.
    # For a connected planar fluid mesh Euler gives V - E + F = 1 - holes.
    obstacles = {
        "bridge-crosswind": 1,
        "express-train": 1,
        "slotted-flaps": 4,
        "stator-cascade": 4,
        "racing-yacht": 2,
        "finned-radiator": 12,
    }
    if slug in obstacles:
        cells = np.asarray(result["cells"])
        edges = cells[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2)
        edge_count = len(np.unique(np.sort(edges, axis=1), axis=0))
        assert len(np.unique(cells)) - edge_count + len(cells) == 1 - obstacles[slug]

    for label in ("Speed [mm/s]", "Pressure [Pa]"):
        field = piece.find(f"CellData/DataArray[@Name='{label}']")
        array = np.fromstring(field.text, sep=" ")
        assert len(array) == preset["triangles"]
        assert np.isfinite(array).all()
