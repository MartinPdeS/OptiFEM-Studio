"""Shared state for Studio solvers operating on a prepared tetrahedral mesh."""

from collections.abc import Callable
from dataclasses import dataclass
from functools import cached_property

import numpy as np
from OptiFEM import FunctionSpace

from ._inputs import _number
from .storage import samples as output_samples


def cell_property(media, labels, *, key, low=1e-12, high=1e15):
    """Validate once per material and expand to the full solver mesh, including absorbing layers."""
    return np.array([_number(value=material[key], low=low, high=high) for material in media])[labels]


@dataclass(frozen=True, kw_only=True)
class VolumeStudy:
    """Prepared mesh and mutable result buffers shared by the physics stages."""

    project: dict
    mesh: FunctionSpace
    labels: np.ndarray
    cells: np.ndarray
    points: np.ndarray
    keep: np.ndarray
    centers: np.ndarray
    physical: np.ndarray
    volumes: np.ndarray
    size: np.ndarray
    spacing: np.ndarray
    media: list
    progress: Callable | None
    result: dict

    def coefficient(self, *, key, low=1e-12, high=1e15):
        return cell_property(self.media, self.labels, key=key, low=low, high=high)

    @cached_property
    def _nodal_volumes(self):
        """One weight sum per visible node, shared by every cell field on this mesh."""
        return np.bincount(self.cells.ravel(), weights=np.repeat(self.volumes, 4))

    def display(self, *, name, unit, values, vectors=None, nodal=False):
        """Preserve cell samples for analysis and project to visible nodes for the viewer.

        Input fields use the full solver ordering. Cells and volumes here already
        exclude absorbing layers, and cell indices refer to the compact node array.
        """
        samples = np.asarray(values)
        if nodal:
            shown = samples[self.keep]
        else:
            samples = samples[self.physical]
            totals = self._nodal_volumes
            shown = np.bincount(self.cells.ravel(), weights=np.repeat(samples * self.volumes, 4)) / totals
        field = dict(name=name, unit=unit, values=output_samples(shown))
        if not nodal:
            field["cellValues"] = output_samples(samples)
        if vectors is not None:
            field["vectors"] = output_samples(vectors[self.physical])
        self.result["fields"].append(field)
