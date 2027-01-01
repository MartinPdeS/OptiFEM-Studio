"""Equivalent loads for an axial impulse stage in the rotating frame."""

import numpy as np

from ._inputs import _number


def shaft_response(inertia, drive, resistance, load=0.0):
    """Exact start from rest for J ω′ = drive − load − b ω with a resisting load."""
    if resistance <= 0 or inertia <= 0:
        raise ValueError("A positive shaft resistance and inertia are required for equilibrium.")
    net = max(0.0, float(drive - load))
    omega = net / resistance
    return omega, dict(
        motion="torque",
        inertia=float(inertia),
        timeConstant=float(inertia / resistance),
        startingTorque=net,
        resistance=float(resistance),
    )


def migrate_rotation(project):
    """Read projects saved before rotating loads joined the analysis registry."""
    previous = project["rotor"]
    if not isinstance(previous, dict) or "analysis" in project or ("vaneAngle" in previous) == ("swirl" in previous):
        raise ValueError("Choose either guide vanes or an imposed inlet swirl.")
    options = dict(previous)
    options["rotorDensity"] = options.pop("density", None)
    options["prescribeSpeed"] = int("rpm" in options)
    converted = dict(project)
    del converted["rotor"]
    converted["analysis"] = dict(kind="axialStage" if "vaneAngle" in options else "swirlDrive", options=options)
    return converted


def rotor_mass(mesh, density):
    """Integrate the mass moments shared by shaft drives and prescribed rotation."""
    xyz = mesh.points
    # Consistent centrifugal forces and polar inertia of the tetrahedra
    # about the Z axis, using the P1 mass matrix integrated exactly.
    xy = xyz[mesh.cells, :2]
    moment = density * mesh.measures[:, None, None] * (xy.sum(axis=1, keepdims=True) + xy) / 20
    inertia = float(np.sum(moment * xy))
    return moment, inertia


def rotating(kind, options, mesh, context):
    """Registered steady rotating-frame elasticity with optional momentum transfer."""

    project = context.project
    solid = project["solid"]
    if mesh.order != 1 or solid.get("stop") or any(key in solid for key in ("modalDensity", "drive", "acceleration")):
        raise ValueError("Use linear solids without contact, prestress or other drives.")
    xyz = mesh.points
    moment, inertia = rotor_mass(mesh, options["rotorDensity"])
    nodal = np.zeros_like(xyz)
    operating = dict(inertia=inertia, motion="prescribed")
    gas_metrics = []
    if kind == "rotation":
        omega = options["rpm"] * np.pi / 30
    else:
        flow = options["massFlow"]
        drop = options["axialDrop"]
        face = solid["face"]
        blade = mesh.face_indices(name=face)
        if not len(blade) or solid["clamp"] == face:
            raise ValueError("Choose a loaded surface away from the support.")
        faces = mesh.boundary_facets[blade]
        centers = xyz[faces].mean(axis=1)
        r = np.linalg.norm(centers[:, :2], axis=1)
        if np.any(r <= 0):
            raise ValueError("Keep the driven surface away from the rotation axis.")
        areas = mesh.boundary_measures[blade]
        rate = flow * areas / areas.sum()
        if kind == "axialStage":
            if not np.isclose(context.size[0], context.size[1]):
                raise ValueError("Use equal X and Y dimensions for an axial stage.")
            span, _, depth = context.size * 1e-6
            # Refine the independent stator grid along with the rotor grid.
            resolution = max(4, round(np.cbrt(np.prod(project["grid"]))))
            stage = stator_passage(
                span=span,
                edge=0.55 * depth,
                angle=options["vaneAngle"],
                axial=options["exitSpeed"] + drop,
                resolution=resolution,
            )
            operating["stator"] = stage
            swirl = flow * stage["moment"] / (rate @ r)
        else:
            swirl = options["swirl"]
        # Uniform mass flux per unit surface area. Outlet swirl follows
        # local wheel speed. The shaft resists with torque b*omega.
        stall = swirl * (rate @ r)
        slope = rate @ (r * r)
        if options["prescribeSpeed"]:
            omega = options["rpm"] * np.pi / 30
        else:
            resistance = slope + options["shaftDrag"]
            omega, response = shaft_response(inertia, stall, resistance)
            operating.update(response, slowdown=60)
        torque = stall - slope * omega
        tangents = np.column_stack((-centers[:, 1], centers[:, 0], np.zeros_like(r))) / r[:, None]
        force = tangents * (rate * (swirl - omega * r))[:, None]
        force[:, 2] = rate * drop
        np.add.at(nodal, faces, force[:, None, :] / 3)
        operating.update(
            torque=float(torque),
            power=float(torque * omega / 1000),
            stall=float(stall),
            thrust=flow * drop,
            swirl=float(swirl),
            exitSpeed=options["exitSpeed"],
            axialDrop=drop,
        )
        gas_metrics = [torque, operating["power"], operating["thrust"], swirl]
        if kind == "axialStage":
            operating["vaneAngle"] = options["vaneAngle"]
            gas_metrics.extend([stage["flux"], stage["cells"]])
    np.add.at(nodal[:, :2], mesh.cells, omega**2 * moment)
    operating["rpm"] = float(omega * 30 / np.pi)
    context.result["rotor"] = operating
    return [operating["rpm"], *gas_metrics, inertia, *elastic_response(mesh, context, nodal)]


