"""Flow-cell checks through the Studio project boundary."""

import json
from pathlib import Path
import numpy as np
import pytest
from optifem_studio.builder import calculate
from optifem_studio.refinement import refine_study
from optifem_studio.worker import execute



@pytest.fixture
def channel():
    """A 400 by 100 µm channel with a one-third-width post."""
    material = dict(n=1.33, k=0.6, eps=1, sigma=1, dn=0, r=0, q=0)
    options = dict(speed=2, viscosity=1, density=1000, steps=0, duration=320, particles=13, spread=70, offset=0, transport="none", inlet=295, wall=315, diffusivity=0.14)
    items = [dict(kind="circle", op="layer", x=0, y=0, w=30, h=30, mat=material)]
    return dict(format=2, physics=dict(optical=False, heat=False, electric="off"), flow=options, w=400, h=100, bg=material, items=items, study=dict(res=32))


def test_channel_paths(channel):
    """Tracers must go around the post and reach the outlet on both sides."""
    result = calculate(project=channel, solve=True)
    playback = result["channel"]
    positions = np.array(playback["positions"])
    assert positions.shape == (161, 13, 2)
    assert np.linalg.norm(positions, axis=2).min() > 13
    assert np.min(np.abs(positions[0, :, 0] + 200)) < 1e-10
    exited = np.array([time is not None for time in playback["exits"]])
    assert exited[:6].any() and exited[7:].any()
    assert dict(result["observables"])["Flux mismatch (%)"] < 1e-5
    assert len(result["cells"]) == len(result["fields"][0]["planar"])
    assert not any(result["labels"])


def test_heated_startup(channel):
    """The scalar solution starts at inlet temperature and develops with time."""
    channel["items"] = []
    channel["flow"].update(transport="heat", steps=6, particles=0)
    result = calculate(project=channel, solve=True)
    frames = result["channel"]["frames"]
    assert len(frames) == 7
    assert np.max(frames[0][0]["values"]) == 0
    assert frames[-1] == result["fields"]
    assert np.min(frames[0][2]["values"]) == pytest.approx(295)
    assert 307 < np.mean(frames[-1][2]["values"]) < 315


def test_bad_injection(channel):
    """Reject a sample band extending outside the channel."""
    channel["flow"]["offset"] = 45
    with pytest.raises(ValueError, match="band"):
        calculate(project=channel, solve=True)


def test_detector(channel):
    """Match release and detection times on both sides of the post."""
    channel["flow"].update(diameter=1, particleDensity=1050, brownian=True, release=20, detector=75)
    data = calculate(project=channel, solve=True)["channel"]
    assert data["release"][-1] == 32
    assert data["detector"] == pytest.approx(100.0)
    assert len(data["events"]) >= 5
    for particle, time, x, _, vx, _ in data["events"]:
        assert time >= 2 * data["release"][int(particle) - 1]
        assert x == pytest.approx(100.0) and vx > 0


def test_finite_depth(channel):
    """Retain full depth trajectories while plotting midplane triangles."""
    channel["study"]["res"] = 18
    channel["flow"].update(depth=60, layers=4)
    result = calculate(project=channel, solve=True)
    playback = result["channel"]
    assert np.shape(playback["z"]) == (161, 13)
    assert np.max(np.abs(playback["z"])) <= 30.00001
    assert len(playback["events"][0]) == 8
    assert dict(result["observables"])["Tetrahedra"] == 12 * len(result["cells"])
    assert result["volumeCounts"] == dict(nodes=5 * len(result["points"]), tetrahedra=12 * len(result["cells"]))


def test_tracking_substeps(channel):
    """Preserve playback, detector timing and staggered release on a long run."""
    channel["items"] = []
    channel["study"]["res"] = 96
    channel["flow"].update(particles=3, duration=8000, release=25, detector=75)
    data = calculate(project=channel, solve=True)["channel"]
    assert data["integrationSteps"] > data["last"] == 160
    assert len(data["positions"]) == 161
    assert data["release"] == [0, 20, 40]
    center = next(event for event in data["events"] if event[0] == 2)
    assert center[1] == pytest.approx(1150, abs=3)
    assert data["exits"][1] == pytest.approx(1200, abs=3)


