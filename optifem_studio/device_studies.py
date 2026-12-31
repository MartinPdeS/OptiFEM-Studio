"""Convert engineering study controls to SI and package native OptiFEM fields."""

from dataclasses import dataclass
import numpy as np
from OptiFEM.device_physics import plane_load
from OptiFEM import ElasticSolid, carrier_transport

from ._inputs import _number
from .storage import samples


@dataclass
class Playback:
    duration: float  # seconds
    frames: list  # time by mesh node, one array for each animated scalar


def devices(kind, o, mesh, project, labels, progress):
    try:
        from OptiFEM import energy_devices as energy, field_devices as waves, structural_response
    except ImportError as exc:
        raise ValueError(
            "Install the OptiFEM engine with energy_devices, field_devices and structural_response."
        ) from exc
    if mesh.order != 1:
        raise ValueError("Use linear triangles for this analysis.")
    if len(mesh.cells) > 60000:
        raise ValueError("Use up to 60,000 triangles for engineering device studies.")
    inclusion = labels > 0
    evidence = {}
    playback = None
    if kind == "electrode":
        state = energy.charge_electrode(
            mesh=mesh,
            diffusivity=o["liDiffusion"] * 1e-12 * np.where(inclusion, o["diffusionRatio"], 1),
            current=o["chargeFlux"],
            exchange=o["exchange"],
            capacity=o["sites"],
            initial=o["initialFill"] * 0.01,
            duration=o["chargeTime"],
            steps=40,
            resistivity=o["resistivity"],
            cooling=o["cooling"],
            ambient=o["ambient"],
        )
        filling = state["filling"] * 100
        fields = [("Lithium filling", "%", filling[-1], None, True)]
        playback = Playback(o["chargeTime"], [filling])
        readings = [
            100 * state["mean"][-1],
            state["overpotential"][-1] * 1000,
            state["temperature"][-1],
            filling[-1].max(),
        ]
        evidence["Lithium inventory error"] = dict(value=float(state["balance"]), limit=1e-8)
    elif kind == "induction":
        state = energy.induction_rotor(
            mesh=mesh,
            conductivity=inclusion * o["rotorSigma"] * 1e6,
            frequency=o["supplyHz"],
            rpm=o["rotorRate"],
            field=o["appliedFlux"],
            length=o["length"] * 0.001,
        )
        current = state["current"] * 1e-6
        slip = o["supplyHz"] - o["rotorRate"] / 60
        fields = [
            ("Eddy current", "MA/m²", current.real, None, False),
            ("Joule heating", "W/m³", state["loss"], None, False),
            ("Flux amplitude", "T", np.linalg.norm(state["flux"], axis=1), None, False),
            ("Mean force", "N/m³", np.linalg.norm(state["force"], axis=1), state["force"], False),
        ]
        if abs(slip) > 1e-8:
            phases = np.linspace(0, -2 * np.pi * np.sign(slip), 25)
            playback = Playback(1 / abs(slip), [(np.exp(1j * phases[:, None]) * current).real])
        readings = [state["watts"], state["torque"], state["shaft"], 100 * slip / o["supplyHz"]]
    elif kind == "darcy":
        p, velocity, inlet, outlet = energy.porous_flow(
            mesh=mesh,
            permeability=o["permDarcy"] * 1e-12 * np.where(inclusion, o["permRatio"], 1),
            viscosity=o["viscosity"] * 0.001,
            drop=o["drop"],
        )
        speed = np.linalg.norm(velocity, axis=1)
        fields = [("Darcy speed", "m/s", speed, velocity, False), ("Pressure", "Pa", p, None, True)]
        readings = [inlet, speed.max()]
        evidence["Relative discharge imbalance"] = dict(
            value=float(abs(inlet - outlet) / max(abs(inlet), 1e-30)), limit=1e-7
        )
    elif kind == "radiation":
        temp, emitted, balance = energy.radiating_panel(
            mesh=mesh,
            conductivity=o["sheetK"],
            thickness=o["sheetDepth"] * 0.001,
            emissivity=o["emittance"],
            absorbed=o["solar"] + inclusion * o["dissipation"],
            surroundings=o["sky"],
        )
        fields = [("Panel temperature", "K", temp, None, True), ("Net emission", "W/m²", emitted, None, True)]
        readings = [temp.max(), mesh.integral_weights() @ emitted]
        evidence["Relative radiation imbalance"] = dict(value=float(balance), limit=1e-7)
    elif kind == "peltier":
        temp, q, cold, voltage = energy.thermoelectric_leg(
            mesh=mesh,
            current=o["legFlux"] * 1e6,
            seebeck=o["thermopower"] * 1e-6,
            conductivity=o["legSigma"] * 1e3,
            thermal=o["legK"],
            hot=o["hotSide"],
            load=o["coldLoad"],
        )
        fields = [
            ("Leg temperature", "K", temp, None, True),
            ("Heat flux", "W/m²", np.linalg.norm(q, axis=1), q, False),
        ]
        readings = [cold, o["hotSide"] - cold, voltage * 1000]
    elif kind == "carrier":
        x = mesh.points[:, 0]
        potential = o["contactBias"] * 0.001 * (x - x.min()) / np.ptp(x)
        density, flux = carrier_transport(
            space=mesh,
            potential=potential,
            mobility=o["electronMobility"] * 1e-4 * np.where(inclusion, o["barrierRatio"], 1),
            contacts=dict.fromkeys(("x_min", "x_max"), o["carrierDensity"] * 1e21),
            thermal_voltage=8.617333262e-5 * o["ambient"],
        )
        current = -1.602176634e-19 * flux
        magnitude = np.linalg.norm(current, axis=1)
        fields = [
            ("Current density", "A/m²", magnitude, current, False),
            ("Electron density", "1/m³", density, None, True),
            ("Potential", "mV", potential * 1000, None, True),
        ]
        readings = [magnitude.max(), density.max()]
    elif kind in ("junction", "sheath"):
        if kind == "junction":
            if not inclusion.any() or inclusion.all():
                raise ValueError("Draw n-type layers and keep some p-type background.")
            weights = mesh.integral_weights()
            doping = mesh.integral_weights(coefficient=np.where(inclusion, 1.0, -1.0)) / weights * o["dopant"] * 1e21
            state = waves.space_charge(
                mesh=mesh, density=o["intrinsic"] * 1e16, thermal_voltage=o["ambient"] * 8.617333262e-5, doping=doping
            )
        else:
            state = waves.space_charge(
                mesh=mesh, density=o["ionDensity"] * 1e16, thermal_voltage=o["electronTemp"], wall_bias=o["wallBias"]
            )
        field = state["field"]
        strength = np.linalg.norm(field, axis=1)
        fields = [
            ("Electric field", "V/m", strength, field, False),
            ("Potential", "V", state["potential"], None, True),
            ("Electron density", "1/m³", state["electrons"], None, True),
            ("Space charge", "C/m³", state["charge"], None, True),
        ]
        if kind == "junction":
            fields.append(("Hole density", "1/m³", state["positive"], None, True))
            readings = [np.ptp(state["potential"]), strength.max()]
        else:
            readings = [strength.max(), state["electrons"].min()]
        evidence["Normalized potential update"] = dict(value=float(state["change"]), limit=1e-9)
    elif kind == "nozzle":
        x = mesh.points[:, 0]
        state = waves.nozzle_flow(
            position=(x - x.min()) / np.ptp(x),
            ratio=o["areaRatio"],
            shock=o["shockAt"] * 0.01,
            temperature=o["totalTemp"],
            pressure=o["totalPressure"] * 1e3,
        )
        fields = [
            ("Mach number", "1", state["mach"], None, True),
            ("Static pressure", "kPa", state["pressure"] * 0.001, None, True),
            ("Gas temperature", "K", state["temperature"], None, True),
            ("Axial speed", "m/s", state["speed"], None, True),
        ]
        readings = [state["mach"].max(), state["pressure"][x.argmax()] * 0.001, state["recovery"] * 100]
        evidence["Relative mass flow variation"] = dict(value=float(state["imbalance"]), limit=1e-8)
    elif kind == "sloshing":
        pressure, hz = waves.sloshing_mode(
            points=mesh.points, mode=o["mode"], amplitude=o["crest"] * 0.001, density=o["liquid"], phases=32
        )
        fields = [("Dynamic pressure", "Pa", pressure[-1], None, True)]
        playback = Playback(1 / hz, [pressure])
        readings = [hz, np.max(abs(pressure))]
    elif kind == "ultrasound":
        frequency = o["arrayHz"] * 1000
        p = waves.phased_pressure(
            mesh=mesh,
            frequency=frequency,
            speed=o["arraySpeed"],
            pressure=o["pressure"],
            loss=o["loss"],
            elements=o["arrayCount"],
            focus=o["focusDepth"] * 0.001,
            steering=np.deg2rad(o["steering"]),
        )
        fields = [("Acoustic pressure", "Pa", p.real, None, True), ("Pressure amplitude", "Pa", abs(p), None, True)]
        playback = Playback(1 / frequency, [(np.exp(-1j * np.linspace(0, 2 * np.pi, 25)[:, None]) * p).real])
        readings = [max(abs(p)), max(abs(p)) / o["pressure"]]
    elif kind == "fracture":
        if len(mesh.cells) > 15000:
            raise ValueError("Use at most 15,000 triangles for fracture.")
        damage, u, shear = structural_response.shear_fracture(
            mesh=mesh,
            modulus=o["shearK"] * 1e9,
            toughness=o["criticalG"],
            scale=o["damageScale"] * 1e-6,
            opening=o["shearOffset"] * 1e-6,
            notch=o["notch"] * 0.01,
            steps=10,
            progress=progress,
        )
        stress = np.linalg.norm(shear, axis=1) * 1e-6
        fields = [
            ("Crack damage", "1", damage[-1], None, True),
            ("Transverse displacement", "µm", u * 1e6, None, True),
            ("Shear stress", "MPa", stress, shear * 1e-6, False),
        ]
        readings = [mesh.integral_weights() @ damage[-1] * 1e6, stress.max()]
    else:
        raise ValueError("Unregistered engineering study.")
    return fields, readings, evidence, playback


