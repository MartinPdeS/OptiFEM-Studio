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
    data = yaml.safe_load(source.read_text(encoding="utf-8"))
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
    source.write_text(yaml.safe_dump(data), encoding="utf-8")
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
    data = yaml.safe_load(source.read_text(encoding="utf-8"))
    data["thumbnail_colorbar"] = "false" if invalid else not data.get("thumbnail_colorbar", False)
    source.write_text(yaml.safe_dump(data), encoding="utf-8")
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
    models = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
    studies = json.loads((root / "frontend/src/generated-studies.json").read_text(encoding="utf-8"))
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
    for name, motion in {
        "300 GHz grating mirror": "wavefield",
        "Tunable air-gap filter": "wavefield",
        "Crossed bilayer grating": "wavefield",
        "Photonic crystal woodpile": "wavefield",
        "Photonic crystal cavity": "wavefield",
        "Photonic crystal channel": "wavefield",
        "Photonic crystal slab": "wavefield",
        "Photonic crystal vacancy": "wavefield",
        "Asymmetric metasurface": "wavefield",
        "Split-ring metamaterial": "wavefield",
        "Thermal vias": "orbit",
        "Thermal cloak": "directions",
        "EV traction motor": "deformation",
        "Air-hole fiber": "surface",
        "Ceramic feedthrough": "streamlines",
        "Transient microheater": "timeline",
    }.items():
        assert models[name]["motion"] == motion
        assert "time" in models[name]["images"]
    for item in models.values():
        if item["model"].get("physics") == "solid":
            kind = item["model"].get("analysis", {}).get("kind")
            rotating = kind in ("rotation", "swirlDrive", "axialStage", "pmDrive", "windDrive", "fluxgear", "recuperator")
            expected = "timeline" if kind == "impact" else "deformation" if rotating or kind in ("modes","voicecoil","tunedtower") else "orbit"
            assert item["motion"] == expected
            assert ("time" in item["images"]) == bool(expected)
            captions = {"modes": "Mode shape", "buckling": "Mode shape", "harmonic": "Displacement amplitude",
                        "plastic": "Plastic strain", "fatigue": "Cycle damage"}
            assert item["thumbnail_caption"] == captions.get(kind, "Displacement")
    for item in models.values():
        if item["kind"] == "guided":
            assert "time" not in item["images"]
        else:
            assert item["motion"] and "time" in item["images"], item["name"]
    assert len({study["id"] for study in studies}) == len(studies)
    for study in studies:
        assert (package / study["image"].split("?")[0].lstrip("/")).is_file()


def test_grating_mirror_and_filter():
    """Check rejection, cavity detuning and power balance against an empty fixture."""
    models = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
    mirror = models["300 GHz grating mirror"]
    cavity = models["Tunable air-gap filter"]
    empty = dict(calculate(project=dict(mirror["model"], items=[]), solve=True)["metrics"])
    assert empty["Transmission"] == pytest.approx(1, abs=0.003)
    for entry, parameter, wavelength, passes in [
        (mirror, 30, 1100, False),
        (mirror, 50, 900, True),
        (cavity, 450, 1000, False),
        (cavity, 500, 1000, True),
        (cavity, 550, 1000, False),
    ]:
        model = entry["model"]
        plan = entry["studies"][0]["plan"]
        for item in model["items"]:
            if entry is mirror:
                item["size"][0] = parameter
            else:
                item["center"][2] = (1 if item["center"][2] > 0 else -1) * (parameter + item["size"][2]) / 2
        metrics = dict(calculate(project=dict(model, wavelength=wavelength), solve=True)["metrics"])
        assert metrics["Reflection"] + metrics["Transmission"] == pytest.approx(1, abs=0.001)
        assert (metrics[plan["constraint"]] >= plan["limit"]) == passes


def test_processor_power_envelope():
    """Check all sixteen burst loads, the two-region heat input and the thermal cutoff."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))["Processor power burst"]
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
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))[name]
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
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))[name]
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


def test_gap_and_bias():
    """Moving the pickup-facing surface changes capacitance. Voltage alone scales stored energy."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))["Capacitive displacement gauge"]
    model = entry["model"]
    pickup, target = model["items"][1:]
    top = pickup["center"][2] + pickup["size"][2] / 2
    capacitance = []
    for thickness, gap in [(200, 500), (600, 300), (1000, 100)]:
        target["size"][2] = thickness
        assert target["center"][2] - thickness / 2 - top == gap
        model["voltage"] = 1
        metrics = dict(calculate(project=model, solve=True)["metrics"])
        capacitance.append(metrics["Capacitance (pF)"])
    assert np.all(np.diff(capacitance) > 0)
    model["voltage"] = 4
    driven = dict(calculate(project=model, solve=True)["metrics"])
    assert driven["Stored energy (J)"] == pytest.approx(16 * metrics["Stored energy (J)"], rel=1e-6, abs=0)
    assert driven["Capacitance (pF)"] == pytest.approx(capacitance[-1])


