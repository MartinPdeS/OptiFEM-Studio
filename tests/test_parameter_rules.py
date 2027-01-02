"""Engineering parameter contracts across templates and authored models."""

import json
import math
from pathlib import Path

import pytest

from optifem_studio.builder import calculate
from optifem_studio.physics import manifest, parameter_warnings, settings


def test_analysis_contracts():
    controls = manifest["controls"]
    assert manifest["parameterRules"].keys() <= controls.keys()
    for key, rule in manifest["parameterRules"].items():
        if "recommended" in rule:
            low, high = rule["recommended"]
            _, _, default, minimum, maximum, *_ = controls[key]
            assert minimum <= low <= default <= high <= maximum, key
            assert rule["caution"]
    for kind, spec in manifest["models"].items():
        _, defaults = settings(dict(format=spec["dimension"], analysis=dict(kind=kind)))
        assert not parameter_warnings(defaults), kind


def test_prescribed_speed():
    project = dict(format=3, analysis=dict(kind="axialStage", options={"rpm": 100000}))
    _, options = settings(project)
    assert not parameter_warnings(options)
    project["analysis"]["options"]["prescribeSpeed"] = 1
    _, options = settings(project)
    assert "small-deformation" in parameter_warnings(options)[0]
    for invalid in (-1, float("nan"), float("inf"), True):
        project["analysis"]["options"]["rpm"] = invalid
        with pytest.raises(ValueError, match="Shaft speed"):
            settings(project)


def test_edit_example_speed():
    catalog = Path(__file__).parents[1] / "frontend/src/generated-examples.json"
    project = json.loads(catalog.read_text())["Jet turbine rotor"]["model"]
    project["name"] = "Custom high speed rotor"
    project["analysis"]["options"].update(prescribeSpeed=1, rpm=100000)
    result = calculate(project=project, solve=True)
    metrics = dict(result["metrics"])
    assert metrics["Rotor speed (rpm)"] == pytest.approx(100000)
    assert math.isfinite(metrics["Peak displacement (nm)"])
    assert "small-deformation" in result["parameterWarnings"][0]
    assert "Peak displacement" in result["parameterWarnings"][1]


@pytest.mark.parametrize(
    "kind, options, reason",
    [
        ("chargepad", dict(windingOhm=0, loadOhm=0, reactanceOhm=0), "impedance"),
        ("recuperator", dict(regenDrag=0, bearingDrag=0), "damping"),
        ("impact", dict(window=50, pulse=51), "observation"),
        ("impact", dict(window=50, pulse=1, frames=40), "four time steps"),
        ("axialStage", dict(vaneAngle=61), "stator passage"),
    ],
)
def test_incompatible_settings(kind, options, reason):
    with pytest.raises(ValueError, match=reason):
        settings(dict(format=3, analysis=dict(kind=kind, options=options)))
