"""Analytical verification of the Studio weak form path."""

from copy import deepcopy
import numpy as np
import pytest
from optifem_studio.builder import calculate
from optifem_studio.refinement import refine_study


@pytest.fixture(params=[2, 3])
def model(request):
    """Unit micrometer slab with insulated sidewalls and prescribed ends."""
    d = request.param
    material = dict(n=1.5, k=1, sigma=1, eps=1, dn=0, r=0, q=0)
    row = dict(
        name="u",
        unit="K",
        diffusion=2,
        reaction=0,
        source=0,
        drift=[0] * d,
        coupling=[0],
        regions={},
        faces=[dict(kind="fixed", value=0), dict(kind="fixed", value=1)] + [dict(kind="flux", value=0) for _ in range(2 * d - 2)],
    )
    return dict(format=d, items=[], bg=material, study=dict(res=8), w=1, h=1, size=[1] * d, grid=[4] * d, physics="heat", equations=[row])


def test_linear_mixed(model):
    """Constant second field and nonzero source cancel in the first equation."""
    row = model["equations"][0]
    row.update(coupling=[0, 3e12], source=6e12)
    second = deepcopy(row)
    second.update(name="v", coupling=[0, 0], source=2e12, reaction=1e12)
    second["faces"] = [dict(kind="flux", value=0) for _ in second["faces"]]
    model["equations"].append(second)
    result = calculate(project=model, solve=True)
    x = np.asarray(result["points"])[:, 0]
    if model["format"] == 2:
        x = x[result["cells"]].mean(axis=1)
    np.testing.assert_allclose(result["fields"][0]["values"], x + 0.5, atol=2e-12)
    np.testing.assert_allclose(result["fields"][1]["values"], 2, atol=2e-12)
    assert float(result["metrics"][-1][1]) < 1e-10


def test_flux(model):
    """Check flux sign and material override with a known gradient."""
    row = model["equations"][0]
    row["regions"] = {"0": dict(diffusion=4, reaction=0, source=0)}
    row["faces"][1] = dict(kind="flux", value=4e6)
    result = calculate(project=model, solve=True)
    assert float(result["metrics"][0][1]) == pytest.approx(0.5)
    row["faces"][2] = dict(kind="fixed", value=3)
    with pytest.raises(ValueError, match="corner"):
        calculate(project=model, solve=True)
    row["diffusion"] = float("nan")
    with pytest.raises(ValueError):
        calculate(project=model, solve=True)


def test_transport(model):
    """Match the drift of a linear field with a uniform source."""
    equation = model["equations"][0]
    equation["drift"][0] = 1.25
    equation["source"] = 1.25e6
    result = calculate(project=model, solve=True)
    assert float(result["metrics"][0][1]) == pytest.approx(0.5)
    equation["faces"][0] = {"kind": "flux", "value": 0}
    equation["faces"][1] = {"kind": "flux", "value": 0}
    with pytest.raises(ValueError, match="reference"):
        calculate(project=model, solve=True)
    equation["regions"] = {"5": dict(diffusion=1, reaction=1, source=1)}
    with pytest.raises(ValueError, match="override"):
        calculate(project=model, solve=True)


def test_adaptive_linear_equation(model):
    """The linear slab mean stays at 0.5 K across refinements."""
    run = refine_study(project=dict(model, adaptiveMesh=True), quantity="Mean u (K)", levels=3)
    report = run["data"]["refinement"]
    assert report["passed"]
    np.testing.assert_allclose([row["value"] for row in report["history"]], 0.5)


def test_nonlinear_pair(model):
    """Positive steady root u=1, v=2 with cross derivatives in both rows."""
    row=model["equations"][0]
    row.update(unit="1",reaction=1e12,source=3e12,rate=1e12,expression="-k1*u*v",coupling=[0,0],initial=.7)
    for face in row["faces"]:
        face.update(kind="flux",value=0)
    second=deepcopy(row)
    second.update(name="v",source=1e12,expression="k2*u**2",initial=1.5)
    model["equations"].append(second)
    result=calculate(project=model,solve=True)
    for i,field in enumerate(result["fields"]):
        np.testing.assert_allclose(field["values"],i+1,atol=1e-8,rtol=0)


def test_exchange_boundary(model):
    """Equal conduction and film resistances give a half-temperature drop."""
    row = model["equations"][0]
    row["faces"][1] = dict(kind="exchange", value=1, transfer=2e6)
    result = calculate(project=model, solve=True)
    assert float(result["metrics"][0][1]) == pytest.approx(.25)
    row["faces"][1]["transfer"] = 0
    with pytest.raises(ValueError):
        calculate(project=model, solve=True)


@pytest.mark.parametrize("model", [3], indirect=True)
def test_volume_equation_playback(model):
    """Both fields retain their boundary values and their own decay rates."""
    row = model["equations"][0]
    row.update(initial=1, diffusion=1e-12, storage=1, reaction=1000, coupling=[0, 0])
    model["equations"].append(dict(row, name="v", initial=2, reaction=2000))
    row["evolution"] = dict(steps=4, duration=.001)
    data = calculate(project=model, solve=True)
    timeline = data["timeline"]
    assert timeline["duration"] == 1e6
    series = np.asarray(timeline["samples"])
    assert series.shape == (2, 5, len(data["points"]))
    x = np.asarray(data["points"])[:, 0]
    for i, field in enumerate(data["fields"]):
        np.testing.assert_allclose(series[i, 0], np.where(x == x.min(), 0, np.where(x == x.max(), 1, i+1)))
        np.testing.assert_allclose(series[i, -1], field["values"])
        assert series[i, 0].mean() > series[i, 1].mean() > series[i, -1].mean()
        assert timeline["ranges"][i] == [series[i].min(), series[i].max()]


