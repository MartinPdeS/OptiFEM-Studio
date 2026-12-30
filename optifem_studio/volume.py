"""Boundary-fitted tetrahedral studies for the three-dimensional Studio editor."""

import json
from collections.abc import Callable
from dataclasses import dataclass, replace
from hashlib import sha256
from inspect import signature
from math import prod
from time import perf_counter
import numpy as np
from .storage import destination, samples as output_samples
from .builder import _number
from OptiFEM import FunctionSpace, TetrahedralMesh, solve_scattering_3d
from .limits import REFINEMENT_MAX
from ._resources import ScatteringBudget, available_memory, working_memory, scalar_capacity, scalar_memory
from OptiFEM.fullwave import plan_tem_solver, solve_maxwell_3d
from .thermal_history import thermal_history
from .physical_checks import electrical_checks
from .mesh import fitted_mesh, scattering_size, triple
from OptiFEM.multiphysics import VACUUM_PERMITTIVITY, CurrentSolver, ElectrostaticSolver, ThermalSolver


@dataclass(frozen=True, slots=True, kw_only=True)
class _VolumeStudy:
    """Prepared mesh and mutable result buffers shared by the physics stages."""

    project: dict
    mesh: FunctionSpace
    labels: np.ndarray
    cells: np.ndarray
    points: np.ndarray
    keep: np.ndarray
    centers: np.ndarray
    physical: np.ndarray
    volumes: np.ndarray
    size: np.ndarray
    spacing: np.ndarray
    media: list
    progress: Callable | None
    display: Callable
    coefficient: Callable
    result: dict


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
    size = triple(values=project["size"], low=0.001)
    scalable = (
        mode in ("heat", "current", "static", "joule")
        and not transient
        and not project.get("equations")
        and project.get("feedback") is None
    )
    solid_options = project.get("solid") if mode == "solid" else None
    nonlinear = (
        isinstance(solid_options, dict)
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
    guide_plan = mode == "wave" and solver in ("auto", "matrix_free", "auxiliary")
    network = mode == "wave" and project.get("twoPort", False)
    if type(network) is not bool or (network and project["pml"]):
        raise ValueError("Two-port analysis requires matched ends.")
    divisions = triple(
        values=project["grid"],
        low=2,
        high=(2**31 - 1 if mode == "scattering" or cpu_plan or guide_plan or custom or iterative else 48),
    )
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
    if scattering:
        resources = ScatteringBudget.from_project(project=project, order=order)
        budget = resources.mesh_capacity
        if bricks * 6 > budget:
            raise ValueError(
                f"Mesh preview needs at least {bricks * 6:,} tetrahedra including PML. The {resources.limit:,} MiB RAM budget allows {budget:,}. Reduce intervals or raise the RAM share."
            )
    elif nonlinear and (iterative or degree == 2 or solid_options.get("stability")):
        # Include element assembly, sparse copies and overlapping local factors.
        # Monitoring also requires a full tangent factorization.
        memory = working_memory(available_memory()[0], project.get("ramPercent", 40))
        allowance = 32768 if degree == 1 else 196608
        if solid_options.get("stability") or not iterative:
            allowance *= 2
        budget = min((2**31 - 1) // 900, max(0, memory - 128) * 1048576 // allowance)
        if not iterative:
            budget = min(40000, budget)
        if bricks * 6 > budget:
            raise ValueError(
                f"Solid mesh exceeds the RAM budget of {budget:,} tetrahedra. Reduce resolution or increase the available memory share."
            )
    elif custom:
        memory = working_memory(available_memory()[0], project.get("ramPercent", 40))
        nodes = scalar_capacity(memory, components, 3)
        budget = min((2**31 - 1) // 16, nodes * 6)
        if prod(int(n) + 1 for n in grid) > nodes or bricks * 6 > budget:
            raise ValueError(f"Mesh preview exceeds the custom scalar budget of {nodes:,} nodes at {memory:,} MiB.")
    elif guide_plan or cpu_plan or guided:
        available, _ = available_memory()
        allowance = 32768 if guide_plan else 6144 if project.get("structural") is not None else 4096
        if project.get("ac") is not None:
            allowance += 8192
        # Reserve space for the retained forward response during reverse excitation.
        if guided:
            # Port eigensystems and sparse direct fill require extra headroom.
            allowance = 131072
        if network:
            allowance += 128
        # The mesh kernel uses signed 32-bit indices. Never pass zero (unbounded).
        budget = min(
            (2**31 - 1) // 16,
            max(0, working_memory(available, project.get("ramPercent", 40)) - 128) * 1048576 // allowance,
        )
        if bricks * 6 > budget:
            raise ValueError(
                f"Mesh preview exceeds the current memory allowance of {budget:,} tetrahedra (configured share of available RAM)."
            )
    else:
        if mode == "wave":
            brick_limit, budget = 2000, 16000
        elif scalable and backend in ("metal", "cuda"):
            brick_limit, budget = 24000, 200000
        else:
            brick_limit, budget = 12000, 100000
        if bricks > brick_limit:
            raise ValueError(f"Reduce the mesh to {brick_limit:,} bricks including PML.")
    large = cpu_plan or (scalable and backend in ("metal", "cuda"))
    freestanding = False
    if mode == "solid" and "solid" in project:
        controls = project["solid"]
        if not isinstance(controls, dict) or type(controls.get("freestanding", False)) is not bool:
            raise ValueError("Check the solid analysis settings.")
        freestanding = controls.get("freestanding", False)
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

    if freestanding:
        # Keep fitted interfaces and remove unused nodes along with the surrounding void.
        selected = labels > 0
        if not selected.any():
            raise ValueError("Draw at least one body for freestanding elasticity.")
        nodes, connectivity = np.unique(mesh.cells[selected].ravel(), return_inverse=True)
        mesh = FunctionSpace(points=mesh.points[nodes], cells=connectivity.reshape(-1, 4))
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

    def coefficient(*, key, low=1e-12, high=1e15):
        """Map one material property to tetrahedral order."""
        return np.array([_number(value=m[key], low=low, high=high) for m in media])[labels]

    if mode == "wave" and solver == "auto":
        solver = plan_tem_solver(mesh=mesh)
    if scattering or (solve and mode == "wave"):
        if solver == "auxiliary":
            from importlib.util import find_spec

            if find_spec("scipy") is None:
                raise ValueError("Auxiliary GMRES requires SciPy. Choose Automatic or install OptiFEM[scipy].")
        index = coefficient(key="n", high=100)
        loss = coefficient(key="loss", low=0, high=50)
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
    if project.get("structural") is not None and mode in ("heat", "joule") and len(labels) > 120000:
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
    fields = []
    metrics = []
    p1, p5, median = np.percentile(quality, [1, 5, 50])
    digest = sha256(mesh.points.tobytes())
    digest.update(mesh.cells.tobytes())
    digest.update(labels.tobytes())
    result = dict(
        meshId=digest.hexdigest(),
        tetrahedronLimit=budget,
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
        fields=fields,
        metrics=metrics,
    )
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
    del vertices, longest, area
    if mode == "wave":
        # Conservative storage allowance per tetrahedron for the complex
        # edge operator and direct factorization. Fill depends on topology.
        result["planningMiB"] = 128 + (len(labels) * (131072 if guided else 32768 + 128 * network) + 1048575) // 1048576
        result["solverPlan"] = "Matrix-free GMRES" if solver == "matrix_free" else solver
    if mode in ("heat", "current", "static", "joule"):
        # Planning allowance for native working arrays, JSON and the browser.
        # Direct sparse fill varies with topology, so this is not a bound.
        available, _ = available_memory()
        allowance = 4096 if large else 8192
        if project.get("ac") is not None:
            allowance += 8192
        if project.get("structural") is not None:
            allowance += 2048
        estimate = 128 + (len(cells) * allowance + 1048575) // 1048576
        if destination.get() is None and transient and type(transient.get("steps")) is int:
            estimate += (len(points) * (max(0, transient["steps"]) + 1) * 32 + 1048575) // 1048576
        if custom:
            estimate = max(estimate, scalar_memory(len(points), components, 3))
        result["planningMiB"] = estimate
        if estimate > working_memory(available, project.get("ramPercent", 40)):
            raise ValueError(
                f"Estimate {estimate} MiB exceeds the configured RAM budget. Reduce intervals or local refinement."
            )
    if nonlinear:
        result["solverPlan"] = f"P{degree} · " + ("Schwarz GMRES" if iterative else "Direct")
        if iterative or degree == 2 or solid_options.get("stability"):
            result["planningMiB"] = 128 + (len(cells) * allowance + 1048575) // 1048576
    if not solve:
        return result

    def display(*, name, unit, values, vectors=None, nodal=False):
        """Project centroid samples onto the mesh nodes for visualization."""
        samples = np.asarray(values)
        if nodal:
            shown = samples[keep]
        else:
            samples = samples[physical]
            shown = np.bincount(cells.ravel(), weights=np.repeat(samples * volumes, 4)) / np.bincount(
                cells.ravel(), weights=np.repeat(volumes, 4)
            )
        field = dict(name=name, unit=unit, values=output_samples(shown))
        if not nodal:
            field["cellValues"] = output_samples(samples)
        if vectors is not None:
            field["vectors"] = output_samples(vectors[physical])
        fields.append(field)

    context = _VolumeStudy(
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
        display=display,
        coefficient=coefficient,
        result=result,
    )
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
        if not iterative and len(mesh.cells) > 40000:
            raise ValueError("Reduce the direct mesh to at most 40,000 tetrahedra.")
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
        wavelength = _number(value=project["wavelength"], low=0.001, high=1e5)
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
        cpu_plan=cpu_plan,
        mode=mode,
        peak_goal=peak_goal,
        scalable=scalable,
        transient=transient,
        backend=backend,
    )


def _solve_scattering(
    *, context: _VolumeStudy, index, layers, loss, order, solids, solver, started, unknowns, wavelength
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


def _solve_ports(*, context: _VolumeStudy, guided, index, layers, loss, network, solver, wavelength):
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
            from OptiFEM.devices import port_sweep
            from OptiFEM import dispersion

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


def _solve_transport(*, context: _VolumeStudy, cache, cpu_plan, mode, peak_goal, scalable, transient, backend):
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
    reusable = cache is not None and scalable and backend in ("direct", "cpu", "schwarz") and mode in ("heat", "joule")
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
        heat.add_heat_source(power_density=coefficient(key="q", low=-1e20, high=1e20))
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
            from OptiFEM.feedback import electrothermal

            default_slope = _number(value=project["feedback"], low=-1, high=1)
            slopes = np.array(
                [_number(value=material.get("alpha", default_slope), low=-1, high=1) for material in media]
            )[labels]
            pair = electrothermal(electrical=electric, thermal=heat, resistivity_slope=slopes, **compute)
            bias, thermal = pair.current, pair.temperature
            metrics.extend([["Feedback iterations", len(pair.defects)], ["Temperature defect (K)", pair.defects[-1]]])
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
        if generated:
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

            iterative = len(points) > 5000
            result["structuralSolver"] = "Block Jacobi CG" if iterative else "Direct"
            if not isinstance(structural, dict) or structural.get("clamp") not in {
                a + b for a in "xyz" for b in ("_min", "_max")
            }:
                raise ValueError("Choose a clamp plane.")
            solid = fem.ElasticSolid(
                space=mesh,
                young=_number(value=structural.get("young"), low=1e-6, high=1e5) * 1e9,
                poisson=_number(value=structural.get("poisson"), low=-0.99, high=0.499),
                clamp=structural["clamp"],
                **({"method": "cg", "workers": workers} if iterative else {}),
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
