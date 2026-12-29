"""Regression tests for the shipped catalog and its capture records."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import numpy as np
import pytest
import yaml
import optifem_studio
from optifem_studio.builder import calculate

root = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize("change", ["model", "plot", "image", "study", "metric", "camera", "parallel", "density", "zoom", "mesh", "mesh_opacity", "thumbnail_surface"])
def test_stale_catalog(tmp_path, change):
    """A changed definition or image must not pass the offline build check."""
    target = tmp_path / "thermal-vias"
    shutil.copytree(root / "examples/thermal-vias", target)
    shutil.copy(root / "examples/schema-fields.json", tmp_path)
    (tmp_path / "studies").mkdir()
    for path in (root / "examples/studies").glob("thermal-vias.*"):
        shutil.copy(path, tmp_path / "studies")
    source = target / "example.yml"
    data = yaml.safe_load(source.read_text())
    plot = data["visualization"]["plots"]["solution"]
    if change == "model":
        data["model"]["grid"][0] += 1
    elif change == "plot":
        plot["palette"] = "Ocean"
    elif change == "image":
        shutil.copy(target / "mesh.webp", target / "geometry.webp")
    elif change == "study":
        data["studies"][0]["plan"]["axes"][0]["low"] += 0.001
    elif change == "metric":
        data["validation"]["metrics"] = [dict(name="Peak temperature (K)", expected=300, tolerance=-1)]
    elif change == "parallel":
        plot["direction"] = [0, 0, 1]
    elif change == "density":
        plot["density"] = 0
    elif change == "thumbnail_surface":
        data["thumbnail_surface"] = True
    elif change == "mesh":
        plot["mesh"] = "false"
    elif change == "mesh_opacity":
        plot["mesh_opacity"] = 1.1
    elif change == "zoom":
        plot["zoom"] = 0
    else:
        plot["camera"] = "invalid"
    source.write_text(yaml.safe_dump(data))
    result = subprocess.run(
        [sys.executable, "tools/compile_examples.py", "--check"],
        cwd=root,
        env={**os.environ, "OPTIFEM_EXAMPLES": str(tmp_path)},
        capture_output=True,
        text=True,
    )
    assert result.returncode
    if change in {"mesh", "mesh_opacity"}:
        assert ("boolean overlay" if change == "mesh" else "Expected mesh_opacity") in result.stderr
        return
    if change in {"parallel", "density", "zoom"}:
        assert {"parallel": "parallel to up", "density": "Invalid streamline density", "zoom": "Invalid camera zoom"}[change] in result.stderr
        return
    assert any(
        reason in result.stderr
        for reason in ("Stale study preview", "Stale model preview", "Invalid metric check", "Invalid slice or camera")
    ), result.stderr


@pytest.mark.parametrize("invalid", [False, True])
def test_thumbnail_colorbar(tmp_path, invalid):
    """Changing the colorbar requires a fresh capture and accepts only a boolean."""
    folder = tmp_path / "current-bottleneck"
    shutil.copytree(root / "examples/current-bottleneck", folder)
    shutil.copy(root / "examples/schema-fields.json", tmp_path)
    (tmp_path / "studies").mkdir()
    for path in (root / "examples/studies").glob("current-bottleneck.*"):
        shutil.copy(path, tmp_path / "studies")
    source = folder / "example.yml"
    data = yaml.safe_load(source.read_text())
    data["thumbnail_colorbar"] = "false" if invalid else not data.get("thumbnail_colorbar", False)
    source.write_text(yaml.safe_dump(data))
    result = subprocess.run(
        [sys.executable, "tools/compile_examples.py", "--check"],
        cwd=root,
        env={**os.environ, "OPTIFEM_EXAMPLES": str(tmp_path)},
        capture_output=True,
        text=True,
    )
    assert result.returncode
    assert ("thumbnail_colorbar requires a boolean" if invalid else "Stale model preview") in result.stderr


def test_catalog_images():
    """Each image URL resolves in the packaged gallery, including standalone study dashboards."""
    package = Path(optifem_studio.__file__).parent
    models = json.loads((root / "frontend/src/generated-examples.json").read_text())
    studies = json.loads((root / "frontend/src/generated-studies.json").read_text())
    for item in models.values():
        expected = {"solution"} if item["kind"] == "guided" else {"geometry", "mesh", "solution"}
        if "time" in item["images"]:
            expected.add("time")
            movie = package / item["images"]["time"].split("?")[0].lstrip("/")
            assert b"ANIM" in movie.read_bytes()[:64]
        assert set(item["images"]) == expected
        studies.extend(item["studies"])
        for url in item["images"].values():
            assert (package / url.split("?")[0].lstrip("/")).is_file()
    for name in ("Heat pulses", "Cylinder wake", "Transient microheater", "Lid-driven cavity",
                 "Split-fin micromixer", "Etched foil heater", "LED thermal via ring", "Ceramic feedthrough"):
        assert "time" in models[name]["images"]
    assert "time" not in models["Thermal vias"]["images"]
    assert len({study["id"] for study in studies}) == len(studies)
    for study in studies:
        assert (package / study["image"].split("?")[0].lstrip("/")).is_file()


def test_processor_power_envelope():
    """Check all sixteen burst loads, the two-region heat input and the thermal cutoff."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text())["Processor power burst"]
    model = entry["model"]
    plan = entry["studies"][0]["plan"]
    assert plan["goal"] == "Maximize" and plan["limit"] == 358.15
    widths, loads = [np.linspace(axis["low"], axis["high"], axis["count"]) for axis in plan["axes"]]
    peaks = np.empty((len(widths), len(loads)))
    for i, width in enumerate(widths):
        model["items"][2]["size"][0] = float(width)
        for j, load in enumerate(loads):
            model["items"][3]["mat"]["q"] = float(load)
            data = calculate(project=model, solve=True)
            metrics = dict(data["metrics"])
            # Both active regions occupy 2 mm³ and memory dissipates 2 W.
            assert metrics[plan["metric"]] == pytest.approx(2e-9 * load + 2)
            history = np.asarray(data["timeline"]["samples"][0])
            assert history.min() >= model["temperature"] - 1e-6
            assert history.max() == pytest.approx(metrics[plan["constraint"]])
            peaks[i, j] = history.max()
    assert np.all(np.diff(peaks, axis=0) > 0)
    assert np.all(np.diff(peaks, axis=1) > 0)
    np.testing.assert_array_equal((peaks <= plan["limit"]).sum(axis=1), [4, 3, 3, 2])


