"""Reproduce the five engineering studies and their worker protocol."""

import json
from pathlib import Path
import subprocess
import sys
import numpy as np
import pytest
from fastapi.testclient import TestClient
from optifem_studio.flagships import STUDIES, run_flagship, export_study
from optifem_studio.studio import create_app

pytest.importorskip("OptiFEM.engineering")


@pytest.mark.parametrize("name", STUDIES)
def test_reference_and_history(name):
    result = run_flagship(project=dict(study=name))
    assert result["passed"], result["checks"]
    assert len(result["levels"]) >= 3
    assert all(c["passed"] == (c["error"] <= c["limit"]) for c in result["checks"])
    assert all(a["resolution"] < b["resolution"] for a, b in zip(result["levels"], result["levels"][1:]))
    json.dumps(result, allow_nan=False)
    files = export_study(report=result)
    assert len(files["csv"].splitlines()) == 1 + len(result["levels"])
    assert "Verification" in files["html"]
    compile(files["python"], name + ".py", "exec")
    if name == "router":
        assert result["metrics"]["Final loss"] < result["metrics"]["Initial loss"]
        assert min(result["channels"][-1]) > 70
        assert np.max(abs(np.subtract(result["channels"][-1], result["reference"]))) < 5


def test_checkpoint_and_stream():
    with TestClient(create_app()) as client:
        with client.websocket_connect("/api/run") as ws:
            ws.send_json(dict(action="flagship", project=dict(study="router", value=2)))
            states = []
            while True:
                data = ws.receive_json()
                assert "error" not in data, data
                if "sample" in data:
                    states.append(data["sample"])
                if "result" in data:
                    assert "html" in data["result"]["files"]
                    break
    assert len(states) == 3
    resumed = run_flagship(project=dict(study="router", value=1, checkpoint=states[1]))
    np.testing.assert_allclose(resumed["checkpoint"]["variables"], states[2]["variables"])
    np.testing.assert_allclose(resumed["channels"], data["result"]["channels"])


def test_failed_target_replay(tmp_path):
    result = run_flagship(project=dict(study="phase", target=0.001))
    assert not result["passed"]
    files = export_study(report=result)
    script = tmp_path / "replay.py"
    script.write_text(files["python"], encoding="utf-8")
    subprocess.run([sys.executable, str(script)], cwd=tmp_path, check=True)
    assert "❌ Review" in Path(tmp_path, "phase.html").read_text(encoding="utf-8")


@pytest.mark.parametrize(
    "options",
    [
        dict(study="invalid"),
        dict(study="flow", target=float("nan")),
        dict(study="particle", value=True),
        dict(study="taper", value=0),
        dict(study="router", value=2.1),
        dict(study="router", checkpoint={"format": "router-1", "variables": [1]}),
    ],
)
def test_bad_request(options):
    with pytest.raises(ValueError):
        run_flagship(project=options)
