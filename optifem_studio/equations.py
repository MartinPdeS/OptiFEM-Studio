"""Compile declarative steady and transient scalar equations into OptiFEM weak forms."""

import re
import numpy as np
import OptiFEM as fem
from ._inputs import _number
from .limits import EQUATION_MAX
from .field_units import dimensions
from .field_graph import solve_graph
from ._resources import available_memory, scalar_capacity, working_memory


def solve_equations(*, space, labels, equations, progress=None, memory=None, history=None, loads=None, previous=None):
    """Solve coupled diffusion, reaction and transport on a shared linear mesh.

    Parameters
    ----------
    space : OptiFEM.FunctionSpace
        Linear triangles or tetrahedra, in meters.
    labels : array_like
        Material index per cell, zero for the background.
    equations : list of dict
        One to eight scalar fields with SI coefficients and Cartesian face data.
    memory : int, optional
        Per-job budget in MiB.
    loads : dict, optional
        Additional source and coefficient arrays keyed by field name and association or effect.
    previous : array_like, optional
        Nodal state per field at the previous coupled time step.
    history : list, optional
        Collect the constrained initial state and each transient field by node.
    progress : callable, optional
        Receives solver stages.

    Returns
    -------
    tuple
        Named nodal values, volume means and projected relative residual.
    """
    if not isinstance(equations, list) or not 1 <= len(equations) <= EQUATION_MAX:
        raise ValueError(f"Define 1–{EQUATION_MAX} equations.")
    dimension = space.points.shape[1]
    names = []
    for row in equations:
        if (
            not isinstance(row, dict)
            or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,30}", str(row.get("name", "")))
            or not isinstance(row.get("name"), str)
            or not isinstance(row.get("unit"), str)
        ):
            raise ValueError("Use simple field identifiers and text units.")
        names.append(row["name"])
    if len(set(names)) != len(names):
        raise ValueError("Each dependent variable needs a unique name.")
    if loads is None and any("inputs" in row for row in equations):
        raise ValueError("Connect source inputs in fieldSystem stages.")
    if memory is None:
        memory = working_memory(available_memory()[0], 40)
    nodes = scalar_capacity(memory, len(names), dimension)
    if len(space.points) > nodes:
        raise ValueError(
            f"Custom scalar RAM budget of {memory:,} MiB allows approximately {nodes * len(names):,} unknowns for {len(names)} fields."
        )
    if progress:
        progress(stage="Assembling weak forms")
    mixed = fem.MixedSpace(space=space, fields=dict.fromkeys(names, 1))
    timing = equations[0].get("evolution")
    if timing is not None:
        if not isinstance(timing, dict) or set(timing) != {"duration", "steps"}:
            raise ValueError("Set the integration duration and time steps.")
        duration = _number(value=timing["duration"], low=1e-15, high=1e12)
        steps = timing["steps"]
        if type(steps) is not int or not 1 <= steps <= 200 or steps * mixed.size > 1500000:
            raise ValueError("Use 1–200 steps and at most 1.5 million field samples.")
    if any("evolution" in row for row in equations[1:]):
        raise ValueError("Use one shared time interval on the first field.")
    nonlinear = any(row.get("expression") for row in equations)
    iterative = "iteration" in equations[0]
    if any("iteration" in row for row in equations[1:]) or (iterative and (nonlinear or len(names) < 2)):
        raise ValueError("Set iteration on the first field of a linear multi-field model.")
    base = assemble_fields(space=space, labels=labels, equations=equations, mixed=mixed, loads=loads)
    if iterative:
        controls = equations[0]["iteration"]
        refined = controls.get("refined", []) if isinstance(controls, dict) else []
        if not isinstance(refined, list) or any(name not in names for name in refined):
            raise ValueError("Select existing fields for refinement.")
        grids = {name: base for name in names}
        if refined:
            if loads:
                raise ValueError("Use the shared mesh for coupled inputs.")
            if len(space.cells) > 30000 or space.order != 1:
                raise ValueError("Use a linear base mesh with at most 30,000 cells for field refinement.")
            fine = space.refine(marked=np.arange(len(space.cells)))
            if len(space.points) + len(fine.points) > nodes:
                raise ValueError("Refined field meshes exceed the memory budget.")
            fine_mixed = fem.MixedSpace(space=fine, fields=dict.fromkeys(names, 1))
            fine_data = assemble_fields(
                space=fine, labels=np.asarray(labels)[fine.parent_cells], equations=equations, mixed=fine_mixed
            )
            for name in refined:
                grids[name] = fine_data
        return solve_graph(equations=equations, grids=grids, display=space, progress=progress, history=history)
    _, _, blocks, load, fixed, masses = base
    if progress:
        progress(stage="Solving coupled equations")
    problem = dict(dofs=list(fixed), values=list(fixed.values()))
    operator = mixed.assemble(blocks=blocks)
    if timing is not None:
        problem["mass"] = mixed.assemble(blocks=masses)
    if nonlinear:
        if any(row["unit"] != "1" for row in equations):
            raise ValueError("Use unit 1 for dimensionless nonlinear fields.")
        rates = {f"k{i + 1}": _number(value=row.get("rate", 1)) for i, row in enumerate(equations)}
        reactions = {row["name"]: row.get("expression") or "0*k1" for row in equations}
        system = fem.reaction_system(
            mesh=space, operator=operator, reactions=reactions, rates=rates, load=load, rtol=1e-10, **problem
        )
    elif timing is not None:
        system = fem.PDEProblem(operator=operator, load=load, **problem)
    if nonlinear or timing is not None:
        initial = np.repeat([float(_number(value=row.get("initial", 0))) for row in equations], len(space.points))
        if timing is None:
            result = system.solve(initial=initial)
        else:
            indices = np.stack([mixed.dofs(field=row["name"]) for row in equations])
            if previous is not None:
                initial[indices] = previous
            if history is not None:
                initial[problem["dofs"]] = problem["values"]
                history.append(initial[indices])
            for i, result in enumerate(system.integrate(initial=initial, times=np.linspace(0, duration, steps + 1)), 1):
                if history is not None:
                    history.append(result.values[indices])
                if progress:
                    progress(stage=f"Integrating fields · {i}/{steps}")
        values = result.values
        relative = result.norms[-1] / result.norms[0] if result.norms[0] else 0.0
    else:
        system = fem.ConstrainedSystem(matrix=operator, **problem)
        result = system.solve(rhs=load)
        values = result.values
        relative = float(result.relative_residual[0])
    weights = space.integral_weights()
    fields = [(row["name"], row["unit"], values[mixed.dofs(field=row["name"])]) for row in equations]
    metrics = [[f"Mean {name} ({unit})", float(weights @ values / weights.sum())] for name, unit, values in fields]
    if timing is not None:
        metrics.append(["Final time (s)", duration])
    return fields, metrics, relative


