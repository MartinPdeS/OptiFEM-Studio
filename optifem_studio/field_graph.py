"""Compile steady or transient scalar field connections to OptiFEM physics blocks."""

import numpy as np
from OptiFEM import ConstrainedSystem
from OptiFEM.coupling import FieldTransfer
from OptiFEM.workflows import PhysicsBlock, connect_physics

from ._inputs import _number


def solve_graph(*, equations, grids, display, progress, history):
    """Reuse one constrained factorization per field and check the full coupled residual."""
    controls = equations[0]["iteration"]
    if not isinstance(controls, dict) or set(controls) - {"refined"} != {
        "method",
        "tolerance",
        "iterations",
        "relaxation",
    }:
        raise ValueError("Check field iteration settings.")
    method = controls["method"]
    iterations = controls["iterations"]
    if method not in ("anderson", "segregated", "newton_krylov") or type(iterations) is not int or not 1 <= iterations <= 200:
        raise ValueError("Choose Anderson, Newton–Krylov or segregated iteration and 1–200 iterations.")
    tolerance = _number(value=controls["tolerance"], low=1e-12, high=1e-3)
    relaxation = _number(value=controls["relaxation"], low=0.01, high=1)
    units = {row["name"]: row["unit"] for row in equations}
    initial, physics, links = {}, {}, {}
    systems, projections, meshes = {}, {}, {}
    timing = equations[0].get("evolution")
    steps = timing["steps"] if timing else 1
    step = timing["duration"] / steps if timing else None
    for row in equations:
        name = row["name"]
        space, mixed, blocks, load, fixed, masses = grids[name]
        meshes[name] = space
        if space is not display and space not in projections:
            projections[space] = FieldTransfer(source=space, target=display)
        free = np.ones(mixed.size, dtype=bool)
        free[list(fixed)] = False
        offset = np.zeros(mixed.size)
        offset[list(fixed)] = list(fixed.values())
        indices = mixed.dofs(field=name)
        constrained = np.flatnonzero(~free[indices])
        initial[name] = offset[indices]
        matrix = blocks[name, name]
        storage = None
        if step:
            storage = masses[name, name] * (1.0 / step)
            matrix = matrix + storage
            initial[name][free[indices]] = _number(value=row.get("initial", 0))
        system = ConstrainedSystem(matrix=matrix, dofs=constrained, values=initial[name][constrained])
        # Local port names cannot collide with the engine's reserved "state".
        links[name] = {
            f"in{i}": source for i, source in enumerate(units) if source != name and (name, source) in blocks
        }
        inputs = {port: units[source] for port, source in links[name].items()}
        terms = {port: blocks[name, source] for port, source in links[name].items()}

        def response(
            current, previous, time, dt, *, solver=system, base=load[indices], matrices=terms, field=name, mass=storage
        ):
            if progress:
                progress(stage=f"Updating field {field}")
            rhs = base.copy()
            if mass is not None:
                rhs += mass @ previous["state"]
            for port, matrix in matrices.items():
                rhs -= matrix @ current[port]
            return solver.solve(rhs=rhs).values

        systems[name] = matrix, storage, load[indices], offset[indices], free[indices], terms
        physics[name] = PhysicsBlock(response=response, unit=units[name], inputs=inputs)
    graph = connect_physics(blocks=physics, links=links, meshes=meshes)

    def shown(fields):
        return [
            projections[meshes[name]].apply(values=fields[name]) if meshes[name] is not display else fields[name]
            for name in units
        ]

    if step and history is not None:
        history.append(np.stack(shown(initial)))
    count = 0
    worst = relative = 0.0
    for i in range(1, steps + 1):
        result = graph.solve(
            initial=initial,
            method=method,
            iterations=iterations,
            relaxation=relaxation,
            rtol=tolerance,
            atol=1e-14,
            dt=step,
            time=i * step if step else 0.0,
        )
        scale = defect = 0.0
        for name, (matrix, storage, base, offset, free, terms) in systems.items():
            rhs = base.copy()
            if storage is not None:
                rhs += storage @ initial[name]
            scale_rhs = rhs - matrix @ offset
            for port, block in terms.items():
                source = links[name][port]
                field = result.fields[source]
                fixed_values = systems[source][3]
                if meshes[name] is not meshes[source]:
                    transfer = graph.transfers[name][source]
                    field = transfer.apply(values=field)
                    fixed_values = transfer.apply(values=fixed_values)
                rhs -= block @ field
                scale_rhs -= block @ fixed_values
            scale += np.linalg.norm(scale_rhs[free]) ** 2
            defect += np.linalg.norm((matrix @ result.fields[name] - rhs)[free]) ** 2
        relative = max(relative, float(np.sqrt(defect / (scale or 1.0))))
        initial = result.fields
        if step and history is not None:
            history.append(np.stack(shown(initial)))
        count += len(result.history)
        worst = max(worst, max(result.history[-1].values()))
    fields = [(name, units[name], values) for name, values in zip(units, shown(initial), strict=True)]
    metrics = []
    for name, unit in units.items():
        weights = meshes[name].integral_weights()
        metrics.append([f"Mean {name} ({unit})", float(weights @ initial[name] / weights.sum())])
        if meshes[name] is not display:
            metrics.append([f"Nodes for {name}", len(weights)])
    if step:
        metrics.append(["Final time (s)", timing["duration"]])
    metrics.extend([["Field iterations", count], ["Worst normalized field defect", worst]])
    return fields, metrics, relative