def structural(kind, o, mesh, context):
    try:
        from OptiFEM.structural_response import fatigue_life, plastic_loading
    except ImportError as exc:
        raise ValueError("Install the OptiFEM engine with structural_response.") from exc
    s = context.project["solid"]
    if mesh.order != 1 or s.get("stop") or any(key in s for key in ("modalDensity", "drive", "acceleration")):
        raise ValueError("Use first-order solids without prestress, contact or additional drives.")
    if len(mesh.cells) > 18000:
        raise ValueError("Use at most 18,000 tetrahedra for this structural study.")
    young = _number(value=s["young"], low=1e-6, high=1e5) * 1e9
    if not s.get("freestanding"):
        young = np.where(context.labels > 0, young * _number(value=s["contrast"], low=1e-9, high=1e9), young)
    solid = ElasticSolid(
        space=mesh, young=young, poisson=_number(value=s["poisson"], low=-0.99, high=0.499), clamp=s["clamp"]
    )
    if kind == "piezo":
        if s["clamp"] != "x_min":
            raise ValueError("Use the −X clamp for the bimorph.")
        z = mesh.points[:, 2]
        field = np.zeros((len(mesh.cells), 3))
        field[:, 2] = (
            2 * o["piezoBias"] / np.ptp(z) * np.where(z[mesh.cells].mean(axis=1) > (z.min() + z.max()) / 2, 1, -1)
        )
        coupling = np.zeros((3, 3, 3))
        coupling[0, 0, 2] = coupling[1, 1, 2] = o["d31"] * 1e-12
        state = solid.actuator(electric_field=field, piezoelectric=coupling)
    else:
        if s["clamp"] == s["face"]:
            raise ValueError("Load a face away from the support.")
        normal, area = plane_load(mesh, s["face"])
        force = area[:, None] * normal * _number(value=s["traction"], low=-1e6, high=1e6) * 1e6
        if kind == "plastic":
            state, strain = plastic_loading(
                solid=solid,
                forces=force,
                yield_stress=o["yieldMPa"] * 1e6,
                hardening=o["hardening"] * 1e9,
                steps=6,
                progress=context.progress,
            )
            context.display(name="Plastic strain", unit="%", values=strain * 100)
        else:
            state = solid.solve(nodal_force=force)
            damage, life = fatigue_life(
                stress=state.von_mises, strength=o["fatigueMPa"] * 1e6, exponent=o["basquin"], cycles=o["cycleCount"]
            )
            context.display(name="Cycle damage", unit="1", values=damage)
    motion = state.displacement * 1e9
    displacement = np.linalg.norm(motion, axis=1)
    context.display(name="Displacement", unit="nm", values=displacement, nodal=True)
    context.display(name="Von Mises stress", unit="MPa", values=state.von_mises * 1e-6)
    context.result["displacementNm"] = samples(motion[context.keep])
    peak = state.von_mises.max() * 1e-6
    if kind == "plastic":
        return [strain.max() * 100, displacement.max(), peak]
    if kind == "fatigue":
        return [life, damage.max(), peak]
    return [displacement.max(), peak]


