"""Translate a planar Studio project into a fluid-only channel solve."""

import numpy as np
import OptiFEM as fem
from .builder import _number


def solve_channel(*, space, labels, config, result, progress):
    """Populate velocity, pressure, transport fields and tracer paths in display units."""
    if not hasattr(fem, "flow_cell"):
        raise ValueError("Update OptiFEM for fluid flow.")
    if not isinstance(config, dict):
        raise ValueError("Check channel settings.")
    wake = config.get("wake", False)
    turbulent = config.get("turbulent", False)
    if type(turbulent) is not bool:
        raise ValueError("Select laminar or turbulent flow in Physics.")
    speed = _number(value=config["speed"], low=0.001, high=200) * 1e-3
    density = _number(value=config["density"], low=1, high=30000)
    viscosity = _number(value=config["viscosity"], low=0.01, high=1000) * 1e-3
    count = config["particles"]
    steps = config["steps"]
    if type(count) is not int or not 0 <= count <= 64 or type(steps) is not int or not (steps == 0 or 4 <= steps <= 40):
        raise ValueError("Use up to 64 tracers and 4–40 time steps.")
    fluid = labels == 0
    if not fluid.any() or fluid.sum() > (6000 if steps else 16000) or fluid.sum() * (steps + 1) > 100000:
        raise ValueError("Check the open channel and reduce mesh resolution or time steps.")
    points = space.points
    if np.any(np.isin(points[space.cells[~fluid], 0], [points[:, 0].min(), points[:, 0].max()])):
        raise ValueError("Keep the full left inlet and right outlet clear of solids.")
    nodes, indices = np.unique(space.cells[fluid].ravel(), return_inverse=True)
    mesh = fem.FunctionSpace(points=points[nodes], cells=indices.reshape(-1, 3))
    length, height = np.ptp(mesh.points, axis=0)
    depth = _number(value=config.get("depth", 0), low=0, high=1e5) * 1e-6
    domain = mesh
    mid = mesh.cells
    if depth:
        if not hasattr(fem, "extrude_channel"):
            raise ValueError("Update OptiFEM to model channel depth.")
        layers = config.get("layers", 4)
        if type(layers) is not int or layers not in (2, 4, 6, 8):
            raise ValueError("Use 2, 4, 6 or 8 depth intervals.")
        tetrahedra = len(mesh.cells) * 3 * layers
        if tetrahedra > 24000 or tetrahedra * max(1, steps) > 120000:
            raise ValueError("Reduce mesh resolution, depth intervals or startup steps for this channel.")
        domain = fem.extrude_channel(section=mesh, depth=depth, layers=layers, grading=1.25)
        mid = mesh.cells + len(mesh.points) * (layers // 2)
    duration = _number(value=config["duration"], low=0.0001, high=1e7) * 1e-3
    transport = config["transport"]
    if transport not in ("none", "heat", "dye"):
        raise ValueError("Choose heat, dye or fluid alone.")
    options = {}
    if transport != "none":
        options["diffusivity"] = _number(value=config["diffusivity"], low=0.0001, high=1e4) * 1e-6
        if transport == "heat":
            options.update(wall_temperature=_number(value=config["wall"], low=1, high=5000), inlet_temperature=_number(value=config["inlet"], low=1, high=5000))
        else:
            options["mixing"] = True
    if progress:
        progress(stage="Solving channel flow")
    if wake:
        if not hasattr(fem, "channel_wake"):
            raise ValueError("Update OptiFEM to use time-resolved wake flow.")
        solved = fem.channel_wake(mesh=mesh, speed=speed, viscosity=viscosity, density=density, duration=duration, resolution=result["resolution"], progress=(lambda done, total: progress(stage=f"Computing wake · {100 * done // total}%")) if progress else None)
        steps = len(solved["times"]) - 1
    elif turbulent:
        if depth or steps or transport != "none" or not fluid.all():
            raise ValueError("Turbulent mean flow requires a clear planar channel, steady flow and no scalar transport.")
        if not hasattr(fem, "turbulent_channel"):
            raise ValueError("Update OptiFEM to use turbulent channel flow.")
        friction = _number(value=config.get("frictionRe", 550), low=180, high=5200)
        solved = fem.turbulent_channel(mesh=domain, viscosity=viscosity, density=density, friction_reynolds=friction)
        speed = solved["bulk"]
    else:
        solved = fem.flow_cell(mesh=domain, speed=speed, viscosity=viscosity, density=density, steps=steps, duration=duration, progress=(lambda i: progress(stage=f"Flow step {i}/{steps}")) if steps and progress else None, **options)
    velocity = solved["velocity"][:, mid].mean(2) * 1e3
    pressures = solved["pressure"][:, mid].mean(2)
    frames = []
    for i, vector in enumerate(velocity):
        fields = [dict(name="Speed", unit="mm/s", values=np.linalg.norm(vector, axis=1).tolist(), planar=vector[:, :2].tolist()), dict(name="Pressure", unit="Pa", values=pressures[i].tolist())]
        if wake:
            fields.append(dict(name="Vorticity", unit="1/s", values=solved["vorticity"][i, mid].mean(1).tolist()))
        if turbulent:
            fields.append(dict(name="Eddy viscosity ratio", unit="", values=solved["eddy_ratio"][mid].mean(1).tolist()))
        if transport != "none":
            fields.append(dict(name="Temperature" if transport == "heat" else "Dye fraction", unit="K" if transport == "heat" else "", values=solved["scalar"][i, mid].mean(1).tolist()))
        frames.append(fields)
    # Remove solid triangles from probes and statistics as well as the plot.
    result.update(points=(mesh.points * 1e6).tolist(), cells=mesh.cells.tolist(), labels=labels[fluid].tolist(), quality=np.asarray(result["quality"])[fluid].tolist(), fields=frames[-1])
    metrics = [["Pressure drop (Pa)", solved["drop"]], ["Peak speed (mm/s)", np.linalg.norm(velocity[-1], axis=1).max()], ["Reynolds number", speed * height * density / viscosity], ["Flux mismatch (%)", 100 * solved["imbalance"]]]
    if wake:
        metrics[2][0] = "Peak inlet Reynolds number (height)"
        metrics.extend([["Lattice spacing (µm)", solved["spacing"] * 1e6], ["Warm-up (ms)", solved["warmup"] * 1e3]])
    if turbulent:
        metrics[2][0] = "Bulk Reynolds number"
        metrics.extend([["Friction Reynolds number", friction], ["Mean bulk speed (mm/s)", speed * 1e3], ["Wall shear (Pa)", solved["shear"]]])
    if depth:
        result["volumeCounts"] = dict(nodes=len(domain.points), tetrahedra=len(domain.cells))
        metrics.append(["Tetrahedra", len(domain.cells)])
        metrics[1][0] = "Peak midplane speed (mm/s)"
    if count or steps:
        playback = dict(duration=duration * 1e3, frames=frames if steps else [], last=steps * 10 if steps else 160)
        result["channel"] = playback
        if count:
            spread = _number(value=config["spread"], low=1, high=99) / 100
            offset = _number(value=config["offset"], low=-49, high=49) / 100
            if count > 1 and abs(offset) + spread / 2 >= 0.5:
                raise ValueError("Keep the injection band inside the channel.")
            y = np.linspace(-0.5, 0.5, count) if count > 1 else np.zeros(1)
            seeds = np.column_stack((np.full(count, mesh.points[:, 0].min()), (mesh.points[:, 1].max() + mesh.points[:, 1].min()) / 2 + height * (offset + spread * y)))
            if depth:
                seeds = np.column_stack((seeds, np.zeros(count)))
            if progress:
                progress(stage="Tracking particles")
            # Keep the presentation clock independent of the integration grid.
            frames_count = playback["last"]
            peak_speed = np.linalg.norm(solved["velocity"], axis=2).max()
            span = min(height, depth) if depth else height
            stride = max(1, int(np.ceil(4 * peak_speed * duration / (span * frames_count))))
            n = frames_count * stride
            # Bound the path and crossing buffers for pathological SI input ranges.
            limit = min(32000, 1000000 // count)
            if n > limit:
                maximum_ms = 1000 * (limit // frames_count) * frames_count * span / (4 * peak_speed)
                raise ValueError(f"Particle tracking needs {n:,} steps. In Study → Duration, use at most {maximum_ms * 0.99:.3g} ms, or disable Track particles in Physics.")
            playback["integrationSteps"] = n
            metrics.append(["Tracking steps", n])
            dynamics = {}
            diameter = _number(value=config.get("diameter", 0), low=0, high=100)
            release = _number(value=config.get("release", 0), low=0, high=90)
            if diameter or release:
                if not hasattr(fem, "crossing_events"):
                    raise ValueError("Update OptiFEM to use particle dynamics.")
                release_frames = np.rint(np.linspace(0, frames_count * release / 100, count)).astype(int)
                playback["release"] = release_frames.tolist()
                dynamics["release"] = release_frames * stride
            if diameter:
                dynamics.update(diameter=diameter * 1e-6, particle_density=_number(value=config["particleDensity"], low=1, high=30000), fluid_density=density, viscosity=viscosity, gravity=[0, -9.80665, 0] if depth else [0, -9.80665])
                if config.get("brownian"):
                    seeds[:, 0] += length * 0.01
                    dynamics.update(temperature=293.15, seed=42)
            paths = fem.trace_particles(mesh=domain, velocity=solved["velocity"], seeds=seeds, duration=duration, steps=n, **dynamics)
            if hasattr(fem, "crossing_events"):
                plane = mesh.points[:, 0].min() + length * _number(value=config.get("detector", 75), low=2, high=99) / 100
                readings = fem.crossing_events(paths=paths, plane=plane)
                playback["detector"] = float(plane * 1e6)
                playback["events"] = np.column_stack((readings["particle"] + 1, readings["time"] * 1000, readings["position"] * 1e6, readings["velocity"] * 1e3)).tolist()
                metrics.append(["Detector count", len(readings["particle"])])
            trajectories = paths["positions"][::stride]
            playback["positions"] = (trajectories[:, :, :2] * 1e6).tolist()
            if depth:
                playback["z"] = (trajectories[:, :, 2] * 1e6).tolist()
            exited = np.isclose(trajectories[-1, :, 0], mesh.points[:, 0].max(), rtol=0, atol=length * 1e-8)
            playback["stops"] = [float(t * 1e3) if np.isfinite(t) else None for t in paths["stop"]]
            playback["exits"] = [float(t * 1e3) if done else None for done, t in zip(exited, np.minimum(duration, paths["stop"]))]
            metrics.append(["Exited particles", int(exited.sum())])
            if exited.any():
                metrics.append(["Mean exit time (ms)", 1e3 * np.minimum(duration, paths["stop"][exited]).mean()])
    result["observables"] = [[name, float(value)] for name, value in metrics]
    result["metrics"] = [["Final " + name[0].lower() + name[1:] if steps and name in ("Pressure drop (Pa)", "Peak speed (mm/s)", "Peak midplane speed (mm/s)", "Flux mismatch (%)") else name, f"{value:.5g}"] for name, value in metrics]