@pytest.mark.parametrize(("name", "expected"), [
    ("Power connector pulse", [21.46, 36.36, 53.62]),
    ("Coolant filter fouling", [3.1111e-10, 2.3333e-10, 1.5556e-10]),
    ("Reinforced sensor support", [19.2, 25.6, 32.0]),
])
def test_design_limits(name, expected):
    """Solve the published grids and check each constrained operating point."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text())[name]
    model = entry["model"]
    plan = entry["studies"][0]["plan"]
    assert plan["goal"] == "Maximize"
    designs, loads = [np.linspace(axis["low"], axis["high"], axis["count"]).tolist() for axis in plan["axes"]]
    best = []
    for design in designs:
        feasible = []
        for load in loads:
            if model["physics"] == "joule":
                model["items"][2]["size"][1] = design
                model["voltage"] = load
            elif model["physics"] == "fluid":
                model["fluid"].update(drag=design, speed=load)
            else:
                model["solid"].update(contrast=design, traction=load)
            data = calculate(project=model, solve=True)
            metrics = dict(data["metrics"])
            value = metrics[plan["metric"]]
            response = metrics[plan["constraint"]]
            if model["physics"] == "joule":
                assert np.min(data["timeline"]["samples"]) >= model["temperature"] - 1e-6
                assert metrics["Joule power (W)"] == pytest.approx(value * load)
            elif model["physics"] == "fluid":
                assert metrics["Flux imbalance (%)"] < 1e-5
                assert np.max(data["timeline"]["samples"][0][0]) == 0
            else:
                assert value == pytest.approx(abs(load) * 3.2)
                assert metrics["Prestressed frequency (Hz)"] > 0
            if (response <= plan["limit"] if plan["direction"] == "≤" else response >= plan["limit"]):
                feasible.append(value)
        best.append(max(feasible))
    np.testing.assert_allclose(best, expected, rtol=0.001)


@pytest.mark.parametrize("name", [
    "Split-fin micromixer", "Etched foil heater", "LED thermal via ring",
    "Capacitive wetting sensor", "Overmolded dovetail joint",
])
def test_engineering_study_response(name):
    """Check physical trends between endpoints while holding the other axis fixed."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text())[name]
    model = entry["model"]
    plan = entry["studies"][0]["plan"]
    axis = plan["axes"][int(name in ("Split-fin micromixer", "Etched foil heater"))]
    measurements = []
    for value in (axis["low"], axis["high"]):
        if name == "Split-fin micromixer":
            model["flow"]["speed"] = value
        elif name == "Etched foil heater":
            model["voltage"] = value
        elif name == "Overmolded dovetail joint":
            model["solid"]["contrast"] = value
        else:
            index = 2 if name == "LED thermal via ring" else 0
            model["items"][index]["size"][:2] = [value, value]
        data = calculate(project=model, solve=True)
        metrics = dict(data.get("observables", data.get("metrics")))
        assert all(np.isfinite(metrics[k]) for k in (plan["metric"], *plan["monitors"]))
        measurements.append(metrics)

    low, high = measurements
    if name == "Split-fin micromixer":
        assert high["Pressure drop (Pa)"] > low["Pressure drop (Pa)"]
        assert high["Outlet dye deviation"] > low["Outlet dye deviation"]
    elif name == "Etched foil heater":
        ratio = (axis["high"] / axis["low"]) ** 2
        assert high["Joule power (W)"] == pytest.approx(ratio * low["Joule power (W)"])
    elif name == "Overmolded dovetail joint":
        assert high["Clamp reaction (N)"] == pytest.approx(3e6 * .004 * .001)
        assert high["Peak displacement (nm)"] < low["Peak displacement (nm)"]
    elif name == "LED thermal via ring":
        assert high["Volumetric source power (W)"] == pytest.approx(1.2e-3**2 * 2e-4 * 1e10)
        assert high["Peak over time (K)"] < low["Peak over time (K)"]
    else:
        assert high["Capacitance (pF)"] > low["Capacitance (pF)"]
