"""Shared adapter for planar and volumetric resistivity feedback."""

import numpy as np

from ._inputs import _number


def solve_feedback(*, electrical, thermal, materials, labels, default_slope, **compute):
    """Expand material slopes (1/K) in element order and retain the solver's temperature defects (K).

    Label zero selects the background. An explicit zero disables feedback in
    that material. The two editors format the final metrics differently.
    """
    from OptiFEM.feedback import electrothermal

    default = _number(value=default_slope, low=-1, high=1)
    slopes = np.array([_number(value=material.get("alpha", default), low=-1, high=1) for material in materials])
    pair = electrothermal(electrical=electrical, thermal=thermal, resistivity_slope=slopes[labels], **compute)
    return pair.current, pair.temperature, list(pair.defects)
