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


def test_field_system(model):
    """Uniform insulated responses give a mesh-independent algebraic oracle."""
    from optifem_studio.execution import Model

    row = model["equations"][0]
    row["faces"][0]["value"] = row["faces"][1]["value"] = 7
    original = Model(project=model)
    response = dict(row, name="response", faces=[dict(kind="flux", value=0)] * len(row["faces"]),
                    reaction=2e12, inputs=[{"from": "model", "field": "u", "unit": "K", "gain": 3e12, "reference": 1}])
    downstream = dict(response, name="second", inputs=[
        {"from": "stage", "field": "response", "unit": "K", "gain": 4e12, "reference": 1},
        {"from": "model", "field": "u", "unit": "K", "gain": -2e12, "reference": 2},
    ])
    combined = original.with_fields(response).with_fields(downstream)
    assert "fieldSystem" not in original.inputs()
    project = combined.inputs()
    project["fieldSystem"]["stages"].reverse()
    result = Model(project=project).solve()
    assert [s["index"] for s in result.data["physicsPlan"]["stages"]] == [1, 0]
    for field, value in zip(result.data["fields"], [7, 9, 11], strict=True):
        np.testing.assert_allclose(field["values"], value, atol=1e-10, rtol=0)
        assert result.observables[f"Mean {field['name']} (K)"] == pytest.approx(value)
    assert len(result.data["scaledResidual"]) == 2
    assert "physicsPlan" not in calculate(project=project, solve=False)


@pytest.mark.parametrize("problem", ["cycle", "unit", "missing", "duplicate", "gain"])
def test_field_system_rejects_bad_links(model, problem):
    from optifem_studio.execution import Model

    port = {"from": "model", "field": "u", "unit": "K", "gain": 1, "reference": 0}
    row = dict(model["equations"][0], name="response", inputs=[port])
    model["fieldSystem"] = {"version": 1, "stages": [[row]]}
    if problem == "cycle":
        port.update({"from": "stage", "field": "response"})
        message = "Cycle"
    elif problem == "unit":
        port["unit"] = "V"
        message = "needs one"
    elif problem == "missing":
        port["from"] = "stage"
        message = "Missing stage"
    elif problem == "duplicate":
        model["fieldSystem"]["stages"].append([row])
        message = "Duplicate output"
    else:
        port["gain"] = 0
        message = "zero gain"
    with pytest.raises(ValueError, match=message):
        Model(project=model).solve()


def test_field_coefficients(model):
    """For u=7, D=2+7−5=4, a=1+7−4=4 and f=4(x+0.5), expect x+0.5."""
    from optifem_studio.execution import Model

    row = model["equations"][0]
    target = deepcopy(row)
    row["faces"][0]["value"] = row["faces"][1]["value"] = 7
    port = {"from": "model", "field": "u", "unit": "K", "gain": 1}
    target.update(name="conducted", inputs=[dict(port, effect="diffusion", reference=5)])
    target["faces"][1] = dict(kind="flux", value=4e6)
    reacted = dict(target, name="reacted", diffusion=1e-12, reaction=1, inputs=[
        dict(port, effect="reaction", reference=4),
        {"from": "stage", "field": "conducted", "unit": "K", "effect": "source", "gain": 4, "reference": 0},
    ], faces=[dict(kind="fixed", value=0), dict(kind="fixed", value=1)] + target["faces"][2:])
    result = Model(project=model).with_fields(target).with_fields(reacted).solve()
    x = np.asarray(result.data["points"])[:, 0]
    if model["format"] == 2:
        x = x[result.data["cells"]].mean(axis=1)
    for field in result.data["fields"][1:]:
        np.testing.assert_allclose(field["values"], x + 0.5, atol=1e-10, rtol=0)
    target["inputs"][0]["reference"] = 10
    with pytest.raises(ValueError, match="Diffusion must stay positive"):
        Model(project=model).with_fields(target).solve()


