"""Regression tests for the shipped catalog and its capture records."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import pytest
import yaml
import optifem_studio

root = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("change", ["model", "plot", "image", "study", "metric", "camera", "parallel", "density", "zoom", "mesh", "mesh_opacity"])
def test_stale_catalog(tmp_path, change):
    """A changed definition or image must not pass the offline build check."""
    target = tmp_path / "thermal-vias"
    shutil.copytree(root / "examples/thermal-vias", target)
    shutil.copy(root / "examples/schema-fields.json", tmp_path)
    (tmp_path / "studies").mkdir()
    for path in (root / "examples/studies").glob("thermal-vias.*"):
        shutil.copy(path, tmp_path / "studies")
    source = target / "example.yml"
    data = yaml.safe_load(source.read_text())
    plot = data["visualization"]["plots"]["solution"]
    if change == "model":
        data["model"]["grid"][0] += 1
    elif change == "plot":
        plot["palette"] = "Ocean"
    elif change == "image":
        shutil.copy(target / "mesh.webp", target / "geometry.webp")
    elif change == "study":
        data["studies"][0]["plan"]["axes"][0]["low"] += 0.001
    elif change == "metric":
        data["validation"]["metrics"] = [dict(name="Peak temperature (K)", expected=300, tolerance=-1)]
    elif change == "parallel":
        plot["direction"] = [0, 0, 1]
    elif change == "density":
        plot["density"] = 0
    elif change == "mesh":
        plot["mesh"] = "false"
    elif change == "mesh_opacity":
        plot["mesh_opacity"] = 1.1
    elif change == "zoom":
        plot["zoom"] = 0
    else:
        plot["camera"] = "invalid"
    source.write_text(yaml.safe_dump(data))
    result = subprocess.run(
        [sys.executable, "tools/compile_examples.py", "--check"],
        cwd=root,
        env={**os.environ, "OPTIFEM_EXAMPLES": str(tmp_path)},
        capture_output=True,
        text=True,
    )
    assert result.returncode
    if change in {"mesh", "mesh_opacity"}:
        assert ("boolean overlay" if change == "mesh" else "Expected mesh_opacity") in result.stderr
        return
    if change in {"parallel", "density", "zoom"}:
        assert {"parallel": "parallel to up", "density": "Invalid streamline density", "zoom": "Invalid camera zoom"}[change] in result.stderr
        return
    assert any(
        reason in result.stderr
        for reason in ("Stale study preview", "Stale model preview", "Invalid metric check", "Invalid slice or camera")
    ), result.stderr


def test_catalog_images():
    """Each image URL resolves in the packaged gallery, including standalone study dashboards."""
    package = Path(optifem_studio.__file__).parent
    models = json.loads((root / "frontend/src/generated-examples.json").read_text())
    studies = json.loads((root / "frontend/src/generated-studies.json").read_text())
    for item in models.values():
        expected = {"solution"} if item["kind"] == "guided" else {"geometry", "mesh", "solution"}
        assert set(item["images"]) == expected
        studies.extend(item["studies"])
        for url in item["images"].values():
            assert (package / url.split("?")[0].lstrip("/")).is_file()
    assert len({study["id"] for study in studies}) == len(studies)
    for study in studies:
        assert (package / study["image"].split("?")[0].lstrip("/")).is_file()
