"""Studio project geometry, boundary data and shared-mesh field calculations."""

from collections.abc import Callable
from dataclasses import dataclass, replace
from time import perf_counter
import numpy as np
from ._inputs import _number
from ._feedback import solve_feedback
from .physical_checks import HeatChecks, capacity_rate, electrical_checks
from .storage import destination, samples as output_samples
import OptiFEM
from OptiFEM.materials import AnisotropicMaterial
from OptiFEM.waveguide import Waveguide
from OptiFEM.multiphysics import (
    CurrentSolver,
    ElectricalProperties,
    ElectrostaticSolver,
    MultiphysicsMaterial,
    ThermalProperties,
    ThermalSolver,
)
from .limits import (
    MAX_LENGTH_UM,
    HISTORY_SAMPLES,
    OPTICAL_RESOLUTION_MAX,
    POOR_QUALITY,
    MODE_MAX,
    SCALAR_RESOLUTION_MAX,
)


@dataclass(frozen=True, slots=True, kw_only=True)
class _PlanarStudy:
    """Prepared mesh and mutable result buffers shared by the physics stages."""

    project: dict
    section: OptiFEM.WaveguideMesh
    size: np.ndarray
    sources: list
    boundaries: dict
    progress: Callable | None
    result: dict


def _medium(*, data):
    """Convert one object's display units to a material in SI units."""
    tensor = np.zeros((6, 3))
    tensor[0, 0] = _number(value=data["r"]) * 1e-12
    index = _number(value=data["n"], low=1e-4, high=100)
    loss = _number(value=data.get("loss", 0), low=0, high=100)
    optical = complex(index, loss) if loss else index
    if "tensor" in data:
        if loss:
            raise ValueError("Choose either scalar loss or a real permittivity tensor.")
        values = np.asarray(data["tensor"], dtype=float)
        if (
            values.shape != (3, 3)
            or not np.isfinite(values).all()
            or not np.array_equal(values, values.T)
            or np.linalg.eigvalsh(values).min() <= 0
        ):
            raise ValueError("Use a symmetric positive definite 3 × 3 relative permittivity tensor.")
        optical = AnisotropicMaterial(permittivity=values)
    return MultiphysicsMaterial(
        optical=optical,
        thermal=ThermalProperties(
            conductivity=_number(value=data["k"], low=1e-12), thermo_optic_coefficient=_number(value=data["dn"])
        ),
        electrical=ElectricalProperties(
            relative_permittivity=_number(value=data["eps"], low=1e-12),
            conductivity=_number(value=data["sigma"], low=1e-18),
            pockels=tensor if tensor.any() else None,
        ),
    )


def _boundaries(*, solver, conditions):
    """Apply the left, right, bottom and top conditions in SI units."""
    if len(conditions) != 4:
        raise ValueError("Provide four boundary conditions.")
    for face, condition in zip(("x_min", "x_max", "y_min", "y_max"), conditions):
        kind = condition["type"]
        value = _number(value=condition["value"])
        if kind == "fixed":
            solver.set_dirichlet(boundary=face, value=value)
        elif kind == "flux":
            solver.set_neumann(boundary=face, flux=value)
        elif kind == "film" and isinstance(solver, ThermalSolver):
            solver.set_robin(boundary=face, coefficient=value, ambient=_number(value=condition["ambient"], low=0))
        elif kind != "free":
            raise ValueError("Unknown boundary condition.")


