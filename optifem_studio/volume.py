"""Boundary-fitted tetrahedral studies for the three-dimensional Studio editor."""

from hashlib import sha256
from inspect import signature
from math import prod
from time import perf_counter

import numpy as np
from OptiFEM import FunctionSpace, TetrahedralMesh
from OptiFEM.fullwave import plan_tem_solver

from ._inputs import _number
from ._resources import ScatteringBudget, VolumeBudget, available_memory, scalar_capacity, scalar_memory, working_memory
from ._volume_context import VolumeStudy, cell_property
from ._volume_maxwell import _solve_ports, _solve_scattering
from ._volume_transport import _solve_transport
from .limits import MAX_LENGTH_UM, REFINEMENT_MAX
from .mesh import fitted_mesh, scattering_size, triple
from .storage import destination
from .storage import samples as output_samples


def _object_load(mesh, flow, viscosity, metrics, inlet):
    """Report forces on the embedded body, using the inlet as the drag axis."""
    try:
        from OptiFEM.field_loads import surface_forces
    except ImportError as exc:
        raise ValueError("Update OptiFEM for curved airframe forces and deformation.") from exc

    force = surface_forces(mesh=mesh, flow=flow, viscosity=viscosity, facets=mesh.object_facets)
    resultant = force.sum(axis=0)
    if inlet in ("x_min", "x_max"):
        metrics.extend(
            [
                ["Drag (N)", float(resultant[0] if inlet == "x_min" else -resultant[0])],
                ["Lift (N)", float(resultant[2])],
            ]
        )
    else:
        metrics.extend([[f"Force {axis} (N)", float(value)] for axis, value in zip("XYZ", resultant)])
    return force