def test_turbulent_mean_flow(channel):
    """Verify wall stress, pressure balance, duration and geometry restrictions."""
    channel["flow"].update(turbulent=True, frictionRe=550, duration=25)
    with pytest.raises(ValueError, match="straight"):
        calculate(project=channel, solve=False)
    channel["items"][0]["hidden"] = True
    with pytest.raises(ValueError, match="Hidden shapes"):
        calculate(project=channel, solve=False)
    channel.update(items=[], w=40000, h=10000, study=dict(res=160))
    data = calculate(project=channel, solve=True)
    metrics = dict(data["observables"])
    assert metrics["Pressure drop (Pa)"] == pytest.approx(96.8)
    assert metrics["Wall shear (Pa)"] == pytest.approx(12.1)
    assert 1800 < metrics["Mean bulk speed (mm/s)"] < 2200
    assert len(data["channel"]["events"]) == 13
    assert max(data["fields"][2]["values"]) > 1
    channel["study"]["res"] = 32
    channel["flow"]["particles"] = 0
    report = refine_study(project=channel, quantity="Pressure drop (Pa)", levels=3)["data"]["refinement"]
    assert report["history"][1]["change"] > 0
    assert report["history"][1]["value"] == pytest.approx(96.8)
    channel["flow"]["steps"] = 8
    with pytest.raises(ValueError, match="steady"):
        calculate(project=channel, solve=True)


@pytest.mark.parametrize("steps", [0, 4])
def test_adaptive_channel(channel, steps):
    """Check particle sensitivity alongside pressure and separate startup errors."""
    channel["flow"]["steps"] = steps
    run = refine_study(project=dict(channel, adaptiveMesh=True), quantity="Pressure drop (Pa)", levels=3)
    report = run["data"]["refinement"]
    assert len(report["history"]) == 3
    for row in report["history"][1:]:
        assert 0 <= row["pathChange"] <= row["change"]
    assert bool(report["temporal"]) == bool(steps)
    assert report["history"][-1]["elements"] > report["history"][0]["elements"]


def test_cylinder_wake(channel):
    """Check alternating crossflow on two grids, signed curl and one-way tracer transport."""
    channel.update(w=32000, h=10000)
    channel["items"][0].update(x=-8500, w=2000, h=2000)
    channel["flow"].update(wake=True, speed=150, duration=210, particles=25, spread=78, release=30)
    periods = []
    for resolution in (96, 120):
        channel["study"]["res"] = resolution
        data = calculate(project=channel, solve=True)
        playback = data["channel"]
        centers = np.asarray(data["points"])[np.asarray(data["cells"])].mean(axis=1)
        downstream = np.argmin(np.linalg.norm(centers, axis=1))
        crossflow = np.array([frame[0]["planar"][downstream][1] for frame in playback["frames"]])
        assert crossflow.min() < -40 and crossflow.max() > 40
        rising = np.flatnonzero((crossflow[1:] > 0) & (crossflow[:-1] <= 0))
        assert rising.size >= 2
        times = (rising - crossflow[rising] / np.diff(crossflow)[rising]) * playback["duration"] / (len(crossflow) - 1)
        periods.append(np.diff(times).mean())
        curl = np.array(playback["frames"][-1][2]["values"])
        assert curl.min() < -100 and curl.max() > 100
        assert dict(data["observables"])["Flux mismatch (%)"] < 5
        assert playback["events"]
        assert np.linalg.norm(np.asarray(playback["positions"]) - [-8500, 0], axis=2).min() > 900
    assert 60 < periods[1] < 80
    assert periods[1] == pytest.approx(periods[0], rel=0.1)
    channel["flow"].update(wake=True, turbulent=True)
    with pytest.raises(ValueError, match="Wake flow"):
        calculate(project=channel, solve=False)


