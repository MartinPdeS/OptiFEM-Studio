"""The engineering gallery must reproduce its editable presets and saved fields."""

import json
from collections import Counter
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
import pytest
from optifem_studio.automation import read_solution
from optifem_studio.batch import read_project

root = Path(__file__).resolve().parents[1]
catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
entries = [entry for entry in catalog.values() if "refinement" in entry]


def test_engineering_collections():
    counts = Counter(entry["category"] for entry in entries)
    counts["Photonics"] += counts.pop("Fibers")
    for category in ("Electrical", "Photonics", "Maxwell", "Mechanics", "Transport", "Coupled", "Thermal"):
        assert counts[category] >= 10
    assert counts["Magnetics"] and counts["Acoustics"] and counts["Multiphysics"]


@pytest.mark.parametrize("entry", entries, ids=[entry["name"] for entry in entries])
def test_engineering_project(entry):
    (study,) = entry["studies"]
    assert entry["verified"]
    assert study["plan"]["axes"][0]["count"] >= 8
    slug = study["id"]
    directory = root / "showcase/engineering" / slug
    reference = json.loads((directory / "refinement.json").read_text())
    assert reference == entry["refinement"]
    archive = directory / f"{slug}.ofem"
    assert read_project(path=archive) == entry["model"]
    result = read_solution(archive)
    assert (
        result["verification"]["passed"] or result["verification"].get("reason") == "No applicable numerical evidence"
    )
    level = reference["levels"][1]
    quantity = reference["quantity"]
    measured = dict(result.get("observables", result["metrics"]))[quantity]
    assert measured == pytest.approx(level["value"], rel=1e-8, abs=0)
    assert len(result["cells"]) == level["cells"]
    piece = ElementTree.parse(archive.with_suffix(".vtu")).find("UnstructuredGrid/Piece")
    assert int(piece.get("NumberOfPoints")) == len(result["points"])
    assert int(piece.get("NumberOfCells")) == level["cells"]
    indices = piece.find("Cells/DataArray[@Name='connectivity']")
    np.testing.assert_array_equal(np.fromstring(indices.text, dtype=int, sep=" "), np.ravel(result["cells"]))
    for field in result["fields"]:
        assert np.isfinite(field["values"]).all()