def elastic_response(mesh, context, nodal, *, solver=None):
    """Solve static loads and publish the displacement and stress fields."""
    from OptiFEM import ElasticSolid
    from .storage import samples

    solid = context.project["solid"]
    young = _number(value=solid["young"], low=1e-9, high=1e6) * 1e9
    if not solid.get("freestanding"):
        contrast = _number(value=solid["contrast"], low=1e-6, high=1e6)
        young = np.where(context.labels > 0, contrast * young, young)
    support = solid["clamp"]
    solver = solver or ElasticSolid(
        space=mesh,
        young=young,
        method="ldlt",
        poisson=_number(value=solid["poisson"], low=-0.99, high=0.49),
        clamp=support,
    )
    thermal = context.project.get("thermalLoad")
    strain = {}
    if thermal is not None:
        from OptiFEM.multiphysics import ThermalSolver

        if context.progress:
            context.progress(stage="Steady conduction and rotating thermoelasticity")
        heat = ThermalSolver(mesh=mesh, conductivity=thermal["conductivity"])
        heat.set_dirichlet(boundary=support, value=thermal["reference"])
        heat.add_heat_source(power_density=thermal["power"])
        temperature = heat.solve()
        context.display(name="Temperature", unit="K", values=temperature.values, nodal=True)
        context.display(name="Heat flux", unit="W/m²", values=np.linalg.norm(temperature.flux, axis=1), vectors=temperature.flux)
        context.result["metrics"].append(["Peak temperature (K)", float(temperature.values.max())])
        context.result["thermalResidual"] = float(temperature.residual)
        strain = dict(
            temperature_change=temperature.values[mesh.cells].mean(axis=1) - thermal["reference"],
            expansion=thermal["expansion"] * 1e-6,
        )
    response = solver.solve(nodal_force=nodal, **strain)
    fixed = np.unique(mesh.boundary_facets[mesh.face_indices(name=support)])
    reaction = response.reactions[fixed].sum(0)
    motion = response.displacement * 1e9
    magnitude = np.linalg.norm(motion, axis=1)
    context.display(
        name="Displacement", unit="nm", values=magnitude, nodal=True, vectors=motion[mesh.cells].mean(axis=1)
    )
    context.display(name="Von Mises stress", unit="MPa", values=response.von_mises * 1e-6)
    context.result["displacementNm"] = samples(motion[context.keep])
    return [magnitude.max(), response.von_mises.max() * 1e-6, np.linalg.norm(reaction)]


def stator_passage(*, span, edge, angle, axial, resolution):
    """Solve steady inviscid potential flow through one of 18 identical ducts.

    SI coordinates. Positive Z points toward the rotor. Axial flux is
    prescribed on both ends, with slip walls and a single potential gauge.
    """
    from OptiFEM import FunctionSpace
    from OptiFEM.flowcell import trace_particles
    from OptiFEM.forms import AffineElements
    from OptiFEM.meshes import box_mesh
    from OptiFEM.mixed import ConstrainedSystem

    pitch = 2 * np.pi / 18
    box = box_mesh(size=(1, 1, 1), shape=(resolution + 1, resolution + 1, 2 * resolution + 1))
    radial, across, t = box.points.T
    radius = span * (0.252 + 0.245 * radial)
    chord = 0.165 * span
    z = -edge - 0.042 * span + chord * (t - 1)
    # A straight entrance, a smooth bend, then a short constant-stagger exit.
    u = np.clip((t - 0.15) / 0.6, 0, 1)
    turn = 0.6 * (u**3 - 0.5 * u**4) + np.maximum(t - 0.75, 0)
    camber = chord * np.tan(np.deg2rad(angle)) * turn / (0.3745 * span)
    thickness = 0.06 + 0.08 * (angle / 60) * np.sin(np.pi * t) ** 2
    theta = camber + pitch * (across - 0.5) * (1 - thickness)
    points = np.column_stack((radius * np.cos(theta), radius * np.sin(theta), z))
    space = FunctionSpace(points=points, cells=box.cells)
    faces = space.boundary_facets
    inlet = (t[faces] == 0).all(axis=1)
    outlet = (t[faces] == 1).all(axis=1)
    area = space.boundary_measures
    flux = axial * area[outlet].sum()
    rhs = np.zeros(len(points))
    for patch, rate in ((inlet, -flux), (outlet, flux)):
        np.add.at(rhs, faces[patch], (rate * area[patch] / (3 * area[patch].sum()))[:, None])
    potential = ConstrainedSystem(matrix=space.stiffness(), dofs=np.array([0]), method="ldlt").solve(rhs=rhs).values
    velocity = AffineElements(space=space).gradient(values=potential)
    nodal = np.zeros_like(points)
    np.add.at(nodal, space.cells, (velocity * space.measures[:, None])[:, None, :])
    nodal /= 4 * space.integral_weights()[:, None]
    # Mass-weighted angular momentum at the rotor inlet. The imposed
    # normal speed is uniform, so the weights are outlet facet areas.
    angular = np.cross(points, nodal)[:, 2]
    mean = np.average(angular[faces[outlet]].mean(axis=1), weights=area[outlet])
    # Remove roundoff in the zero-swirl straight-duct limit.
    if abs(mean) < 1e-10 * axial * span:
        mean = 0.0
    seeds = np.array([[r * span, 0, z.min() + 1e-6 * chord] for r in (0.326, 0.438)])
    paths = trace_particles(mesh=space, velocity=nodal, seeds=seeds, duration=2 * chord / axial, steps=96)
    traces = []
    for i, stop in enumerate(paths["stop"]):
        if not np.isfinite(stop):
            raise ValueError("The stator trace did not reach the outlet. Check the guide angle.")
        end = np.searchsorted(paths["time"], stop)
        track = paths["positions"][: end + 1, i]
        traces.append(dict(points=(track * 1e6).tolist(), seconds=float(min(stop, paths["time"][-1]))))
    return dict(moment=float(mean), traces=traces, cells=len(space.cells), flux=float(18 * flux))