def calculate_volume(*, project, solve, progress=None, cache=None, peak_goal=False):
    """Build a bounded Studio volume and optionally solve it.

    Parameters
    ----------
    project : dict
        Version 3 model. Coordinates and wavelength in µm. Source densities
        in W/m³ and boundary data in V or K.
    solve : bool
        Return fields in addition to the labeled mesh.
    peak_goal : bool
        Compute dual weights for a peak-temperature refinement pass.
    cache : dict, optional
        Bounded worker-local factorization storage for steady heat.
    progress : callable, optional
        Receives solver stages as keyword arguments.

    Returns
    -------
    dict
        Physical mesh, cell labels, nodal display fields and study metrics.
        Geometry uses µm in the editor and meters in the native mesh.
    """
    started = perf_counter()
    mode = "heat" if "equations" in project else project["physics"]
    transient = project.get("transient")
    if project.get("ac") is not None and (
        not isinstance(project["ac"], dict)
        or mode != "joule"
        or transient is not None
        or project.get("feedback") is not None
    ):
        raise ValueError("AC heating requires steady Joule heating without resistivity feedback.")
    if transient is not None and (
        not isinstance(transient, dict) or mode not in ("heat", "joule") or "equations" in project
    ):
        raise ValueError("Time dependence requires heat transfer or Joule heating.")
    if project["format"] != 3 or mode not in (
        "heat",
        "static",
        "current",
        "joule",
        "wave",
        "scattering",
        "fluid",
        "solid",
    ):
        raise ValueError("Choose a supported 3D study.")
    if "rotor" in project:
        from .rotor import migrate_rotation

        project = migrate_rotation(project)
    analysis = None
    adapter = None
    if "analysis" in project:
        from .physics import manifest, settings

        analysis = settings(project)
        adapter = manifest["models"][analysis[0]]["adapter"]
    if "thermalLoad" in project:
        load = project["thermalLoad"]
        if adapter != "rotating" or not isinstance(load, dict):
            raise ValueError("Thermal drive loading requires rotating machinery.")
        _number(value=load.get("conductivity"), low=1e-6, high=1e6)
        _number(value=load.get("power"), low=0, high=1e15)
        _number(value=load.get("reference"), low=0, high=1e5)
        _number(value=load.get("expansion"), low=-1e4, high=1e4)
    films = None
    if "turbofan" in project:
        from .turbofan import TurbofanFilms

        if project.get("hardware") != "fanjet" or project.get("deposition"):
            raise ValueError("Turbofan films require the cutaway engine without imported heating.")
        films = TurbofanFilms.from_inputs(project["turbofan"])
    size = triple(values=project["size"], low=0.001, high=MAX_LENGTH_UM)
    scalable = (
        mode in ("heat", "current", "static", "joule")
        and not transient
        and not project.get("equations")
        and project.get("feedback") is None
    )
    solid_options = project.get("solid") if mode == "solid" else None
    nonlinear = (
        isinstance(solid_options, dict)
        and "analysis" not in project
        and not solid_options.get("freestanding")
        and "modalDensity" not in solid_options
        and not project.get("topology")
        and not project.get("complianceLoad")
    )
    iterative = nonlinear and solid_options.get("tangentSolver") == "gmres"
    degree = 1
    if nonlinear:
        degree = solid_options.get("order", 1)
        if (
            type(degree) is not int
            or degree not in (1, 2)
            or solid_options.get("tangentSolver", "direct") not in ("direct", "gmres")
        ):
            raise ValueError("Choose P1 or P2 and direct or GMRES for the solid tangent.")
        if any(type(solid_options.get(key, False)) is not bool for key in ("stability", "smooth")):
            raise ValueError("Choose valid solid stability and smoothing settings.")
    backend = project.get("compute", "direct")
    if backend == "schwarz" and not scalable and mode not in ("wave", "scattering"):
        raise ValueError("Choose CPU CG for transient, feedback or custom equation models.")
    cpu_plan = scalable and backend in ("cpu", "auto")
    solver = project.get("linearSolver", "auto")
    guided = mode == "wave" and project.get("guidedMode") is not None
    if guided:
        if (
            type(project["guidedMode"]) is not int
            or project["guidedMode"] < 1
            or project["pml"]
            or project.get("twoPort")
        ):
            raise ValueError("Choose a positive TE/TM mode number with matched ends.")
        solver = "direct"
    custom = "equations" in project
    components = max(1, len(project.get("equations") or []))
    network = mode == "wave" and project.get("twoPort", False)
    if type(network) is not bool or (network and project["pml"]):
        raise ValueError("Two-port analysis requires matched ends.")
    divisions = triple(values=project["grid"], low=2, high=2**31 - 1)
    if np.any(divisions != divisions.astype(int)):
        raise ValueError("Use whole numbers of mesh intervals.")
    grid = divisions.astype(int)
    layers = project["pml"] if mode == "wave" else 0
    if type(layers) is not int or layers not in (0, *range(4, 17)):
        raise ValueError("Use zero or 4–16 PML layers.")
    resources = None
    scattering = mode == "scattering"
    order = project.get("order", 1) if scattering else 1
    if scattering:
        layers = project.get("shell", 2)
        if type(layers) is not int or not 2 <= layers <= 6 or type(order) is not int or order not in (1, 2):
            raise ValueError("Choose 2–6 layers and element order 1 or 2.")
    extended = grid.copy()
    if scattering:
        extended += 2 * layers
    else:
        extended[2] += layers
    bricks = prod(map(int, extended))
    share = project.get("ramPercent", 40)
    # The native mesher uses signed 32-bit indices and treats zero as unbounded.
    index_limit = (2**31 - 1) // (900 if nonlinear else 16)
    caps = {"Mesh indexing": index_limit}
    if scattering:
        resources = ScatteringBudget.from_project(project=project, order=order)
        memory, available = resources.limit, resources.available
        capacity = resources.mesh_capacity
    else:
        available, _ = available_memory()
        memory = working_memory(available, share)
        large = cpu_plan or (scalable and backend in ("metal", "cuda"))
        direct_scale = None
        if mode == "wave":
            allowance = (131072 if guided or solver == "direct" else 32768) + 128 * network
            if solver == "direct":
                direct_scale = 16000
        elif adapter in ("rotating", "machine"):
            # One linear LDLᵀ solve, as for the cooled engine, without
            # finite-strain tangent matrices or Newton history.
            allowance = 10240
            direct_scale = 40000
        elif mode in ("solid", "fluid"):
            allowance = 32768 if degree == 1 else 196608
            if not iterative or solid_options.get("stability"):
                allowance *= 2
                direct_scale = 40000
            if mode == "fluid" and adapter == "wall_flow":
                caps["Wall flow"] = 12000
        else:
            allowance = 4096 if large else 8192
            if project.get("ac") is not None:
                allowance += 8192
                caps["AC conduction"] = 120000
            if project.get("structural") is not None:
                allowance = max(allowance, 10240) if films else allowance + 2048
                if not films:
                    caps["Thermal expansion"] = 120000
        plan = VolumeBudget(memory=memory, bytes_per_cell=allowance, direct_scale=direct_scale)
        capacity = plan.capacity
        # Direct scalar solves also depend on the actual number of fitted nodes.
        check_nodes = custom or (mode in ("heat", "current", "static", "joule") and not large and backend != "schwarz")
        if check_nodes:
            nodes = scalar_capacity(memory, components, 3)
            capacity = min(capacity, nodes * 6)
            if prod(int(n) + 1 for n in grid) > nodes:
                raise ValueError(
                    f"Mesh preview exceeds the scalar budget of {nodes:,} nodes at {memory:,} MiB. Reduce intervals."
                )
    source = "Server RAM cap" if memory < int(available * share / 100) else "available RAM"
    caps[source] = capacity
    reason = min(caps, key=caps.get)
    budget = caps[reason]
    # Fitted grid triples identify packaged meshes. mesh.py checks their actual cell count.
    if bricks * 6 > budget and not (project.get("windTunnel") or project.get("hardware")):
        if scattering:
            raise ValueError(
                f"Mesh preview needs at least {bricks * 6:,} tetrahedra including PML. "
                f"The limit is {budget:,} ({reason.lower()}). Reduce intervals."
            )
        if reason != source:
            raise ValueError(f"Mesh preview exceeds {budget:,} tetrahedra ({reason}). Reduce intervals.")
        advice = "Reduce intervals."
        if mode == "wave" and solver == "direct" and not guided:
            advice = "Reduce intervals or choose Automatic."
        elif nonlinear and not iterative:
            advice = "Reduce intervals or choose Schwarz GMRES."
        elif scalable and backend == "direct":
            advice = "Reduce intervals or choose CPU CG."
        raise ValueError(
            f"Mesh preview exceeds the current memory allowance of {budget:,} tetrahedra "
            f"({memory:,} MiB, {reason}). {advice}"
        )
    freestanding = False
    if mode == "solid" and "solid" in project:
        controls = project["solid"]
        if not isinstance(controls, dict) or type(controls.get("freestanding", False)) is not bool:
            raise ValueError("Check the solid analysis settings.")
        freestanding = controls.get("freestanding", False)
        if (
            "airspeed" in controls
            and not analysis
            and (not freestanding or "drive" in controls or "acceleration" in controls)
        ):
            raise ValueError("Use airflow alone with small-strain elasticity.")
        if "drive" in controls or "acceleration" in controls:
            if not freestanding or ("drive" in controls and "acceleration" in controls):
                raise ValueError("Choose one load type for freestanding parts.")
    solids = project["items"]
    if not isinstance(solids, list) or len(solids) > 24:
        raise ValueError("Use up to 24 solids.")
    if progress:
        progress(stage="Tetrahedral mesh")
    spacing = size / grid
    extent = size.copy()
    extent[2] += layers * spacing[2]
    if scattering:
        extent = extended * spacing
    mesh, memberships, caps, targets = fitted_mesh(
        extent=extent,
        size=size,
        grid=grid,
        spacing=spacing,
        mode=mode,
        layers=layers,
        order=order,
        solids=solids,
        project=project,
        budget=budget,
        resources=resources,
        cache=cache,
    )
    points = mesh.points * 1e6
    centers = points[mesh.cells].mean(axis=1)
    physical = np.all(abs(centers) < size / 2, axis=1) if scattering else centers[:, 2] < size[2] / 2
    labels = np.zeros(len(centers), dtype=int)
    media = [project["bg"]]
    if "fittedRegions" in project and mode != "fluid":
        regions = project["fittedRegions"]
        tags = getattr(mesh, "regions", None)
        if tags is None or not isinstance(regions, list) or len(regions) != int(tags.max()) + 1:
            raise ValueError("Material assignments must match the fitted mesh regions.")
        labels[:] = tags + 1
        for region in regions:
            if not isinstance(region, dict) or not isinstance(region.get("mat"), dict) or "k" not in region["mat"]:
                raise ValueError("Each fitted region needs a thermal material.")
            # Heating is a single prescribed load on the mesh's source mask.
            media.append(
                dict(region["mat"], k=_number(value=region["mat"]["k"], low=1e-12, high=1e15), q=project["bg"]["q"])
            )
    groups = []
    bits = np.asarray(memberships)
    # Keep primitive membership for picking, separate from solver material labels.
    compound = any(s["op"] != "layer" for s in solids)
    if compound:
        primitive_bits = np.zeros(len(centers), dtype=np.uint32)
    for i, s in enumerate(solids):
        mask = (bits & (1 << i)) != 0
        if s.get("revolved"):
            outline = np.asarray(s["points"], dtype=float)
            if (
                outline.ndim != 2
                or outline.shape[1] != 2
                or not 3 <= len(outline) <= 32
                or not np.all(abs(outline) <= 0.5)
            ):
                raise ValueError("Check the radius–height outline.")
            relative = centers - s["center"]
            radius = np.hypot(relative[:, 0], relative[:, 1]) * 2 / s["size"][0] - 0.5
            height = relative[:, 2] / s["size"][2]
            mask = np.zeros(len(centers), bool)
            for (r0, z0), (r1, z1) in zip(outline, np.roll(outline, -1, axis=0)):
                if z0 != z1:
                    mask ^= ((z0 > height) != (z1 > height)) & (radius < r0 + (height - z0) * (r1 - r0) / (z1 - z0))
        if i in caps:
            bottom, top = caps[i]
            mask &= (centers[:, 2] > bottom) & (centers[:, 2] < top)
        if compound:
            primitive_bits[mask] |= 1 << i
        op = s["op"]
        if not mask.any():
            raise ValueError("A solid has no sampled cells. Increase the mesh density or enlarge it.")
        if op == "layer":
            groups.append(mask)
            media.append(s["mat"])
        elif groups and op in ("union", "subtract", "intersect"):
            if op == "union":
                groups[-1] |= mask
            elif op == "subtract":
                groups[-1] &= ~mask
            else:
                groups[-1] &= mask
        else:
            raise ValueError("Begin each Boolean group with a material layer.")
    for i, mask in enumerate(groups, 1):
        labels[mask] = i
    if any(not np.any(labels == i) for i in range(1, len(media))):
        raise ValueError("A region vanished after combining solids. Check overlaps and resolution.")

    # Hardware already excludes the surrounding void and carries named surface patches.
    obstacles = mode == "fluid" and project.get("wallObjects") is True and bool(groups)
    if obstacles or (freestanding and "hardware" not in project):
        # Keep fitted interfaces and remove unused nodes along with the surrounding void.
        selected = labels == 0 if obstacles else labels > 0
        if obstacles:
            wall_nodes = mesh.points[mesh.cells[~selected]]
            if not selected.any() or np.any(abs(wall_nodes) >= size * 0.5e-6 * (1 - 1e-8)):
                raise ValueError("Leave air around each obstacle on all six sides of the tunnel.")
        if not selected.any():
            raise ValueError("Draw at least one body for freestanding elasticity.")
        nodes, connectivity = np.unique(mesh.cells[selected].ravel(), return_inverse=True)
        mesh = FunctionSpace(points=mesh.points[nodes], cells=connectivity.reshape(-1, 4))
        if obstacles:
            interior = np.all(abs(mesh.points) < size * 0.5e-6 * (1 - 1e-8), axis=1)
            mesh.object_facets = np.flatnonzero(interior[mesh.boundary_facets].all(axis=1))
        labels = labels[selected]
        points = mesh.points * 1e6
        centers = centers[selected]
        physical = physical[selected]
        if compound:
            primitive_bits = primitive_bits[selected]

    refinement = project.get("bisections", [])
    if not isinstance(refinement, list) or len(refinement) >= REFINEMENT_MAX:
        raise ValueError("Invalid refinement history")
    for record in refinement:
        if (mode not in ("heat", "current", "joule", "static") and not nonlinear) or not isinstance(record, dict):
            raise ValueError("Element refinement requires a scalar volume or finite-strain solid")
        identity = sha256(mesh.points.tobytes())
        identity.update(mesh.cells.tobytes())
        identity.update(labels.tobytes())
        if record.get("mesh") != identity.hexdigest():
            raise ValueError("The base mesh changed. Clear element refinement.")
        marked = record.get("cells")
        if marked == "all":
            marked = np.arange(len(labels))
        elif (
            not isinstance(marked, list)
            or not 1 <= len(marked) <= 1500
            or any(type(i) is not int or not 0 <= i < len(labels) for i in marked)
        ):
            raise ValueError("Invalid marked tetrahedra")
        if "metric" in record:
            packed = np.asarray(record["metric"])
            if (
                not isinstance(marked, list)
                or packed.shape != (len(marked), 6)
                or packed.dtype.kind not in "iuf"
                or not np.isfinite(packed).all()
                or np.max(np.abs(packed)) > 16
            ):
                raise ValueError("Invalid local sizing metric.")
            tensor = packed[:, [[0, 1, 2], [1, 3, 4], [2, 4, 5]]]
            base = TetrahedralMesh(points=mesh.points, cells=mesh.cells)
            child, parent, _ = base.refine(marked=marked, metric=tensor, max_cells=budget)
            mesh = FunctionSpace(points=child.points, cells=child.cells)
        else:
            mesh = mesh.refine(marked=marked)
            parent = mesh.parent_cells
        if len(mesh.cells) > budget:
            raise ValueError("Refinement exceeds the tetrahedra budget")
        labels = labels[parent]
        if compound:
            primitive_bits = primitive_bits[parent]
        physical = physical[parent]
        points = mesh.points * 1e6

    if mode == "wave" and solver == "auto":
        solver = plan_tem_solver(mesh=mesh)
    if scattering or (solve and mode == "wave"):
        if solver == "auxiliary":
            from importlib.util import find_spec

            if find_spec("scipy") is None:
                raise ValueError("Auxiliary GMRES requires SciPy. Choose Automatic or install OptiFEM[scipy].")
        index = cell_property(media, labels, key="n", high=100)
        loss = cell_property(media, labels, key="loss", low=0, high=50)
    if scattering:
        if project["bg"]["loss"] != 0:
            raise ValueError("Free-space scattering requires a lossless background.")
        active = (index + 1j * loss) ** 2 != project["bg"]["n"] ** 2
        unknowns = scattering_size(mesh=mesh, active=active, order=order)
        estimate = resources.estimate(cells=len(labels), unknowns=unknowns, solver=solver)
        if solve and estimate["warning"]:
            raise ValueError(estimate["warning"])
    if project.get("ac") is not None and len(labels) > 120000:
        raise ValueError("Use at most 120,000 tetrahedra for direct AC conduction.")
    if project.get("structural") is not None and not films and mode in ("heat", "joule") and len(labels) > 120000:
        raise ValueError("Mesh preview exceeds 120,000 tetrahedra for thermal expansion.")
    keep = np.zeros(len(points), dtype=bool)
    keep[mesh.cells[physical]] = True
    cells = np.cumsum(keep)[mesh.cells[physical]] - 1
    volumes = mesh.measures[physical] * 1e18
    quality = mesh.cell_quality[physical]
    vertices = points[mesh.cells[physical]]
    longest = np.maximum.reduce(
        [np.linalg.norm(vertices[:, i] - vertices[:, j], axis=1) for i in range(4) for j in range(i)]
    )
    # Twice the largest face area gives the shortest altitude via 3V/A.
    area = np.maximum.reduce(
        [
            np.linalg.norm(np.cross(vertices[:, j] - vertices[:, i], vertices[:, k] - vertices[:, i]), axis=1)
            for i, j, k in ((0, 1, 2), (0, 1, 3), (0, 2, 3), (1, 2, 3))
        ]
    )
    aspect = longest * area / (6 * volumes) * np.sqrt(2 / 3)
    metrics = []
    p1, p5, median = np.percentile(quality, [1, 5, 50])
    digest = sha256(mesh.points.tobytes())
    digest.update(mesh.cells.tobytes())
    digest.update(labels.tobytes())
    result = dict(
        meshId=digest.hexdigest(),
        tetrahedronLimit=budget,
        limitReason=reason,
        budgetMiB=memory,
        localTargets=targets,
        ratios=output_samples(quality),
        points=output_samples(points[keep]),
        cells=output_samples(cells),
        labels=output_samples(labels[physical]),
        volumes=output_samples(volumes),
        quality=dict(
            minimum=float(quality.min()),
            median=float(median),
            p1=float(p1),
            p5=float(p5),
            mean=float(quality.mean()),
            aspect=float(aspect.max()),
            histogram=np.histogram(quality, bins=10, range=(0, 1))[0].tolist(),
            total=len(labels),
        ),
        fields=[],
        metrics=metrics,
    )
    if "hardware" in project:
        # Keep the displayed patches identical to the solver's facet selections.
        if films:
            result["filmTemperatures"] = {face: temp for face, (_, temp, _) in films.films.items()}
        elif mesh.heated is not None:
            result["heatedVolume"] = float(mesh.measures[mesh.heated].sum()) * 1e18
        node_ids = np.cumsum(keep) - 1
        result["hardwarePatches"] = {
            face: node_ids[mesh.boundary_facets[mesh.face_indices(name=face)]].tolist()
            for face in [*mesh.patch_names, *result.get("filmTemperatures", {})]
        }
    if compound:
        result["primitiveBits"] = output_samples(primitive_bits[physical])
    if scattering:
        result["resources"] = estimate
    if mode in ("heat", "current", "static", "joule") and not project.get("equations"):
        if not isinstance(project.get("contacts", {}), dict):
            raise ValueError("Invalid boundary assignments.")
        bodies = [body for body in solids if body["op"] == "layer"]
        for key, target in project.get("contacts", {}).items():
            if not isinstance(target, dict) or "body" not in target:
                continue
            matches = [(index, body) for index, body in enumerate(bodies, 1) if body.get("name") == target["body"]]
            if len(matches) != 1 or not isinstance(target["body"], str) or not target["body"]:
                raise ValueError(f"Choose a unique named solid for {key}.")
            label, body = matches[0]
            if "meshId" in target:
                raise ValueError(f"Choose either a solid or a triangle patch for {key}.")
            if "bodyId" in target:
                identity = target["bodyId"]
                if (
                    not isinstance(identity, str)
                    or not identity.strip()
                    or body.get("selectionId") != identity
                    or sum(item.get("selectionId") == identity for item in solids) != 1
                ):
                    raise ValueError(
                        f"Reselect {key} in Physics. The original solid '{target['body']}' changed or is ambiguous."
                    )
            plane = target.get("plane")
            entire = target.get("surface") is True
            if "surface" in target and (not entire or "plane" in target):
                raise ValueError("Choose either an entire surface or a flat face.")
            group = cells[labels == label]
            faces = np.concatenate([np.delete(group, i, axis=1) for i in range(4)])
            unique, counts = np.unique(np.sort(faces, axis=1), axis=0, return_counts=True)
            # Faces occurring once bound the final region, including material interfaces.
            selected = unique[counts == 1]
            if not entire:
                if plane not in ("x_min", "x_max", "y_min", "y_max", "z_min", "z_max"):
                    raise ValueError(f"Choose a flat face for {key}.")
                box = (body["kind"] == "box" or bool(body.get("edgeFeature"))) and not body.get("angle", 0)
                cap = body["kind"] in ("cylinder", "extrusion", "box") and plane.startswith("z")
                if not (box or cap):
                    raise ValueError(
                        "Choose a face of an axis-aligned box, a cylinder cap or a flat extrusion or rotated box cap."
                    )
                axis = "xyz".index(plane[0])
                location = body["center"][axis] + (-0.5 if plane.endswith("min") else 0.5) * body["size"][axis]
                on_plane = np.isclose(points[selected, axis], location, atol=1e-8 * body["size"][axis], rtol=0)
                selected = selected[np.all(on_plane, axis=1)]
            if not len(selected):
                raise ValueError(f"Missing {key} surface. Check layer overlap and refine the mesh.")
            result.setdefault("selections", {})[key] = selected.tolist()
    del vertices, longest, area, aspect
    if not scattering:
        estimate = plan.estimate(len(labels))
        if check_nodes:
            estimate = max(estimate, scalar_memory(len(points), components, 3))
        if destination.get() is None and transient and type(transient.get("steps")) is int:
            estimate += (len(points) * (max(0, transient["steps"]) + 1) * 32 + 1048575) // 1048576
        if films and project.get("structural"):
            result["structuralSolver"] = "Sparse LDLᵀ"
        result["planningMiB"] = estimate
        if estimate > memory:
            raise ValueError(
                f"Estimate {estimate} MiB exceeds the configured RAM budget ({memory} MiB). Reduce intervals or local refinement."
            )
    if mode == "wave":
        result["solverPlan"] = "Matrix-free GMRES" if solver == "matrix_free" else solver
    if adapter in ("rotating", "machine"):
        result["solverPlan"] = "P1 · Sparse LDLᵀ"
    if nonlinear:
        result["solverPlan"] = f"P{degree} · " + ("Schwarz GMRES" if iterative else "Direct")
    if not solve:
        return result

    context = VolumeStudy(
        project=project,
        mesh=mesh,
        labels=labels,
        cells=cells,
        points=points,
        keep=keep,
        centers=centers,
        physical=physical,
        volumes=volumes,
        size=size,
        spacing=spacing,
        media=media,
        progress=progress,
        result=result,
    )
    display = context.display
    if analysis is not None:
        from .physics import volume_analysis

        volume_analysis(context, *analysis)
        result["studySeconds"] = perf_counter() - started
        return result
    design = project.get("topology")
    forward = project.get("complianceLoad")
    if design is not None or forward is not None:
        from OptiFEM.device_physics import compliance_design

        settings = design if design is not None else forward
        if (
            not isinstance(settings, dict)
            or mode not in ("solid", "heat")
            or solids
            or any(project.get(k) for k in ("equations", "transient", "structural", "deposition"))
        ):
            raise ValueError("Topology design requires a steady homogeneous thermal or mechanical box.")
        solid = project.get("solid") if mode == "solid" else None
        if mode == "solid" and (not solid or solid.get("stop") or solid.get("modalDensity")):
            raise ValueError("Disable contact and prestress for compliance design.")
        if not solid and (project.get("contacts") or project["bg"]["q"]):
            raise ValueError("Use a full-face sink and zero internal heating for heat sink design.")
        loads = dict(
            mesh=mesh,
            face=solid["face"] if solid else settings["face"],
            fixed=solid["clamp"] if solid else project["sink"],
            intensity=(
                _number(value=solid["traction"], low=-1e6, high=1e6) * 1e6
                if solid
                else _number(value=settings["flux"], low=1e-8, high=1e15)
            ),
            coefficient=(
                _number(value=solid["young"], low=1e-9, high=1e6) * 1e9
                if solid
                else _number(value=project["bg"]["k"], low=1e-9, high=1e9)
            ),
            poisson=_number(value=solid["poisson"], low=-0.99, high=0.49) if solid else None,
        )
        metrics = result["metrics"]
        if design is None or design.get("iterations") == 0:
            from OptiFEM.device_physics import plane_load
            from OptiFEM.material_design import material_response

            if loads["face"] == loads["fixed"]:
                raise ValueError("Select distinct loaded and fixed faces.")
            normal, area = plane_load(mesh, loads["face"])
            load = loads["intensity"] * (area[:, None] * normal if solid else area)
            fraction = 1.0 if design is None else _number(value=design["fill"], low=1, high=99) / 100
            density = np.full(len(mesh.cells), fraction)
            response = material_response(
                space=mesh,
                fixed=loads["fixed"],
                load=load,
                poisson=loads["poisson"],
                coefficient=loads["coefficient"] * (0.01 + 0.99 * density**3),
            )
            history = [1.0]
        else:
            density, response, history, error = compliance_design(
                **loads,
                fill=_number(value=design["fill"], low=1, high=99) / 100,
                radius=_number(value=design["radius"], low=1e-8, high=1e5) * 1e-6,
                iterations=design["iterations"],
                progress=progress,
            )
            metrics.append(["Seed gradient max absolute error", error])
        if design is not None:
            display(name="Material fraction", unit="%", values=density * 100)
            metrics.extend(
                [
                    ["Material fraction (%)", float(np.average(density, weights=mesh.measures) * 100)],
                    ["Compliance reduction (%)", float(100 * (1 - history[-1] / history[0]))],
                    ["Accepted design steps", len(history) - 1],
                ]
            )
        if solid:
            motion = response.state * 1e9
            magnitude = np.linalg.norm(motion, axis=1)
            display(
                name="Displacement", unit="nm", values=magnitude, nodal=True, vectors=motion[mesh.cells].mean(axis=1)
            )
            result["displacementNm"] = output_samples(motion[keep])
            metrics.extend([["Peak displacement (nm)", float(magnitude.max())], ["Compliance (J)", response.value]])
        else:
            temperature = response.state + project["temperature"]
            display(name="Temperature", unit="K", values=temperature, nodal=True)
            metrics.extend(
                [["Peak temperature (K)", float(temperature.max())], ["Thermal compliance (W K)", response.value]]
            )
        result["studySeconds"] = perf_counter() - started
        return result

    if mode in ("fluid", "solid"):
        from OptiFEM.device_physics import flow_volume, loaded_solid

        controls = project.get(mode)
        if (
            not isinstance(controls, dict)
            or type(controls.get("steps")) is not int
            or not 1 <= controls["steps"] <= 100
        ):
            raise ValueError("Choose 1–100 increments.")
        metrics = result["metrics"]
        steps = controls["steps"]
        if mode == "fluid":
            closure = controls["model"]
            duration = _number(value=controls["duration"], low=0, high=1e9)
            scale = _number(value=controls["scale"], low=0, high=1e4)
            drag = _number(value=controls["drag"], low=0, high=1e20)
            speed = _number(value=controls["speed"], low=1e-10, high=1e3)
            density = _number(value=controls["density"], low=1e-9, high=1e6)
            viscosity = _number(value=controls["viscosity"], low=1e-10, high=1e6)
            convection = controls.get("buoyancy")
            if convection is not None:
                from OptiFEM.device_physics import natural_convection

                if duration or closure != "newtonian" or drag or controls["outlet"] is not None:
                    raise ValueError("Natural convection requires a closed, steady laminar cavity without drag.")
                flow, temperature, history = natural_convection(
                    mesh=mesh,
                    density=density,
                    viscosity=viscosity,
                    progress=progress,
                    capacity=_number(value=convection["capacity"], low=1e-8, high=1e12),
                    conductivity=_number(value=convection["conductivity"], low=1e-8, high=1e6),
                    expansion=_number(value=convection["expansion"], low=0, high=1),
                    hot=_number(value=convection["hot"], low=1, high=1e5),
                    cold=_number(value=convection["cold"], low=1, high=1e5),
                    tolerance=_number(value=convection["tolerance"], low=1e-9, high=0.1),
                )
                display(name="Temperature", unit="K", values=temperature, nodal=True)
                metrics.extend([["Coupling residual", history[-1]], ["Coupling iterations", len(history)]])
            else:
                defects = []
                adaptive = controls.get("timeTolerance")
                if adaptive is not None:
                    adaptive = _number(value=adaptive, low=1e-8, high=0.1)
                # Flow starts from rest. Keep the requested output grid independent
                # of rejected trials and the adaptive integrator's internal clock.
                speed_frames = []
                if duration and destination.get() is None:
                    speed_frames.append(np.zeros(np.count_nonzero(keep)))
                previous_time = 0.0
                previous_speed = speed_frames[0] if speed_frames else None

                def record_flow(time, defect, solution):
                    nonlocal previous_time, previous_speed
                    defects.append(defect)
                    if previous_speed is None:
                        return
                    current = np.linalg.norm(solution.velocity[keep], axis=1)
                    if adaptive is None:
                        speed_frames.append(current)
                    else:
                        while len(speed_frames) <= steps:
                            target = duration * 1e-6 * len(speed_frames) / steps
                            if target > time + duration * 1e-20:
                                break
                            weight = min(1.0, (target - previous_time) / (time - previous_time))
                            speed_frames.append(previous_speed + weight * (current - previous_speed))
                    previous_time, previous_speed = time, current

                flow, inflow, outflow = flow_volume(
                    mesh=mesh,
                    inlet=controls["inlet"],
                    outlet=controls["outlet"],
                    speed=speed,
                    density=density,
                    viscosity=viscosity,
                    model=closure,
                    scale=scale * 1e-6 if closure == "mixing_length" else scale,
                    duration=duration * 1e-6,
                    steps=steps,
                    drag=drag * (labels > 0),
                    time_tolerance=adaptive,
                    accepted=record_flow,
                    progress=progress,
                )
                if speed_frames:
                    speed_frames[-1] = np.linalg.norm(flow.velocity[keep], axis=1)
                    result["timeline"] = dict(
                        duration=duration * 1e3,
                        samples=[np.asarray(speed_frames).tolist()],
                        ranges=[[0.0, float(np.max(speed_frames))]],
                    )
                if adaptive is not None:
                    metrics.extend([["Accepted steps", len(defects)], ["Maximum local velocity defect", max(defects)]])
            if hasattr(mesh, "object_facets"):
                _object_load(mesh, flow, viscosity, metrics, controls["inlet"] if controls["outlet"] else None)
            magnitude = np.linalg.norm(flow.velocity, axis=1)
            display(
                name="Speed", unit="m/s", values=magnitude, nodal=True, vectors=flow.velocity[mesh.cells].mean(axis=1)
            )
            display(name="Pressure", unit="Pa", values=flow.pressure, nodal=True)
            for axis, component in zip("xyz", flow.velocity.T):
                display(name="Velocity " + axis, unit="m/s", values=component, nodal=True)
            display(name="Effective viscosity", unit="Pa·s", values=flow.effective_viscosity)
            display(name="Divergence", unit="1/s", values=flow.divergence)
            metrics.extend(
                [
                    ["Peak speed (m/s)", float(magnitude.max())],
                    ["Pressure span (Pa)", float(np.ptp(flow.pressure))],
                    ["Peak viscosity ratio", float(flow.effective_viscosity.max() / viscosity)],
                    ["Final relative update", float(flow.history[-1])],
                ]
            )
            if controls["outlet"] is not None:
                metrics.extend(
                    [
                        ["Inflow (m³/s)", inflow],
                        ["Outflow (m³/s)", outflow],
                        ["Flux imbalance (%)", 100 * abs(inflow - outflow) / inflow],
                    ]
                )
        else:
            if progress:
                progress(
                    stage="Freestanding elasticity" if freestanding else "Finite strain · load increments and contact"
                )
            wall = None
            if controls.get("stop") is not None:
                wall = (
                    controls["stop"],
                    _number(value=controls["gap"], low=0, high=1e5) * 1e-6,
                    _number(value=controls["penalty"], low=1e-12, high=1e18) * 1e12,
                )
            modulus = _number(value=controls["young"], low=1e-9, high=1e6)
            ratio = _number(value=controls["contrast"], low=1e-6, high=1e6)
            if freestanding:
                from OptiFEM import ElasticSolid

                if wall or "modalDensity" in controls:
                    raise ValueError("Freestanding statics do not include contact or modes.")
                clamp, face = controls["clamp"], controls["face"]
                planes = {a + side for a in "xyz" for side in ("_min", "_max")}
                if face not in planes or clamp not in planes or face == clamp:
                    raise ValueError("Choose distinct fixed and loaded planes.")
                solid = ElasticSolid(
                    space=mesh,
                    young=modulus * 1e9,
                    poisson=_number(value=controls["poisson"], low=-0.99, high=0.49),
                    clamp=clamp,
                )
                normal = np.eye(3)["xyz".index(face[0])] * (1 if face.endswith("max") else -1)
                if "drive" in controls:
                    drive = controls["drive"]
                    names = [item["name"] for item in solids if item["op"] == "layer"]
                    if not isinstance(drive, dict) or names.count(drive.get("body")) != 1:
                        raise ValueError("Select one uniquely named drive body.")
                    pad = labels == names.index(drive["body"]) + 1
                    force = _number(value=drive.get("force"), low=-1e9, high=1e9) * 1e-3
                    force_density = pad[:, None] * (force * normal / mesh.measures[pad].sum())
                    response = solid.solve(body_force=force_density)
                    # Volume-average the linear displacement over each measuring pad.
                    displacement = response.displacement[mesh.cells].mean(axis=1)
                    travel = np.average(displacement[pad], axis=0, weights=mesh.measures[pad]) @ normal
                    metrics.append(["Drive travel (nm)", float(abs(travel) * 1e9)])
                    gauge = drive.get("gauge")
                    if gauge is not None:
                        if (
                            not isinstance(gauge, list)
                            or len(gauge) != 2
                            or gauge[0] == gauge[1]
                            or any(names.count(n) != 1 for n in gauge)
                        ):
                            raise ValueError("Select two distinct jaw bodies.")
                        locations, shifts = [], []
                        for name in gauge:
                            region = labels == names.index(name) + 1
                            locations.append(np.average(centers[region], axis=0, weights=mesh.measures[region]))
                            shifts.append(np.average(displacement[region], axis=0, weights=mesh.measures[region]))
                        axis = locations[1] - locations[0]
                        if np.linalg.norm(axis) == 0:
                            raise ValueError("Jaw centers must be separated.")
                        closure = (shifts[0] - shifts[1]) @ axis / np.linalg.norm(axis)
                        metrics.append(["Jaw closure (nm)", float(closure * 1e9)])
                        if travel:
                            metrics.append(["Travel gain", float(closure / abs(travel))])
                elif "airspeed" in controls:
                    if not hasattr(mesh, "source_nodes"):
                        raise ValueError("Air loading requires a matching exterior flow mesh.")
                    air, *_ = fitted_mesh(
                        extent=extent,
                        size=size,
                        grid=grid,
                        spacing=spacing,
                        mode="fluid",
                        layers=0,
                        order=1,
                        solids=solids,
                        project=project,
                        budget=budget,
                        resources=resources,
                    )
                    speed = _number(value=controls["airspeed"], low=1e-10, high=1e3)
                    viscosity = 1.81e-5
                    flow, _, _ = flow_volume(
                        mesh=air,
                        inlet="x_min",
                        outlet="x_max",
                        speed=speed,
                        density=1.225,
                        viscosity=viscosity,
                        progress=progress,
                    )
                    forces = _object_load(air, flow, viscosity, metrics, "x_min")
                    # Coincident nodes retain their original parent mesh IDs.
                    _, fluid_ids, solid_ids = np.intersect1d(
                        air.source_nodes, mesh.source_nodes, assume_unique=True, return_indices=True
                    )
                    if not np.array_equal(fluid_ids, np.unique(air.boundary_facets[air.object_facets])):
                        raise ValueError("The flow and structural interface meshes differ.")
                    load = np.zeros_like(mesh.points)
                    load[solid_ids] = forces[fluid_ids]
                    response = solid.solve(nodal_force=load)
                elif "acceleration" in controls:
                    acceleration = _number(value=controls["acceleration"], low=-1e9, high=1e9)
                    density = _number(value=controls.get("density"), low=1e-9, high=1e7)
                    response = solid.solve(body_force=-density * acceleration * normal)
                else:
                    traction = _number(value=controls["traction"], low=-1e6, high=1e6) * 1e6
                    response = solid.solve(tractions={face: traction * normal})
                reaction = response.reactions[np.unique(mesh.boundary_facets[mesh.face_indices(name=clamp)])].sum(0)
            elif "modalDensity" in controls:
                from OptiFEM.device_physics import prestressed_solid

                if wall:
                    raise ValueError("Remove contact for linear prestress.")
                response, factor, frequency, mode_shape = prestressed_solid(
                    mesh=mesh,
                    young=modulus * 1e9 * np.where(labels > 0, ratio, 1.0),
                    poisson=_number(value=controls["poisson"], low=-0.99, high=0.49),
                    clamp=controls["clamp"],
                    face=controls["face"],
                    traction=_number(value=controls["traction"], low=-1e6, high=1e6) * 1e6,
                    density=_number(value=controls["modalDensity"], low=1e-9, high=1e7),
                )
                reaction = response.reactions[
                    np.unique(mesh.boundary_facets[mesh.face_indices(name=controls["clamp"])])
                ].sum(0)
                display(
                    name="First mode amplitude",
                    unit="1",
                    values=np.linalg.norm(mode_shape, axis=1),
                    nodal=True,
                    vectors=mode_shape[mesh.cells].mean(axis=1),
                )
                metrics.append(["Prestressed frequency (Hz)", float(frequency)])
                if factor is not None:
                    metrics.append(["Buckling load factor", float(factor)])
            else:
                continuation = controls.get("continuation", "auto")
                options = {}
                # Released 0.39 engines predate continuation and iteration histories.
                parameters = signature(loaded_solid).parameters
                if "continuation" in parameters:
                    options = dict(continuation=continuation, history=[])
                elif continuation != "auto":
                    raise ValueError("Update OptiFEM to use the selected continuation method.")
                adaptive = bool(project.get("adaptiveTarget") or refinement)
                indicators = {} if adaptive else None
                if "linear_solver" in parameters:
                    options.update(
                        linear_solver=controls.get("tangentSolver", "direct"),
                        stability=controls.get("stability", False),
                        indicators=indicators,
                    )
                elif degree == 2 or iterative or controls.get("stability") or adaptive:
                    raise ValueError("Update OptiFEM to use the selected solid mechanics settings.")
                space = mesh.quadratic() if degree == 2 else mesh
                response, pressure, force, depth, reaction = loaded_solid(
                    mesh=space,
                    young=modulus * 1e9 * np.where(labels > 0, ratio, 1.0),
                    poisson=_number(value=controls["poisson"], low=-0.99, high=0.49),
                    clamp=controls["clamp"],
                    face=controls["face"],
                    traction=_number(value=controls["traction"], low=-1e6, high=1e6) * 1e6,
                    steps=steps,
                    stop=wall,
                    **options,
                )
                if options:
                    result["newtonHistory"] = options["history"]
                result["solidDofs"] = 3 * len(space.points)
                if indicators is not None:
                    result["_tractionScores"] = indicators["traction"].tolist()
                # Enrichment appends shared edge nodes. Studio's linear geometry and
                # refinement IDs use the original vertices. Metrics use every DOF.
                if wall:
                    pressure = pressure[: len(mesh.points)]
            motion = response.displacement * 1e9
            magnitude = np.linalg.norm(motion, axis=1)
            display(
                name="Displacement",
                unit="nm",
                values=magnitude[: len(mesh.points)],
                nodal=True,
                vectors=motion[mesh.cells].mean(axis=1),
            )
            result["displacementNm"] = output_samples(motion[: len(mesh.points)][keep])
            display(name="Von Mises stress", unit="MPa", values=response.von_mises * 1e-6)
            # Sample only physical cells for the undeformed principal-axis display.
            # Keep eigenpairs together, in descending order, using MPa throughout.
            stress = getattr(response, "stress", None)
            if np.shape(stress) == (len(physical), 3, 3):
                indices = np.linspace(0, len(cells) - 1, min(512, len(cells)), dtype=int)
                tensors = stress[np.flatnonzero(physical)[indices]] * 1e-6
                if np.isfinite(tensors).all() and np.allclose(tensors, tensors.transpose(0, 2, 1)):
                    principal, basis = np.linalg.eigh(tensors)
                    result["principalMPa"] = output_samples(
                        np.column_stack((indices, principal[:, ::-1], basis.transpose(0, 2, 1)[:, ::-1].reshape(-1, 9)))
                    )
            metrics.extend(
                [
                    ["Peak displacement (nm)", float(magnitude.max())],
                    ["Peak von Mises (MPa)", float(response.von_mises.max() * 1e-6)],
                    ["Clamp reaction (N)", float(np.linalg.norm(reaction))],
                ]
            )
            if wall:
                display(name="Contact pressure", unit="MPa", values=pressure * 1e-6, nodal=True)
                metrics.extend([["Stop reaction (N)", force], ["Penetration (nm)", depth * 1e9]])
        result["studySeconds"] = perf_counter() - started
        return result

    if scattering or mode == "wave":
        wavelength = _number(value=project["wavelength"], low=0.001, high=MAX_LENGTH_UM)
        if scattering:
            return _solve_scattering(
                context=context,
                index=index,
                layers=layers,
                loss=loss,
                order=order,
                solids=solids,
                solver=solver,
                started=started,
                unknowns=unknowns,
                wavelength=wavelength,
            )
        return _solve_ports(
            context=context,
            guided=guided,
            index=index,
            layers=layers,
            loss=loss,
            network=network,
            solver=solver,
            wavelength=wavelength,
        )
    if "equations" in project:
        from .equations import solve_equations

        history = [] if destination.get() is None else None
        solved, means, residual = solve_equations(
            history=history,
            space=mesh,
            labels=labels,
            equations=project["equations"],
            progress=progress,
            memory=working_memory(available_memory()[0], project.get("ramPercent", 40)),
        )
        if history:
            samples = np.asarray(history)[:, :, keep].transpose(1, 0, 2)
            result["timeline"] = dict(
                duration=project["equations"][0]["evolution"]["duration"] * 1e9,
                samples=samples.tolist(),
                ranges=[[float(series.min()), float(series.max())] for series in samples],
            )
        for name, unit, values in solved:
            display(name=name, unit=unit, values=values, nodal=True)
        metrics.extend(means)
        for equation, (name, unit, values) in zip(project["equations"], solved, strict=True):
            if equation["drift"][0] > 0:
                outlet = mesh.boundary_facets[mesh.face_indices(name="x_max")]
                metrics.append([f"Peak {name} at +X ({unit})", float(values[outlet].max())])
        metrics.append(["Relative residual", residual])
        result["studySeconds"] = perf_counter() - started
        return result
    return _solve_transport(
        context=context,
        cache=cache,
        films=films,
        cpu_plan=cpu_plan,
        mode=mode,
        peak_goal=peak_goal,
        scalable=scalable,
        transient=transient,
        backend=backend,
    )
