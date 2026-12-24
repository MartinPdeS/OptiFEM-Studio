"""Bounded periodic-cell studies for the digital laboratory."""

from functools import lru_cache
import numpy as np
import OptiFEM


@lru_cache(maxsize=3)
def _spectrum(*, cell, index, cutoff):
    """Cache eigensystems independently of the selected mode and plane."""
    grid = (np.arange(24) + 0.5) / 24
    x, y, z = np.meshgrid(grid, grid, grid, indexing="ij")
    sphere = (x - 0.5) ** 2 + (y - 0.5) ** 2 + (z - 0.5) ** 2 < 0.32**2
    if cell == "Woodpile":
        layer = np.floor(4 * z)
        transverse = np.where(layer % 2 == 0, x, y)
        solid = (transverse + 0.125 + 0.25 * (layer >= 2)) % 0.5 < 0.25
    elif cell == "Air pore":
        solid = ~sphere
    else:
        solid = sphere
    corners = np.array([[0, 0, 0], [0.5, 0, 0], [0.5, 0.5, 0], [0, 0, 0], [0.5, 0.5, 0.5], [0.5, 0, 0]])
    path = np.vstack([*np.linspace(corners[:-1], corners[1:], 4, endpoint=False, axis=1), corners[-1]])
    return OptiFEM.solve_bloch_3d(periods=[1e-6] * 3, permittivity=np.where(solid, index**2, 1.0), wavevectors=path, bands=8, cutoff=cutoff)


def study_bands(*, project):
    """Return normalized bands and a selected mode on a 24³ cell grid.

    Parameters
    ----------
    project : dict
        Cell, material index, plane-wave cutoff and zero-based mode indices.

    Returns
    -------
    dict
        Dimensionless frequencies, sampled path distances, field magnitudes
        in SI and dielectric mask in xyz order. Gamma static modes omit E.
    """
    if not hasattr(OptiFEM, "solve_bloch_3d"):
        raise ValueError("Update OptiFEM to run 3D bands.")
    if not isinstance(project, dict):
        raise ValueError("Provide a periodic cell.")
    cell = project.get("cell", "Woodpile")
    index = project.get("index", 3.4)
    point, band, cutoff = (project.get(key, default) for key, default in (("point", 4), ("band", 1), ("cutoff", 1)))
    if cell not in ("Woodpile", "Sphere", "Air pore") or type(index) not in (int, float) or not 1 <= index <= 5:
        raise ValueError("Choose a cell and real refractive index from 1 to 5.")
    if any(type(number) is not int for number in (point, band, cutoff)) or not (0 <= point <= 20 and 0 <= band < 8 and cutoff in (1, 2)):
        raise ValueError("Invalid path point, band or cutoff.")
    solution = _spectrum(cell=cell, index=index, cutoff=cutoff)
    frequency = solution.frequency * 1e-6 / 299792458
    fields = {}
    if frequency[point, band] > 0:
        electric, magnetic = solution.fields(index=point, band=band)
        for label, field in (("E", electric), ("H", magnetic)):
            fields[label] = np.linalg.norm(field, axis=-1).ravel().round(7).tolist()
    distance = np.r_[0, np.cumsum(np.linalg.norm(np.diff(solution.wavevectors, axis=0), axis=1))]
    return dict(path=distance.tolist(), vectors=solution.wavevectors.tolist(), frequency=frequency.tolist(), fields=fields, material=(solution.permittivity > 1).astype(int).ravel().tolist(), residual=float(solution.residual[point, band]))
