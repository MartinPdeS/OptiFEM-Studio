"""Equivalent loads for fitted electromechanical assemblies. SI units internally."""

import numpy as np

from .rotor import elastic_response, rotor_mass, shaft_response


def machine(kind, options, mesh, context):
    from .mesh import HARDWARE
    from .physics import manifest

    if any(key in context.project["solid"] for key in ("modalDensity", "drive", "acceleration")):
        raise ValueError("Remove separate drives and modal settings before solving the machine.")
    design = HARDWARE.get(context.project.get("hardware"), {})
    solid = context.project["solid"]
    if not design and manifest["models"][kind].get("surfaceDrive"):
        if mesh.order != 1 or solid.get("stop") or solid["face"] == solid["clamp"]:
            raise ValueError("Use linear tetrahedra without contact and load a face away from the support.")
    elif design.get("assembly") != kind or not np.allclose(mesh.stretch, mesh.stretch[0]):
        raise ValueError("Use the matching fitted assembly with uniform dimensional scaling.")
    xyz = mesh.points
    faces = mesh.face_indices(name=solid["face"])
    if not len(faces):
        raise ValueError("Choose a loaded face with nonzero area.")
    triangles = mesh.boundary_facets[faces]
    areas = mesh.boundary_measures[faces]
    nodal = np.zeros_like(xyz)
    weights = np.zeros(len(xyz))
    np.add.at(weights, triangles, areas[:, None] / 3)
    if kind in ("voicecoil", "facemirror", "chargepad", "tunedtower"):
        # A uniformly distributed unit load and its conjugate mean displacement
        # define the stiffness seen by the attached lumped components.
        from OptiFEM import ElasticSolid
        from ._inputs import _number

        axis = 0 if kind == "tunedtower" else 2
        nodal[:, axis] = weights / areas.sum()
        solid = context.project["solid"]
        solver = ElasticSolid(
            space=mesh,
            young=_number(value=solid["young"], low=1e-9, high=1e6) * 1e9,
            poisson=_number(value=solid["poisson"], low=-0.99, high=0.49),
            method="ldlt",
            clamp="y_min",
        )
        unit = solver.solve(nodal_force=nodal)
        stiffness = 1 / np.sum(nodal * unit.displacement)
        if kind == "voicecoil":
            mass = options["movingGrams"] * 0.001
            omega = 2 * np.pi * options["excitationHz"]
            drive = options["forceFactor"] * options["coilAmps"]
            stroke = drive / abs(stiffness - mass * omega**2 + 1j * omega * options["coilDamping"])
            force = stiffness * stroke
            context.result["assemblyResponse"] = [float(stroke * 1e6)]
            # Baffled compact piston, peak pressure one metre on axis.
            radius = 0.4 * context.size[0] * 1e-6
            pressure = 1.2 * omega**2 * radius**2 * stroke / 2
            readings = [drive, np.sqrt(stiffness / mass) / (2 * np.pi), stroke * 1e6, pressure]
        elif kind == "tunedtower":
            # Both displacements are relative to the moving foundation.
            mass = options["towerMass"]
            omega = options["excitationHz"] * 2 * np.pi
            natural = np.sqrt(stiffness / mass)
            primary = stiffness - mass * omega**2 + 2j * 0.02 * mass * natural * omega
            ratio = options["massRatio"] / 100
            tune = options["tuningRatio"] * natural
            coupling = tune**2 + 2j * options["damperLoss"] * tune * omega
            acceleration = options["groundAccel"]
            bare = -mass * acceleration / primary
            roof, damper = np.linalg.solve(
                [[primary + ratio * mass * coupling, -ratio * mass * coupling], [-coupling, coupling - omega**2]],
                [-mass * acceleration, -acceleration],
            )
            force = abs(roof) * stiffness
            relative = damper * np.exp(-1j * np.angle(roof))
            context.result["assemblyResponse"] = [float(v * 1e6) for v in (abs(roof), relative.real, relative.imag)]
            readings = [
                natural / (2 * np.pi),
                abs(bare) * 1000,
                abs(roof) * 1000,
                abs(damper - roof) * 1000 if ratio else 0,
            ]
        elif kind == "chargepad":
            # RMS current source and a series receiver with residual reactance.
            gap = options["padGap"] * 0.001
            radius = 0.25 * context.size[0] * 1e-6
            mutual = options["mutualMicro"] * 1e-6 * (1 + (gap / radius) ** 2) ** -1.5
            gradient = -3 * gap * mutual / (radius**2 + gap**2)
            current = options["primaryAmps"]
            load = options["loadOhm"]
            winding = options["windingOhm"]
            secondary = (
                -2j
                * np.pi
                * options["carrierKHz"]
                * 1000
                * mutual
                * current
                / complex(load + winding, options["reactanceOhm"])
            )
            power = load * abs(secondary) ** 2
            loss = winding * (current**2 + abs(secondary) ** 2)
            force = gradient * current * secondary.real
            readings = [mutual * 1e6, power, loss, 100 * power / (power + loss) if power else 0, force]
        else:
            free = options["piezoGain"] * 1e-9 * options["piezoVoltage"]
            force = free / (1 / stiffness + 1 / (options["stackRate"] * 1e6))
            top = np.isclose(xyz[:, 2], xyz[:, 2].max(), atol=1e-10)
            error = 2 * np.ptp(unit.displacement[top, 2]) * abs(force) * 1e9
            readings = [force, error, error / options["lightNm"]]
        if force and kind in ("voicecoil", "tunedtower"):
            context.result["driveFrequency"] = options["excitationHz"]
        return [*readings, *elastic_response(mesh, context, nodal * force, solver=solver)]

    if kind == "mirrorDrive":
        # One half-electrode is active. Neglect fringing and motion of the gap.
        gap = options["electrodeGap"] * 1e-6
        pressure = 0.5 * 8.8541878128e-12 * (options["biasVolts"] / gap) ** 2
        np.add.at(nodal[:, 2], triangles, -pressure * areas[:, None] / 3)
        metrics = elastic_response(mesh, context, nodal)
        if metrics[0] * 1e-9 > 0.1 * gap:
            raise ValueError(
                "Deflection exceeds 10% of the electrode gap. Reduce the voltage for the fixed-gap approximation."
            )
        # Fit tilt over the plate and estimate stiffness from applied moment.
        points = xyz[context.keep]
        plate = np.abs(points[:, 0]) <= 0.251 * context.size[0] * 1e-6
        y = points[plate, 1]
        z = np.asarray(context.result["displacementNm"])[plate, 2] * 1e-9
        tilt = abs((y @ z) / (y @ y))
        torque = abs(xyz[:, 1] @ nodal[:, 2])
        r = xyz[mesh.cells, 1:]
        inertia = options["density"] * np.sum(mesh.measures * ((r**2).sum((1, 2)) + (r.sum(1) ** 2).sum(1))) / 20
        frequency = np.sqrt(torque / (tilt * inertia)) / (2 * np.pi)
        context.result["scanTilt"] = float(tilt)
        return [pressure, np.rad2deg(tilt), np.rad2deg(2 * tilt), frequency, *metrics]

    moment, inertia = rotor_mass(mesh, options["rotorDensity"])
    if kind == "fluxgear":
        # Fixed modulator, four input and sixteen output pole pairs.
        torque = options["pullout"] * np.sin(np.deg2rad(options["loadAngle"]))
        omega, rotor = shaft_response(inertia, torque, options["motorDrag"])
        thrust = 0
        readings = [-4 * omega * 30 / np.pi, torque, torque * omega]
    elif kind == "recuperator":
        # Constant dynamometer torque at the hub. Generator and bearing
        # resistance set the operating speed and brake the rotor at its rim.
        drive = options["benchTorque"]
        drag = options["regenDrag"]
        omega, rotor = shaft_response(inertia, drive, drag + options["bearingDrag"])
        torque = -drag * omega
        thrust = 0
        recovered = -torque * omega * options["conversion"] / 100
        losses = -torque * omega - recovered
        readings = [-torque, recovered, losses, losses * options["thermalPath"]]
    elif kind == "windDrive":
        speed = options["windVelocity"]
        radius = context.size[0] * 0.5e-6
        dynamic = 0.5 * options["airMassDensity"] * speed**2 * np.pi * radius**2
        alignment = np.cos(np.deg2rad(options["featherAngle"]))
        thrust = dynamic * options["thrustFactor"] * alignment**2
        # Constant torque coefficient at the design tip ratio. Generator
        # resistance follows wind speed, calibrated at 12 m/s for this rotor.
        torque = dynamic * radius * options["powerFactor"] * alignment**3 / options["tipRatio"]
        resistance = options["generatorDrag"] * speed / 12
        omega, rotor = shaft_response(inertia, torque, resistance or options["generatorDrag"])
        power = torque * omega
        if power > dynamic * speed * 16 / 27:
            raise ValueError(
                "Predicted power exceeds the Betz limit. Increase generator drag or reduce the torque coefficient."
            )
        readings = [power, torque, thrust, omega * radius]
    else:
        current = options["phaseCurrent"]
        torque = 1.5 * options["polePairs"] * options["fluxLinkage"] * np.sqrt(2) * current
        omega, rotor = shaft_response(inertia, torque, options["motorDrag"], options["loadTorque"])
        power = torque * omega
        copper = 3 * current**2 * options["phaseResistance"]
        thrust = 0
        readings = [
            torque,
            power / 1000,
            copper,
            100 * power / (power + copper) if power + copper else 0,
            options["coolantKelvin"] + copper * options["thermalPath"],
            options["polePairs"] * omega / (2 * np.pi),
        ]
    # Uniform axial pressure and tangential traction proportional to radius.
    # Normalize with nodal area weights to preserve net torque on every mesh.
    tangents = np.column_stack((-xyz[:, 1], xyz[:, 0]))
    # Center the traction on custom patches so it applies a pure couple even off axis.
    if not design:
        tangents -= np.average(tangents, weights=weights, axis=0)
    lever = weights @ np.sum(tangents**2, axis=1)
    if lever <= 0:
        raise ValueError("The loaded surface must span a nonzero radius about Z.")
    nodal[:, :2] = tangents * weights[:, None] * torque / lever
    nodal[:, 2] = weights * thrust / areas.sum()
    np.add.at(nodal[:, :2], mesh.cells, omega**2 * moment)
    rpm = float(omega * 30 / np.pi)
    context.result["rotor"] = dict(**rotor, rpm=rpm, slowdown=2 if kind == "windDrive" else 20)
    return [rpm, *readings, *elastic_response(mesh, context, nodal)]
