"""Compile steady scalar field connections to OptiFEM physics blocks."""

import numpy as np
from OptiFEM import ConstrainedSystem
from OptiFEM.workflows import PhysicsBlock, connect_physics

from .builder import _number


def solve_graph(*, equations, mixed, blocks, load, fixed, operator, progress):
    """Reuse one constrained factorization per field and check the full coupled residual."""
    controls = equations[0]["iteration"]
    if not isinstance(controls, dict) or set(controls) != {"method", "tolerance", "iterations", "relaxation"}:
        raise ValueError("Check field iteration settings.")
    method = controls["method"]
    iterations = controls["iterations"]
    if method not in ("anderson", "segregated") or type(iterations) is not int or not 1 <= iterations <= 200:
        raise ValueError("Choose Anderson or segregated iteration and 1–200 iterations.")
    tolerance = _number(value=controls["tolerance"], low=1e-12, high=1e-3)
    relaxation = _number(value=controls["relaxation"], low=0.01, high=1)
    units = {row["name"]: row["unit"] for row in equations}
    initial, physics, links = {}, {}, {}
    offset = np.zeros(mixed.size)
    free = np.ones(mixed.size, dtype=bool)
    free[list(fixed)] = False
    offset[list(fixed)] = list(fixed.values())
    for name in units:
        indices = mixed.dofs(field=name)
        constrained = np.flatnonzero(~free[indices])
        initial[name] = offset[indices]
        system = ConstrainedSystem(matrix=blocks[name, name], dofs=constrained, values=initial[name][constrained])
        # Local port names cannot collide with the engine's reserved "state".
        links[name] = {
            f"in{i}": source for i, source in enumerate(units) if source != name and (name, source) in blocks
        }
        inputs = {port: units[source] for port, source in links[name].items()}
        terms = {port: blocks[name, source] for port, source in links[name].items()}

        def response(current, previous, time, dt, *, solver=system, base=load[indices], matrices=terms, field=name):
            if progress:
                progress(stage=f"Updating field {field}")
            rhs = base.copy()
            for port, matrix in matrices.items():
                rhs -= matrix @ current[port]
            return solver.solve(rhs=rhs).values

        physics[name] = PhysicsBlock(response=response, unit=units[name], inputs=inputs)
    graph = connect_physics(blocks=physics, links=links)
    result = graph.solve(
        initial=initial, method=method, iterations=iterations, relaxation=relaxation, rtol=tolerance, atol=1e-14
    )
    values = offset.copy()
    for name, field in result.fields.items():
        values[mixed.dofs(field=name)] = field
    scale = np.linalg.norm((load - operator @ offset)[free])
    relative = np.linalg.norm((operator @ values - load)[free]) / (scale or 1.0)
    return values, float(relative), len(result.history), max(result.history[-1].values())