def test_pulse_and_load_balances():
    """Check heat input, terminal power and reaction force against independent balances."""
    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
    head = catalog["Thermal printhead array"]["model"]
    for width in (300, 700):
        head["items"][1]["size"][0] = width
        response = dict(calculate(project=head, solve=True)["metrics"])
        assert response["Volumetric source power (W)"] == pytest.approx(20 + width * 1e-6 * 1e-3 * 1e-4 * 2e11)

    tab = catalog["Twin-weld battery tab"]["model"]
    current = []
    for diameter in (350, 650, 950):
        tab["items"][2]["size"][:2] = [diameter, diameter]
        response = dict(calculate(project=tab, solve=True)["metrics"])
        current.append(response["Terminal current (A)"])
        assert response["Joule power (W)"] == pytest.approx(current[-1] * tab["voltage"])
    assert np.all(np.diff(current) > 0)

    spar = catalog["Foam-filled box spar"]["model"]
    displacement = []
    for contrast in (10, 30):
        spar["solid"]["contrast"] = contrast
        response = dict(calculate(project=spar, solve=True)["metrics"])
        assert response["Clamp reaction (N)"] == pytest.approx(1e6 * 4e-3 * 2e-3)
        displacement.append(response["Peak displacement (nm)"])
    assert displacement[1] < displacement[0]


def test_switch_contact_balance():
    """The stop unloads as the gap opens while total vertical force stays fixed."""
    model = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))["MEMS pressure switch"]["model"]
    applied = 10_000 * 100e-6 * 50e-6
    for gap in (0.6, 1.5):
        model["solid"]["gap"] = gap
        metrics = dict(calculate(project=model, solve=True)["metrics"])
        stop = metrics["Stop reaction (N)"]
        assert metrics["Clamp reaction (N)"] + stop == pytest.approx(applied)
        if gap == 0.6:
            assert 0 < stop < applied
            assert 0 < metrics["Penetration (nm)"] < 10
        else:
            assert stop == metrics["Penetration (nm)"] == 0


def test_trim_tab_twist():
    """The free corner along the spar moves less than the opposite corner."""
    model = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))["Reinforced trim tab"]["model"]
    result = calculate(project=model, solve=True)
    x, y, z = np.asarray(result["points"]).T
    tip = (x == x.max()) & (z == z.max())
    dz = np.asarray(result["displacementNm"])[:, 2]
    assert dz[tip & (y == y.min())].item() < 0
    assert dz[tip & (y == y.max())].item() < dz[tip & (y == y.min())].item()


def test_pushrod_resonance_limit():
    """An additional MPa crosses the drive band while linear buckling remains above load."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))["Actuator pushrod"]
    plan = entry["studies"][0]["plan"]
    for traction in (-6, -7):
        model = entry["model"]
        model["solid"]["traction"] = traction
        metrics = dict(calculate(project=model, solve=True)["metrics"])
        assert metrics[plan["metric"]] == pytest.approx(abs(traction) * 2.4 * 1.6)
        assert (metrics[plan["constraint"]] >= plan["limit"]) == (traction == -6)
        assert metrics["Buckling load factor"] > 1


@pytest.mark.parametrize("name", ["Compression twist coupling", "Double diamond flexure"])
def test_compression_mechanisms(name):
    """Distinguish twist and transverse opening from uniform axial shortening."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))[name]
    result = calculate(project=entry["model"], solve=True)
    points = np.asarray(result["points"])
    delta = np.asarray(result["displacementNm"]) / 1000  # µm
    x, y, z = points.T
    ux, uy, uz = delta.T
    end = np.isclose(x, x.max())
    assert ux[end].mean() < -300
    if name == "Compression twist coupling":
        # Fit an in-plane rotation of the moving face about its centroid.
        before = (y + 1j * z)[end]
        after = before + (uy + 1j * uz)[end]
        angle = np.angle(np.vdot(before - before.mean(), after - after.mean()), deg=True)
        assert -6 < angle < -3
    else:
        for center in (-2000, 2000):
            knees = (abs(x - center) < 400) & (abs(y) > 1500) & (abs(y) <= 1800.01)
            assert uy[knees & (y > 0)].mean() - uy[knees & (y < 0)].mean() > 80

    # Check that the magnified preview preserves tetrahedron orientation.
    cells = np.asarray(result["cells"])
    scale = entry["visualization"]["plots"]["solution"]["deformation_scale"]
    rest = points[cells]
    initial = np.linalg.det(rest[:, 1:] - rest[:, :1])
    for factor in (1, scale):
        deformed = (points + factor * delta)[cells]
        assert np.all(np.linalg.det(deformed[:, 1:] - deformed[:, :1]) / initial > 0)


