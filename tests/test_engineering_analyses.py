"""Contract checks for the native engineering study adapters."""

import json
from pathlib import Path

import numpy as np
import pytest
from optifem_studio.builder import calculate
from optifem_studio.physics import manifest, settings, registered_adapter


def test_registry():
    for kind, spec in manifest["models"].items():
        assert callable(registered_adapter(kind))
        if "steps" in spec:
            assert set(spec["steps"]) <= manifest["components"].keys()
            assert set(spec["sources"]) == set(spec["metrics"])
        if "loadInput" in spec:
            assert spec["surfaceLoad"]
            assert spec["loadInput"] in spec["loadControls"]
            assert set(spec["loadControls"]) <= set(spec["controls"])
        model = dict(format=spec["dimension"], analysis=dict(kind=kind))
        _, defaults = settings(model)
        assert set(defaults) == set(spec["controls"])
        model["analysis"]["options"] = {spec["controls"][0]: float("nan")}
        with pytest.raises(ValueError):
            settings(model)


@pytest.mark.parametrize("kind", ["modes", "harmonic", "impact", "buckling", "rotation", "swirlDrive", "pmDrive", "windDrive", "recuperator", "fluxgear"])
def test_solid_studies(kind):
    model = dict(
        format=3,
        items=[],
        size=[800, 160, 90],
        grid=[6, 3, 3],
        physics="solid",
        pml=0,
        wavelength=1,
        bg=dict(n=1, loss=0, k=1.4, q=0, sigma=1, eps=1),
        solid=dict(young=70, poisson=0.3, contrast=1, clamp="x_min", face="x_max", traction=-0.4),
        analysis=dict(kind=kind, options={}),
    )
    data = calculate(project=model, solve=True)
    assert data["metrics"][0][1] > 0
    assert np.isfinite(data["displacementNm"]).all()
    if "sources" in manifest["models"][kind]:
        assert set(data["metricSources"]) == dict(data["metrics"]).keys()
        if manifest["models"][kind]["adapter"] in ("machine", "rotating"):
            assert data["metricSources"]["Peak displacement (nm)"] == "Structural FEM"
    if kind == "rotation":
        assert "torque" not in data["rotor"]
        model["analysis"]["options"]["rpm"] = 2 * data["rotor"]["rpm"]
        faster = calculate(project=model, solve=True)
        np.testing.assert_allclose(faster["displacementNm"], 4 * np.array(data["displacementNm"]), atol=1e-12)
    if kind == "impact":
        series = np.array(data["timeline"]["samples"])
        assert series.shape == (4, 81, len(data["points"]))
        np.testing.assert_allclose(series[0], np.linalg.norm(series[1:], axis=0))
        np.testing.assert_allclose(series[1:, -1].T, data["displacementNm"])
        assert data["metrics"][0][1] == pytest.approx(series[0].max())
        assert data["physicalChecks"]["Free vibration energy drift"]["value"] < 1e-8


@pytest.mark.parametrize("kind", ["sliding", "modalWall", "sst"])
def test_wall_timelines(kind):
    model = dict(
        format=3,
        items=[],
        size=[1000, 1000, 1000],
        grid=[4, 4, 4],
        physics="fluid",
        pml=0,
        wavelength=1,
        bg=dict(n=1, loss=0, k=1.4, q=0, sigma=1, eps=1),
        fluid=dict(speed=0.01, steps=1, duration=0),
        analysis=dict(kind=kind, options=dict(dt=50, steps=3, drive=0.2)),
    )
    data = calculate(project=model, solve=True)
    timeline = data["timeline"]
    assert timeline["duration"] == pytest.approx(150000)
    assert len(timeline["samples"]) == (3 if kind == "modalWall" else 2)
    for i, series in enumerate(timeline["samples"]):
        assert len(series) == 4
        np.testing.assert_allclose(series[-1], data["fields"][i]["values"])