def coupled_devices(kind, o, mesh, project, labels, progress):
    """Run one of the packaged system-level studies and attach balance checks."""
    try:
        from OptiFEM import coupled_devices as systems
    except ImportError as exc:
        raise ValueError("Install the OptiFEM engine with coupled_devices.") from exc
    if mesh.order != 1 or len(mesh.cells) > 35000:
        raise ValueError("Use up to 35,000 first-order triangles.")
    playback = None
    evidence = {}
    if kind == "driveTrain":
        state = systems.cooled_drive(
            mesh=mesh,
            rotor=labels > 0,
            conductivity=o["rotorSigma"] * 1e6,
            frequency=o["supplyHz"],
            rpm=o["rotorRate"],
            field=o["appliedFlux"],
            length=o["length"] * 0.001,
            cooling=o["jacket"],
            ambient=o["ambient"],
            progress=progress,
        )
        fields = [
            ("Rotor stress", "MPa", state["stress"] * 1e-6, None, False),
            ("Temperature", "K", state["temperature"], None, True),
            ("Joule heating", "W/m³", state["loss"], None, False),
            ("Mean electromagnetic force", "N/m³", np.linalg.norm(state["force"], axis=1), state["force"], False),
            ("Eddy current amplitude", "MA/m²", abs(state["current"]) * 1e-6, None, False),
        ]
        readings = [
            state["shaft"],
            state["torque"],
            state["watts"],
            state["temperature"].max(),
            state["stress"].max() * 1e-6,
            state["frequencies"][0],
        ]
        evidence["Heat rejection error (W)"] = dict(value=float(abs(state["removed"] - state["watts"])), limit=1e-6)
    elif kind == "pack":
        if (
            not project["items"]
            or any(item["op"] != "layer" for item in project["items"])
            or len(np.unique(labels[labels > 0])) != len(project["items"])
        ):
            raise ValueError("Draw each battery cell as its own layer.")
        state = systems.parallel_cells(
            mesh=mesh,
            labels=np.asarray(labels, int),
            depth=o["packDepth"] * 0.001,
            capacity=o["ampHours"] * 3600,
            current=o["busCurrent"],
            resistance=o["cellResistance"] * 0.001,
            initial=o["initialFill"] * 0.01,
            ambient=o["ambient"],
            cooling=o["jacket"],
            duration=o["chargeTime"],
            steps=36,
            fade=o["fadeRate"] * 1e-6,
            progress=progress,
        )
        temp = state["temperature"]
        fields = [
            ("Module temperature", "K", temp[-1], None, True),
            ("Ohmic heating", "W/m³", state["power"], None, False),
            ("Cell current", "A", np.r_[0, state["amps"]][labels], None, False),
            ("Capacity loss indicator", "ppm", np.r_[0, state["ageing"] * 1e6][labels], None, False),
        ]
        readings = [
            temp.max(),
            100 * state["soc"][-1].mean(),
            state["bus"],
            np.ptp(state["amps"]),
            state["ageing"].max() * 1e6,
        ]
        playback = Playback(o["chargeTime"], [temp])
        evidence["Module energy imbalance"] = dict(
            value=float(abs(state["generated"] - state["stored"] - state["removed"]) / max(state["generated"], 1e-12)),
            limit=1e-7,
        )
        evidence["Bus current error (A)"] = dict(value=float(abs(state["amps"].sum() - o["busCurrent"])), limit=1e-8)
    elif kind == "sonication":
        frequency = o["arrayHz"] * 1000
        state = systems.acoustic_heating(
            mesh=mesh,
            frequency=frequency,
            speed=o["arraySpeed"],
            density=o["liquid"],
            loss=o["loss"],
            elements=o["arrayCount"],
            focus=o["focusDepth"] * 0.001,
            steering=np.deg2rad(o["steering"]),
            voltage=o["arrayVoltage"],
            d33=o["d33"] * 1e-12,
            resonance=o["resonator"] * 1e3,
            quality=o["mechanicalQ"],
            impedance=o["impedance"] * 1e6,
            thermal=o["liquidK"],
            ambient=o["ambient"],
        )
        p = state["pressure"]
        fields = [
            ("Acoustic pressure", "Pa", p.real, None, True),
            ("Pressure amplitude", "Pa", abs(p), None, True),
            ("Absorbed power density", "W/m³", state["absorption"], None, False),
            ("Temperature", "K", state["temperature"], None, True),
        ]
        playback = Playback(1 / frequency, [(np.exp(-1j * np.linspace(0, 2 * np.pi, 25)[:, None]) * p).real])
        readings = [max(abs(p)), state["absorbed"], state["temperature"].max(), state["travel"] * 1e9]
        evidence["Acoustic power imbalance"] = dict(
            value=float(abs(state["input_power"] - state["absorbed"]) / max(state["absorbed"], 1e-12)), limit=1e-7
        )
    else:
        raise ValueError("Unknown coupled model.")
    return fields, readings, evidence, playback
