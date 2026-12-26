"""Implicit electrothermal studies on Studio's fitted tetrahedra."""

from copy import copy
import numpy as np
from OptiFEM import AffineElements
from OptiFEM.mixed import ConstrainedSystem
from .builder import _number
from .limits import HISTORY_SAMPLES


def thermal_history(*, project, heat, electric, labels, media, compute, progress):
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
    progress : callable or None
        Cancelable worker stage callback.

    Returns
    -------
    tuple
        Nodal temperature history in K, final cell heat flux in W/m²,
        final DC solution, maximum free-node residual in W and maximum
        number of nonlinear iterations per step.
    """
    settings = project["transient"]
    steps = settings["steps"]
    duration = _number(value=settings["duration"], low=1e-6, high=1e12)
    start = _number(value=settings["initial"], low=0, high=1e6)
    if type(steps) is not int or not 1 <= steps <= 200:
        raise ValueError("Choose 1 to 200 time steps.")
    space = heat.space
    if len(space.points) * (steps + 1) > HISTORY_SAMPLES:
        raise ValueError("Reduce time steps or mesh size to store at most 1.5 million temperatures.")
    dt = duration * 1e-9 / steps
    capacity = np.array([_number(value=m.get("capacity", 2e6), low=1, high=1e12) for m in media])[labels]
    beta = np.array([_number(value=m.get("thermalSlope", 0), low=-1, high=1) for m in media])[labels]
    alpha = np.zeros_like(beta)
    if electric is not None and project.get("feedback") is not None:
        default = _number(value=project["feedback"], low=-1, high=1)
        alpha = np.array([_number(value=m.get("alpha", default), low=-1, high=1) for m in media])[labels]
    changing = bool(np.any(beta) or np.any(alpha))
    dc = copy(electric)
    current = None
    basis = AffineElements(space=space)
    problem = heat.transient_problem(heat_capacity=capacity)
    history = np.full((steps + 1, len(space.points)), start, dtype=float)
    history[0, problem.dofs] = problem.values
    free = np.ones(len(space.points), dtype=bool)
    free[problem.dofs] = False
    mass_rate = problem.mass * (1 / dt)
    prepared = None
    residual = 0.0
    worst = 0
    for step in range(1, steps + 1):
        if progress:
            progress(stage=f"Heat transfer · {step}/{steps}")
        previous = history[step - 1]
        trial = previous
        base = mass_rate @ previous + problem.load
        for iteration in range(1, 41):
            delta = trial[space.cells].mean(axis=1) - 293.15
            conductivity = heat.coefficient * (1 + beta * delta)
            if np.any(conductivity <= 0):
                raise ValueError("Thermal conductivity became nonpositive. Check material slopes.")
            if prepared is None or np.any(beta):
                stiffness = space.stiffness(coefficient=conductivity, workers=heat.workers) if np.any(beta) else problem.operator
                prepared = ConstrainedSystem(matrix=mass_rate + stiffness, dofs=problem.dofs, values=problem.values)
            if dc is not None and (current is None or np.any(alpha)):
                ratio = 1 + alpha * delta
                if np.any(ratio <= 0):
                    raise ValueError("Resistivity became nonpositive. Check material slopes.")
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
        history[step] = state.values
        residual = max(residual, float(np.max(abs(state.residual[free]), initial=0)))
        worst = max(worst, iteration)
    flux = -conductivity[:, None] * basis.gradient(values=history[-1])
    return history, flux, current, residual, worst
