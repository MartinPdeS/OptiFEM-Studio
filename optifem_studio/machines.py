"""Equivalent loads for fitted electromechanical assemblies. SI units internally."""

import numpy as np

from .rotor import elastic_response, shaft_response


def machine(kind, options, mesh, context):
    from .mesh import HARDWARE

    if any(key in context.project["solid"] for key in ("modalDensity", "drive", "acceleration")):
        raise ValueError("Remove separate drives and modal settings before solving the machine.")
    design = HARDWARE.get(context.project.get("hardware"), {})
    if design.get("assembly") != kind or not np.allclose(mesh.stretch, mesh.stretch[0]):
        raise ValueError("Use the matching fitted assembly with uniform dimensional scaling.")
    xyz = mesh.points
    faces = mesh.face_indices(name="z_min")
    triangles = mesh.boundary_facets[faces]
    areas = mesh.boundary_measures[faces]
    nodal = np.zeros_like(xyz)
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

    xy = xyz[mesh.cells, :2]
    moment = options["rotorDensity"] * mesh.measures[:, None, None] * (xy.sum(1, keepdims=True) + xy) / 20
    inertia = float(np.sum(moment * xy))
    if kind == "windDrive":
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
            raise ValueError("Predicted power exceeds the Betz limit. Increase generator drag or reduce the torque coefficient.")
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
    weights = np.zeros(len(xyz))
    np.add.at(weights, triangles, areas[:, None] / 3)
    tangents = np.column_stack((-xyz[:, 1], xyz[:, 0]))
    nodal[:, :2] = tangents * weights[:, None] * torque / (weights @ np.sum(tangents**2, axis=1))
    nodal[:, 2] = weights * thrust / areas.sum()
    np.add.at(nodal[:, :2], mesh.cells, omega**2 * moment)
    rpm = float(omega * 30 / np.pi)
    context.result["rotor"] = dict(
        **rotor, rpm=rpm, slowdown=2 if kind == "windDrive" else 20
    )
    return [rpm, *readings, *elastic_response(mesh, context, nodal)]
