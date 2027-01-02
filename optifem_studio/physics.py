"""Registry for engineering analyses on the editor's fitted meshes.

The manifest is shared by the controls, sweep adapter and input checks.
A registered adapter converts editor units to SI, calls OptiFEM and maps the
returned fields to the native section or volume result contract.
"""

from pathlib import Path
import json
from importlib.metadata import entry_points
from inspect import signature
from functools import lru_cache
import numpy as np
import OptiFEM as fem
from OptiFEM.device_physics import plane_load

from ._inputs import _number
from .storage import samples
from .rotor import rotating
from .machines import machine
from .device_studies import coupled_devices, devices, structural
from .limits import HISTORY_SAMPLES

manifest = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))


def settings(project):
    request = project["analysis"]
    if not isinstance(request, dict) or not isinstance(request.get("kind"), str):
        raise ValueError("Invalid analysis settings.")
    spec = manifest["models"].get(request["kind"])
    if not spec or spec["dimension"] != project["format"]:
        raise ValueError("Choose an analysis for this dimension.")
    if any(
        project.get(k) is not None
        for k in ("equations", "topology", "complianceLoad", "transient", "flow", "workbench")
    ):
        raise ValueError("Remove other studies before choosing this analysis.")
    options = request.get("options", {})
    if not isinstance(options, dict) or set(options).difference(spec["controls"]):
        raise ValueError("Unexpected analysis parameter.")
    values = {}
    for key in spec["controls"]:
        label, unit, default, low, high, *integer = manifest["controls"][key]
        value = options.get(key, default)
        if type(value) not in (int, float) or not low <= value <= high or (integer and int(value) != value):
            reason = manifest["parameterRules"].get(key, {}).get("reason", "")
            requirement = "a whole number" if integer else "a finite number"
            raise ValueError(f"{label} must be {requirement} between {low} and {high} {unit}. {reason}".strip())
        values[key] = int(value) if integer else value
    if request["kind"] == "chargepad" and not any(values[k] for k in ("loadOhm", "windingOhm", "reactanceOhm")):
        raise ValueError("Receiver impedance is zero. Set a nonzero resistance or residual reactance.")
    if request["kind"] == "recuperator" and not (values["regenDrag"] or values["bearingDrag"]):
        raise ValueError("Steady shaft speed requires positive generator or bearing damping.")
    if request["kind"] == "impact":
        duration = values["window"] * 1e-9
        pulse = values["pulse"] * 1e-9
        if pulse > duration:
            raise ValueError("Pulse width must fit within the observation time.")
        if pulse < 4 * (duration / values["frames"]):
            raise ValueError("Resolve the pulse with at least four time steps. Shorten the window or increase steps.")
    return request["kind"], values


def parameter_warnings(options):
    """Report active operating-range advisories without changing solver inputs."""
    warnings = []
    for key, value in options.items():
        rule = manifest["parameterRules"].get(key, {})
        if "recommended" not in rule or (key == "exitSpeed" and "vaneAngle" not in options):
            continue
        condition = manifest["visibleWhen"].get(key)
        if condition and condition[0] in options and options[condition[0]] != condition[1]:
            continue
        low, high = rule["recommended"]
        if not low <= value <= high:
            label, unit = manifest["controls"][key][:2]
            warnings.append(
                f"{label} ({value:g} {unit}) is outside the recommended range of "
                f"{low:g} to {high:g} {unit}. {rule['caution']}"
            )
    return warnings


