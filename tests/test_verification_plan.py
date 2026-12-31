"""Numerical safeguards for interactive mesh verification."""
import json
from pathlib import Path

import pytest

from optifem_studio.refinement import refine_study
from optifem_studio.verification_plan import VerificationPlan, grid_estimate


def test_uniform_heat_slab():
    catalog = Path(__file__).resolve().parents[1] / "frontend/src/generated-examples.json"
    model = json.loads(catalog.read_text())["Blank volume"]["model"]
    model["grid"] = [3, 3, 3]
    model["bg"]["q"] = 2e12
    assert model["sink"] == "z_min"
    # Uniform volumetric heating, one isothermal face and five insulated faces.
    thickness = model["size"][2] * 1e-6
    exact = model["bg"]["q"] * thickness**2 / (2 * model["bg"]["k"])
    plan = VerificationPlan(uniform=True)
    run = refine_study(project=model, quantity="Peak above sink (K)", levels=4, plan=plan)
    study = run["data"]["refinement"]
    assert [row["dofs"] for row in study["history"]] == [n**3 for n in (4, 7, 13, 25)]
    estimate = study["estimate"]
    assert estimate["limit"] == pytest.approx(exact, rel=0.001)
    assert 0 < abs(study["history"][-1]["value"]/exact - 1)*100 < estimate["gciPercent"]
    assert plan.lookup(model) is not None
    model["bg"]["q"] *= 2
    assert plan.lookup(model) is None


def test_estimate_requires_stable_uniform_sequence():
    rows = [dict(spacing=[0.5**i]*2, value=1+0.25**i) for i in range(4)]
    estimate = grid_estimate(rows)
    assert estimate["limit"] == pytest.approx(1)
    assert estimate["gciPercent"] == pytest.approx(125/65)
    assert "gciPercent" not in grid_estimate(rows[:3])
    rows[-1]["value"] = 1.125
    assert "gciPercent" not in grid_estimate(rows)
    rows[-1]["spacing"][0] *= 1.5
    assert grid_estimate(rows)["reason"] == "Grid spacing ratios differ."
