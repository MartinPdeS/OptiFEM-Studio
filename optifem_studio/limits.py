"""Numerical budgets shared with the bundled client."""

import json
from importlib.resources import files

_limits = json.loads(files(__package__).joinpath("limits.json").read_text(encoding="utf-8"))
OPTICAL_ORDER_BUDGET = _limits["opticalOrderBudget"]
HISTORY_SAMPLES = _limits["historySamples"]
POOR_QUALITY = _limits["poorQuality"]
