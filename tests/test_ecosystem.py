"""Regression checks for the local ecosystem audit."""

import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys

# Load the checkout tool without putting the source package ahead of the installed wheel.
audit = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools/ecosystem.py"))
inspect_sources = audit["inspect_sources"]
inventory = audit["inventory"]


def test_engine_references(tmp_path):
    module = tmp_path / "example.py"
    module.write_text(
        "import OptiFEM as f\nfrom OptiFEM.exchange import read_mphtxt as load\nfrom unrelated import SolverPlan\nf.solve_modes()\n"
    )
    refs, _ = inspect_sources(
        tmp_path, {"read_mphtxt", "SolverPlan", "solve_modes"}, {"read_mphtxt": "OptiFEM.exchange"}
    )
    assert set(refs) == {"read_mphtxt", "solve_modes"}


def test_external_validation(tmp_path):
    root = Path(__file__).resolve().parents[1]
    examples = root / "examples"
    shutil.copytree(examples / "directional-coupler", tmp_path / "directional-coupler")
    shutil.copy(examples / "schema-fields.json", tmp_path)
    (tmp_path / "studies").mkdir()
    for key in inventory(tmp_path)["studies"]:
        for suffix in ("json", "webp"):
            shutil.copy(examples / "studies" / f"{key}.{suffix}", tmp_path / "studies")
    source = json.loads((examples / "validation.json").read_text())
    name = "Directional coupler"
    records = tmp_path / "validation.json"
    records.write_text(json.dumps({name: source[name]}))
    cmd = [sys.executable, str(root / "tools/compile_examples.py"), "--validate-only"]
    env = {**os.environ, "OPTIFEM_EXAMPLES": str(tmp_path)}
    subprocess.run(cmd, env=env, check=True)
    assert list(inventory(tmp_path)["models"]) == ["directional-coupler"]
    records.write_text("{}")
    result = subprocess.run(cmd, env=env, text=True, capture_output=True)
    assert result.returncode and name in result.stderr
