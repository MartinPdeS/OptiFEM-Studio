"""Implicit electrothermal studies on Studio's fitted tetrahedra."""

from copy import copy
import numpy as np
from OptiFEM import AffineElements
from OptiFEM.mixed import ConstrainedSystem
from ._inputs import _number
from .physical_checks import HeatChecks, capacity_rate
from .storage import destination
from .limits import HISTORY_SAMPLES


def thermal_history(*, project, heat, electric, labels, media, compute, progress, keep):
    """Advance the temperature and update material properties at cell means.

    Parameters
    ----------
    project : dict
        Duration in ns, initial and prescribed temperatures in K.
    heat, electric : OptiFEM solvers
        Heat and optional quasi-static current on one linear tetrahedral mesh.
    labels : ndarray
        Material index per tetrahedron.
    media : list
        Material records with SI coefficients at 293.15 K.
    compute : dict
        DC solver settings. Thermal steps use a constrained CPU factorization.
    keep : ndarray
        Visible nodes for streamed history.
    progress : callable or None
        Cancelable worker stage callback.

    Returns
    -------
    tuple
        Nodal temperature history in K, final cell heat flux in W/m²,
        final DC solution, maximum free-node residual in W and maximum
        number of nonlinear iterations per step and final material fields, temperature extrema in K and full-mesh checks.
    """
    settings = project["transient"]
    steps = settings["steps"]
    duration = _number(value=settings["duration"], low=1e-6, high=1e12)
    start = _number(value=settings["initial"], low=0, high=1e6)
    if type(steps) is not int or not 1 <= steps <= 200:
        raise ValueError("Choose 1 to 200 time steps.")
    space = heat.space
    store = destination.get()
    if store is None and len(space.points) * (steps + 1) > HISTORY_SAMPLES:
        raise ValueError("Reduce time steps or mesh size to store at most 1.5 million temperatures.")
    dt = duration * 1e-9 / steps
    capacity = np.array([_number(value=m.get("capacity", 2e6), low=1, high=1e12) for m in media])[labels]
    beta = np.array([_number(value=m.get("thermalSlope", 0), low=-1, high=1) for m in media])[labels]
    alpha = np.zeros_like(beta)
    if electric is not None and project.get("feedback") is not None:
        default = _number(value=project["feedback"], low=-1, high=1)
        alpha = np.array([_number(value=m.get("alpha", default), low=-1, high=1) for m in media])[labels]
    transition = any("transition" in m for m in media)
    laws = {}
    if transition:
        from OptiFEM.materials import thermal_transition
        specs = [m.get("transition", {}) for m in media]
        if not all(isinstance(item, dict) for item in specs):
            raise ValueError("Check material transition parameters.")
        for key, default, low, high in [
            ("midpoint", 320, 1, 1e6),
            ("width", 10, 0.01, 1e6),
            ("latent_heat", 0, 0, 1e12),
            ("hot_ratio", 1, 0.001, 1000),
            ("relaxation_time", 0, 0, 1e12),
            ("relaxed_ratio", 1, 0.001, 1000),
        ]:
            laws[key] = np.array(
                [_number(value=item.get(key, default), low=low, high=high) for item in specs], dtype=float
            )[labels]
        laws["relaxation_time"] *= 1e-9
    changing = bool(transition or np.any(beta) or np.any(alpha))
    dc = copy(electric)
    current = None
    basis = AffineElements(space=space)
    problem = heat.transient_problem(heat_capacity=capacity)
    history = np.full((steps + 1 if store is None else 1, len(space.points)), start, dtype=float)
    history[0, problem.dofs] = problem.values
    extrema = [float(history.min()), float(history.max())]
    if store is not None:
        store.append("history-0", 0.0, history[0, keep], unit="K")
    free = np.ones(len(space.points), dtype=bool)
    free[problem.dofs] = False
    lumped = settings.get("lumped", False)
    mass_rate = capacity_rate(problem.mass, dt, lumped)
    checks = HeatChecks(initial=history[0], source=heat.source, electric=dc is not None)
    prepared = None
    residual = 0.0
    worst = 0
    for step in range(1, steps + 1):
        if progress:
            progress(stage=f"Heat transfer · {step}/{steps}")
        previous = history[step - 1 if store is None else 0]
        trial = previous
        if not transition:
            base = mass_rate @ previous + problem.load
        if transition:
            old = previous[space.cells].mean(axis=1)
        for iteration in range(1, 41):
            delta = trial[space.cells].mean(axis=1) - 293.15
            conductivity = heat.coefficient * (1 + beta * delta)
            if transition:
                phase, multiplier, extra = thermal_transition(
                    temperature=delta + 293.15, previous=old, time=step * dt, **laws
                )
                conductivity *= multiplier
                mass_rate = capacity_rate(space.mass(coefficient=capacity + extra), dt, lumped)
                base = mass_rate @ previous + problem.load
            if np.any(conductivity <= 0):
                cell = int(np.argmin(conductivity))
                raise ValueError(
                    f"Thermal conductivity became nonpositive at {delta[cell] + 293.15:.6g} K "
                    f"in cell {cell} (material {labels[cell]}, step {step}). Check material slopes and temperatures."
                )
            if prepared is None or transition or np.any(beta):
                stiffness = (
                    space.stiffness(coefficient=conductivity, workers=heat.workers)
                    if transition or np.any(beta)
                    else problem.operator
                )
                prepared = ConstrainedSystem(matrix=mass_rate + stiffness, dofs=problem.dofs, values=problem.values)
            if dc is not None and (current is None or np.any(alpha)):
                ratio = 1 + alpha * delta
                if np.any(ratio <= 0):
                    cell = int(np.argmin(ratio))
                    raise ValueError(
                        f"Resistivity became nonpositive at {delta[cell] + 293.15:.6g} K "
                        f"in cell {cell} (material {labels[cell]}, step {step}). Check material slopes and temperatures."
                    )
                dc.coefficient = electric.coefficient / ratio
                current = dc.solve(reuse=True, **compute)
                joule_load = space.integral_weights(coefficient=current.joule_heating)
            state = prepared.solve(rhs=base if dc is None else base + joule_load)
            if not np.all(np.isfinite(state.values)) or state.values.min() < 0:
                raise ValueError("Invalid temperature. Reduce the step or review the material laws.")
            if not changing or np.max(abs(state.values - trial)) <= 1e-5:
                break
            trial = trial + 0.8 * (state.values - trial)
        else:
            raise ValueError("Temperature feedback failed to converge. Use a smaller time step.")
        checks.update(step=step, state=state, previous=previous, mass_rate=mass_rate,
                      power=problem.load if dc is None else problem.load + joule_load,
                      fixed=problem.dofs, points=space.points)
        history[step if store is None else 0] = state.values
        extrema = [min(extrema[0], float(state.values.min())), max(extrema[1], float(state.values.max()))]
        if store is not None:
            store.append("history-0", step * dt, state.values[keep], unit="K")
        residual = max(residual, float(np.max(abs(state.residual[free]), initial=0)))
        worst = max(worst, iteration)
    properties = {}
    if transition:
        final = history[-1][space.cells].mean(axis=1)
        phase, multiplier, _ = thermal_transition(temperature=final, previous=old, time=duration * 1e-9, **laws)
        conductivity = heat.coefficient * (1 + beta * (final - 293.15)) * multiplier
        active = np.array(["transition" in m for m in media])[labels]
        properties = {"Conductivity": ("W/m K", conductivity), "Liquid fraction": ("1", np.where(active, phase, 0))}
    flux = -conductivity[:, None] * basis.gradient(values=history[-1])
    return history, flux, current, residual, worst, properties, extrema, checks.report