def test_wake_diagnostic(channel, capsys):
    """Preserve the editable setting and measured limits across the worker boundary."""
    channel.update(w=32000, h=10000)
    channel["study"]["res"] = 120
    channel["items"][0].update(x=-8500, w=2000, h=2000)
    channel["flow"].update(wake=True, speed=150, duration=0.01, particles=0)
    execute(request={"action": "solve", "project": channel}, cache={})
    response = json.loads(capsys.readouterr().out.splitlines()[-1])
    diagnostic = response["diagnostic"]
    assert diagnostic["parameter"] == "duration"
    assert "cells per step" in diagnostic["detail"]
    assert "10 µs" in diagnostic["advice"]
    assert diagnostic["title"] in response["error"]


@pytest.mark.parametrize("closure", ["carreau", "mixing_length", "smagorinsky"])
def test_viscosity_models(channel, closure):
    channel.update(items=[], study=dict(res=8))
    channel["flow"].update(closure=closure, particles=0, steps=4, depth=50, layers=2)
    result = calculate(project=channel, solve=True)
    assert len(result["channel"]["frames"]) >= 4
    if closure == "smagorinsky":
        channel["flow"]["steps"] = 0
        with pytest.raises(ValueError, match="Startup"):
            calculate(project=channel, solve=True)


def test_sst_and_injection(channel):
    channel.update(items=[],study=dict(res=8))
    flow=channel["flow"]
    flow.update(turbulent=True,turbulence="sst",particles=0)
    assert calculate(project=channel,solve=True)["fields"][-1]["name"]=="Specific dissipation"
    flow.update(turbulent=False,depth=50,layers=2,particles=5,depthSpread=50,diameter=2,diameterCV=20,particleDensity=1000,duration=10,forcing="acoustic")
    trace=calculate(project=channel,solve=True)["channel"]
    assert np.ptp(trace["diameters"])>0 and np.ptp(trace["z"][0])==pytest.approx(25)
    flow["forcing"]="dep"
    assert calculate(project=channel,solve=True)["channel"]["positions"]!=trace["positions"]


@pytest.mark.parametrize("forcing",["electrodes","helmholtz"])
def test_solved_manipulation(channel,forcing):
    channel.update(items=[],study=dict(res=8))
    channel["flow"].update(depth=50,layers=2,particles=3,diameter=2,particleDensity=1000,density=1000,duration=10,forcing=forcing)
    result=calculate(project=channel,solve=True)
    assert dict(result["observables"])["Peak force density (N/m³)"]>0



def test_turbulent_cooling(channel):
    """The two walls remove the same power for different eddy Prandtl numbers."""
    from inspect import signature
    import OptiFEM as fem
    if "wall_flux" not in signature(fem.turbulent_channel).parameters:
        pytest.skip("Requires turbulent heating")
    channel.update(items=[], w=40000, h=10000, study=dict(res=48))
    channel["flow"].update(turbulent=True, wallHeating=True, wallFlux=-40000, inlet=340, particles=0)
    temperatures = []
    for pr in (.7, 1.1):
        channel["flow"]["eddyPr"] = pr
        result = calculate(project=channel, solve=True)
        metrics = dict(result["observables"])
        bulk = metrics["Outlet bulk temperature (K)"]
        wall = metrics["Outlet wall temperature (K)"]
        assert wall < bulk < 340
        assert (340 - bulk) * 4180 * .01 * metrics["Mean bulk speed (mm/s)"] == pytest.approx(3200)
        temperatures.append(wall)
    assert temperatures[0] > temperatures[1]


def test_wale_startup(channel):
    """Ensure the WALE channel runs in 3D and only during startup."""
    from inspect import signature
    import OptiFEM as fem
    if "gradient" not in signature(fem.FlowClosure.viscosity).parameters:
        pytest.skip("Requires WALE")
    channel.update(items=[], study=dict(res=16))
    channel["flow"].update(depth=80, layers=4, closure="wale", particles=0, speed=100, duration=4, steps=8, viscosity=.5)
    result = calculate(project=channel, solve=True)
    assert len(result["channel"]["frames"]) == 9
    assert 0 < dict(result["observables"])["Final peak eddy viscosity ratio"] < .1
    channel["flow"]["steps"] = 0
    with pytest.raises(ValueError, match="Startup"):
        calculate(project=channel, solve=True)


