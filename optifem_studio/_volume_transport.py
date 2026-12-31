"""Electrical and thermal transport on prepared Studio volumes."""

import json
from dataclasses import replace
from time import perf_counter

import numpy as np
from OptiFEM.multiphysics import VACUUM_PERMITTIVITY, CurrentSolver, ElectrostaticSolver, ThermalSolver

from ._feedback import solve_feedback
from ._inputs import _number
from ._volume_context import VolumeStudy
from .mesh import triple
from .physical_checks import electrical_checks
from .storage import destination
from .storage import samples as output_samples
from .thermal_history import thermal_history


def _solve_transport(*, context: VolumeStudy, cache, films, cpu_plan, mode, peak_goal, scalable, transient, backend):
    """Solve scalar conduction, transient heat and optional thermal expansion."""
    project = context.project
    mesh = context.mesh
    labels = context.labels
    cells = context.cells
    points = context.points
    keep = context.keep
    media = context.media
    progress = context.progress
    display = context.display
    coefficient = context.coefficient
    result = context.result
    fields = result["fields"]
    metrics = result["metrics"]
    contacts = project.get("contacts", {})
    if not isinstance(contacts, dict):
        raise ValueError("Invalid boundary assignments.")
    interfaces = None

    def prescribe(*, solver, key, default, value):
        """Apply a domain plane or validated triangles from this exact fitted mesh."""
        nonlocal interfaces
        target = contacts.get(key, default)
        if isinstance(target, str):
            if target not in ("x_min", "x_max", "y_min", "y_max", "z_min", "z_max"):
                raise ValueError("Choose a domain face.")
            solver.set_dirichlet(boundary=target, value=value)
            return
        if key in result.get("selections", {}):
            solver.set_fixed_nodes(nodes=np.unique(result["selections"][key]), value=value)
            return
        if not isinstance(target, dict) or target.get("meshId") != result["meshId"]:
            raise ValueError(f"Mesh changed. Reselect the {key} faces in Physics.")
        triangles = np.asarray(target.get("faces"))
        if triangles.ndim != 2 or triangles.shape[1] != 3 or not len(triangles) or triangles.dtype.kind not in "iu":
            raise ValueError("Select triangles on the fitted mesh.")
        if interfaces is None:
            # Faces occurring once in a region lie on an exterior or material interface.
            interfaces = set()
            for label in np.unique(labels):
                group = cells[labels == label]
                faces = np.concatenate([np.delete(group, i, axis=1) for i in range(4)])
                unique, counts = np.unique(np.sort(faces, axis=1), axis=0, return_counts=True)
                interfaces.update(map(tuple, unique[counts == 1]))
        if any(tuple(sorted(face)) not in interfaces for face in triangles):
            raise ValueError("Select exterior or material interface triangles.")
        solver.set_fixed_nodes(nodes=np.unique(triangles), value=value)

    if cpu_plan and backend == "auto" and len(cells) > 100000:
        backend = "cpu"
    workers = project.get("workers", 1)
    compute = dict(
        backend=None if backend == "direct" else backend, precision="mixed" if backend == "metal" else "float64"
    )
    if backend == "schwarz":
        compute.update(backend="cpu", preconditioner="schwarz")
    bias = None
    solve_start = perf_counter()
    matrix_free = scalable and backend == "cpu" and len(cells) > 200000
    if matrix_free:
        compute["matrix_free"] = True
        result["matrixFree"] = True
    reusable = films is None and cache is not None and scalable and backend in ("direct", "cpu", "schwarz") and mode in ("heat", "joule")
    if mode in ("heat", "joule"):
        if progress:
            progress(stage="Steady heat transfer")
        conductivity = coefficient(key="k")
        sink = project["sink"]
        if sink not in ("x_min", "x_max", "y_min", "y_max", "z_min", "z_max"):
            raise ValueError("Choose a cooled face.")
        temperature = _number(value=project["temperature"], low=0)
        if reusable:
            key = (
                result["meshId"],
                backend,
                workers,
                conductivity.tobytes(),
                sink,
                temperature,
                json.dumps(contacts.get("sink"), sort_keys=True),
            )
        if reusable and cache.get("key") == key:
            heat = cache["heat"]
            heat.source.fill(0)
            result["reusedThermalSystem"] = True
        else:
            heat = ThermalSolver(mesh=mesh, workers=workers, conductivity=conductivity)
            prescribe(solver=heat, key="sink", default=sink, value=temperature)
            if reusable:
                cache.update(key=key, heat=heat)
        if films:
            films.apply(heat)
        density = coefficient(key="q", low=-1e20, high=1e20)
        if "heatedVolume" in result:
            density = density * mesh.heated
            metrics.append(["Volumetric source power (W)", float(density @ mesh.measures)])
        heat.add_heat_source(power_density=density)
        deposition = project.get("deposition")
        if deposition is not None:
            if not isinstance(deposition, dict):
                raise ValueError("Invalid absorbed power map.")
            shape = triple(values=deposition.get("shape"), low=2, high=128)
            if np.any(shape != shape.astype(int)) or np.prod(shape) > 4096:
                raise ValueError("Use up to 4096 nodal samples.")
            shape = shape.astype(int)
            samples = np.asarray(deposition.get("samples"))
            if (
                samples.shape != (int(np.prod(shape)),)
                or samples.dtype.kind not in "iuf"
                or not np.isfinite(samples).all()
                or np.any(samples < 0)
                or not np.any(samples)
            ):
                raise ValueError("Provide nonnegative finite deposition samples with positive total.")
            watts = _number(value=deposition.get("watts"), low=0, high=1e9)
            # Sample in normalized box coordinates so the imported heat load
            # follows remeshing. Preserve its integral after interpolation.
            coordinates = np.clip((points - points.min(0)) / np.ptp(points, axis=0), 0, 1) * (shape - 1)
            lower = np.minimum(coordinates.astype(int), shape - 2)
            blend = coordinates - lower
            mapped = np.zeros(len(points))
            field = (samples / samples.max()).reshape(shape)
            for corner in np.ndindex(2, 2, 2):
                mapped += field[tuple((lower + corner).T)] * np.prod(np.where(corner, blend, 1 - blend), axis=1)
            absorbed = mapped[mesh.cells].mean(axis=1)
            integral = absorbed @ mesh.measures
            if not integral > 0:
                raise ValueError("The mesh misses the absorbed power. Refine the grid.")
            absorbed *= watts / integral
            heat.add_heat_source(power_density=absorbed)
            metrics.append(["Imported heat (W)", float(absorbed @ mesh.measures)])

    ac = project.get("ac")
    if ac is not None:
        from OptiFEM.field_loads import ac_conduction

        axis = project["electrodes"]
        if axis not in ("x", "y", "z"):
            raise ValueError("Choose an electrode axis.")
        terminal = contacts.get("terminal", axis + "_min")
        ground = contacts.get("ground", axis + "_max")
        if (
            not isinstance(terminal, str)
            or not isinstance(ground, str)
            or not any({terminal, ground} == {a + "_min", a + "_max"} for a in "xyz")
        ):
            raise ValueError("AC electrodes require separate bounding planes.")
        if progress:
            progress(stage="AC conduction")
        response = ac_conduction(
            mesh=mesh,
            frequency=_number(value=ac.get("frequency"), low=1e-12),
            conductivity=coefficient(key="sigma", low=0),
            permittivity=VACUUM_PERMITTIVITY * coefficient(key="eps"),
            loss_tangent=_number(value=ac.get("lossTangent", 0), low=0),
            terminals={terminal: _number(value=project["voltage"]), ground: 0},
        )
        heat.add_heat_source(power_density=response.heating)
        display(name="Potential amplitude", unit="V", values=abs(response.potential), nodal=True)
        display(name="Potential phase", unit="rad", values=np.angle(response.potential), nodal=True)
        display(
            name="Electric field RMS", unit="V/m", values=np.linalg.norm(response.electric_field, axis=1) / np.sqrt(2)
        )
        display(
            name="Current density RMS",
            unit="A/m²",
            values=np.linalg.norm(response.current_density, axis=1) / np.sqrt(2),
        )
        display(name="Cycle-averaged heating", unit="W/m³", values=response.heating)
        current = abs(response.currents[terminal])
        metrics.extend(
            [
                ["Active power (W)", float(response.complex_power.real)],
                ["Reactive power (var)", float(response.complex_power.imag)],
                ["Terminal current RMS (A)", float(current / np.sqrt(2))],
            ]
        )
        if current:
            result["currentImbalance"] = float(100 * abs(sum(response.currents.values())) / current)
    elif mode in ("static", "current", "joule"):
        if progress:
            progress(stage="Electrostatics" if mode == "static" else "DC conduction")
        electric = (
            ElectrostaticSolver(mesh=mesh, workers=workers, permittivity=coefficient(key="eps"))
            if mode == "static"
            else CurrentSolver(mesh=mesh, workers=workers, conductivity=coefficient(key="sigma"))
        )
        axis = project["electrodes"]
        if axis not in ("x", "y", "z"):
            raise ValueError("Choose an electrode axis.")
        voltage = _number(value=project["voltage"])
        reuse_bias = cache is not None and scalable and backend in ("direct", "cpu", "schwarz") and voltage != 0
        prescribe(solver=electric, key="terminal", default=axis + "_min", value=1 if reuse_bias else voltage)
        prescribe(solver=electric, key="ground", default=axis + "_max", value=0)
    if transient is not None:
        history, flux, bias, residual, iterations, properties, extrema, result["physicalChecks"] = thermal_history(
            keep=keep,
            project=project,
            heat=heat,
            electric=electric if mode == "joule" else None,
            labels=labels,
            media=media,
            compute=compute,
            progress=progress,
        )
        result["timeline"] = dict(
            duration=transient["duration"],
            samples=[history[:, keep].tolist()] if destination.get() is None else [],
            ranges=[extrema],
        )
        result["thermalResidual"] = residual
        if mode == "heat":
            metrics.append(["Volumetric source power (W)", float(heat.source @ mesh.measures)])
        mismatch = heat.boundary_error(values=history[-1])
        if mismatch is not None:
            result.setdefault("boundaryError", {})["K"] = mismatch
        result["compute"] = "CPU · backward Euler"
        display(name="Temperature", unit="K", values=history[-1], nodal=True)
        for name, (unit, values) in properties.items():
            display(name=name, unit=unit, values=values)
        if deposition is not None:
            display(name="Imported heating", unit="W/m³", values=absorbed)
        display(name="Heat flux", unit="W/m²", values=np.linalg.norm(flux, axis=1), vectors=flux)
        top = mesh.boundary_facets[mesh.face_indices(name="z_max")]
        metrics.extend(
            [
                ["Final peak temperature (K)", float(history[-1].max())],
                ["Peak over time (K)", extrema[1]],
                ["Top surface peak (K)", float(history[-1, top].max())],
                ["Max iterations per step", iterations],
            ]
        )
        if properties:
            metrics.append(["Peak liquid fraction", float(properties["Liquid fraction"][1].max())])
    elif ac is None and mode in ("static", "current", "joule"):
        if mode == "joule" and project.get("feedback") is not None:
            bias, thermal, defects = solve_feedback(
                electrical=electric,
                thermal=heat,
                materials=media,
                labels=labels,
                default_slope=project["feedback"],
                **compute,
            )
            result["temperatureDefects"] = defects
            metrics.extend([["Feedback iterations", len(defects)], ["Temperature defect (K)", defects[-1]]])
        elif reuse_bias:
            # At fixed material properties both DC and scalar electrostatics
            # depend linearly on voltage. Joule heating scales quadratically.
            electric_key = (
                mode,
                result["meshId"],
                axis,
                backend,
                workers,
                electric.coefficient.tobytes(),
                json.dumps([contacts.get("terminal"), contacts.get("ground")], sort_keys=True),
            )
            if cache.get("electricKey") == electric_key:
                unit = cache["unitBias"]
                result["reusedElectricField"] = True
            else:
                unit = electric.solve(**compute)
                cache.update(electricKey=electric_key, unitBias=unit)
            bias = replace(
                unit,
                values=unit.values * voltage,
                cell_values=unit.cell_values * voltage,
                gradient=unit.gradient * voltage,
                mean_square_gradient=unit.mean_square_gradient * voltage**2,
                reactions=unit.reactions * voltage,
                residual=unit.residual * abs(voltage),
            )
        else:
            bias = electric.solve(**compute)
    if bias is not None:
        result["compute"] = (
            f"{bias.backend.upper()} · {bias.precision}"
            + (" · Two-level Schwarz" if backend == "schwarz" else "")
            + (" DC / CPU heat" if transient is not None else "")
        )
        result.setdefault("physicalChecks", {}).update(electrical_checks(bias, [0, voltage], mode != "static"))
        scale = np.abs(bias.reactions).sum() / 2
        if scale > 0:
            result["chargeImbalance" if mode == "static" else "currentImbalance"] = float(
                100 * abs(bias.reactions.sum()) / scale
            )
        mismatch = electric.boundary_error(values=bias.values, scale=voltage if reuse_bias else 1.0)
        if mismatch is not None:
            result.setdefault("boundaryError", {})["V"] = mismatch
        reaction_scale = float(np.abs(bias.reactions).sum())
        if reaction_scale > 0:
            result.setdefault("scaledResidual", {})["Electric"] = float(bias.residual / reaction_scale)
        result["electricResidual"] = bias.residual
        display(name="Potential", unit="V", values=bias.values, nodal=True)
        display(
            name="Electric field",
            unit="V/m",
            values=np.linalg.norm(bias.electric_field, axis=1),
            vectors=bias.electric_field,
        )
        if mode != "static":
            display(
                name="Current density",
                unit="A/m²",
                values=np.linalg.norm(bias.flux, axis=1),
                vectors=bias.flux,
            )
            display(name="Joule heating", unit="W/m³", values=bias.joule_heating)
            metrics.append(["Joule power (W)", bias.dissipated_power])
            # For a two-terminal DC drive the dissipation is |V| times the current magnitude.
            metrics.append(["Terminal current (A)", bias.dissipated_power / abs(voltage) if voltage else 0.0])
            if project["voltage"] and bias.dissipated_power > 0:
                metrics.append(["Resistance (Ω)", project["voltage"] ** 2 / bias.dissipated_power])
        else:
            energy = 0.5 * float((bias.coefficient * bias.mean_square_gradient) @ mesh.measures)
            metrics.append(["Stored energy (J)", energy])
            if voltage:
                metrics.append(["Capacitance (pF)", 2e12 * energy / voltage**2])
            display(
                name="Electric displacement", unit="C/m²", values=np.linalg.norm(bias.flux, axis=1), vectors=bias.flux
            )
        metrics.append(["Peak electric field (V/m)", float(np.linalg.norm(bias.electric_field, axis=1).max())])
    if transient is None and mode in ("heat", "joule"):
        if mode == "heat" or project.get("feedback") is None:
            if bias is not None:
                heat.add_joule_heating(current=bias)
            thermal = heat.solve(**compute, reuse=reusable)
        if peak_goal and mode == "heat":
            peak = np.flatnonzero(thermal.values == thermal.values.max())
            try:
                result["_goalWeights"] = heat.goal_weights(nodes=peak)
            except RuntimeError:
                # A failed dual solve must never be treated as a converged goal.
                result["goalFallback"] = "Adjoint failed to converge. Using flux jumps."
        generated = float(heat.source @ mesh.measures) + (
            bias.dissipated_power if bias is not None and project.get("feedback") is not None else 0
        )
        if films:
            result["heatImbalance"] = films.balance(mesh, thermal, metrics)
        elif generated:
            result["heatImbalance"] = 100 * abs(generated + thermal.reactions.sum()) / abs(generated)
        result["compute"] = f"{thermal.backend.upper()} · {thermal.precision}" + (
            " · Two-level Schwarz" if backend == "schwarz" else ""
        )
        if ac is not None:
            result["compute"] = "AC direct / Heat " + result["compute"]
        mismatch = heat.boundary_error(values=thermal.values)
        if mismatch is not None:
            result.setdefault("boundaryError", {})["K"] = mismatch
        reaction_scale = float(np.abs(thermal.reactions).sum())
        if reaction_scale > 0:
            result.setdefault("scaledResidual", {})["Thermal"] = float(thermal.residual / reaction_scale)
        result["thermalResidual"] = thermal.residual
        display(
            name="Heat flux",
            unit="W/m²",
            values=np.linalg.norm(thermal.flux, axis=1),
            vectors=thermal.flux,
        )
        display(name="Temperature", unit="K", values=thermal.values, nodal=True)
        if deposition is not None:
            display(name="Imported heating", unit="W/m³", values=absorbed)
        fields.insert(0, fields.pop())
        metrics.append(["Peak temperature (K)", float(thermal.values.max())])
        metrics.append(["Peak above sink (K)", float(thermal.values.max() - project["temperature"])])
        structural = project.get("structural")
        if structural is not None:
            import OptiFEM as fem

            if progress:
                progress(stage="Thermal expansion and stress")
            method = "ldlt" if films else "cg" if len(points) > 5000 else "direct"
            result.setdefault("structuralSolver", "Block Jacobi CG" if method == "cg" else "Direct")
            if not isinstance(structural, dict) or structural.get("clamp") not in {
                a + b for a in "xyz" for b in ("_min", "_max")
            }:
                raise ValueError("Choose a clamp plane.")
            solid = fem.ElasticSolid(
                space=mesh,
                young=_number(value=structural.get("young"), low=1e-6, high=1e5) * 1e9,
                poisson=_number(value=structural.get("poisson"), low=-0.99, high=0.499),
                clamp=structural["clamp"],
                method=method, workers=workers,
            )
            loads = {}
            if "pressure" in structural:
                face = structural.get("loadedFace")
                if face not in [a + b for a in "xyz" for b in ("_min", "_max")] or face == structural["clamp"]:
                    raise ValueError("Choose a pressure face different from the clamp.")
                pressure = _number(value=structural["pressure"], low=-1e6, high=1e6) * 1e6
                normal = np.eye(3)["xyz".index(face[0])] * (1 if face.endswith("max") else -1)
                loads[face] = -pressure * normal
            expansion = _number(value=structural.get("expansion"), low=-1e4, high=1e4)
            if "regionExpansion" in structural:
                region = _number(value=structural["regionExpansion"], low=-1e4, high=1e4)
                expansion = np.where(labels > 0, region, expansion)
            deformation = solid.solve(
                tractions=loads,
                temperature_change=thermal.values[mesh.cells].mean(axis=1) - project["temperature"],
                expansion=expansion * 1e-6,
            )
            motion = deformation.displacement * 1e9
            magnitude = np.linalg.norm(motion, axis=1)
            display(
                name="Displacement", unit="nm", values=magnitude, nodal=True, vectors=motion[mesh.cells].mean(axis=1)
            )
            result["displacementNm"] = output_samples(motion[keep])
            if loads:
                metrics.append(["Clamp reaction (N)", float(np.linalg.norm(deformation.reactions.sum(axis=0)))])
            display(name="Von Mises stress", unit="MPa", values=deformation.von_mises * 1e-6)
            metrics.extend(
                [
                    ["Peak displacement (nm)", float(magnitude.max())],
                    ["Peak von Mises (MPa)", float(deformation.von_mises.max() * 1e-6)],
                ]
            )
    result["studySeconds"] = perf_counter() - solve_start
    return result
