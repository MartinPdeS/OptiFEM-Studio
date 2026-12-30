"""Provenance stays portable across checkouts and distinguishes changed inputs."""

import json
from pathlib import Path
import subprocess
import sys

from fastapi.testclient import TestClient
import pytest

from optifem_studio.batch import read_project, solve_archive
from optifem_studio.environment import runtime_manifest, source_digest
from optifem_studio.execution import Model
from optifem_studio.studio import create_app


def test_portable_build_identity(tmp_path):
    roots = [tmp_path / name for name in ("original", "copy")]
    for root in roots:
        root.mkdir()
        (root / "solver.py").write_text("value = 1")
    assert source_digest(roots[0]) == source_digest(roots[1])
    (roots[1] / "solver.py").write_text("value = 2")
    assert source_digest(roots[0]) != source_digest(roots[1])


def test_environment_drift(tmp_path, monkeypatch):
    project = read_project(path=Path(__file__).parent / "compatibility/v1.0/volume.ofem")
    monkeypatch.setenv("OMP_NUM_THREADS", "1")
    run = Model(project=project).solve()
    archive = tmp_path / "study.ofem"
    data = solve_archive(project=project, output=archive)
    with TestClient(create_app()) as client:
        saved = client.get("/api/runtime").json()
    assert data["runtime"] == saved == run.record()["runtime"]
    assert len(saved["fingerprint"]) == 64
    path = tmp_path / "environment.json"
    path.write_text(json.dumps(saved))
    command = [sys.executable, "-m", "optifem_studio.environment", "--check", str(path)]
    subprocess.run(command, check=True)
    monkeypatch.setenv("OMP_NUM_THREADS", "2")
    assert run.record()["runtime"] == saved
    assert runtime_manifest()["fingerprint"] != saved["fingerprint"]
    mismatch = subprocess.run(command, text=True, capture_output=True)
    assert mismatch.returncode == 1 and "OMP_NUM_THREADS" in mismatch.stderr
    assert read_project(path=archive) == project
    with pytest.raises(ValueError, match="runtime"):
        solve_archive(project=project, output=archive, resume=True)