def assemble_fields(*, space, labels, equations, mixed, loads=None):
    """Assemble local coefficients and boundary terms on one receiving mesh."""
    names = [row["name"] for row in equations]
    dimension = space.points.shape[1]
    timing = equations[0].get("evolution")
    blocks, sources, fixed, masses = {}, {}, {}, {}
    extra_load = np.zeros(mixed.size)
    mass = None
    facets = space.boundary_facets
    vertices = space.points[facets]
    for index, row in enumerate(equations):
        name = names[index]
        units = row.get("coefficientUnits")
        if units is not None:
            if not isinstance(units, dict) or set(units) != {"source", "diffusion", "reaction", "storage", "drift"}:
                raise ValueError("Declare source, diffusion, reaction, storage and drift units.")
            reaction = np.subtract(dimensions(units["source"]), dimensions(row["unit"]))
            for key, factor in (("reaction", "1"), ("storage", "s"), ("diffusion", "m²"), ("drift", "m")):
                if not np.array_equal(dimensions(units[key]), reaction + dimensions(factor)):
                    raise ValueError(f"Check {name} {key} units against source and field dimensions.")
        coefficients = {}
        regions = row["regions"]
        if not isinstance(regions, dict) or not all(isinstance(item, dict) for item in regions.values()):
            raise ValueError("Expected material coefficient overrides.")
        if any(not region.isdecimal() or int(region) not in labels for region in regions):
            raise ValueError("A material override no longer has cells. Reassign it in Equations.")
        if not isinstance(row["drift"], list):
            raise ValueError("Supply drift coefficients as an array.")
        for key in ("diffusion", "reaction", "source"):
            lower = 1e-30 if key == "diffusion" else -1e18
            values = np.full(len(labels), _number(value=row[key], low=lower), dtype=float)
            for region, item in regions.items():
                values[np.asarray(labels) == int(region)] = _number(value=item[key], low=lower)
            if loads and (name, key) in loads:
                values += loads[name, key]
                if not np.isfinite(values).all() or (key == "diffusion" and np.any(values <= 0)):
                    raise ValueError(f"Check {name} {key} after coupling. Diffusion must stay positive in every cell.")
            coefficients[key] = values
        if timing is not None:
            masses[name, name] = space.mass(coefficient=_number(value=row.get("storage", 1), low=1e-30))
        sources[name] = coefficients["source"]
        if loads:
            if (name, "cell") in loads:
                sources[name] += loads[name, "cell"]
            if (name, "node") in loads:
                # The consistent mass matrix preserves the linear source gradient.
                if mass is None:
                    mass = space.mass(coefficient=1.0)
                extra_load[mixed.dofs(field=name)] += mass @ loads[name, "node"]
        matrix = space.stiffness(coefficient=coefficients["diffusion"]) + space.mass(
            coefficient=coefficients["reaction"]
        )
        velocity = [_number(value=v) for v in row["drift"]]
        if len(velocity) != dimension:
            raise ValueError("Supply one drift coefficient per axis.")
        if loads and (name, "velocity") in loads:
            velocity = loads[name, "velocity"] + velocity
        if np.any(velocity):
            matrix = matrix + fem.AffineElements(space=space).advection(velocity=velocity)
        blocks[name, name] = matrix
        overrides = {int(key): item["coupling"] for key, item in regions.items() if "coupling" in item}
        for links in [row["coupling"], *overrides.values()]:
            if not isinstance(links, list) or len(links) != len(names):
                raise ValueError("Coupling width must match the field count.")
            if _number(value=links[index]):
                raise ValueError("Use reaction for the diagonal term.")
        coupled = False
        for column, other in enumerate(names):
            if other == name:
                continue
            values = np.full(len(labels), _number(value=row["coupling"][column]), dtype=float)
            for region, links in overrides.items():
                values[np.asarray(labels) == region] = _number(value=links[column])
            if np.any(values):
                coupled = True
                blocks[name, other] = space.mass(coefficient=values)
        gradients = row.get("gradients", {})
        if not isinstance(gradients, dict) or any(key not in names for key in gradients):
            raise ValueError("Choose existing fields for gradient blocks.")
        for other, tensor in gradients.items():
            if (
                not isinstance(tensor, list)
                or len(tensor) != dimension
                or any(not isinstance(axis, list) or len(axis) != dimension for axis in tensor)
            ):
                raise ValueError(f"Use a {dimension} by {dimension} gradient block.")
            tensor = np.array([[_number(value=x) for x in axis] for axis in tensor])
            if (
                other == name
                and np.linalg.eigvalsh((tensor + tensor.T) / 2).min() + coefficients["diffusion"].min() <= 0
            ):
                raise ValueError(f"Keep the effective diffusion tensor positive definite for {name}.")
            block = fem.AffineElements(space=space).tensor_stiffness(tensor=tensor)
            key = name, other
            blocks[key] = blocks[key] + block if key in blocks else block
        if (
            timing is None
            and not coupled
            and not np.any(coefficients["reaction"])
            and isinstance(row["faces"], list)
            and not any(isinstance(c, dict) and c.get("kind") in ("fixed", "exchange") for c in row["faces"])
        ):
            raise ValueError("Add a reference boundary or reaction for " + name)
        dofs = mixed.dofs(field=name)
        if not isinstance(row["faces"], list) or len(row["faces"]) != 2 * dimension:
            raise ValueError("Set conditions for every outer face.")
        for face, condition in enumerate(row["faces"]):
            if not isinstance(condition, dict) or condition.get("kind") not in ("fixed", "flux", "exchange"):
                raise ValueError("Choose fixed value or outward normal derivative times diffusivity.")
            axis = face // 2
            coord = space.points[:, axis]
            limit = coord.max() if face % 2 else coord.min()
            mask = (abs(vertices[:, :, axis] - limit) <= np.ptp(coord) * 1e-10).all(axis=1)
            value = _number(value=condition["value"])
            if loads and not mask.any() and (condition["kind"] != "flux" or value):
                raise ValueError(f"No exterior facets on face {face + 1} of {name}. Choose an existing plane.")
            if condition["kind"] == "fixed":
                for node in dofs[np.unique(facets[mask])]:
                    if fixed.setdefault(node, value) != value:
                        raise ValueError(f"Conflicting prescribed values on {name} at a shared corner.")
            elif condition["kind"] == "exchange":
                coefficient = _number(value=condition.get("transfer"), low=1e-30)
                blocks[name, name] = blocks[name, name] + space.boundary_mass(coefficient=mask * coefficient)
                extra_load[dofs] += space.integral_weights(boundary=True, coefficient=mask * (value * coefficient))
            elif value:
                extra_load[dofs] += space.integral_weights(boundary=True, coefficient=mask * value)
    return space, mixed, blocks, mixed.load(sources=sources) + extra_load, fixed, masses
