"""Translate a planar Studio project into a fluid-only channel solve."""

import numpy as np
import OptiFEM as fem
from ._inputs import _number


def solve_channel(*, space, labels, config, result, progress):
    """Populate velocity, pressure, transport fields and tracer paths in display units."""
    if not isinstance(config, dict):
        raise ValueError("Check channel settings.")
    wake = config.get("wake", False)
    turbulent = config.get("turbulent", False)
    if type(turbulent) is not bool:
        raise ValueError("Select laminar or turbulent flow in Physics.")
    focusing = config.get("focusing", False)
    if type(focusing) is not bool:
        raise ValueError("Choose a valid inlet arrangement.")
    if not focusing:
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
    if not focusing and np.any(np.isin(points[space.cells[~fluid], 0], [points[:, 0].min(), points[:, 0].max()])):
        raise ValueError("Keep the full left inlet and right outlet clear of solids.")
    nodes, indices = np.unique(space.cells[fluid].ravel(), return_inverse=True)
    mesh = fem.FunctionSpace(points=points[nodes], cells=indices.reshape(-1, 3))
    length, height = np.ptp(mesh.points, axis=0)
    depth = _number(value=config.get("depth", 0), low=0, high=1e5) * 1e-6
    domain = mesh
    mid = mesh.cells
    if depth:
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
    closure = config.get("closure", "newtonian")
    measure = config.get("bodyForces", False)
    if type(measure) is not bool:
        raise ValueError("Choose whether to measure obstacle forces.")
    if measure:
        if focusing or depth or turbulent or wake or steps:
            raise ValueError("Obstacle forces require steady planar finite-element flow with one inlet.")
        solids = points[space.cells[~fluid]]
        if not solids.size or np.any(solids[:, :, 1] <= points[:, 1].min()) or np.any(solids[:, :, 1] >= points[:, 1].max()):
            raise ValueError("For drag and lift, keep solid obstacles clear of every channel wall.")
        # Explicit Newtonian stress enables the engine's constrained momentum reactions.
        options["closure"] = fem.FlowClosure(model="newtonian")
    if closure != "newtonian":
        if wake or turbulent or closure not in ("carreau", "mixing_length", "smagorinsky", "wale"):
            raise ValueError("Select a viscosity model for finite-element flow only.")
        if closure == "carreau":
            scale = _number(value=config.get("relaxation", 10), low=0.001, high=1e6) * 1e-3
            options["closure"] = fem.FlowClosure(model=closure, scale=scale, exponent=_number(value=config.get("index", 0.5), low=0.01, high=1))
        elif closure == "mixing_length":
            options["closure"] = fem.FlowClosure(model=closure, scale=_number(value=config.get("mixLength", 2), low=0.001, high=1e5) * 1e-6)
        else:
            if not depth or not steps:
                raise ValueError("For LES select Finite depth in Physics and Startup in Solver.")
            options["closure"] = fem.FlowClosure(model=closure, scale=_number(value=config.get(closure, 0.5 if closure=="wale" else 0.15), low=0.001, high=1))
    if transport != "none":
        options["diffusivity"] = _number(value=config["diffusivity"], low=0.0001, high=1e4) * 1e-6
        if transport == "heat":
            options.update(wall_temperature=_number(value=config["wall"], low=1, high=5000), inlet_temperature=_number(value=config["inlet"], low=1, high=5000))
        else:
            options["mixing"] = True
    if progress:
        progress(stage="Solving channel flow")
    if focusing:
        if wake or turbulent or steps or not depth or transport != "none":
            raise ValueError("Sheath focusing requires steady finite-depth flow without scalar transport.")
        if not np.allclose(mesh.points.min(0), points.min(0), atol=1e-14, rtol=0) or not np.allclose(
            mesh.points.max(0), points.max(0), atol=1e-14, rtol=0
        ):
            raise ValueError("Leave a fluid opening on each side of the drawing.")
        rates = np.array([
            _number(value=config["sampleRate"], low=0.001, high=1000),
            _number(value=config["lowerSheath"], low=0, high=1000),
            _number(value=config["upperSheath"], low=0, high=1000),
        ]) * 1e-12
        # The four open faces can be narrower than the drawing. Normalize each
        # parabolic profile with its own boundary quadrature, including depth.
        prescribed = np.zeros_like(domain.points)
        weights = {}
        openings = {}
        for face, axis in (("x_min", 0), ("y_min", 1), ("y_max", 1), ("x_max", 0)):
            facets = domain.face_indices(name=face)
            if not len(facets):
                raise ValueError(f"Missing fluid port on {face}.")
            nodes = domain.boundary_facets[facets]
            facet_areas = domain.boundary_measures[facets]
            w = np.bincount(nodes.ravel(), weights=np.repeat(facet_areas / 3, 3), minlength=len(domain.points))
            weights[face] = w
            cross = domain.points[w > 0][:, [1 - axis, 2]]
            spans = np.ptp(cross, axis=0)
            if not np.isclose(facet_areas.sum(), spans.prod(), rtol=1e-7, atol=0):
                raise ValueError(f"Use one connected rectangular opening on {face}.")
            openings[face] = (cross.min(0)[0], cross.max(0)[0])
            if face == "x_max":
                continue
            unit = (cross - cross.min(0)) / spans
            profile = np.prod(unit * (1 - unit), axis=1)
            integral = w[w > 0] @ profile
            if integral <= 0:
                raise ValueError(f"Refine the mesh to resolve the inlet on {face}.")
            rate = {"x_min": rates[0], "y_min": rates[1], "y_max": -rates[2]}[face]
            prescribed[w > 0, axis] = rate * profile / integral
        if not np.allclose(openings["y_min"], openings["y_max"], atol=1e-14, rtol=0):
            raise ValueError("Align the upper and lower sheath openings.")
        inlet_min, inlet_max = openings["x_min"]
        height = inlet_max - inlet_min
        speed = prescribed[:, 0].max()
        flow = fem.laminar_flow(mesh=domain, viscosity=viscosity, density=density, outlet="x_max",
                                boundary_velocity=prescribed[np.unique(domain.boundary_facets)], relaxation=1.0, **options)
        outlet_rate = weights["x_max"] @ flow.velocity[:, 0]
        pressure = {face: w @ flow.pressure / w.sum() for face, w in weights.items()}
        solved = dict(velocity=flow.velocity[None], pressure=flow.pressure[None],
                      drop=pressure["x_min"] - pressure["x_max"], imbalance=abs(1 - outlet_rate / rates.sum()))
    elif wake:
        solved = fem.channel_wake(mesh=mesh, speed=speed, viscosity=viscosity, density=density, duration=duration, resolution=result["resolution"], progress=(lambda done, total: progress(stage=f"Computing wake · {100 * done // total}%")) if progress else None)
        steps = len(solved["times"]) - 1
    elif turbulent:
        if depth or steps or transport != "none" or not fluid.all():
            raise ValueError("Turbulent mean flow requires a clear planar channel, steady flow and no scalar transport.")
        friction = _number(value=config.get("frictionRe", 550), low=180, high=5200)
        if config.get("turbulence","cess")!="cess":
            options["model"]=config["turbulence"]
        if type(config.get("wallHeating", False)) is not bool:
            raise ValueError("Check turbulent heat transfer settings.")
        if config.get("wallHeating"):
            options.update(wall_flux=_number(value=config.get("wallFlux", 10000), low=-1e9, high=1e9),
                           inlet_bulk=_number(value=config["inlet"], low=1, high=5000),
                           heat_capacity=_number(value=config.get("specificHeat", 4180), low=1, high=1e6),
                           conductivity=_number(value=config.get("fluidK", .6), low=.001, high=1e4),
                           turbulent_prandtl=_number(value=config.get("eddyPr", .85), low=.1, high=5))
        solved = fem.turbulent_channel(**options,mesh=domain, viscosity=viscosity, density=density, friction_reynolds=friction)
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
            for key, name, unit in [("temperature", "Temperature", "K"), ("heat_flux", "Inward heat flux", "W/m²"), ("wall_units", "Wall distance y+", ""), ("reynolds_shear", "Reynolds shear magnitude", "Pa")]:
                if key in solved:
                    fields.append(dict(name=name, unit=unit, values=solved[key][mid].mean(1).tolist()))
            if "turbulent_energy" in solved:
                fields.extend([dict(name=name,unit=unit,values=solved[key][mid].mean(1).tolist()) for name,unit,key in [("Turbulent kinetic energy","m²/s²","turbulent_energy"),("Specific dissipation","1/s","specific_dissipation")]])
        if transport != "none":
            fields.append(dict(name="Temperature" if transport == "heat" else "Dye fraction", unit="K" if transport == "heat" else "", values=solved["scalar"][i, mid].mean(1).tolist()))
        frames.append(fields)
    # Remove solid triangles from probes and statistics as well as the plot.
    result.update(points=(mesh.points * 1e6).tolist(), cells=mesh.cells.tolist(), labels=labels[fluid].tolist(), quality=np.asarray(result["quality"])[fluid].tolist(), fields=frames[-1])
    metrics = [["Pressure drop (Pa)", solved["drop"]], ["Peak speed (mm/s)", np.linalg.norm(velocity[-1], axis=1).max()], ["Reynolds number", speed * height * density / viscosity], ["Flux mismatch (%)", 100 * solved["imbalance"]]]
    if measure:
        # Only internal no-slip boundaries contribute. The fluid exerts the
        # opposite of the constraint force, per metre of out-of-plane span.
        boundary = np.unique(mesh.boundary_facets)
        inside = (mesh.points[boundary] > points.min(axis=0)) & (mesh.points[boundary] < points.max(axis=0))
        body = boundary[inside.all(axis=1)]
        if not len(body):
            raise ValueError("Refine the mesh to resolve a closed obstacle.")
        drag, lift = -solved["flow"].reactions[body].sum(axis=0)
        reference = np.ptp(mesh.points[body, 1])
        metrics[:0] = [
            ["Drag (µN/m)", drag * 1e6],
            ["Lift (µN/m)", lift * 1e6],
            ["Section drag coefficient", drag / (0.5 * density * speed**2 * reference)],
            ["Reference height (mm)", reference * 1e3],
        ]
    if focusing:
        metrics.extend([
            ["Sample flow (nL/s)", rates[0] * 1e12],
            ["Sheath flow (nL/s)", rates[1:].sum() * 1e12],
            ["Outlet flow (nL/s)", outlet_rate * 1e12],
            ["Maximum inlet drop (Pa)", max(pressure[k] for k in ("x_min", "y_min", "y_max")) - pressure["x_max"]],
        ])
    if transport == "dye" and "scalar" in solved:
        outlet = domain.boundary_facets[domain.face_indices(name="x_max")]
        areas = domain.boundary_measures[domain.face_indices(name="x_max")]
        # Integrate positive outgoing dye flux at Gaussian quadrature points.
        if depth:
            quadrature = np.array([[2/3,1/6,1/6],[1/6,2/3,1/6],[1/6,1/6,2/3]])
        else:
            xi = .5 + np.array([-1,1]) / np.sqrt(12)
            quadrature = np.column_stack((xi, 1-xi))
        dye = solved["scalar"][-1, outlet] @ quadrature.T
        weights = areas[:, None] * np.maximum(0, solved["velocity"][-1, outlet, 0] @ quadrature.T)
        if weights.sum() > 0:
            mean = np.average(dye, weights=weights)
            deviation = np.sqrt(np.average((dye-mean)**2, weights=weights))
            metrics.extend([["Outlet dye mean", mean], ["Outlet dye deviation", deviation]])
    if wake:
        metrics[2][0] = "Peak inlet Reynolds number (height)"
        metrics.extend([["Lattice spacing (µm)", solved["spacing"] * 1e6], ["Warm-up (ms)", solved["warmup"] * 1e3]])
    if turbulent:
        metrics[2][0] = "Bulk Reynolds number"
        if "friction_factor" in solved:
            metrics.append(["Darcy friction factor", solved["friction_factor"]])
        if "temperature" in solved:
            metrics.extend([["Outlet bulk temperature (K)", solved["outlet_bulk"]], ["Outlet wall temperature (K)", solved["outlet_wall"]], ["Nusselt number", solved["nusselt"]]])
        metrics.extend([["Friction Reynolds number", friction], ["Mean bulk speed (mm/s)", speed * 1e3], ["Wall shear (Pa)", solved["shear"]]])
    if depth:
        if closure in ("smagorinsky", "wale"):
            ratio = solved["flow"].effective_viscosity / viscosity - 1
            metrics.append(["Final peak eddy viscosity ratio", float(np.max(ratio))])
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
            center = (inlet_min + inlet_max) / 2 if focusing else (mesh.points[:, 1].max() + mesh.points[:, 1].min()) / 2
            seeds = np.column_stack((np.full(count, mesh.points[:, 0].min()), center + height * (offset + spread * y)))
            if depth:
                spread_z = _number(value=config.get("depthSpread",0),low=0,high=99)/100
                seeds = np.column_stack((seeds, depth*spread_z*np.random.default_rng(42).permutation(y)))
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
                raise ValueError(f"Particle tracking needs {n:,} steps. In Solver → Duration, use at most {maximum_ms * 0.99:.3g} ms, or disable Track particles in Physics.")
            playback["integrationSteps"] = n
            metrics.append(["Tracking steps", n])
            dynamics = {}
            diameter = _number(value=config.get("diameter", 0), low=0, high=100)
            release = _number(value=config.get("release", 0), low=0, high=90)
            if diameter or release:
                release_frames = np.rint(np.linspace(0, frames_count * release / 100, count)).astype(int)
                playback["release"] = release_frames.tolist()
                dynamics["release"] = release_frames * stride
            if diameter:
                cv = _number(value=config.get("diameterCV",0),low=0,high=80)/100 if count>1 else 0
                variance=np.log1p(cv**2)
                sizes = diameter*1e-6*np.random.default_rng(73).lognormal(-variance/2,np.sqrt(variance),count)
                playback["diameters"]=(sizes*1e6).tolist()
                forcing=config.get("forcing","none")
                if forcing!="none":
                    if forcing in ("helmholtz","electrodes"):
                        if forcing=="helmholtz":
                            frequency=_number(value=config.get("frequency",1),low=.001,high=100)*1e6
                            sound=_number(value=config.get("sound",1500),low=100,high=5000)
                            if np.pi*frequency*sizes.max()/sound>.3 or not np.isclose(config["particleDensity"],density):
                                raise ValueError("Use density-matched particles and reduce frequency or diameter for ka ≤ 0.3.")
                            pressure=fem.acoustic_pressure(space=domain,frequency=frequency,speed=sound,drive="y_min",pressure=1000*_number(value=config.get("drivePressure",50),low=0,high=1e4),loss=.02)
                            dynamics["force_density"]=fem.particle_force_density(mesh=domain,pressure=pressure,density=density,sound_speed=sound,compressibility_contrast=_number(value=config.get("compressibility",.4),low=-2,high=1))
                            metrics.append(["Peak acoustic pressure (Pa)",float(abs(pressure).max())])
                        else:
                            x,y=domain.points.T[:2]
                            lower=np.flatnonzero(y==y.min())
                            pad=lower[abs(x[lower]-(x.min()+x.max())/2)<=length*.12]
                            if not len(pad):
                                raise ValueError("Refine the channel to resolve the lower electrode.")
                            ground=np.flatnonzero(y==y.max())
                            voltage=_number(value=config.get("driveVoltage",1),low=0,high=1000)
                            potential=fem.ConstrainedSystem(matrix=domain.stiffness(),dofs=np.r_[ground,pad],values=np.r_[np.zeros(len(ground)),np.full(len(pad),voltage)]).solve(rhs=np.zeros(len(x))).values
                            dynamics["force_density"]=fem.particle_force_density(mesh=domain,voltage=potential,permittivity=8.8541878128e-12*_number(value=config.get("relativeEps",78),low=1,high=1000),factor=_number(value=config.get("factor",.3),low=-.5,high=1))
                        metrics.append(["Peak force density (N/m³)",float(np.linalg.norm(dynamics["force_density"],axis=1).max())])
                    elif forcing=="acoustic":
                        args=dict(wavelength=2*height,origin=mesh.points[:,1].min(),contrast=_number(value=config.get("contrast",.15),low=-2,high=2),acoustic_energy=_number(value=config.get("energy",1),low=0,high=1e4))
                    elif forcing=="dep":
                        gradient=np.zeros(seeds.shape[1])
                        gradient[1]=_number(value=config.get("gradient",1e14),low=-1e24,high=1e24)
                        args=dict(field_gradient=gradient,permittivity=8.8541878128e-12*_number(value=config.get("relativeEps",78),low=1,high=1000),factor=_number(value=config.get("factor",.3),low=-.5,high=1))
                    else:
                        raise ValueError("Select acoustic or DEP manipulation.")
                    if "force_density" not in dynamics:
                        dynamics["force"]=lambda *,time,positions,indices: fem.particle_force(diameter=sizes[indices],positions=positions,**args)
                dynamics.update(diameter=sizes, particle_density=_number(value=config["particleDensity"], low=1, high=30000), fluid_density=density, viscosity=viscosity, gravity=[0, -9.80665, 0] if depth else [0, -9.80665])
                if config.get("brownian"):
                    seeds[:, 0] += length * 0.01
                    dynamics.update(temperature=293.15, seed=42)
            if focusing:
                playback["sheath"] = [[] for _ in range(frames_count + 1)]
                # The two auxiliary ribbons follow passive fluid tracers. Keep
                # them out of the sample detector, release schedule and counts.
                side_seeds = []
                for face, rate, edge in (("y_min", rates[1], 0), ("y_max", rates[2], 1)):
                    if rate > 0:
                        start, end = openings[face]
                        side = np.quantile(domain.points[:, 1], edge)
                        side_seeds.extend((x, side, 0.) for x in np.linspace(start, end, 9)[1:-1])
                if side_seeds:
                    sheath = fem.trace_particles(mesh=domain, velocity=solved["velocity"], seeds=np.asarray(side_seeds),
                                                 duration=duration, steps=n)
                    playback["sheath"] = (sheath["positions"][::stride] * 1e6).tolist()
            paths = fem.trace_particles(mesh=domain, velocity=solved["velocity"], seeds=seeds, duration=duration, steps=n, **dynamics)
            plane = mesh.points[:, 0].min() + length * _number(value=config.get("detector", 75), low=2, high=99) / 100
            if focusing and plane <= openings["y_min"][1]:
                raise ValueError("Place the detector downstream of both sheath inlets.")
            readings = fem.crossing_events(paths=paths, plane=plane)
            if focusing and len(readings["particle"]) == count and count > 1:
                lateral = readings["position"][:, 1] * 1e6
                metrics.extend([
                    ["Tracer span (µm)", np.ptp(lateral)],
                    ["Band center (µm)", (lateral.min() + lateral.max()) / 2],
                    ["Center error (µm)", abs(lateral.min() + lateral.max()) / 2],
                    ["Injection span (µm)", height * spread * 1e6],
                ])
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
