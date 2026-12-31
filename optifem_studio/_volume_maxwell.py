"""Radiating and driven-port Maxwell studies on prepared Studio volumes."""

from time import perf_counter

import numpy as np
from OptiFEM import FunctionSpace, solve_scattering_3d
from OptiFEM.fullwave import solve_maxwell_3d
from OptiFEM.multiphysics import ThermalSolver

from ._inputs import _number
from ._volume_context import VolumeStudy
from .mesh import triple
from .storage import samples as output_samples


def _solve_scattering(
    *, context: VolumeStudy, index, layers, loss, order, solids, solver, started, unknowns, wavelength
):
    """Solve the radiating problem and sample its near and far fields."""
    project = context.project
    mesh = context.mesh
    labels = context.labels
    cells = context.cells
    points = context.points
    keep = context.keep
    centers = context.centers
    physical = context.physical
    volumes = context.volumes
    spacing = context.spacing
    progress = context.progress
    display = context.display
    coefficient = context.coefficient
    result = context.result
    fields = result["fields"]
    metrics = result["metrics"]
    azimuth, elevation, tilt = np.deg2rad(triple(values=project.get("angles", [0, 0, 0])))
    horizontal = np.array([-np.sin(azimuth), np.cos(azimuth), 0])
    direction = np.array([np.cos(elevation) * np.cos(azimuth), np.cos(elevation) * np.sin(azimuth), np.sin(elevation)])
    polarization = np.cos(tilt) * horizontal + np.sin(tilt) * np.cross(direction, horizontal)
    if progress:
        progress(stage="Plane wave · Maxwell solve and far field")
    options = dict(
        mesh=mesh,
        wavelength=wavelength * 1e-6,
        background_index=project["bg"]["n"],
        direction=direction,
        polarization=polarization,
        ellipticity=_number(value=project.get("ellipticity", 0), low=-45, high=45),
        pml_depth=layers * spacing * 1e-6,
        order=order,
        local_order=True,
        solver=solver,
        workers=4,
        reconstruct=order == 2,
        max_iterations=max(4800, min(12000, unknowns // 14)),
    )
    if project.get("particleForces"):
        options["particles"] = labels
    coupled = None
    coupling = project.get("opticalFeedback")
    if coupling is None:
        solution = solve_scattering_3d(permittivity=(index + 1j * loss) ** 2, **options)
    else:
        if not isinstance(coupling, dict) or project.get("irradiance") is None:
            raise ValueError("Optical feedback requires an irradiance.")
        from OptiFEM import solve_photothermal

        bodies = labels != 0
        mechanics = {}
        if "expansion" in coupling:
            mechanics = dict(
                expansion=_number(value=coupling["expansion"], low=-1e4, high=1e4) * 1e-6,
                strain_optic=bodies * _number(value=coupling["strain"], low=-100, high=100),
                young=_number(value=coupling["young"], low=1e-6, high=1e5) * 1e9,
                poisson=_number(value=coupling["poisson"], low=-0.99, high=0.499),
            )
        if coupling.get("moving"):
            mechanics["moving_mesh"] = True
        coupled = solve_photothermal(
            **options,
            **mechanics,
            index=index + 1j * loss,
            conductivity=coefficient(key="k"),
            irradiance=_number(value=project["irradiance"], low=0, high=1e16),
            bath=_number(value=project["temperature"], low=1e-6),
            thermo_optic=bodies * _number(value=coupling["slope"], low=-1e5, high=1e5) * 1e-6,
            progress=(lambda i: progress(stage=f"Optical feedback · iteration {i}")) if progress else None,
        )
        if not np.array_equal(physical, coupled.physical):
            raise ValueError("Align the thermal domain with the optical PML.")
        solution = coupled.optical
        result["couplingDefects"] = list(coupled.defects)
        metrics.extend([["Feedback iterations", len(coupled.defects)], ["Final index change", coupled.defects[-1]]])
    if project.get("particleForces"):
        names = [body.get("name", str(i)) for i, body in enumerate(solids) if body["op"] == "layer"]
        for number, force in solution.particle_forces.items():
            metrics.extend(
                [
                    [f"{names[number - 1]} · {axis} force (pN per W/m²)", float(value * 1e12)]
                    for axis, value in zip("xyz", force)
                ]
            )
    if coupling and coupling.get("moving"):
        moved = coupled.optical_mesh.points
        centers = moved[mesh.cells].mean(axis=1) * 1e6
        metrics.append(["Peak mesh motion (nm)", float(np.max(np.linalg.norm(moved - mesh.points, axis=1)) * 1e9)])
    for label, vector in (
        ("scattered", solution.scattered),
        ("total", solution.scattered + solution.incident),
        ("incident", solution.incident),
    ):
        display(name=f"|E {label}|", unit="V/m", values=np.linalg.norm(vector, axis=1))
        display(name=f"Re E {label} · pol", unit="V/m", values=vector.real @ polarization, vectors=vector.real)
        fields[-1]["imaginaryVectors"] = output_samples(vector.imag[physical])
        imaginary = vector.imag[physical] @ polarization
        fields[-1]["imaginary"] = dict(
            cellValues=output_samples(imaginary),
            values=output_samples(
                (
                    np.bincount(cells.ravel(), weights=np.repeat(imaginary * volumes, 4))
                    / np.bincount(cells.ravel(), weights=np.repeat(volumes, 4))
                )
            ),
        )
    result["linearSolve"] = dict(
        method=solution.solver,
        iterations=solution.iterations,
        residualHistory=list(solution.residual_history),
    )
    # Recover a continuous field only within each material. Retain
    # independent traces at interfaces, including on shared edges.
    edge_a, edge_b = np.triu_indices(4, 1)
    endpoints = np.stack(
        (np.column_stack((cells, cells[:, edge_a])), np.column_stack((cells, cells[:, edge_b]))), axis=-1
    )
    endpoints.sort(axis=-1)
    node_count = int(keep.sum())
    keys = (labels[physical, None] * node_count + endpoints[:, :, 0]) * node_count + endpoints[:, :, 1]
    unique, inverse = np.unique(keys.ravel(), return_inverse=True)
    inverse = inverse.ravel()
    physical_points = moved[keep] * 1e6 if coupling and coupling.get("moving") else points[keep]
    left = (unique // node_count) % node_count
    right = unique % node_count
    sites = (physical_points[right] + physical_points[left]) / 2
    # Blend vertex-patch affine fits for the lowest-order field.
    # Edge-only averages have very few incident cells and can imprint
    # the tetrahedron orientation on an otherwise smooth solution.
    if order == 1:
        patches = inverse.reshape(-1, 10)[:, :4].ravel()
        offsets = np.repeat(centers[physical], 4, axis=0) - sites[patches]
        scale = np.linalg.norm(offsets, axis=1)
        weights = np.repeat(volumes, 4) / np.maximum(scale, 1e-30) ** 2
        design = np.column_stack((np.ones(len(offsets)), offsets))
        gram = np.zeros((len(unique), 4, 4))
        load = np.zeros((len(unique), 4, 3), complex)
        weighted = weights[:, None, None] * design[:, :, None]
        np.add.at(gram, patches, weighted * design[:, None, :])
        np.add.at(load, patches, weighted * np.repeat(solution.scattered[physical], 4, axis=0)[:, None, :])
        vertices_mask = left == right
        gram = gram[vertices_mask]
        # Dampen unresolved slopes on one-sided boundary patches.
        gram[:, 1:, 1:] += np.trace(gram[:, 1:, 1:], axis1=1, axis2=2)[:, None, None] * np.eye(3) * 0.02
        fits = np.linalg.solve(gram, load[vertices_mask])
        keys = unique[vertices_mask]
        label_offset = (unique // (node_count**2)) * (node_count**2)
        recovered = np.zeros((len(unique), 3), complex)
        for end in (left, right):
            fit = fits[np.searchsorted(keys, label_offset + end * (node_count + 1))]
            recovered += (fit[:, 0] + np.einsum("ni,nij->nj", sites - physical_points[end], fit[:, 1:])) / 2
    else:
        recovered = np.zeros((len(unique), 3), complex)
        np.add.at(recovered, inverse, (solution.samples[physical] * volumes[:, None, None]).reshape(-1, 3))
        recovered /= np.bincount(inverse, weights=np.repeat(volumes, 10))[:, None]
    chi = np.deg2rad(project.get("ellipticity", 0))
    phasor = np.cos(chi) * polarization + 1j * np.sin(chi) * np.cross(direction, polarization)
    incoming = np.exp(2j * np.pi * project["bg"]["n"] / wavelength * (sites @ direction))[:, None] * phasor
    result["sampleIds"] = output_samples(inverse)
    for index_field, vector in ((0, recovered), (2, recovered + incoming)):
        fields[index_field]["quadratic"] = output_samples(np.linalg.norm(vector, axis=1))
    radiation = solution.scattering + solution.absorption
    mismatch = abs(solution.extinction - radiation) / max(abs(solution.extinction), radiation, 1e-300)
    metrics.extend(
        [
            ["Scattering (µm²)", solution.scattering * 1e12],
            ["Absorption (µm²)", solution.absorption * 1e12],
            ["Extinction (µm²)", solution.extinction * 1e12],
            ["Energy mismatch (%)", 100 * mismatch],
            ["Free unknowns", solution.unknowns],
            ["Relative residual", solution.residual],
            ["Min. steps / λ", float(wavelength / (max(index) * max(spacing)))],
        ]
    )
    if project.get("irradiance") is not None:
        if progress:
            progress(stage="Optical absorption → steady heat transfer")
        irradiance = _number(value=project["irradiance"], low=0, high=1e16)
        force = solution.radiation_force(irradiance=irradiance)
        metrics.extend([[f"Force {axis} (pN)", float(component * 1e12)] for axis, component in zip("xyz", force)])
        metrics.append(["Axial torque (pN µm)", solution.axial_torque(irradiance=irradiance) * 1e18])
        # Retain exactly the physical tetrahedra. Optical PML cells
        # have no thermal meaning and must not conduct heat.
        power = solution.cell_absorption * irradiance
        density = power / mesh.measures
        if coupled is None:
            space = FunctionSpace(points=mesh.points[keep], cells=cells)
            heat = ThermalSolver(mesh=space, conductivity=coefficient(key="k")[physical])
            bath = _number(value=project["temperature"], low=0)
            for side in ("x_min", "x_max", "y_min", "y_max", "z_min", "z_max"):
                heat.set_temperature(boundary=side, temperature=bath)
            heat.add_heat_source(power_density=density[physical])
            temperature = heat.solve(backend="cpu")
        else:
            temperature = coupled.temperature
            shift = coupled.index.real - index
            display(name="Index shift", unit="1", values=shift)
            metrics.append(["Largest |Δn|", float(abs(shift).max())])
            if coupled.deformation is not None:
                motion = coupled.deformation.displacement * 1e9
                result["displacementNm"] = output_samples(motion)
                magnitude = np.linalg.norm(motion, axis=1)
                fields.append(
                    dict(
                        name="Displacement",
                        unit="nm",
                        values=output_samples(magnitude),
                        vectors=output_samples(motion[cells].mean(axis=1)),
                    )
                )
                metrics.append(["Peak displacement (nm)", float(magnitude.max())])
        display(name="Absorbed power density", unit="W/m³", values=density)
        fields.append(dict(name="Temperature", unit="K", values=output_samples(temperature.values)))
        absorbed = float(power[physical].sum())
        metrics.extend([["Absorbed power (W)", absorbed], ["Peak temperature (K)", float(temperature.values.max())]])
        result["thermalResidual"] = temperature.residual
        if absorbed:
            result["heatImbalance"] = 100 * abs(absorbed + temperature.reactions.sum()) / absorbed
    result["resources"]["elapsedSeconds"] = perf_counter() - started
    result["farField"] = output_samples(
        np.column_stack((solution.directions, np.sum(abs(solution.amplitude) ** 2, axis=1) * 1e12, solution.weights))
    )
    return result


def _solve_ports(*, context: VolumeStudy, guided, index, layers, loss, network, solver, wavelength):
    """Solve the driven port problem and collect modal power."""
    project = context.project
    mesh = context.mesh
    labels = context.labels
    centers = context.centers
    size = context.size
    spacing = context.spacing
    progress = context.progress
    display = context.display
    result = context.result
    metrics = result["metrics"]
    leads = abs(centers[:, 2]) > size[2] / 2 - spacing[2]
    faces = project.get("portFaces")
    if faces is not None:
        valid = [a + s for a in "xyz" for s in ("_min", "_max")]
        if (
            not guided
            or not isinstance(faces, list)
            or not 2 <= len(faces) <= 6
            or not all(f in valid for f in faces)
            or len(set(faces)) != len(faces)
            or project.get("portSweep") is not None
        ):
            raise ValueError("Use 2–6 distinct guided port faces without wavelength tracking.")
    if guided and faces is None and np.any(loss[leads]):
        raise ValueError("Use lossless materials in both guided port sections.")
    if not guided and (loss[labels == 0].any() or np.any(labels[leads])):
        raise ValueError("Leave a full lossless background cell at each z port.")
    if progress:
        progress(stage="3D Maxwell · edge assembly and sparse solve")
    port = project["bg"]["n"]
    settings = dict(
        mesh=mesh,
        wavelength=wavelength * 1e-6,
        permittivity=(index + 1j * loss) ** 2,
        port_index=port,
        solver=solver,
        workers=4,
    )
    if guided:
        from OptiFEM import MaxwellVolume, verify_network

        if faces is None:
            device = MaxwellVolume(mesh=mesh, port_axis=2, permittivity=settings["permittivity"])
        else:
            apertures = []
            patches = project.get("portPatches", {})
            if not isinstance(patches, dict) or set(patches) - set(faces):
                raise ValueError("Check guided port patch assignments.")
            regions = [item["name"] for item in project["items"] if item["op"] == "layer"]
            for face in faces:
                ids = mesh.face_indices(name=face)
                if face in patches:
                    name = patches[face]
                    if not isinstance(name, str) or regions.count(name) != 1:
                        raise ValueError(f"Choose one uniquely named solid touching {face}.")
                    region = mesh.cells[labels == regions.index(name) + 1]
                    # Match entire exterior triangles, including the diagonal on a split quad.
                    candidates = set(map(tuple, np.sort(mesh.boundary_facets[ids], axis=1)))
                    owned = set()
                    for corner in range(4):
                        owned.update(
                            candidates.intersection(map(tuple, np.sort(np.delete(region, corner, axis=1), axis=1)))
                        )
                    ids = ids[[tuple(row) in owned for row in np.sort(mesh.boundary_facets[ids], axis=1)]]
                    if not len(ids):
                        raise ValueError(f"{name} has no exterior aperture on {face}.")
                apertures.append(ids)
            device = MaxwellVolume(
                mesh=mesh,
                port_faces=apertures,
                permittivity=settings["permittivity"],
            )
        channels = device.ports(wavelength=settings["wavelength"])
        launch = project["guidedMode"] - 1
        if launch >= channels.left_count:
            raise ValueError(f"Only {channels.left_count} input modes propagate. Choose a lower mode in Physics.")
        amplitudes = np.zeros(len(channels.beta), complex)
        amplitudes[launch] = 1
        mix = project.get("modeMix")
        if mix is not None:
            if (
                not isinstance(mix, dict)
                or type(mix.get("mode")) is not int
                or not 1 <= mix["mode"] <= channels.left_count
                or mix["mode"] == launch + 1
            ):
                raise ValueError(f"Choose another input mode from 1 to {channels.left_count}.")
            ratio = _number(value=mix["amplitude"], low=0, high=100)
            phase = _number(value=mix["phase"], low=-360, high=360)
            amplitudes[mix["mode"] - 1] = ratio * np.exp(1j * np.deg2rad(phase))
            amplitudes /= np.linalg.norm(amplitudes)
        outgoing, edges = channels.excite(amplitudes=amplitudes)
        electric = device.electric(values=edges)
        magnetic = device.magnetic(values=edges, wavelength=settings["wavelength"])
        matrix = channels.scattering
        audit = verify_network(scattering=matrix, lossless=not np.any(loss))
        result["modal"] = dict(
            left=channels.left_count,
            beta=channels.beta.tolist(),
            incident=np.column_stack((amplitudes.real, amplitudes.imag)).tolist(),
            outgoing=np.column_stack((outgoing.real, outgoing.imag)).tolist(),
            matrix=np.stack((matrix.real, matrix.imag), axis=2).tolist(),
        )
        if faces is not None:
            names = []
            offset = 0
            for face, count in zip(faces, device.port_counts):
                names.extend(f"{face} · {n + 1}" for n in range(count))
                metrics.append([f"Outgoing {face} (W)", float(sum(abs(outgoing[offset : offset + count]) ** 2))])
                offset += count
            result["modal"]["names"] = names
        result["modal"]["frequency"] = 299792458 / settings["wavelength"]
        sweep = project.get("portSweep")
        if sweep is not None:
            from OptiFEM import dispersion
            from OptiFEM.devices import port_sweep

            if not isinstance(sweep, dict) or type(sweep.get("count")) is not int or not 3 <= sweep["count"] <= 101:
                raise ValueError("Choose 3–101 guided-port samples.")
            stop = _number(value=sweep["stop"], low=0.001, high=1e5)
            if stop <= wavelength:
                raise ValueError("End the sweep above the excitation wavelength.")
            wavelengths = np.linspace(wavelength, stop, sweep["count"]) * 1e-6

            def permittivity(sample):
                """Hold material coefficients fixed to measure waveguide dispersion."""
                if progress:
                    progress(stage=f"Tracking guided modes at {sample * 1e9:.4g} nm")
                return settings["permittivity"]

            spectra, beta = port_sweep(mesh=mesh, wavelengths=wavelengths, permittivity=permittivity, return_beta=True)
            velocity, curvature = dispersion(
                wavelengths=wavelengths, effective_indices=beta * wavelengths[:, None] / (2 * np.pi)
            )
            if not np.isfinite(velocity).all() or not np.isfinite(curvature).all():
                raise ValueError("Unresolved dispersion. Adjust the wavelength range.")
            result["modal"]["sweep"] = dict(
                frequency=(299792458 / wavelengths).tolist(),
                matrices=np.stack((spectra.real, spectra.imag), axis=-1).tolist(),
                velocity=velocity.tolist(),
                beta2=curvature.tolist(),
            )
        result["networkCheck"] = dict(**audit, lossless=not np.any(loss))
        result["linearSolve"] = dict(method="direct", iterations=1, warnings=[], residualHistory=[])
        metrics.extend(
            [
                ["Reflection", float(sum(abs(outgoing[: channels.left_count]) ** 2))],
                ["Transmission", float(sum(abs(outgoing[channels.left_count :]) ** 2))],
                ["Free edges", device.size],
                ["Relative residual", float(max(channels.residuals))],
                ["Min. steps / λ", float(wavelength / (max(index) * max(spacing)))],
            ]
        )
    else:
        if network:
            from OptiFEM import solve_tem_network, verify_network

            pair = solve_tem_network(**settings)
            wave = pair.forward
            matrix = pair.scattering
            complete = not np.any(loss) and wavelength > 2 * port * max(size[:2])
            audit = verify_network(scattering=matrix, lossless=bool(complete))
            result["networkCheck"] = dict(**audit, lossless=bool(complete), reverseResidual=pair.reverse.residual)
            metrics.extend(
                [
                    ["Reverse transmission", abs(pair.reverse.s21) ** 2],
                    ["Reverse reflection", abs(pair.reverse.s11) ** 2],
                    ["S12 phase (°)", float(np.angle(pair.reverse.s21, deg=True))],
                    ["S22 phase (°)", float(np.angle(pair.reverse.s11, deg=True))],
                    ["Reciprocity defect", audit["reciprocity"]],
                    ["Reverse residual", pair.reverse.residual],
                ]
            )
        else:
            wave = solve_maxwell_3d(**settings, pml_depth=layers * spacing[2] * 1e-6)
        result["linearSolve"] = dict(
            method=wave.solver,
            iterations=wave.iterations,
            warnings=list(wave.warnings),
            residualHistory=list(wave.residual_history),
        )
        electric, magnetic = wave.electric, wave.magnetic
    for symbol, unit, vector in [
        ("E", "V/m", electric),
        ("H", "A/m", magnetic),
    ]:
        display(name=f"|{symbol}|", unit=unit, values=np.linalg.norm(vector, axis=1), vectors=vector.real)
        for axis, component in zip("xyz", vector.T):
            display(name=f"Re {symbol}{axis}", unit=unit, values=component.real)
            display(name=f"Im {symbol}{axis}", unit=unit, values=component.imag)
    power = 0.5 * np.cross(electric, magnetic.conj()).real
    display(
        name="Power flow",
        unit="W/m²",
        values=np.linalg.norm(power, axis=1),
        vectors=power,
    )
    if guided:
        return result
    result["ports"] = {key: [value.real, value.imag] for key, value in (("S11", wave.s11), ("S21", wave.s21))}
    if network:
        result["ports"].update(
            S12=[pair.reverse.s21.real, pair.reverse.s21.imag], S22=[pair.reverse.s11.real, pair.reverse.s11.imag]
        )
    metrics.extend(
        [
            ["Reflection", abs(wave.s11) ** 2],
            ["Transmission", abs(wave.s21) ** 2],
            ["Unreturned power (%)", 100 * (1 - abs(wave.s11) ** 2 - abs(wave.s21) ** 2)],
            ["S11 phase (°)", float(np.angle(wave.s11, deg=True))],
            ["S21 phase (°)", float(np.angle(wave.s21, deg=True))],
            ["Free edges", wave.unknowns],
            ["Relative residual", wave.residual],
            ["Min. steps / λ", float(wavelength / (max(index) * max(spacing)))],
        ]
    )
    return result