def acoustics(kind, options, mesh, project, labels, progress):
    if kind == "resonance":
        freq, pressure, residual = fem.acoustic_resonance(
            space=mesh, speed=options["sound"], target=options["frequency"], iterations=240
        )
        return (
            [("Pressure mode", "1", pressure, None, True)],
            [freq, residual],
            {"Acoustic mode residual": dict(value=float(residual), limit=1e-8, unit="1")},
        )
    drive = np.unique(mesh.boundary_facets[mesh.face_indices(name="x_min")])
    free = np.ones(len(mesh.points), dtype=bool)
    free[drive] = False
    k2 = (2 * np.pi * options["frequency"] / options["sound"]) ** 2 * (1 + 1j * options["loss"])
    stiffness = mesh.stiffness()
    mass = mesh.mass()
    outlet = None
    if options.get("radiating"):
        # First-order outgoing condition dp/dn = ikp for the exp(-iωt) convention.
        faces = mesh.face_indices(name="x_max")
        if not len(faces) or not np.isclose(mesh.points[:, 0].max(), project["w"] * 0.5e-6, rtol=1e-10, atol=1e-15):
            raise ValueError("Leave part of the right wall open for the radiating outlet.")
        mask = np.zeros(len(mesh.boundary_facets))
        mask[faces] = 1
        outlet = mesh.boundary_mass(coefficient=mask)
        operator = stiffness - mass * k2 - outlet * (1j * np.sqrt(k2))
        system = fem.ConstrainedSystem(matrix=operator, dofs=drive, values=complex(options["pressure"]))
        pressure = system.solve(rhs=np.zeros(len(mesh.points), complex)).values
    else:
        pressure = fem.acoustic_pressure(
            space=mesh, speed=options["sound"], frequency=options["frequency"],
            drive="x_min", pressure=options["pressure"], loss=options["loss"],
        )
    # Check the free equations separately from the prescribed wall reactions.
    elastic = stiffness @ pressure.real + 1j * (stiffness @ pressure.imag)
    inertia = k2 * (mass @ pressure.real + 1j * (mass @ pressure.imag))
    reaction = elastic - inertia
    scale = np.linalg.norm(elastic[free]) + np.linalg.norm(inertia[free])
    if outlet is not None:
        outgoing = 1j * np.sqrt(k2) * (outlet @ pressure.real + 1j * (outlet @ pressure.imag))
        reaction -= outgoing
        scale += np.linalg.norm(outgoing[free])
    residual = np.linalg.norm(reaction[free]) / max(scale, np.finfo(float).tiny)
    # Complex work identity for exp(-iωt), including the lossless limit.
    work = np.vdot(pressure[drive], reaction[drive])
    stored = np.vdot(pressure, elastic).real
    compression = np.vdot(pressure, inertia)
    radiation = np.vdot(pressure, outgoing) if outlet is not None else 0
    defect = abs(work - stored + compression + radiation) / (abs(work) + stored + abs(compression) + abs(radiation))
    peak = np.max(abs(pressure))
    return (
        [
            ("Instantaneous pressure", "Pa", pressure.real, None, True),
            ("Pressure amplitude", "Pa", abs(pressure), None, True),
            ("In phase", "Pa", pressure.real, None, True),
            ("Quadrature", "Pa", pressure.imag, None, True),
        ],
        [peak, peak / options["pressure"], np.sqrt(compression.real / k2.real / mesh.measures.sum())],
        {
            "Acoustic pressure residual": dict(value=float(residual), limit=1e-8, unit="1"),
            "Acoustic energy imbalance": dict(value=float(defect), limit=1e-8, unit="1"),
        },
    )


