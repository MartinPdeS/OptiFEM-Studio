"""Integration checks for the packaged engineering controls, fields and histories."""

from pathlib import Path
import json

import numpy as np
import pytest

from optifem_studio.builder import calculate
from optifem_studio.physics import manifest

catalog = json.loads((Path(__file__).parents[1] / "frontend/src/generated-examples.json").read_text())
devices = {
    entry["model"]["analysis"]["kind"]: entry["model"]
    for entry in catalog.values()
    if "analysis" in entry["model"]
    and manifest["models"][entry["model"]["analysis"]["kind"]]["adapter"]
    in ("devices", "structural", "coupled_devices")
}


@pytest.mark.parametrize("kind", sorted(devices))
def test_device_example(kind):
    project = devices[kind]
    result = calculate(project=project, solve=True)
    spec = manifest["models"][kind]
    assert set(project["analysis"]["options"]) == set(spec["controls"])
    readings = dict(result.get("observables", result["metrics"]))
    assert list(readings) == spec["metrics"]
    assert np.isfinite(list(readings.values())).all()
    size = len(result["cells"] if project["format"] == 2 else result["points"])
    for field in result["fields"]:
        assert len(field["values"]) == size
        assert np.isfinite(field["values"]).all()
    for evidence in result.get("physicalChecks", {}).values():
        assert evidence["value"] <= evidence["limit"]
    if kind in ("electrode", "pack", "induction", "ultrasound", "sonication", "sloshing"):
        timeline = result["timeline"]
        frames = np.asarray(timeline["samples"][0])
        assert frames.shape[1] == size and len(frames) >= 20
        assert timeline["duration"] > 0
        np.testing.assert_allclose(frames[-1], result["fields"][0]["values"], atol=1e-8)
        if timeline["harmonic"]:
            np.testing.assert_allclose(frames[0], -frames[len(frames) // 2], atol=1e-8)
        else:
            assert frames[-1].mean() > frames[0].mean()
    if kind == "pack":
        o = project["analysis"]["options"]
        expected = o["initialFill"] + 100 * o["busCurrent"] * o["chargeTime"] / (
            len(project["items"]) * o["ampHours"] * 3600
        )
        assert readings["Mean charge (%)"] == pytest.approx(expected)
    if kind == "driveTrain":
        assert readings["Torque (N·m)"] > 0
        assert readings["Shaft power (W)"] == pytest.approx(
            readings["Torque (N·m)"] * project["analysis"]["options"]["rotorRate"] * np.pi / 30
        )
    if kind == "fracture":
        assert min(result["fields"][0]["values"]) >= 0
        assert max(result["fields"][0]["values"]) <= 1


@pytest.mark.parametrize("kind", ["junction", "pack", "induction", "driveTrain"])
def test_missing_device_geometry(kind):
    with pytest.raises(ValueError, match="rotor|cell|n-type"):
        calculate(project=dict(devices[kind], items=[]), solve=True)