def test_sheath_balance():
    """Only sample trajectories count at the detector, including with a pump off."""
    catalog = Path(__file__).resolve().parents[1] / "frontend/src/generated-examples.json"
    project = json.loads(catalog.read_text())["Hydrodynamic focusing flow cell"]["model"]
    results = {}
    for lower, upper in [(3, 3), (1, 5), (5, 1), (0, 0)]:
        project["flow"].update(lowerSheath=lower, upperSheath=upper)
        result = calculate(project=project, solve=True)
        metrics = dict(result["observables"])
        results[lower, upper] = metrics
        assert metrics["Detector count"] == 17
        assert metrics["Outlet flow (nL/s)"] == pytest.approx(2 + lower + upper)
        assert metrics["Flux mismatch (%)"] < 1e-5
        paths = result["channel"]
        if lower + upper:
            assert np.shape(paths["sheath"]) == (len(paths["positions"]), 14, 3)
        else:
            assert not any(paths["sheath"])
    assert results[3, 3]["Injection span (µm)"] == pytest.approx(42)
    assert results[3, 3]["Tracer span (µm)"] < results[0, 0]["Tracer span (µm)"] / 3
    assert results[3, 3]["Center error (µm)"] < 0.2
    assert results[1, 5]["Band center (µm)"] < -6
    assert results[5, 1]["Band center (µm)"] == pytest.approx(-results[1, 5]["Band center (µm)"], abs=0.25)

    # The solid shoulders occupy most of the planar mesh. Only fluid
    # triangles consume the extrusion budget.
    project["flow"].update(layers=8, lowerSheath=3, upperSheath=3)
    refined = calculate(project=project, solve=True)
    assert refined["volumeCounts"]["tetrahedra"] == 24 * len(refined["cells"])
    assert dict(refined["observables"])["Tracer span (µm)"] == pytest.approx(results[3, 3]["Tracer span (µm)"], rel=0.05)

    project["flow"].update(layers=4, duration=1, upperSheath=0)
    incomplete = calculate(project=project, solve=True)
    assert "Tracer span (µm)" not in dict(incomplete["observables"])
    assert len(incomplete["channel"]["sheath"][0]) == 7
    project["flow"]["detector"] = 20
    with pytest.raises(ValueError, match="downstream"):
        calculate(project=project, solve=True)


def test_formula_wind_tunnel():
    """Recover the section force from the coefficient, inlet speed and projected height."""
    catalog = Path(__file__).parents[1] / "frontend/src/generated-examples.json"
    model = json.loads(catalog.read_text(encoding="utf-8"))["Formula car wind tunnel"]["model"]
    result = calculate(project=model, solve=True)
    values = dict(result["observables"])
    assert values["Reference height (mm)"] == pytest.approx(1218.75)
    assert values["Drag (µN/m)"] == pytest.approx(0.458584, rel=.02)
    assert values["Flux mismatch (%)"] < .01
    pressure = .5 * 1.2 * .00044**2
    assert values["Section drag coefficient"] * pressure * 1.21875 == pytest.approx(values["Drag (µN/m)"] * 1e-6)
    assert np.isfinite(result["channel"]["positions"]).all()
    model["flow"].update(speed=0.24, particles=0)
    slower = calculate(project=model, solve=True)
    assert 0 < dict(slower["observables"])["Drag (µN/m)"] < values["Drag (µN/m)"]


def test_obstacle_forces(channel):
    """The centered cylinder has negligible transverse load. Wall baffles are excluded."""
    channel["flow"].update(bodyForces=True, particles=0)
    values = dict(calculate(project=channel, solve=True)["observables"])
    assert abs(values["Lift (µN/m)"]) < .03 * values["Drag (µN/m)"]
    channel["items"][0].update(kind="rectangle", y=35)
    with pytest.raises(ValueError, match="clear of every channel wall"):
        calculate(project=channel, solve=True)
    channel["flow"]["wake"] = True
    with pytest.raises(ValueError, match="steady planar"):
        calculate(project=channel, solve=True)