def magnetic(kind, options, mesh, project, labels, progress):
    regions = project["analysis"].get("regions", [])
    items = project["items"]
    if not isinstance(regions, list) or len(regions) != len(items) or any(item["op"] != "layer" for item in items):
        raise ValueError("Assign magnetic properties to each material layer.")
    if len({item["name"] for item in items}) != len(items):
        raise ValueError("Use unique layer names for winding assignments.")
    mu = np.ones(len(labels))
    current = np.zeros(len(labels))
    k = np.full(len(labels), 0.026)
    stator = np.zeros(len(labels), dtype=bool)
    for i, (region, item) in enumerate(zip(regions, items), 1):
        if not isinstance(region, dict) or region.get("name") != item["name"]:
            raise ValueError("Refresh winding assignments after renaming or reordering geometry.")
        for key, low, high in (("mu", 0.01, 1e6), ("winding", -100, 100), ("thermal", 0.001, 1e5)):
            if type(region.get(key)) not in (int, float) or not low <= region[key] <= high:
                raise ValueError(f"Check {key} in {item['name']}.")
        if type(region.get("stator")) is not bool:
            raise ValueError("Choose the stator layers.")
        mask = labels == i
        mu[mask] = region["mu"]
        current[mask] = region["winding"] * options["current"] * 1e6
        k[mask] = region["thermal"]
        stator[mask] = region["stator"]
    mu *= 4e-7 * np.pi
    evidence = {}
    if kind == "magnetic":
        potential, flux = fem.magnetostatic_2d(space=mesh, permeability=mu, current_density=current)
        readings = [np.max(np.linalg.norm(flux, axis=1)), mesh.measures @ current]
        extra = []
    else:
        try:
            from OptiFEM.machine import winding_response
        except ImportError as exc:
            raise ValueError("This motor requires the OptiFEM engine with winding_response.") from exc
        state = winding_response(
            space=mesh,
            permeability=mu,
            current_density=current,
            conductivity=5.8e7,
            thermal=k,
            copper_slope=options["slope"],
            length=options["length"] * 0.001,
            progress=progress,
            support=dict(
                cells=stator,
                young=options["young"] * 1e9,
                poisson=0.3,
                density=options["density"],
                expansion=options["expansion"] * 1e-6,
            ),
        )
        evidence["Thermal feedback change"] = dict(value=float(state["change"]), limit=1e-8)
        potential, flux = state["potential"], state["flux"]
        temperature = state["rise"] + options["ambient"]
        readings = [
            state["watts"],
            np.max(np.linalg.norm(flux, axis=1)),
            temperature.max(),
            state["travel"] * 1e6,
            state["frequencies"][0],
            state["stress"].max() * 1e-6,
        ]
        extra = [
            ("Temperature", "K", temperature, None, True),
            ("Joule heating", "W/m³", state["loss"], None, False),
            ("Lorentz force", "N/m³", np.linalg.norm(state["force"], axis=1), state["force"], False),
            ("Stator stress", "MPa", state["stress"] * 1e-6, None, False),
        ]
    return (
        [
            ("Flux density", "T", np.linalg.norm(flux, axis=1), flux, False),
            ("Vector potential", "T·m", potential, None, True),
            ("Axial current", "MA/m²", current * 1e-6, None, False),
            *extra,
        ],
        readings,
        evidence,
    )