@pytest.mark.parametrize("kind", ["acoustic", "resonance"])
def test_acoustic_evidence(kind):
    """Check a uniform 98 mm air column against its standing-wave solutions."""
    examples = json.loads((Path(__file__).parents[1] / "frontend/src/generated-examples.json").read_text())
    name = "Driven acoustic cavity" if kind == "acoustic" else "Acoustic cavity modes"
    project = examples[name]["model"]
    project["items"] = []
    project["analysis"]["options"] = dict(frequency=700 if kind == "acoustic" else 1780, sound=343)
    project["study"]["res"] = 48
    result = calculate(project=project, solve=True)
    values = dict(result["observables"])
    if kind == "acoustic":
        k = 2 * np.pi * 700 / 343 * np.sqrt(1 + 0.02j)
        assert values["Peak pressure (Pa)"] == pytest.approx(1 / abs(np.cos(k * 0.098)), rel=0.001)
        assert result["physicalChecks"]["Acoustic pressure residual"]["value"] < 1e-8
    else:
        assert values["Resonance (Hz)"] == pytest.approx(343 / (2 * 0.098), rel=0.001)
    frames = np.asarray(result["timeline"]["samples"][0])
    np.testing.assert_allclose(frames[0], frames[-1])
    np.testing.assert_allclose(frames[12], -frames[0], atol=1e-12)
    if kind == "acoustic":
        assert result["physicalChecks"]["Acoustic energy imbalance"]["value"] < 1e-8
        np.testing.assert_allclose(frames[6], result["fields"][3]["values"], atol=1e-12)


def test_radiating_outlet():
    """A matched duct transmits a plane wave with the expected phase and attenuation."""
    examples = json.loads((Path(__file__).parents[1] / "frontend/src/generated-examples.json").read_text())
    project = examples["Driven acoustic cavity"]["model"]
    project["items"] = []
    project["analysis"]["options"] = dict(frequency=700, sound=343, radiating=1, loss=0.02)
    project["study"]["res"] = 48
    result = calculate(project=project, solve=True)
    x = np.asarray(result["points"])[np.asarray(result["cells"]), 0].mean(axis=1)
    k = 2 * np.pi * 700 / 343 * np.sqrt(1 + 0.02j)
    pressure = np.asarray(result["fields"][2]["values"]) + 1j * np.asarray(result["fields"][3]["values"])
    np.testing.assert_allclose(pressure, np.exp(1j * k * (x + project["w"] / 2) * 1e-6), atol=0.001)
    for check in ("Acoustic pressure residual", "Acoustic energy imbalance"):
        assert result["physicalChecks"][check]["value"] < 1e-8


def test_baffled_cavity_near_cluster():
    """Resolve the 14.49 kHz shift on the first refined mesh with rigid baffles."""
    examples = json.loads((Path(__file__).parents[1] / "frontend/src/generated-examples.json").read_text())
    project = examples["Acoustic cavity modes"]["model"]
    project["analysis"]["options"]["frequency"] = 14490
    project["study"]["res"] = 154
    result = calculate(project=project, solve=True)
    assert result["physicalChecks"]["Acoustic mode residual"]["value"] < 1e-8
    points = np.asarray(result["points"])
    cells = np.asarray(result["cells"])
    assert np.unique(cells).size == len(points)
    area = np.abs(np.linalg.det(points[cells[:, 1:]] - points[cells[:, :1]])).sum() / 2
    assert area == pytest.approx(project["w"] * project["h"] - sum(item["w"] * item["h"] for item in project["items"]))


def test_external_analysis_contract(monkeypatch):
    from types import SimpleNamespace
    from optifem_studio import physics

    monkeypatch.setitem(manifest["models"], "external", dict(adapter="demo", dimension=3, metrics=["Power (W)"]))
    entry = SimpleNamespace(load=lambda: lambda kind, options, mesh: [1])
    monkeypatch.setattr(physics, "entry_points", lambda **kwargs: [entry])
    with pytest.raises(ValueError, match="4 positional"):
        registered_adapter("external")
    entry.load = lambda: lambda kind, options, mesh, context: [1]
    try:
        readings = registered_adapter("external")("external", {}, None, None)
        assert physics.analysis_metrics("external", readings) == [["Power (W)", 1.0]]
        for invalid in [[], [1, 2], [np.nan], [None]]:
            with pytest.raises(ValueError, match="external"):
                physics.analysis_metrics("external", invalid)
    finally:
        registered_adapter.cache_clear()
