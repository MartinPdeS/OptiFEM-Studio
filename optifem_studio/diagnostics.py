"""One error contract for HTTP requests and cancellable solver workers."""

from typing import TypedDict, NotRequired
from OptiFEM import ConvergenceError


class SolverFailure(TypedDict):
    """Terminal error with optional inspector guidance."""

    error: str
    diagnostic: NotRequired[dict[str, object]]


def solver_failure(*, error: Exception) -> SolverFailure:
    """Map numerical failures to actions without parsing solver text.

    Parameters
    ----------
    error : Exception
        Public engine or Studio input error.

    Returns
    -------
    SolverFailure
        JSON response shared by both transports.
    """
    message = str(error).strip() or "Invalid solver request."
    result: SolverFailure = {"error": message}
    if isinstance(error, ConvergenceError):
        result["diagnostic"] = {
            "title": "Solver did not converge",
            "detail": message,
            "advice": "Check the boundary conditions and retry on a coarser mesh before increasing resolution.",
            "parameter": "resolution",
        }
        if history := getattr(error, "history", None):
            result["diagnostic"] = {
                "title": "Full load was not reached",
                "detail": message,
                "advice": "Review the load path and supports. Try smaller initial steps or arc length for a turning point.",
                "newtonHistory": history,
            }
    elif diagnostic := getattr(error, "diagnostic", None):
        result["diagnostic"] = diagnostic
    elif isinstance(error, KeyError):
        result["error"] = f"Missing required input {message}. Check the project settings."
    return result