@pytest.mark.parametrize("name", [
    "MEMS microgripper", "Re-entrant auxetic lattice", "Conventional honeycomb",
    "Compliant motion inverter", "Bimetal thermal actuator", "Folded flexure stage",
    "Chiral rotor lattice", "Aircraft wing box", "MEMS accelerometer",
])
def test_engineering_mechanisms(name):
    """Check motion direction, units and the magnified geometry of the new mechanisms."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))[name]
    model = entry["model"]
    result = calculate(project=model, solve=True)
    metrics = dict(result["metrics"])
    for check in entry["validation"]["metrics"]:
        assert metrics[check["name"]] == pytest.approx(check["expected"], abs=check["tolerance"])
    points = np.asarray(result["points"])
    cells = np.asarray(result["cells"])
    labels = np.asarray(result["labels"])
    delta = np.asarray(result["displacementNm"]) / 1000  # µm
    x, y, z = points.T
    ux, uy, uz = delta.T
    end = np.isclose(x, x.max())
    assert np.allclose(delta[np.isclose(x, x.min())], 0)
    if model["physics"] == "solid":
        assert np.all(labels > 0)

    if name == "MEMS microgripper":
        assert uy[end & (y > 0)].mean() < 0 < uy[end & (y < 0)].mean()
        assert metrics["Travel gain"] == pytest.approx(metrics["Jaw closure (nm)"] / metrics["Drive travel (nm)"])
    elif name in ("Re-entrant auxetic lattice", "Conventional honeycomb"):
        assert ux[end].mean() < 0
        width_change = uy[y > 0.95 * y.max()].mean() - uy[y < 0.95 * y.min()].mean()
        assert width_change < -1 if name.startswith("Re-entrant") else width_change > 0.5
    elif name == "Compliant motion inverter":
        assert ux[end].mean() < -1
        assert ux[(x > 400) & (y < 0)].mean() > 1
    elif name == "Bimetal thermal actuator":
        assert uz[end].mean() < -20
        model["structural"]["regionExpansion"] = model["structural"]["expansion"]
        matched = calculate(project=model, solve=True)
        assert abs(np.asarray(matched["displacementNm"])[end, 2].mean()) < 1000
    elif name == "Folded flexure stage":
        assert ux[end].mean() < -0.3
        assert abs(uy[end].mean()) < 0.01 * abs(ux[end].mean())
    elif name == "Chiral rotor lattice":
        rotations = []
        for i, body in enumerate(model["items"], 1):
            if body["name"].startswith("Rotor"):
                nodes = np.unique(cells[labels == i])
                radius = (x + 1j * y)[nodes]
                rotations.append(np.vdot(radius - radius.mean(), (ux + 1j * uy)[nodes]).imag)
        assert np.sign(rotations).tolist() == [-1, 1, 1, -1]
    elif name == "Aircraft wing box":
        assert uz[end & (y > 0)].mean() > uz[end & (y < 0)].mean() > 20
    else:
        mass = sum(result["volumes"]) * 1e-18 * model["solid"]["density"]
        assert metrics["Clamp reaction (N)"] == pytest.approx(mass * model["solid"]["acceleration"])
        assert ux[end].mean() < 0

    scale = entry["visualization"]["plots"]["solution"]["deformation_scale"]
    rest, shown = points[cells], (points + scale * delta)[cells]
    ratio = np.linalg.det(shown[:, 1:] - shown[:, :1]) / np.linalg.det(rest[:, 1:] - rest[:, :1])
    assert np.all(ratio > 0)


@pytest.mark.parametrize(
    "name, axis, metric",
    [
        ("Contaminant breakthrough filter", 0, "Peak Tracer at +X (1)"),
        ("Pulsed hot-spot detector", 2, "Top surface peak (K)"),
    ],
)
def test_transient_face_readouts(name, axis, metric):
    """Compare the study readout to the last animation frame on the observation face."""
    entry = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))[name]
    result = calculate(project=entry["model"], solve=True)
    coordinates = np.asarray(result["points"])[:, axis]
    frames = np.asarray(result["timeline"]["samples"][0])
    face = np.isclose(coordinates, coordinates.max())
    peak = dict(result["metrics"])[metric]
    assert peak == pytest.approx(frames[-1, face].max())
    assert frames[0, face].max() < peak < frames[-1].max()


def test_telecom_window_matching(monkeypatch):
    """Quarter-wave films match both air interfaces at the design wavelength."""
    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
    # Keep the 46,080-element reference mesh independent of runner free RAM.
    monkeypatch.setattr("optifem_studio.volume.available_memory", lambda: (8000, False))
    model = catalog["Telecom window coating"]["model"]
    window, *films = model["items"]
    index = window["mat"]["n"]
    assert index * window["size"][2] == pytest.approx(0.75 * model["wavelength"])
    for film in films:
        assert film["mat"]["n"] ** 2 == pytest.approx(index)
        assert film["mat"]["n"] * film["size"][2] == pytest.approx(0.25 * model["wavelength"])

    # An odd quarter-wave slab in air has reflectance ((n² - 1) / (n² + 1))².
    bare = dict(calculate(project=dict(model, items=[window]), solve=True)["metrics"])
    coated = dict(calculate(project=model, solve=True)["metrics"])
    reference = ((index**2 - 1) / (index**2 + 1)) ** 2
    coarse = dict(calculate(project=dict(model, items=[window], grid=[6, 5, 32]), solve=True)["metrics"])
    assert bare["Reflection"] == pytest.approx(reference, rel=0.01)
    assert abs(bare["Reflection"] - reference) < 0.5 * abs(coarse["Reflection"] - reference)
    assert coated["Reflection"] < 0.001
    for metrics in (bare, coated):
        assert metrics["Reflection"] + metrics["Transmission"] == pytest.approx(1, abs=0.001)


def test_dc_bridge_balance():
    """Changing only the gauge arm should move its sense pad off half supply."""
    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
    model = catalog["DC strain gauge bridge"]["model"]
    gauge = next(item for item in model["items"] if item["name"] == "Gauge 1")
    for conductivity, expected in [(800, 4 / 9), (1000, 0.5)]:
        gauge["mat"]["sigma"] = conductivity
        result = calculate(project=model, solve=True)
        centers = np.asarray(result["points"])[np.asarray(result["cells"])].mean(axis=1)
        potential = np.asarray(next(f["values"] for f in result["fields"] if f["name"] == "Potential"))
        # Average over the open ends of the high-conductivity sense pads.
        for y, volts in [(-150, 0.5), (150, expected)]:
            pad = (abs(centers[:, 0]) < 80) & (abs(centers[:, 1] - y) < 40)
            assert potential[pad].mean() == pytest.approx(volts, abs=0.002)
        assert result["currentImbalance"] < 1e-5


def test_inverter_temperature_bounds():
    """Positive heating with a uniform sink must not cool the substrate below 333.15 K."""
    from optifem_studio.execution import Model

    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
    model = catalog["SiC traction inverter module"]["model"]
    run = Model(project=model).solve()
    assert run.data["timeline"]["ranges"][0][0] >= 333.15 - 1e-6
    balance = run.data["physicalChecks"]["Transient heat balance"]
    assert balance["source"] == pytest.approx(54)
    assert balance["stored"] == pytest.approx(54 + balance["thermostat"])
    assert run.verify()["passed"]
    model["transient"]["lumped"] = False
    original = Model(project=model).solve()
    assert not original.verify()["passed"]
    dip = original.data["physicalChecks"]["Temperature undershoot"]
    assert dip["value"] > 2 and dip["step"] > 1 and len(dip["locationUm"]) == 3


def test_acoustic_pressure_feedback():
    """Halve the drive by feeding back a calibrated spatial mean of the linear solution."""
    from optifem_studio.execution import Model

    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
    model = Model(project=catalog["Driven acoustic cavity"]["model"])
    sensor = dict(
        name="sensor", unit="Pa", diffusion=1e-8, reaction=1, source=0, drift=[0, 0],
        coupling=[0], regions={}, faces=[dict(kind="flux", value=0)] * 4,
        inputs=[{"from": "model", "field": "Pressure amplitude", "unit": "Pa", "gain": 1, "reference": 0}],
    )
    baseline = model.with_fields(sensor).solve().data
    mean = dict(baseline["observables"])["Mean sensor (Pa)"]
    feedback = dict(field="sensor", unit="Pa", target="pressure", gain=-1 / mean, reference=0)
    data = model.with_fields(sensor, feedback=feedback).solve().data
    assert data["physicsPlan"]["feedback"]["effective"] == pytest.approx(0.5)
    np.testing.assert_allclose(data["fields"][-1]["values"], np.array(baseline["fields"][-1]["values"]) / 2, atol=1e-8)


def test_relay_matches_simultaneous_system():
    """The editable transfer must reproduce the original consistent mass coupling."""
    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
    project = catalog["Diffusion relay"]["model"]
    staged = calculate(project=project, solve=True)
    signal = project.pop("fieldSystem")["stages"][0][0]
    del signal["inputs"]
    project["equations"][0]["coupling"] = [0, 0]
    project["equations"].append(dict(signal, coupling=[-22000, 0]))
    joint = calculate(project=project, solve=True)
    assert staged["physicsPlan"]["stages"][0]["inputs"][0]["location"] == "node"
    for first, second in zip(staged["fields"], joint["fields"], strict=True):
        assert first["name"] == second["name"]
        np.testing.assert_allclose(first["values"], second["values"], atol=1e-11, rtol=1e-10)


@pytest.mark.parametrize("name", [
    "Centrifugal rotor", "Swirl-driven turbine", "Jet turbine rotor", "Coaxial magnetic gear", "EV traction motor",
])
def test_nonlocal_stress_balance(name):
    """Testing the screened equation with one preserves the volume integral of stress."""
    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
    project = catalog[name]["model"]
    result = calculate(project=dict(project, name="User rotor"), solve=True)
    fields = {f["name"]: f for f in result["fields"]}
    stress = np.asarray(fields["Von Mises stress"]["cellValues"])
    average = np.asarray(fields["NonlocalStress"]["values"])[result["cells"]].mean(axis=1)
    weights = np.asarray(result["volumes"])
    assert weights @ average == pytest.approx(weights @ stress, rel=1e-8, abs=0)
    assert np.max(average) < np.max(stress)


def test_busbar_temperature_rise():
    """Halving voltage quarters Joule heating and the linear thermal response."""
    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
    project = catalog["EV battery module busbar"]["model"]
    full = calculate(project=project, solve=True)
    half = calculate(project=dict(project, voltage=project["voltage"]/2), solve=True)
    rise = np.asarray(full["fields"][-1]["values"])
    assert full["fields"][-1]["name"] == "TemperatureRise"
    assert rise.max() > 0
    z = np.asarray(full["points"])[:, 2]
    np.testing.assert_allclose(rise[z == z.min()], 0, atol=1e-10)
    np.testing.assert_allclose(half["fields"][-1]["values"], rise/4, atol=1e-10, rtol=1e-7)


def test_field_declarations():
    """Unsolved field choices agree with real samples, units and vector data."""
    from optifem_studio.physics import manifest
    from optifem_studio.field_system import compile_physics

    catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
    project = catalog["Wound rotor motor"]["model"]
    fields = calculate(project=project, solve=True)["fields"]
    assert manifest["outputs"]["motor"] == [
        [f["name"], f["unit"] or "1", "planar" in f] for f in fields
    ]
    gear = catalog["Coaxial magnetic gear"]["model"]
    gear["fieldSystem"]["stages"][0][0]["inputs"][0]["unit"] = "K"
    with pytest.raises(ValueError, match="Reconnect"):
        compile_physics(gear)
    section = catalog["Current bottleneck"]["model"]
    section["fieldSystem"] = catalog["Diffusion relay"]["model"]["fieldSystem"]
    row = section["fieldSystem"]["stages"][0][0]
    row["inputs"][0].update(field="Current density", unit="A/m²")
    fields = calculate(project=section, solve=True)["fields"]
    assert fields[-1]["name"] == row["name"]