def test_transient_storage(model):
    """Compare insulated decay with backward Euler and the exact exponential."""
    row = model["equations"][0]
    row.update(initial=1, diffusion=1e-9, storage=2, reaction=2000)
    row["faces"] = [dict(kind="flux", value=0) for _ in row["faces"]]
    errors = []
    for steps in (5, 10, 20):
        row["evolution"] = dict(steps=steps, duration=.001)
        result = calculate(project=model, solve=True)
        values = np.asarray(result["fields"][0]["values"])
        np.testing.assert_allclose(values, (1+1/steps)**(-steps), rtol=1e-8)
        errors.append(abs(values.mean() - np.exp(-1)))
    assert np.all(np.array(errors[1:]) < .55*np.array(errors[:-1]))
    report = refine_study(project=model, quantity="Mean u (K)", levels=3)["data"]["refinement"]
    assert report["temporal"][0]["steps"] == 40
    assert report["temporal"][0]["change"] > 0
    assert row["evolution"]["steps"] == 20
    row["evolution"]["steps"] = 0
    with pytest.raises(ValueError):
        calculate(project=model, solve=True)


def test_regional_coupling(model):
    """Only the regional 3e12 coefficient cancels the 6e12 load from v = 2."""
    row = model["equations"][0]
    row["coupling"] = [0, -1e12]
    second = deepcopy(row)
    second.update(name="v", coupling=[0, 0], source=2e12, reaction=1e12)
    second["faces"] = [dict(kind="flux", value=0) for _ in second["faces"]]
    model["equations"].append(second)
    local = dict(diffusion=2, reaction=0, source=6e12, coupling=[0, 3e12])
    row["regions"] = {"0": local}
    result = calculate(project=model, solve=True)
    x = np.asarray(result["points"])[:, 0]
    if model["format"] == 2:
        x = x[result["cells"]].mean(axis=1)
    np.testing.assert_allclose(result["fields"][0]["values"], x + 0.5, atol=2e-12)
    for invalid in ([0], [1, 0], [0, float("nan")]):
        local["coupling"] = invalid
        with pytest.raises(ValueError):
            calculate(project=model, solve=True)


def test_residual_blocks_convergence(model, monkeypatch):
    """Stable means cannot hide a residual just above the 1% threshold."""
    def inaccurate_solve(**kwargs):
        data = calculate(**kwargs)
        residual = 0.010001
        if model["format"] == 2:
            data["diagnostics"]["residuals"] = [residual]
        for metric in data["metrics"]:
            if metric[0] == "Relative residual":
                metric[1] = residual if model["format"] == 3 else f"{residual:.3g}"
        return data

    monkeypatch.setattr("optifem_studio.refinement.calculate", inaccurate_solve)
    report = refine_study(project=model, quantity="Mean u (K)", levels=3)["data"]["refinement"]
    assert not report["passed"]
    assert report["history"][-1]["change"] == pytest.approx(1.0001)


def test_eight_equations(model):
    """Verify every returned field on the expanded mixed system."""
    model["equations"] = [dict(model["equations"][0], name=f"u{i}", coupling=[0]*8) for i in range(8)]
    result = calculate(project=model, solve=True)
    assert len(result["fields"]) == 8
    for field in result["fields"]:
        np.testing.assert_allclose(field["values"], result["fields"][0]["values"])


@pytest.mark.parametrize("method", ["anderson", "segregated", "newton_krylov"])
def test_feedback_graph(model, method):
    """Reproduce the full mixed solve with two-way heat transfer and a regional link."""
    hot = model["equations"][0]
    hot.update(name="state", reaction=1e12, coupling=[0, -1e12], source=2e12)
    hot["regions"]["0"] = dict(diffusion=2, reaction=1e12, source=2e12, coupling=[0, -8e11])
    cold = deepcopy(hot)
    cold.update(name="coolant", regions={}, coupling=[-1e12, 0], source=0, reaction=2e12)
    cold["faces"] = [dict(kind="flux", value=0) for _ in cold["faces"]]
    model["equations"].append(cold)
    reference = calculate(project=model, solve=True)
    hot["iteration"] = dict(method=method, tolerance=1e-10, iterations=80, relaxation=1)
    result = calculate(project=model, solve=True)
    for expected, actual in zip(reference["fields"][:2], result["fields"][:2], strict=True):
        np.testing.assert_allclose(actual["values"], expected["values"], atol=1e-9)
    metrics = {k:float(v) for k,v in result["metrics"]}
    assert 1 < metrics["Field iterations"] <= 80
    assert metrics["Worst normalized field defect"] <= 1
    assert metrics["Relative residual"] < 1e-8
    controls = hot.pop("iteration")
    hot.update(initial=1, evolution=dict(steps=4, duration=4e-12))
    cold.update(initial=.5)
    reference = calculate(project=model, solve=True)
    hot["iteration"] = controls
    transient = calculate(project=model, solve=True)
    np.testing.assert_allclose(transient["timeline"]["samples"], reference["timeline"]["samples"], atol=1e-8)
    hot["iteration"]["refined"] = ["coolant"]
    refined = calculate(project=model, solve=True)
    stats = dict(refined["metrics"])
    assert float(stats["Nodes for coolant"]) > len(refined["points"])
    assert float(stats["Relative residual"]) < 1e-8
    assert np.shape(transient["timeline"]["samples"]) == np.shape(refined["timeline"]["samples"])
    hot["iteration"]["iterations"] = 201
    with pytest.raises(ValueError, match="iterations"):
        calculate(project=model, solve=True)