def calculate(
    *, project, solve, progress=None, branch=None, wavelength_sweep=False, cache=None, peak_goal=False, _nodal=None
):
    """Mesh or solve a local Studio project.

    Parameters
    ----------
    project : dict
        Version 2 section. Coordinates in µm, wavelength in nm, Pockels
        coefficient in pm/V and other material and boundary data in SI.
        Version 3 volumes use µm for both coordinates and wavelength.
    solve : bool
        Run the enabled physics in electrical, thermal, optical order.

    progress : callable, optional
        Receive stage names before each enabled physics solve.
    cache : dict, optional
        Worker-local thermal solver and linear voltage response.
    peak_goal : bool
        Request thermal dual weights during an adaptive volume study.
    branch : OptiFEM.ModeTracker, optional
        Job-local optical continuation state.
    wavelength_sweep : bool
        Allow intermediate wavelengths for a fixed section.

    Returns
    -------
    dict
        For sections, coordinates in µm, zero-based triangles, region indices, scalar
        samples in triangle order, mode diagnostics and field units.
        Quality is 4√3 times area divided by the sum of squared side lengths.
        Each optical mode has a (cells, 12) array of xyz triples for real
        and imaginary E (V/m), then real and imaginary H (A/m).
        Volumes return tetrahedra, nodal fields and study metrics.
    """
    if isinstance(project, dict) and "fieldSystem" in project:
        from .field_system import compile_physics, execute_fields

        plan = compile_physics(project)
        native = {key: value for key, value in project.items() if key != "fieldSystem"}
        loop = plan.get("feedback") if solve else None
        if loop:
            target = loop["target"]
            value = loop["baseline"]
        for iteration in range(1, 41):
            if loop:
                if progress:
                    progress(stage=f"Feedback · {iteration}/40")
                if plan["native"] == "analysis":
                    request = project["analysis"]
                    native["analysis"] = dict(request, options={**request.get("options", {}), target: value})
                elif plan["native"] == "equations":
                    native["equations"] = [
                        dict(row, source=value) if row["name"] == target else row for row in project["equations"]
                    ]
                else:
                    native["bg"] = dict(project["bg"], q=value)
            nodal = {}
            result = calculate(
                project=native,
                _nodal=nodal,
                solve=solve,
                progress=progress,
                branch=branch,
                wavelength_sweep=wavelength_sweep,
                cache=None if loop else cache,
                peak_goal=peak_goal,
            )
            if solve:
                execute_fields(plan=plan, project=project, result=result, progress=progress, nodal=nodal)
            if not loop:
                return result
            requested = loop["baseline"] + loop["gain"] * (loop["mean"] - loop["reference"])
            error = abs(requested - value)
            loop.update(iterations=iteration, effective=value, error=error)
            if error <= 1e-12 + 1e-7 * max(abs(value), abs(requested)):
                return result
            value = _number(value=(value + requested) / 2)
        raise ValueError("Feedback did not converge in 40 solves. Reduce the gain or check the reference.")
    if isinstance(project, dict) and project.get("format") == 3:
        from .volume import calculate_volume

        return dict(
            calculate_volume(project=project, solve=solve, progress=progress, cache=cache, peak_goal=peak_goal),
            engine=OptiFEM.__version__,
        )
    start = perf_counter()
    if project["format"] != 2 or not isinstance(project["items"], list) or len(project["items"]) > 24:
        raise ValueError("Choose an OptiFEM project with at most 24 shapes.")
    study = project["study"]
    resolution = study["res"]
    optical = "equations" not in project and project["physics"]["optical"]
    maximum = OPTICAL_RESOLUTION_MAX if optical else SCALAR_RESOLUTION_MAX
    if type(resolution) is not int or not 4 <= resolution <= maximum:
        raise ValueError(f"Choose a mesh resolution from 4 to {maximum}.")
    size = np.array([_number(value=project[key], low=0.001, high=MAX_LENGTH_UM) for key in ("w", "h")])
    guide = Waveguide(size=size * 1e-6, background=_medium(data=project["bg"]), resolution=resolution)
    operations = []
    sources = [project["bg"]]
    for index, item in enumerate(project["items"], 1):
        center = np.array([_number(value=item[key]) for key in ("x", "y")])
        extent = np.array([_number(value=item[key], low=1e-6) for key in ("w", "h")])
        if np.any(abs(center) + extent / 2 > size / 2 + np.maximum(1e-10, size * 1e-14)):
            raise ValueError(f"Shape {index} extends outside the domain. Resize the domain or move the shape.")
        options = dict(name=f"region{index}", material=_medium(data=item["mat"]))
        position = center * 1e-6
        width, height = extent * 1e-6
        kind = item["kind"]
        if kind == "rectangle":
            guide.add_rectangle(**options, width=width, height=height, position=position)
        elif kind in ("circle", "ellipse"):
            if kind == "circle" and width != height:
                raise ValueError("A circle needs equal diameters.")
            guide.add_ellipse(**options, radii=(width / 2, height / 2), position=position)
        elif kind == "polygon":
            if not 3 <= len(item["points"]) <= 16:
                raise ValueError("Use 3 to 16 polygon vertices.")
            vertices = np.asarray(item["points"], dtype=float)
            if vertices.shape != (len(vertices), 2) or not np.all(np.abs(vertices) <= 0.50000001):
                raise ValueError("Invalid polygon coordinates.")
            guide.add_polygon(**options, vertices=(center + vertices * extent) * 1e-6)
        else:
            raise ValueError("Unknown drawing tool.")
        operations.append(item["op"])
        sources.append(item["mat"])
    if progress is not None:
        progress(stage="Generating mesh")
    features = project.get("featureResolution", 1)
    if type(features) is not int or not 1 <= features <= 3:
        raise ValueError("Choose one to three subdivisions per feature.")
    if project.get("adaptiveMesh"):
        features = max(features, 2)
    from ._resources import OpticalBudget, PortBudget, available_memory, working_memory, scalar_capacity, scalar_memory

    time = project.get("transient")
    if time is not None and (
        not isinstance(time, dict)
        or "equations" in project
        or project["physics"] != dict(heat=True, optical=False, electric="off")
    ):
        raise ValueError("Time-dependent studies require heat transfer alone.")
    available, fallback = available_memory()
    budget = None
    plan = project.get("workbench", {})
    if not isinstance(plan, dict):
        raise ValueError("Invalid workbench study.")
    port_budget = None
    memory = working_memory(available, project.get("ramPercent", 40))
    components = max(1, len(project.get("equations") or []))
    triangle_limit = min((2**31 - 1) // 9, 2 * scalar_capacity(memory, components))
    if project.get("flow"):
        flow = project["flow"]
        if type(flow.get("wake", False)) is not bool:
            raise ValueError("Choose a valid flow model.")
        if flow.get("wake") and (
            flow.get("turbulent") or flow.get("depth") or flow.get("steps") or flow.get("transport") != "none"
        ):
            raise ValueError("Wake flow requires a planar channel without scalar transport or startup steps.")
        if flow.get("turbulent"):
            if project["items"] or flow.get("depth"):
                raise ValueError(
                    "Turbulent mean flow requires a straight, empty planar channel. Delete obstacles in Geometry or choose Wake or Laminar in Physics. Hidden shapes still count."
                )
            if flow.get("steps") or flow.get("transport") != "none":
                raise ValueError("Turbulent mean flow requires steady flow and no scalar transport.")
        flow_steps = _number(value=flow.get("steps", 0), low=0, high=40)
        triangle_limit = min(triangle_limit, 6000 if flow_steps else 16000, int(100000 / (flow_steps + 1)))
        if flow.get("wake"):
            triangle_limit = min(triangle_limit, 12000)
        if flow.get("depth"):
            layers = _number(value=flow.get("layers", 4), low=2, high=8)
            # Focusing nozzles can occupy most of the drawing. Only the fluid
            # triangles are extruded and solve_channel checks their count first.
            if not flow.get("focusing"):
                triangle_limit = min(triangle_limit, int(min(24000, 120000 / max(1, flow_steps)) / (3 * layers)))
    elif time is not None:
        steps = time["steps"]
        if type(steps) is not int or not 1 <= steps <= 200:
            raise ValueError("Choose 1 to 200 time steps.")
        if destination.get() is None:
            triangle_limit = min(triangle_limit, int(HISTORY_SAMPLES / (steps + 1)))
    elif optical:
        order, count = study["order"], study["count"]
        orders = OptiFEM.MaxwellSolver.supported_orders
        if type(order) is not int or order not in orders or type(count) is not int or not 1 <= count <= MODE_MAX:
            raise ValueError(f"Choose optical order 1–{max(orders)} and 1–{MODE_MAX} modes.")
        if plan.get("kind") == "ports":
            port_budget = PortBudget(limit=memory, aspect=size[1] / size[0])
        budget = port_budget or OpticalBudget(
            available=available,
            fallback=fallback,
            order=order,
            count=count,
            percent=_number(value=project.get("ramPercent", 40), low=5, high=80),
        )
        triangle_limit = budget.triangles
        if not triangle_limit:
            raise ValueError(
                "Insufficient optical memory. Free RAM or increase Mesh → Resource limits → Available RAM share."
            )
    if not triangle_limit:
        raise ValueError("Insufficient memory budget for a mesh.")
    refinement = {
        f"region{i}": item["refinement"] for i, item in enumerate(project["items"], 1) if "refinement" in item
    }
    sizing = {"feature_resolution": features} if features > 1 else {}
    if refinement:
        if any(type(factor) is not int or not 1 <= factor <= 4 for factor in refinement.values()):
            raise ValueError("Choose local refinement from 1 to 4.")
        sizing["region_refinement"] = refinement
    if "adaptiveStrips" in project:
        strips = project["adaptiveStrips"]
        if (
            not isinstance(strips, list)
            or len(strips) != 2
            or any(not isinstance(axis, list) or len(axis) > 256 for axis in strips)
        ):
            raise ValueError("Provide up to 256 adaptive strips per axis.")
        for axis in strips:
            for coordinate in axis:
                _number(value=coordinate, low=-0.5, high=0.5)
        sizing["refinement_seeds"] = tuple(
            np.asarray(axis, dtype=float) * length * 1e-6 for axis, length in zip(strips, size)
        )
    grading = project.get("layerGrading")
    if "layerGrading" in project:
        if not isinstance(grading, dict) or set(grading) != {"growth", "layers"}:
            raise ValueError("Provide a growth ratio and number of grading steps.")
        if type(grading["layers"]) is not int or not 1 <= grading["layers"] <= 8:
            raise ValueError("Choose one to eight grading steps.")
        _number(value=grading["growth"], low=1, high=2)
        if (
            not optical
            or "flow" in project
            or any(item["kind"] != "rectangle" or item["op"] != "layer" for item in project["items"])
        ):
            raise ValueError(
                "Grading requires optical modes and rectangular layers. Turn off Grade horizontal layers in Mesh."
            )
        if (
            features > 1
            or any(v > 1 for v in refinement.values())
            or "adaptiveStrips" in project
            or project.get("qualityPasses")
        ):
            raise ValueError("Use a fixed density, standard spacing and no local refinement for graded layers.")
        from OptiFEM.layer_mesh import layer_mesh
    # Repair cut triangles before spending the user's refinement budget.
    if project["items"]:
        sizing["quality_passes"] = 2
    if project.get("adaptiveMesh"):
        sizing["unstructured"] = True
        if optical:
            sizing["mesh_wavelength"] = _number(value=study["wavelength"], low=1, high=1e8) * 1e-9
    sizing["max_triangles"] = triangle_limit
    while True:
        try:
            if grading:
                # Match Studio's longest-side resolution, including graded rows.
                shape = tuple(max(4, round(length * resolution / max(size))) for length in size)
                section = layer_mesh(guide=guide, shape=shape, max_triangles=triangle_limit, **grading)
            else:
                section = guide.mesh(resolution=resolution, region_operations=operations, fit_interfaces=True, **sizing)
            if port_budget and port_budget.fitted(section.space) > memory:
                if not solve and project.get("fitDensity") is True and resolution > 4:
                    resolution = max(4, int(resolution * 0.88))
                    continue
                raise ValueError(
                    f"Port mesh needs about {port_budget.fitted(section.space):,} MiB of {memory:,} MiB. "
                    "Reduce resolution or increase Available RAM share."
                )
            break
        except ValueError as error:
            if solve or project.get("fitDensity") is not True or resolution <= 4 or "triangles" not in str(error):
                if budget and "triangles" in str(error):
                    raise ValueError(
                        f"Optical mesh exceeds {triangle_limit:,} triangles at {budget.limit:,} MiB. "
                        "Reduce resolution or modes, or adjust Mesh → Resource limits → Available RAM share."
                    ) from error
                raise
            resolution = max(4, int(resolution * 0.88))
    space = section.space
    if project.get("flow", {}).get("turbulent"):
        # Sample near both walls without adding nodes or changing connectivity.
        points = space.points.copy()
        points[:, 1] = 0.5 * size[1] * 1e-6 * np.sin(np.pi * points[:, 1] / (size[1] * 1e-6))
        space = OptiFEM.FunctionSpace(points=points, cells=space.cells)
    passes = project.get("qualityPasses", 0)
    if type(passes) is not int or not 0 <= passes <= 8:
        raise ValueError("Choose zero to eight mesh quality passes.")
    labels = section.labels
    if "analysis" in project:
        from .physics import settings

        kind, options = settings(project)
        if kind in ("acoustic", "resonance") and options["rigid"]:
            # The fitted interface becomes a natural (zero normal velocity) wall.
            # Compact the air mesh so obstacle interiors leave no orphan unknowns.
            air = labels == 0
            if not air.any():
                raise ValueError("Rigid inserts must leave air in the acoustic cavity.")
            nodes, inverse = np.unique(space.cells[air].ravel(), return_inverse=True)
            points = space.points[nodes]
            if kind == "acoustic" and not np.isclose(points[:, 0].min(), -size[0] * 0.5e-6, rtol=1e-10, atol=1e-15):
                raise ValueError("Leave part of the left wall open for the acoustic drive.")
            space = OptiFEM.FunctionSpace(points=points, cells=inverse.reshape(-1, 3))
            labels = labels[air]
    for level in range(passes + 1):
        triangles = space.points[space.cells]
        sides = np.roll(triangles, -1, axis=1) - triangles
        twice_area = np.abs(sides[:, 0, 0] * sides[:, 1, 1] - sides[:, 0, 1] * sides[:, 1, 0])
        quality = 2 * np.sqrt(3) * twice_area / np.sum(sides**2, axis=(1, 2))
        if level == passes or quality.min() >= POOR_QUALITY:
            break
        # The engine also splits neighbours sharing a bisected edge.
        candidate = space.refine(marked=quality < POOR_QUALITY)
        if len(candidate.cells) > triangle_limit:
            raise ValueError(
                f"Local refinement exceeds the limit of {triangle_limit:,} triangles. Reduce the base resolution."
            )
        next_labels = labels[candidate.parent_cells]
        if "quality_passes" in sizing:
            # Bisecting a sliver can make narrower children. Repair them
            # with inherited region constraints before accepting the split.
            candidate = candidate.optimized(passes=2)
            scores = candidate.cell_quality
            if scores.min() < quality.min() - 1e-10 or np.count_nonzero(scores < POOR_QUALITY) > np.count_nonzero(
                quality < POOR_QUALITY
            ):
                break
        space, labels = candidate, next_labels
    if passes:
        section = replace(section, space=space, labels=labels)
    fields = []
    metrics = []
    observables = []
    result = dict(
        resolution=resolution,
        triangleLimit=triangle_limit,
        engine=OptiFEM.__version__,
        points=output_samples(space.points * 1e6),
        cells=output_samples(space.cells),
        labels=output_samples(labels),
        fields=fields,
        metrics=metrics,
        observables=observables,
    )
    if grading:
        heights = np.diff(np.unique(space.points[:, 1])) * 1e9
        result["layerMesh"] = dict(shape=shape, minNm=float(heights.min()), maxNm=float(heights.max()))
    if port_budget:
        peak = port_budget.fitted(space)
        if peak > memory:
            raise ValueError(
                f"Refined port mesh needs {peak:,} MiB. Reduce resolution or increase Available RAM share."
            )
        result["opticalBudget"] = dict(
            availableMiB=available,
            limitMiB=memory,
            fallback=fallback,
            estimatedMiB=peak,
            method="CPU · sparse LU" if len(space.points) > port_budget.dense_limit else "CPU · dense LU",
        )
    elif budget:
        result["opticalBudget"] = budget.estimate(cells=len(space.cells))
        result["opticalOrders"] = list(orders)
    elif not project.get("flow"):
        peak = scalar_memory(len(space.points), components)
        if time is not None and destination.get() is None:
            peak += (len(space.cells) * (steps + 1) * 32 + 1048575) // 1048576
        result["scalarBudget"] = dict(
            estimatedMiB=peak,
            limitMiB=memory,
            availableMiB=available,
            fallback=fallback,
            unknowns=len(space.points) * components,
        )
        if solve and peak > memory:
            raise ValueError(
                f"Scalar RAM estimate of {peak:,} MiB exceeds budget of {memory:,} MiB. Reduce the mesh or increase Available RAM share."
            )
    result["quality"] = output_samples(quality)
    result["seconds"] = perf_counter() - start
    if "composition" in project:
        from .composition import compose_section

        compose_section(
            project=project,
            section=section,
            sources=sources,
            result=result,
            budget=budget,
            progress=progress,
            solve=solve,
        )
        result["seconds"] = perf_counter() - start
        return result
    if not solve:
        return result
    if "analysis" in project:
        from .physics import section_analysis

        section_analysis(project, space, labels, result, progress)
        result["seconds"] = perf_counter() - start
        return result
    if plan.get("kind") == "ports":
        if not port_budget:
            raise ValueError("Port design requires optical physics alone.")
        from .port_design import design_ports

        design_ports(project=project, result=result, space=space, budget=port_budget, progress=progress)
        result["seconds"] = perf_counter() - start
        return result
    if "flow" in project:
        from .channel import solve_channel

        if (
            "transient" in project
            or "equations" in project
            or project["physics"] != dict(optical=False, electric="off", heat=False)
        ):
            raise ValueError("Choose channel flow separately from other fields.")
        solve_channel(space=space, labels=section.labels, config=project["flow"], result=result, progress=progress)
        result["seconds"] = perf_counter() - start
        return result
    if "equations" in project:
        from .equations import solve_equations

        # Waveguide labels retain Boolean operand slots, while overrides
        # are numbered by material layers in both editors.
        layer_numbers = np.cumsum([0, *(op == "layer" for op in operations)])
        history = []
        solved, means, residual = solve_equations(
            space=space,
            labels=layer_numbers[section.labels],
            equations=project["equations"],
            progress=progress,
            memory=memory,
            history=history,
        )
        if history:
            timing = project["equations"][0]["evolution"]
            store = destination.get()
            if store is None and len(space.cells) * len(solved) * len(history) > HISTORY_SAMPLES:
                raise ValueError("Reduce field count, time steps or mesh resolution to store this history.")
            ranges, series = [], []
            for i, (_, unit, _) in enumerate(solved):
                frames = []
                low, high = np.inf, -np.inf
                for j, state in enumerate(history):
                    frame = state[i, space.cells].mean(axis=1)
                    low, high = min(low, frame.min()), max(high, frame.max())
                    if store is None:
                        frames.append(frame.tolist())
                    else:
                        store.append(f"history-{i}", j * timing["duration"] / timing["steps"], frame, unit=unit)
                ranges.append([float(low), float(high)])
                if store is None:
                    series.append(frames)
            result["timeline"] = dict(duration=timing["duration"] * 1e9, samples=series, ranges=ranges)
        for name, unit, values in solved:
            # Keep P1 coefficients local to the solve. Cell averages are display data.
            if _nodal is not None:
                _nodal[name] = values
            fields.append(dict(name=name, unit=unit, values=output_samples(values[space.cells].mean(axis=1))))
        observables.extend(means)
        metrics.extend([[key, f"{value:.8g}"] for key, value in means])
        metrics.append(["Relative residual", f"{residual:.3g}"])
        result["diagnostics"] = dict(unknowns=len(space.points) * len(solved), residuals=[residual])
        result["seconds"] = perf_counter() - start
        return result
    physics = project["physics"]
    boundaries = project["bc"]
    coupling = project.get("coupling", {})
    if (
        not isinstance(coupling, dict)
        or set(coupling) - {"joule", "thermal", "pockels"}
        or any(type(value) is not bool for value in coupling.values())
    ):
        raise ValueError("Invalid physics connections.")
    joule = physics["electric"] == "current" and coupling.get("joule", True)
    context = _PlanarStudy(
        project=project,
        section=section,
        size=size,
        sources=sources,
        boundaries=boundaries,
        progress=progress,
        result=result,
    )
    solution = _solve_electrothermal(context=context, joule=joule, physics=physics, start=start, time=time)
    if solution is None:
        return result
    bias, temperature, current = solution
    if physics["optical"] is True:
        _solve_modes(
            context=context,
            budget=budget,
            bias=bias,
            branch=branch,
            wavelength_sweep=wavelength_sweep,
            coupling=coupling,
            operations=operations,
            study=study,
            temperature=temperature,
        )
    if bias is not None and not physics["optical"] and not project.get("transient"):
        # Archived section formulas address this flux by its trailing index.
        # Keep that slot as an alias of the original field.
        flux_name = "Current density" if current else "Electric displacement"
        fields.append(next(field for field in fields if field["name"] == flux_name))
    if not fields:
        raise ValueError("Select at least one physics model.")
    result["seconds"] = perf_counter() - start
    return result


def _solve_electrothermal(*, context: _PlanarStudy, joule, physics, start, time):
    """Apply electrical and thermal boundary data and evaluate coupled fields."""
    project = context.project
    section = context.section
    size = context.size
    sources = context.sources
    boundaries = context.boundaries
    progress = context.progress
    result = context.result
    fields = result["fields"]
    metrics = result["metrics"]
    observables = result["observables"]
    space = section.space
    bias = temperature = None
    if physics["electric"] != "off":
        current = physics["electric"] == "current"
        if not current and physics["electric"] != "static":
            raise ValueError("Choose DC current or electrostatics.")
        if progress is not None:
            progress(stage="Electrical field")
        electrical = CurrentSolver(mesh=section) if current else ElectrostaticSolver(mesh=section)
        _boundaries(solver=electrical, conditions=boundaries["electric"])
    if physics["heat"] is True:
        if progress is not None:
            progress(stage="Heat transfer")
        thermal = ThermalSolver(mesh=section)
        _boundaries(solver=thermal, conditions=boundaries["heat"])
        thermal.add_heat_source(power_density=np.array([_number(value=data["q"]) for data in sources])[section.labels])
        if time is not None:
            duration = _number(value=time["duration"], low=1e-6, high=1e12)
            steps = time["steps"]
            if destination.get() is None and len(space.cells) * (steps + 1) > HISTORY_SAMPLES:
                raise ValueError("Reduce the number of time steps or mesh resolution to store this history.")
            capacity = np.array([_number(value=data.get("capacity", 2e6), low=1) for data in sources])[section.labels]
            problem = thermal.transient_problem(heat_capacity=capacity)
            if "lumped" in time:
                problem.mass = capacity_rate(problem.mass, 1, time["lumped"])
            initial = np.full(len(space.points), _number(value=time["initial"], low=0), dtype=float)
            if time["profile"] == "pulses":
                x, y = space.points.T / size[:, None] * 1e6
                initial += 100 * np.exp(-((6 * x + 1.4) ** 2 + (3 * y) ** 2) / 0.32**2)
                initial += 60 * np.exp(-((6 * x - 1.4) ** 2 + (3 * y) ** 2) / 0.7**2)
            elif time["profile"] != "uniform":
                raise ValueError("Choose a uniform temperature or two heat pulses.")
            initial[problem.dofs] = problem.values
            times = np.linspace(0, duration * 1e-9, steps + 1)
            if progress is not None:
                progress(stage="Integrating heat transfer")
            # Backward Euler damps abrupt boundary changes for uniform starts.
            theta = 0.5 if time["profile"] == "pulses" and all(c["type"] == "free" for c in boundaries["heat"]) else 1
            passive = all(
                c["type"] in ("free", "fixed") or (c["type"] == "flux" and not c["value"]) for c in boundaries["heat"]
            )
            if passive:
                checks = HeatChecks(initial=initial, source=thermal.source, electric=False)
                mass_rate = problem.mass * (1 / times[1])
                result["physicalChecks"] = checks.report

            store = destination.get()
            basis = OptiFEM.AffineElements(space=space)
            series = [[], []]
            ranges = [[float("inf"), float("-inf")] for _ in series]
            descriptors = (("Temperature", "K"), ("Heat flux", "W/m²"))
            states = problem.integrate(initial=initial, times=times, theta=theta)
            values = initial
            for step, instant in enumerate(times):
                if step:
                    state = next(states)
                    if passive:
                        checks.update(
                            step=step,
                            state=state,
                            previous=values,
                            mass_rate=mass_rate,
                            power=problem.load,
                            fixed=problem.dofs,
                            points=space.points,
                        )
                    values = state.values
                current = (
                    values[space.cells].mean(axis=1),
                    thermal.coefficient * np.linalg.norm(basis.gradient(values=values), axis=1),
                )
                for i, frame in enumerate(current):
                    ranges[i][0] = min(ranges[i][0], float(frame.min()))
                    ranges[i][1] = max(ranges[i][1], float(frame.max()))
                    if store is None:
                        series[i].append(frame.tolist())
                    else:
                        store.append(f"history-{i}", instant, frame, unit=descriptors[i][1])
            for (name, unit), frame in zip(descriptors, current, strict=True):
                fields.append(dict(name=name, unit=unit, values=output_samples(frame)))
            result["timeline"] = dict(duration=duration, samples=series if store is None else [], ranges=ranges)
            peak = float(values.max())
            observables.append(("Final peak temperature (K)", peak))
            metrics.extend(
                [
                    ["Final peak temperature", f"{peak:.6g} K"],
                    ["Integrator", "Crank–Nicolson" if theta == 0.5 else "Backward Euler"],
                ]
            )
            result["seconds"] = perf_counter() - start
            return None
    if joule and physics["heat"] and project.get("feedback") is not None:
        if progress:
            progress(stage="Iterating resistivity and Joule heat")
        bias, temperature, defects = solve_feedback(
            electrical=electrical,
            thermal=thermal,
            materials=sources,
            labels=section.labels,
            default_slope=project["feedback"],
        )
        result["temperatureDefects"] = defects
        metrics.extend([["Feedback iterations", str(len(defects))], ["Temperature defect", f"{defects[-1]:.3g} K"]])
    else:
        if physics["electric"] != "off":
            bias = electrical.solve()
        if physics["heat"]:
            if joule:
                thermal.add_joule_heating(current=bias)
            temperature = thermal.solve()
    if bias is not None:
        mismatch = electrical.boundary_error(values=bias.values)
        if mismatch is not None:
            result.setdefault("boundaryError", {})["V"] = mismatch
        reaction_scale = float(np.abs(bias.reactions).sum())
        if reaction_scale > 0:
            result.setdefault("scaledResidual", {})["Electric"] = float(bias.residual / reaction_scale)
        # Dirichlet reactions balance only in the absence of applied flux.
        if not any(side["type"] == "flux" and side["value"] for side in boundaries["electric"]):
            voltages = {side["value"] for side in boundaries["electric"] if side["type"] == "fixed"}
            if len(voltages) >= 2:
                result["physicalChecks"] = electrical_checks(bias, voltages, current)
            scale = np.abs(bias.reactions).sum() / 2
            if scale > 0:
                result["chargeImbalance" if not current else "currentImbalance"] = float(
                    100 * abs(bias.reactions.sum()) / scale
                )
        metrics.append(
            ["DC free-node residual" if current else "Electrostatic free-node residual", f"{bias.residual:.3g}"]
        )
        fields.extend(
            [
                dict(name="Potential", unit="V", values=output_samples(bias.cell_values)),
                dict(
                    name="Electric field",
                    unit="V/m",
                    planar=output_samples(bias.electric_field),
                    values=output_samples(np.linalg.norm(bias.electric_field, axis=1)),
                ),
            ]
        )
        fields.append(
            dict(
                name="Current density" if current else "Electric displacement",
                unit="A/m²" if current else "C/m²",
                planar=output_samples(bias.flux),
                values=output_samples(np.linalg.norm(bias.flux, axis=1)),
            )
        )
        observables.append(("Peak electric field (V/m)", float(np.max(np.linalg.norm(bias.electric_field, axis=1)))))
        if current:
            observables.append(("Joule power (W/m)", float(bias.dissipated_power)))
            voltages = {side["value"] for side in boundaries["electric"] if side["type"] == "fixed"}
            if (
                len(voltages) == 2
                and bias.dissipated_power > 0
                and not any(side["type"] == "flux" and side["value"] for side in boundaries["electric"])
            ):
                resistance_depth = (max(voltages) - min(voltages)) ** 2 / bias.dissipated_power
                metrics.append(["Resistance × depth", f"{resistance_depth:.6g} Ω m"])
            fields.append(dict(name="Joule heating", unit="W/m³", values=output_samples(bias.joule_heating)))
            metrics.append(["Joule power", f"{bias.dissipated_power:.5g} W/m"])
        else:
            energy = 0.5 * float((bias.coefficient * bias.mean_square_gradient) @ space.measures)
            observables.append(("Stored energy (J/m)", energy))
            metrics.append(["Stored energy", f"{energy:.6g} J/m"])
    if temperature is not None:
        mismatch = thermal.boundary_error(values=temperature.values)
        if mismatch is not None:
            result.setdefault("boundaryError", {})["K"] = mismatch
        reaction_scale = float(np.abs(temperature.reactions).sum())
        if reaction_scale > 0:
            result.setdefault("scaledResidual", {})["Thermal"] = float(temperature.residual / reaction_scale)
        metrics.append(["Thermal free-node residual", f"{temperature.residual:.3g}"])
        fields.append(
            dict(
                name="Heat flux",
                unit="W/m²",
                values=output_samples(np.linalg.norm(temperature.flux, axis=1)),
                planar=output_samples(temperature.flux),
            )
        )
        if all(side["type"] in ("free", "fixed") for side in boundaries["heat"]):
            generated = float(thermal.source @ space.measures)
            if joule and project.get("feedback") is not None:
                generated += bias.dissipated_power
            if generated:
                result["heatImbalance"] = 100 * abs(generated + temperature.reactions.sum()) / abs(generated)
        fields.insert(0, dict(name="Temperature", unit="K", values=output_samples(temperature.cell_values)))
        observables.append(("Peak temperature (K)", float(temperature.values.max())))
        walls = project["bc"]["heat"]
        exterior = section.labels == 0
        if [wall["type"] for wall in walls] == ["fixed", "fixed", "free", "free"] and np.any(exterior):
            mesh = section.space
            x = mesh.points[mesh.cells[exterior, :3], 0].mean(1)
            position = (x - mesh.points[:, 0].min()) / np.ptp(mesh.points[:, 0])
            ideal = walls[0]["value"] + position * (walls[1]["value"] - walls[0]["value"])
            defect = temperature.cell_values[exterior] - ideal
            rms = float(np.sqrt(np.average(defect**2, weights=mesh.measures[exterior])))
            observables.append(("Background RMS distortion (K)", rms))
            metrics.append(["Background RMS distortion", f"{rms:.5g} K"])
        metrics.append(["Peak temperature", f"{temperature.values.max():.6g} K"])
        sinks = {side["value"] for side in boundaries["heat"] if side["type"] == "fixed"}
        if len(sinks) == 1:
            observables.append(("Peak above sink (K)", float(temperature.values.max() - next(iter(sinks)))))
            metrics.append(["Peak above sink", f"{temperature.values.max() - next(iter(sinks)):.6g} K"])
    return bias, temperature, current if bias is not None else None


def _solve_modes(
    *, context: _PlanarStudy, bias, branch, budget, coupling, operations, study, temperature, wavelength_sweep
):
    """Track optical modes and append field and coupling measurements."""
    project = context.project
    section = context.section
    size = context.size
    sources = context.sources
    boundaries = context.boundaries
    progress = context.progress
    result = context.result
    fields = result["fields"]
    metrics = result["metrics"]
    observables = result["observables"]
    order = study["order"]
    count = study["count"]
    target = _number(value=study["target"], low=0, high=100)
    if target == 0:
        target = max(sources[i]["n"] for i in np.unique(section.labels)) * 0.97
    # A DC field can heat a conductor with no electro-optic response.
    has_response = any(sources[i]["r"] != 0 for i in np.unique(section.labels))
    if progress is not None:
        progress(stage="Optical modes")

    def report_iteration(*, iteration, residual):
        """Send subspace residuals through the existing stage channel."""
        progress(stage=f"Optical modes · step {iteration} · residual {residual:.3e}")

    bend = project.get("bend")
    options = {}
    if bend is not None:
        if not isinstance(bend, dict):
            raise ValueError("Provide radius in mm and PML thickness in µm.")
        options = dict(
            bend_radius=_number(value=bend["radius"], low=0.001) * 1e-3,
            pml_thickness=_number(value=bend["absorber"], low=1e-4, high=min(size) * 0.49) * 1e-6,
        )
    # Keep linear vertices for picking and result serialization. The optical
    # solve can curve the same cell interfaces without reordering fields.
    items = project["items"]
    if (
        order >= 2
        and project.get("adaptiveMesh")
        and items
        and not project.get("qualityPasses")
        and temperature is None
        and bias is None
        and all(item["kind"] in ("circle", "ellipse") and item["op"] == "layer" for item in items)
        and tuple(section.space.region_names) == ("background", *(f"inclusion{i}" for i in range(len(items))))
    ):
        curved = OptiFEM.curve_inclusions(
            space=section.space,
            centers=np.array([[item["x"], item["y"]] for item in items]) * 1e-6,
            radii=np.array([[item["w"], item["h"]] for item in items]) * 5e-7,
        )
        section = replace(section, space=curved)
        metrics.append(["Optical interfaces", "Quadratic"])
    options.update(
        iteration_callback=report_iteration if progress is not None else None,
        wavelength=_number(value=study["wavelength"], low=1, high=1e8) * 1e-9,
        target_index=target,
        order=order,
        temperature=temperature if coupling.get("thermal", True) else None,
        electric_field=bias if has_response and coupling.get("pockels", True) else None,
        symmetry_x=boundaries["left"],
        symmetry_y=boundaries["bottom"],
    )
    if branch is None:
        modes = section.solve(count=count, **options)
    else:
        cells = len(section.space.cells)
        limit = min(MODE_MAX, max(4, count + 2))
        while limit > count and replace(budget, count=limit).triangles < cells:
            limit -= 1
        previous = branch.previous
        fixed = (
            wavelength_sweep
            and previous is not None
            and np.array_equal(previous.space.points, section.space.points)
            and np.array_equal(previous.space.cells, section.space.cells)
        )
        modes = branch.solve(
            section=section, count=count, candidate_limit=limit, max_depth=3 if fixed else 0, **options
        )
        result["opticalBudget"] = replace(budget, count=branch.peak_count).estimate(cells=cells)
        if branch.attempts > 1:
            metrics.append(["Mode recovery", f"{branch.attempts} solves · {branch.inserted} intermediate samples"])
        indices = modes.effective_indices
        result["tracking"] = dict(
            confidence=modes.tracking_confidence.tolist(),
            inserted=branch.inserted,
            recycled=modes.recycled_vectors,
            degenerate=[bool(np.count_nonzero(abs(indices - n) <= 1e-8) > 1) for n in indices],
        )
    result["diagnostics"] = dict(unknowns=modes.system_size, residuals=modes.residual_history)
    result["phasors"] = []
    for index, neff in enumerate(modes.effective_indices):
        label = f"Mode {index + 1}"
        attenuation = float(modes.loss_db_per_m[index])
        if bend is not None:
            observables.append((label + " attenuation (dB/m)", attenuation))
            metrics.append([label + " attenuation", f"{attenuation:.6g} dB/m"])
        electric = modes.electric[:, :, index]
        magnetic = modes.magnetic[:, :, index]
        result["phasors"].append(
            output_samples(np.column_stack((electric.real, electric.imag, magnetic.real, magnetic.imag)))
        )
        metrics.append([label + " · Im(nₑff)", f"{neff.imag:.5g}"])
        observables[2 * index : 2 * index] = [
            (label + " Re(neff)", float(neff.real)),
            (label + " area (µm²)", float(modes.effective_area[index] * 1e12)),
        ]
        metrics.extend(
            [
                [label + " · Re(nₑff)", f"{neff.real:.8f}"],
                [label + " · area", f"{modes.effective_area[index] * 1e12:.5g} µm²"],
                [label + " · loss", f"{attenuation:.4g} dB/m"],
                [label + " · residual", f"{modes.residuals[index]:.2e}"],
            ]
        )
        fields.append(
            dict(name=label + " · |E|²", unit="V²/m²", values=output_samples(np.sum(abs(electric) ** 2, axis=1)))
        )
        for axis, component in zip("xyz", electric.T):
            fields.append(dict(name=label + " · |E" + axis + "|", unit="V/m", values=output_samples(abs(component))))
    if count == 2 and len(modes.effective_indices) == 2:
        gap = modes.birefringence
        metrics.append(["Mode splitting · |Δn|", f"{gap:.7g}"])
        observables.append(("Mode splitting", gap))
        if gap > 1e-8:
            metrics.append(["Beat length", f"{modes.beat_length * 1e3:.6g} mm"])
    if count == 2 and operations == ["layer", "layer"] and len(modes.effective_indices) == 2:
        from OptiFEM.experiments import response

        split = abs(float(np.diff(modes.effective_indices.real)[0]))
        # Equal excitation of even and odd lossless supermodes.
        fraction = (
            float(response(study="coupler", x=50e-6, y=split, wavelength=study["wavelength"] * 1e-9)) if split else 0.0
        )
        observables.append(("Ideal transfer at 50 µm", fraction))