def section_analysis(project, mesh, labels, result, progress):
    kind, options = settings(project)
    if warnings := parameter_warnings(options):
        result["parameterWarnings"] = warnings
    if project["physics"] != dict(optical=False, heat=False, electric="off"):
        raise ValueError("Disable the standard fields before running an additional physics model.")
    spec = manifest["models"][kind]
    if progress:
        progress(stage=spec["title"])
    fields, values, evidence, *extra = registered_adapter(kind)(kind, options, mesh, project, labels, progress)
    if extra and extra[0] is not None:
        playback = extra[0]
        series = []
        ranges = []
        for frames, field in zip(playback.frames, fields):
            values_by_cell = np.array([row[mesh.cells].mean(axis=1) for row in frames]) if field[4] else frames
            if values_by_cell.size > HISTORY_SAMPLES:
                raise ValueError("Reduce mesh resolution to store the playback history.")
            series.append([samples(row) for row in values_by_cell])
            ranges.append([float(values_by_cell.min()), float(values_by_cell.max())])
        result["timeline"] = dict(
            duration=playback.duration * 1e9,
            samples=series,
            ranges=ranges,
            harmonic=kind in ("induction", "ultrasound", "sloshing", "sonication"),
        )
    if evidence:
        result["physicalChecks"] = evidence
    for name, unit, values_in, vectors, nodal in fields:
        if nodal:
            values_in = values_in[mesh.cells].mean(axis=1)
        field = dict(name=name, unit=unit, values=samples(values_in))
        if vectors is not None:
            field["planar"] = samples(vectors)
        result["fields"].append(field)
    if spec["adapter"] == "acoustics":
        # Reconstruct a single harmonic cycle from the solved phasor. Only the
        # first field varies. Keep the static diagnostics and amplitude intact.
        steps = min(24, HISTORY_SAMPLES // len(mesh.cells) - 1)
        if steps >= 8:
            frequency = values[0] if kind == "resonance" else options["frequency"]
            phasor = np.asarray(result["fields"][0]["values"])
            if kind == "acoustic":
                phasor = phasor + 1j * np.asarray(result["fields"][3]["values"])
            peak = float(np.max(np.abs(phasor)))
            series = [
                samples((phasor * np.exp(-1j * phase)).real)
                for phase in np.linspace(0, 2 * np.pi, steps, endpoint=False)
            ]
            series.append(series[0])
            result["timeline"] = dict(duration=1e9 / frequency, samples=[series], ranges=[[-peak, peak]], harmonic=True)
    result["observables"] = analysis_metrics(kind, values)
    result["metrics"] = [[name, f"{v:.6g}"] for name, v in result["observables"]]


def dynamics(kind, options, mesh, context):
    model = context.project
    s = model["solid"]
    if mesh.order != 1 or any(k in s for k in ("drive", "acceleration", "modalDensity")) or s.get("stop"):
        raise ValueError("Use linear tetrahedra without contact, prestress or a separate drive.")
    if kind == "buckling" and len(mesh.points) * 3 > 2000:
        raise ValueError("Use at most 2,000 displacement unknowns for the dense buckling analysis.")
    young = _number(value=s["young"], low=1e-6, high=1e5) * 1e9
    _number(value=s["poisson"], low=-0.99, high=0.499)
    _number(value=s["traction"], low=-1e6, high=1e6)
    if kind != "modes" and s["face"] == s["clamp"]:
        raise ValueError("Apply traction away from the clamp.")
    if not s.get("freestanding"):
        young = np.where(context.labels > 0, young * _number(value=s["contrast"], low=1e-9, high=1e9), young)
    solid = fem.ElasticSolid(space=mesh, young=young, poisson=s["poisson"], clamp=s["clamp"])
    count = options.get("mode", 1)
    if kind == "modes":
        # Legacy projects specify only the monitored mode. Keep its frequency
        # as the study observable even when the viewer inspects another shape.
        requested = max(count, options["modeCount"])
        freq, modes = solid.modes(density=options["density"], count=requested)
        if len(freq) != requested:
            raise ValueError("Too few vibration modes. Refine the mesh or request fewer eigenmodes.")
        peaks = np.linalg.norm(modes, axis=1).max(axis=0)
        if not np.all(np.isfinite(peaks) & (peaks > 0)):
            raise ValueError("Invalid vibration mode amplitude.")
        shapes = modes / peaks
        context.result["activeMode"] = count
        context.result["eigenmodes"] = [
            dict(frequency=float(frequency), shape=shapes[context.keep, :, i].tolist())
            for i, frequency in enumerate(freq)
        ]
        readings = [freq[count - 1], freq[0]]
    else:
        normal, area = plane_load(mesh, s["face"])
        force = area[:, None] * normal * s["traction"] * 1e6
        if kind == "impact":
            try:
                from OptiFEM.impact import impact_response
            except ImportError as exc:
                raise ValueError("This analysis needs OptiFEM with impact_response.") from exc
            steps = options["frames"]
            samples_required = (steps + 1) * len(mesh.points)
            limit = manifest["impactSamples"]
            if samples_required > limit:
                raise ValueError(
                    f"Impact history needs {samples_required:,} nodal samples. "
                    f"Reduce the mesh or step count to {limit:,} nodal samples."
                )
            trace, energy = impact_response(
                solid=solid,
                forces=force,
                density=options["density"],
                duration=options["window"] * 1e-9,
                steps=steps,
                pulse=options["pulse"] * 1e-9,
                progress=context.progress,
            )
            trace *= 1e9
            magnitude = np.linalg.norm(trace, axis=2)
            fields = [magnitude, *np.moveaxis(trace, 2, 0)]
            for name, field in zip(("Displacement", "Motion X", "Motion Y", "Motion Z"), fields, strict=True):
                context.display(name=name, unit="nm", values=field[-1], nodal=True)
            context.result["timeline"] = dict(
                duration=options["window"],
                samples=[field[:, context.keep].tolist() for field in fields],
                ranges=[[float(field.min()), float(field.max())] for field in fields],
            )
            context.result["displacementNm"] = samples(trace[-1, context.keep])
            release = int(np.ceil(steps * options["pulse"] / options["window"]))
            if release < steps and energy[release] > 0:
                drift = np.max(abs(energy[release:] / energy[release] - 1))
                context.result.setdefault("physicalChecks", {})["Free vibration energy drift"] = dict(
                    value=float(drift), limit=1e-8
                )
            peak = np.argmax(magnitude.max(axis=1))
            return [magnitude.max(), options["window"] * peak / steps, energy[-1]]
        if kind == "harmonic":
            response = (
                solid.harmonic(
                    forces=force, frequency=options["frequency"], density=options["density"], loss=options["loss"]
                )
                * 1e9
            )
            motion = (response * np.exp(-1j * np.deg2rad(options["phase"]))).real
            amplitude = np.linalg.norm(response, axis=1)
            context.display(name="Displacement amplitude", unit="nm", values=amplitude, nodal=True)
            context.display(
                name="Instantaneous displacement", unit="nm", values=np.linalg.norm(motion, axis=1), nodal=True
            )
            readings = [amplitude.max(), amplitude.max() / np.sqrt(2)]
        else:
            if s["traction"] >= 0:
                raise ValueError("Set a compressive (negative) reference traction.")
            base = solid.solve(nodal_force=force)
            factors, modes = solid.buckling(stress=base.stress, count=count)
            readings = [factors[-1], abs(s["traction"]) * factors[-1]]
    if kind != "harmonic":
        if kind == "modes":
            shape = shapes[:, :, count - 1]
        else:
            vector = modes[:, :, -1]
            shape = vector / np.max(np.linalg.norm(vector, axis=1))
        context.display(name="Mode shape", unit="1", values=np.linalg.norm(shape, axis=1), nodal=True)
        for axis, component in zip("XYZ", shape.T):
            context.display(name=f"Mode {axis}", unit="1", values=component, nodal=True)
        motion = shape * np.max(model["size"]) * 10
    context.result["displacementNm"] = samples(motion[context.keep])
    return readings


def wall_flow(kind, options, mesh, context):
    if context.project["items"] or len(mesh.cells) > 12000:
        raise ValueError("Use an empty fluid box with at most 12,000 tetrahedra.")
    xyz = mesh.points
    span = np.ptp(xyz, axis=0)
    x, y, z = ((xyz - xyz.min(axis=0)) / span).T
    modes = np.zeros((2, len(x), 3))
    modes[0, :, 2] = 16 * x * (1 - x) * y * (1 - y) * z
    modes[1, :, 2] = modes[0, :, 2] * (2 * x - 1)
    dt = options["dt"] * 1e-6
    fluid = dict(mesh=mesh, dt=dt, density=options["fluidDensity"], viscosity=options["viscosity"] * 0.001)
    mass = options["mass"] * 0.001
    drive = options["drive"] * 0.001
    stiff, damp = options["stiffness"], options["damping"]
    speed = position = np.zeros(2) if kind == "modalWall" else 0.0
    previous = np.zeros_like(xyz)
    history = [np.zeros(np.count_nonzero(context.keep))]
    pressures = [np.zeros_like(history[0])]
    wall_motion = [np.zeros_like(history[0])]
    if kind == "sst":
        fixed = np.unique(mesh.boundary_facets)
        spacing = np.min(span / np.array(context.project["grid"]))
        distance = np.maximum(np.minimum(xyz - xyz.min(axis=0), xyz.max(axis=0) - xyz).min(axis=1), spacing * 0.5)
        kinetic = np.full(len(x), options["kinetic"], float)
        kinetic[fixed] = 0
        omega = np.full(len(x), options["omega"], float)
    for index in range(options["steps"]):
        if context.progress:
            context.progress(stage=f"Wall step {index + 1} of {options['steps']}")
        if kind == "modalWall":
            state = fem.modal_wall_step(
                **fluid,
                previous=previous,
                modes=modes,
                mass=np.eye(2) * mass,
                stiffness=np.diag([stiff, 4 * stiff]),
                damping=np.eye(2) * damp,
                drive=[drive, drive * 0.25],
                displacement=position,
                speed=speed,
            )
        else:
            closure = None
            if kind == "sst":
                turbulence = fem.sst_step(
                    **fluid, velocity=previous, kinetic=kinetic, omega=omega, distance=distance, fixed=fixed
                )
                kinetic, omega, closure = turbulence["kinetic"], turbulence["omega"], turbulence["closure"]
            state = fem.sliding_wall_step(
                **fluid,
                previous=previous,
                wall="z_max",
                direction=[1, 0, 0],
                mass=mass,
                stiffness=stiff,
                damping=damp,
                drive=drive,
                displacement=position,
                speed=speed,
                closure=closure,
            )
        previous = state["flow"].velocity
        history.append(np.linalg.norm(previous, axis=1)[context.keep])
        pressures.append(state["flow"].pressure[context.keep])
        if kind == "modalWall":
            wall_motion.append((state["mesh"].points[context.keep, 2] - xyz[context.keep, 2]) * 1e9)
        position, speed = state["displacement"], state["speed"]
    context.display(
        name="Speed",
        unit="m/s",
        values=np.linalg.norm(previous, axis=1),
        vectors=previous[mesh.cells].mean(axis=1),
        nodal=True,
    )
    context.display(name="Pressure", unit="Pa", values=state["flow"].pressure, nodal=True)
    histories = [history, pressures]
    if kind == "modalWall":
        context.display(
            name="Wall motion Z", unit="nm", values=(state["mesh"].points[:, 2] - xyz[:, 2]) * 1e9, nodal=True
        )
        histories.append(wall_motion)
    context.result["timeline"] = dict(
        duration=dt * options["steps"] * 1e9,
        samples=[np.asarray(series).tolist() for series in histories],
        ranges=[[float(np.min(series)), float(np.max(series))] for series in histories],
    )
    if kind == "modalWall":
        context.result["displacementNm"] = samples((state["mesh"].points - xyz)[context.keep] * 1e9)
        return [position[0] * 1e6, speed[0] * 1e3, state["residual"]]
    readings = [position * 1e6, speed * 1e3, state["force"] * 1e3]
    if kind == "sst":
        context.display(name="Turbulent kinetic energy", unit="m²/s²", values=kinetic, nodal=True)
        context.display(name="Specific dissipation", unit="1/s", values=omega, nodal=True)
        readings.append(kinetic.max())
    return readings


adapters = {
    "rotating": rotating,
    "machine": machine,
    "coupled_devices": coupled_devices,
    "devices": devices,
    "structural": structural,
    "acoustics": acoustics,
    "magnetic": magnetic,
    "dynamics": dynamics,
    "wall_flow": wall_flow,
}


@lru_cache(maxsize=32)
def registered_adapter(kind):
    """Only trust entry points named by the packaged manifest, never project code."""
    name = manifest["models"][kind]["adapter"]
    if name in adapters:
        return adapters[name]
    matches = tuple(entry_points(group="optifem_studio.analysis", name=name))
    if len(matches) != 1:
        raise ValueError(f"Install exactly one registered analysis adapter for {name}.")
    adapter = matches[0].load()
    if not callable(adapter):
        raise ValueError(f"The analysis adapter for {name} must be callable.")
    count = 6 if manifest["models"][kind]["dimension"] == 2 else 4
    try:
        signature(adapter).bind(*([None] * count))
    except (TypeError, ValueError) as error:
        raise ValueError(f"Adapter {name} must accept {count} positional arguments for {kind}.") from error
    return adapter


def analysis_metrics(kind, readings):
    """Match scalar outputs to their manifest labels before displaying or ranking them."""
    names = manifest["models"][kind]["metrics"]
    try:
        values = [float(value) for value in readings]
    except (TypeError, ValueError, OverflowError) as error:
        raise ValueError(f"Analysis {kind} must return scalar metrics.") from error
    if len(values) != len(names):
        raise ValueError(f"Analysis {kind} returned {len(values)} metrics. Expected {len(names)}.")
    for name, value in zip(names, values, strict=True):
        if not np.isfinite(value):
            raise ValueError(f"Analysis {kind} returned a non-finite value for {name}.")
    return [[name, value] for name, value in zip(names, values, strict=True)]


def volume_analysis(context, kind, options):
    spec = manifest["models"][kind]
    if warnings := parameter_warnings(options):
        context.result["parameterWarnings"] = warnings
    required = spec["physics"]
    if context.project["physics"] != required:
        raise ValueError(f"{spec['title']} requires {required} physics.")
    if context.progress:
        context.progress(stage=spec["title"])
    readings = registered_adapter(kind)(kind, options, context.mesh, context)
    metrics = analysis_metrics(kind, readings)
    context.result["metrics"] = metrics + context.result["metrics"]
    if spec["adapter"] == "rotating":
        # Convert the nominal half-width from micrometres to nanometres.
        fraction = dict(metrics)["Peak displacement (nm)"] / (500 * max(context.size[:2]))
        if fraction >= manifest["rotationScreeningRatio"]:
            context.result.setdefault("parameterWarnings", []).append(
                f"Peak displacement is {fraction:.3%} of the nominal rotor radius. "
                "Check local strains and the small-deformation assumption."
            )
    if "sources" in spec:
        sources = dict(spec["sources"])
        if options.get("prescribeSpeed"):
            sources["Rotor speed (rpm)"] = "Prescribed"
        context.result["metricSources"] = sources
