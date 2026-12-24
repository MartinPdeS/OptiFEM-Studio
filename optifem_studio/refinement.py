"""Goal monitoring on successively refined Studio projects."""

from copy import deepcopy
import numpy as np
from .builder import calculate


def _region_scores(*, result, field):
    """Integrate squared normal flux jumps over interior facets by region.

    Parameters
    ----------
    result : dict
        Solved simplex mesh with coordinates in µm and one label per cell.
    field : dict
        Flux samples of shape (cells, dimension) in SI units.

    Returns
    -------
    ndarray
        Relative marking weights indexed by material label. These are
        indicators for choosing a region, not bounds on the output error.
    """
    cells = np.asarray(result["cells"])
    points = np.asarray(result["points"])
    dimension = points.shape[1]
    vectors = np.asarray(field.get("planar", field.get("vectors")))
    facets = np.concatenate([np.delete(cells, axis, axis=1) for axis in range(dimension + 1)])
    facets.sort(axis=1)
    order = np.lexsort(facets.T)
    shared = np.flatnonzero(np.all(facets[order[:-1]] == facets[order[1:]], axis=1))
    first, second = order[shared] % len(cells), order[shared + 1] % len(cells)
    vertices = points[facets[order[shared]]]
    edge = vertices[:, 1] - vertices[:, 0]
    normals = (np.column_stack((-edge[:, 1], edge[:, 0])) if dimension == 2
               else np.cross(edge, vertices[:, 2] - vertices[:, 0]) / 2)
    measures = np.linalg.norm(normals, axis=1)
    jumps = np.einsum("ij,ij->i", vectors[first] - vectors[second], normals)
    weights = jumps**2 / measures
    labels = np.asarray(result["labels"])
    return np.bincount(np.concatenate((labels[first], labels[second])), weights=np.tile(weights, 2))


def refine_study(*, project, quantity, tolerance=1.0, levels=4, progress=None):
    """Track a steady scalar observable across up to five fitted meshes.

    Parameters
    ----------
    project : dict
        Resolved Studio inputs, in editor units. The original is preserved.
    quantity : str
        Exact name of a numeric observable, including its unit.
    tolerance : float
        Maximum successive change in percent, relative to the finer value.
    levels : int
        Number of solves including the baseline, between three and five.
    progress : callable, optional
        Receives solver stages as keyword arguments.

    Returns
    -------
    dict
        Final resolved model and solved data with a refinement history.
        Two successive small changes, including a global step, indicate
        stability only for this observable and sequence of meshes.
    """
    if type(levels) is not int or not 3 <= levels <= 5 or type(tolerance) not in (int, float) or not 0 < tolerance <= 25:
        raise ValueError("Choose 3–5 levels and a change target above 0 and at most 25%.")
    volume = project["format"] == 3
    if project.get("equations") or project.get("transient") or (
        project["physics"] not in ("heat", "current", "joule", "static") if volume else project["physics"]["optical"]
    ):
        raise ValueError("Choose steady heat, electrostatics, DC or Joule heating.")
    if any(isinstance(target, dict) and "meshId" in target for target in project.get("contacts", {}).values()):
        raise ValueError("Use named surfaces before refining. Triangle IDs change with the mesh.")
    model = deepcopy(project)
    history = []
    reason = "Level limit reached"
    step = "Baseline"
    for level in range(levels):
        if progress:
            progress(stage=f"Mesh {level + 1}/{levels} · {step}")
        try:
            result = calculate(project=model, solve=True, progress=progress)
        except ValueError as error:
            if not history or not any(text in str(error) for text in ("tetrahedra", "bricks", "triangles", "budget", "anchors")):
                raise
            reason = "Mesh limit reached"
            break
        metrics = dict(result["metrics" if volume else "observables"])
        if quantity not in metrics or not np.isfinite(metrics[quantity]):
            raise ValueError("Choose an available finite study quantity.")
        value = float(metrics[quantity])
        count = len(result["cells"])
        change = None
        if history:
            if count <= history[-1]["elements"]:
                reason = "No additional elements"
                break
            previous = history[-1]["value"]
            if value:
                change = 100 * abs(value - previous) / abs(value)
                if not np.isfinite(change):
                    change = None
        history.append(dict(elements=count, value=value, change=change, step=step))
        accepted = dict(model=model, data=result)
        if len(history) >= 3 and all(row["change"] is not None and row["change"] <= tolerance for row in history[-2:]):
            reason = "Target met"
            break
        if level == levels - 1:
            break
        model = deepcopy(model)
        # Alternate regional and global changes to avoid declaring stability
        # while a coarse background or a remote interface never changes.
        thermal = "temperature" in quantity.lower() or "sink" in quantity.lower()
        target_field = "Heat flux" if thermal else "Current density"
        flux = next((f for f in result["fields"] if f["name"] == target_field), None)
        if flux is None and not thermal:
            flux = next((f for f in result["fields"] if f["name"] == "Electric displacement"), None)
        if flux and model["items"] and level % 2 == 0:
            scores = _region_scores(result=result, field=flux)
            indices = [i for i, item in enumerate(model["items"]) if item["op"] == "layer"]
            candidates = [(scores[label], index) for ordinal, index in enumerate(indices, 1)
                          if (label := ordinal if volume else index + 1) < len(scores)]
            score, index = max(candidates, default=(0, 0))
            if score > 0 and score >= scores[0]:
                item = model["items"][index]
                if volume:
                    base = float(max(np.divide(model["size"], model["grid"])))
                    item["meshSize"] = 0.7 * (item.get("meshSize") or result["localTargets"][index] or base)
                elif item.get("refinement", 1) < 4:
                    item["refinement"] = item.get("refinement", 1) + 1
                else:
                    score = 0
                if score:
                    step = "Local · " + item.get("name", str(index + 1))
                    continue
        step = "Global"
        if volume:
            if any(n >= 48 for n in model["grid"]):
                reason = "Axis limit reached"
                break
            model["grid"] = [min(48, int(np.ceil(n * 1.25))) for n in model["grid"]]
            for item in model["items"]:
                if item.get("meshSize"):
                    item["meshSize"] *= 0.8
        else:
            resolution = model["study"]["res"]
            if resolution >= 64:
                reason = "Resolution limit reached"
                break
            model["study"]["res"] = min(64, int(np.ceil(resolution * 1.4)))
    accepted["data"]["refinement"] = dict(quantity=quantity, tolerance=tolerance, history=history, reason=reason)
    return accepted
