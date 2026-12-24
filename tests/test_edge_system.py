"""Numerical checks for three-dimensional Maxwell assembly and solution."""

import numpy as np
import pytest
from optifem_studio.builder import calculate


def test_cylinder_refinement():
    """Verify that the finer host grid increases fitted resolution in the cylinder."""
    counts = []
    for n in (6, 8, 10):
        project = dict(format=3, physics="scattering", grid=[n] * 3, size=[1.2] * 3, wavelength=1, bg=dict(n=1, loss=0), items=[dict(kind="cylinder", op="layer", center=[0] * 3, size=[0.4, 0.4, 0.6], mat=dict(n=1.45, loss=0))])
        data = calculate(project=project, solve=False)
        counts.append(sum(data["labels"]))
        assert data["localTargets"][0] <= 1 / (1.45 * 8)
    assert counts[0] < counts[1] < counts[2]
    assert data["quality"]["total"] > 16000
    assert abs(np.dot(data["labels"], data["volumes"]) / (np.pi * 0.04 * 0.6) - 1) < 0.01
