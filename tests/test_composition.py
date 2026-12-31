"""Planar typed coupling with independently refined subproblems."""

import json
import pytest
import numpy as np
from optifem_studio.builder import calculate


@pytest.fixture
def section():
    material = dict(n=1.44, loss=0, k=1.4, dn=0, q=0, sigma=1, eps=1, r=0)
    core = dict(material, n=1.8, loss=1e-5, dn=1e-4, expansion=20)
    wall = dict(type="fixed", value=293.15, ambient=293.15)
    return dict(
        format=2,
        name="Feedback",
        w=4,
        h=3,
        bg=material,
        items=[dict(name="Core", kind="rectangle", op="layer", x=0, y=0, w=1.5, h=0.75, mat=core, points=[])],
        physics=dict(optical=True, heat=True, electric="off"),
        bc=dict(left=None, bottom=None, electric=[wall] * 4, heat=[wall] * 4),
        study=dict(res=10, count=1, wavelength=1550, target=1.7, order=1),
        composition=dict(
            power=0.01,
            bath=293.15,
            mechanics=True,
            motion="move",
            clamp="y_min",
            transfer="conservative",
            heatRefine=True,
            solidRefine=True,
            method="anderson",
            tolerance=1e-6,
            iterations=40,
            relaxation=1,
            retry=True,
            duration=0,
            steps=2,
            heatSteps=2,
            laws=[],
        ),
    )


def test_feedback_section(section):
    preview = calculate(project=section, solve=False)
    assert preview["opticalBudget"]["estimatedMiB"] > 0
    data = calculate(project=json.loads(json.dumps(section)), solve=True)
    metrics = dict(data["observables"])
    assert metrics["Peak displacement (nm)"] > 0
    assert metrics["Transfer mismatch (%)"] < 0.001
    assert metrics["Peak temperature (K)"] > 293.15
    assert data["coupled"]["counts"]["heat"] > len(data["cells"])
    assert all(len(field["values"]) == len(data["cells"]) for field in data["fields"])
    json.dumps(data, allow_nan=False)
    section["items"][0]["mat"]["loss"] = 0
    cold = calculate(project=section, solve=True)
    assert dict(cold["observables"])["Peak temperature (K)"] == pytest.approx(293.15)
    assert not np.any(cold["coupled"]["displacementNm"])


def test_transient_auxiliary(section):
    law = dict(
        unit="K",
        domain="Core",
        k=1,
        capacity=2e6,
        reaction=1e10,
        source=1e14,
        drive=1e7,
        returnGain=1e9,
        indexGain=1e-6,
        refine=True,
        substeps=4,
    )
    section["composition"].update(duration=20, laws=[law], motion="remesh")
    data = calculate(project=section, solve=True)
    assert len(data["timeline"]["samples"][0]) == 3
    assert data["coupled"]["opticalCells"] > len(data["cells"])
    assert data["fields"][-1]["name"] == "u1"
    assert max(data["fields"][-1]["values"]) > 0
    assert [s["timeNs"] for s in data["coupled"]["steps"]] == pytest.approx([10, 20])
    law["unit"] = "V"
    with pytest.raises(ValueError, match="unit K"):
        calculate(project=section, solve=False)


@pytest.mark.parametrize(
    "patch", [dict(iterations=0), dict(heatSteps=33), dict(transfer="bad"), dict(power=-2), dict(mechanics=False)]
)
def test_invalid_feedback(section, patch):
    section["composition"].update(patch)
    with pytest.raises(ValueError):
        calculate(project=section, solve=False)


def test_archive(section, tmp_path):
    from optifem_studio.batch import read_project, solve_archive
    from optifem_studio.automation import read_solution

    path = tmp_path / "feedback.ofem"
    data = solve_archive(project=section, output=path)
    assert read_project(path=path)["composition"] == section["composition"]
    assert read_solution(path)["coupled"] == json.loads(json.dumps(data["coupled"]))


def test_iteration_agreement(section):
    metrics = []
    for method in ("anderson", "segregated", "newton_krylov"):
        section["composition"].update(method=method, retry=False)
        data = calculate(project=section, solve=True)
        measured = dict(data["observables"])
        assert measured["Worst final normalized defect"] <= 1
        metrics.append([measured["Peak temperature (K)"] - 293.15, measured["Peak displacement (nm)"]])
    np.testing.assert_allclose(metrics[1:], [metrics[0], metrics[0]], rtol=5e-6)


def test_conversion_off(section):
    section["items"][0]["mat"]["conversion"] = 0
    data = calculate(project=section, solve=True)
    measured = dict(data["observables"])
    assert measured["Absorbed power (W/m)"] > 0
    assert measured["Converted heat (W/m)"] == measured["Transferred heat (W/m)"] == 0
    assert measured["Peak temperature (K)"] == pytest.approx(293.15)