def test_field_velocity(model):
    """A signed velocity of −2 mm/s acting on a 1/µm gradient cancels −2000/s."""
    from optifem_studio.field_system import compile_physics, execute_fields

    data = calculate(project=model, solve=True)
    dimension = model["format"]
    vector = [-2] + [0] * (dimension - 1)
    data["fields"].append({"name": "Speed", "unit": "mm/s", "values": [2] * len(data["cells"]),
                           "planar" if dimension == 2 else "vectors": [vector] * len(data["cells"])})
    port = {"from": "model", "field": "Speed", "unit": "mm/s", "effect": "velocity", "gain": 1, "reference": 0}
    row = dict(model["equations"][0], name="dye", unit="1", diffusion=1e-8, source=-2000, inputs=[port])
    model["fieldSystem"] = {"version": 1, "stages": [[row]]}
    execute_fields(plan=compile_physics(model), project=model, result=data, progress=None)
    np.testing.assert_allclose(data["fields"][-1]["values"], data["fields"][0]["values"], atol=1e-10, rtol=0)


@pytest.mark.parametrize("refined", [[0], [1], [0, 1]])
def test_stage_clock(model, refined):
    """Two low-pass equations driven by a constant 4 K, dt = 1 s."""
    row = model["equations"][0]
    row["faces"][0]["value"] = row["faces"][1]["value"] = 4
    first = dict(row, name="first", diffusion=1e-12, reaction=1,
                 faces=[dict(kind="flux", value=0) for _ in row["faces"]],
                 inputs=[dict(field="u", unit="K", gain=1, reference=0, **{"from": "model"})])
    second = dict(first, name="second", inputs=[dict(first["inputs"][0], field="first", **{"from": "stage"})])
    from optifem_studio.execution import Model

    transient = Model(project=model).with_fields(first, refined=0 in refined, time=dict(duration=2, steps=2))
    data = transient.with_fields(second, refined=1 in refined).solve().data
    for frames, expected in zip(data["timeline"]["samples"], [[4,4,4], [0,2,3], [0,1,2]], strict=True):
        for frame, value in zip(frames, expected, strict=True):
            np.testing.assert_allclose(frame, value, atol=1e-9)
    assert data["timeline"]["duration"] == 2e9


def test_feedback_mean(model):
    """Solve u=3−mean(v)/2 and v=u. Both fields should converge to 2."""
    row = model["equations"][0]
    row.update(diffusion=1e-12, reaction=1, source=3, faces=[dict(kind="flux", value=0) for _ in row["faces"]])
    other = dict(row, name="v", source=0, inputs=[{"from":"model","field":"u","unit":"K","gain":1,"reference":0}])
    loop = dict(field="v", unit="K", target="u", gain=-0.5, reference=0)
    model["fieldSystem"] = dict(version=1, stages=[[other]], feedback=loop)
    data = calculate(project=model, solve=True)
    for field in data["fields"]:
        np.testing.assert_allclose(field["values"], 2, atol=1e-6)
    assert row["source"] == 3
    assert data["physicsPlan"]["feedback"]["iterations"] > 1
    loop["gain"] = 1
    with pytest.raises(ValueError, match="did not converge"):
        calculate(project=model, solve=True)


def test_component_gradient(model):
    """Flux of 5e6 = (2+1)*1e6 + 2*1e6 from a cross-gradient."""
    row = model["equations"][0]
    row["coupling"] = [0,0]
    second = deepcopy(row)
    second["name"] = "v"
    model["equations"].append(second)
    row["faces"][1] = dict(kind="flux",value=5e6)
    row["gradients"] = {"u":np.eye(model["format"]).tolist(),"v":(2*np.eye(model["format"])).tolist()}
    row["coefficientUnits"] = dict(source="W/m³", reaction="W/m³/K", diffusion="W/m/K", drift="W/m²/K", storage="J/m³/K")
    data = calculate(project=model, solve=True)
    np.testing.assert_allclose(data["fields"][0]["values"], data["fields"][1]["values"], atol=1e-10)
    row["coefficientUnits"]["storage"] = "W/m³/K"
    with pytest.raises(ValueError, match="storage units"):
        calculate(project=model, solve=True)
