"""Numerical budgets shared with the bundled client."""

import json
from importlib.resources import files

_limits = json.loads(files(__package__).joinpath("limits.json").read_text(encoding="utf-8"))
MAX_LENGTH_UM = _limits["maxLengthUm"]
OPTICAL_RESOLUTION_MAX = _limits["opticalResolutionMax"]
HISTORY_SAMPLES = _limits["historySamples"]
POOR_QUALITY = _limits["poorQuality"]
STEP_BYTES = _limits["stepBytes"]

SCALAR_RESOLUTION_MAX = _limits["scalarResolutionMax"]
SWEEP_MAX = _limits["sweepMax"]
MODE_MAX = _limits["modeMax"]
EQUATION_MAX = _limits["equationMax"]
REFINEMENT_MAX = _limits["refinementMax"]


def setting(name, default, maximum):
    """Read a positive integer deployment budget, failing closed on invalid settings."""
    import os

    value = int(os.environ.get("OPTIFEM_" + name, default))
    if not 1 <= value <= maximum:
        raise ValueError(f"OPTIFEM_{name} must be between 1 and {maximum}.")
    return value
