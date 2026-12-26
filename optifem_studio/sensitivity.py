"""Audit and optimize real objectives with OptiFEM adjoints."""

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
import OptiFEM as fem


@dataclass(frozen=True)
class Linearization:
    """One solved residual F(u,p)=0 and derivatives of its real objective.

    Use dJ = Re(gᴴ du) + direct · dp. Supply the complete Hermitian
    transpose solve and the action F_pᴴ on the dual, including boundaries.
    """

    value: float
    state_gradient: np.ndarray
    direct: np.ndarray
    solve_adjoint: Callable
    residual_pullback: Callable


@dataclass(frozen=True)
class SensitivityStudy:
    """Adapt a residual linearization or an existing (loss, gradient) callback.

    The callback receives a real parameter vector. For a native adjoint such
    as PortOptimizer.evaluate, return its first two outputs directly.
    """

    evaluate: Callable

    def objective(self, parameters):
        """Return a finite real loss and one derivative per real parameter."""
        x = np.asarray(parameters)
        if x.ndim != 1 or not x.size or np.iscomplexobj(x) or not np.isfinite(x).all():
            raise ValueError("Provide a finite real parameter vector.")
        result = self.evaluate(x.astype(float))
        if isinstance(result, Linearization):
            value = result.value
            gradient = fem.adjoint_gradient(
                state_gradient=result.state_gradient,
                direct=result.direct,
                solve_adjoint=result.solve_adjoint,
                residual_pullback=result.residual_pullback,
            )
        else:
            value, gradient = result
        gradient = np.asarray(gradient)
        if (
            np.ndim(value)
            or np.iscomplexobj(value)
            or not np.isfinite(value)
            or gradient.shape != x.shape
            or np.iscomplexobj(gradient)
            or not np.isfinite(gradient).all()
        ):
            raise ValueError("Expected finite real objective and matching gradient.")
        return float(value), gradient.astype(float)

    def check(self, parameters, *, directions, step=1e-4, rtol=1e-5, atol=1e-9):
        """Compare directional derivatives at two centered step sizes.

        Each row of directions has parameter units. Choose an interior
        point so both perturbations remain feasible. Near zero, atol has
        objective units. Both step sizes must meet the specified limits.
        """
        _, gradient = self.objective(parameters)
        vectors = np.asarray(directions)
        if (
            vectors.ndim != 2
            or not len(vectors)
            or vectors.shape[1:] != gradient.shape
            or np.iscomplexobj(vectors)
            or not np.isfinite(vectors).all()
            or not vectors.any(axis=1).all()
            or not 0 < step < np.inf
            or not 0 <= rtol < np.inf
            or not 0 <= atol < np.inf
        ):
            raise ValueError("Check directions, step and tolerances.")
        rows = []
        x = np.asarray(parameters, dtype=float)
        for i, vector in enumerate(vectors):
            adjoint = float(gradient @ vector)
            for h in (step, step / 2):
                plus, minus = x + h * vector, x - h * vector
                if np.any((vector != 0) & ((plus == x) | (minus == x))):
                    raise ValueError("Increase the step to resolve the perturbation.")
                difference = (self.objective(plus)[0] - self.objective(minus)[0]) / (2 * h)
                if not np.isfinite([adjoint, difference]).all():
                    raise ValueError("Non-finite directional derivative.")
                rows.append(
                    dict(
                        direction=i,
                        step=h,
                        adjoint=adjoint,
                        finite=difference,
                        passed=abs(adjoint - difference) <= atol + rtol * abs(difference),
                    )
                )
        return rows

    def minimize(self, *, initial, bounds, **options):
        """Run OptiFEM's bounded optimizer with this same objective."""
        return fem.optimize_design(evaluate=self.objective, initial=initial, bounds=bounds, **options)
