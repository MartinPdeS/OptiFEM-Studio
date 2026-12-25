"""Goal monitoring on successively refined Studio projects."""

from copy import deepcopy
from math import gcd
from OptiFEM import __version__ as engine_version
from ._version import __version__ as studio_version
import numpy as np
from .builder import calculate


def _cell_scores(*, result, field):
    """Integrate squared normal flux jumps over interior facets by cell.

    Parameters
    ----------
    result : dict
        Solved simplex mesh with coordinates in µm and one label per cell.
    field : dict
        Flux samples of shape (cells, dimension) in SI units.

    Returns
    -------
    ndarray
        Relative marking weights indexed by element. These are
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
    # Avoid magnifying roundoff in a spatially constant field.
    scale = np.linalg.norm(vectors, axis=1).max()
    jumps[np.abs(jumps) <= 1e-10 * scale * measures] = 0
    # Scale the facet integral by a characteristic facet length. Split
    # each interior contribution equally between the adjacent elements.
    lengths = measures ** (1 / (dimension - 1))
    weights = 0.5 * lengths * jumps**2 / measures
    return np.bincount(np.concatenate((first, second)), weights=np.tile(weights, 2), minlength=len(cells))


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
    wave=volume and project["physics"]=="wave"
    scattering=volume and project["physics"]=="scattering"
    if scattering and quantity!="Scattering (µm²)":
        raise ValueError("Monitor Scattering (µm²) to check optical cross sections.")
    if wave and quantity!="Transmission":
        raise ValueError("Monitor Transmission to verify both complex ports.")
    if project.get("equations") or project.get("transient") or (
        project["physics"] not in ("heat", "current", "joule", "static","wave","scattering") if volume else project["physics"]["optical"]
    ):
        raise ValueError("Choose steady heat, electrostatics, DC, Joule heating guide transmission or scattering.")
    if any(isinstance(target, dict) and "meshId" in target for target in project.get("contacts", {}).values()):
        raise ValueError("Use named surfaces before refining. Triangle IDs change with the mesh.")
    model = deepcopy(project)
    accepted = None
    history = []
    reason = "Level limit reached"
    step = "Baseline"
    for level in range(levels):
        if progress:
            progress(stage=f"Mesh {level + 1}/{levels} · {step}")
        # If a jump in resolution is too expensive, bisect the requested
        # spacing change before giving up. Never coarsen the accepted mesh.
        for attempt in range(3):
            try:
                peak_goal = volume and model.get("adaptiveTarget") and model["physics"] == "heat" and quantity in ("Peak above sink (K)", "Peak temperature (K)") and level%2 == 0 and level+1 < levels
                if peak_goal:
                    result = calculate(project=model, solve=True, progress=progress, peak_goal=True)
                else:
                    result = calculate(project=model, solve=True, progress=progress)
                weights = result.pop("_goalWeights", None)
                break
            except ValueError as error:
                if accepted is None or not any(text in str(error) for text in ("tetrahedra", "bricks", "triangles", "budget", "anchors", "reduce the resolution")):
                    raise
                if scattering or (wave and model.get("pml")) or model.get("bisections") or attempt == 2:
                    reason = "Mesh limit reached"
                    break
                previous_model = accepted["model"]
                if volume:
                    model["grid"] = [(old + new) // 2 for old, new in zip(previous_model["grid"], model["grid"])]
                    for index, item in enumerate(model["items"]):
                        if item.get("meshSize"):
                            original = previous_model["items"][index].get("meshSize") or accepted["data"]["localTargets"][index]
                            if not original:
                                original = float(max(np.divide(previous_model["size"], previous_model["grid"])))
                            item["meshSize"] = (item["meshSize"] + original) / 2
                else:
                    model["study"]["res"] = (previous_model["study"]["res"] + model["study"]["res"]) // 2
                    for old, item in zip(previous_model["items"], model["items"]):
                        if item.get("refinement", 1) != old.get("refinement", 1):
                            item["refinement"] = old.get("refinement", 1)
                if model == previous_model or (not volume and model["study"]["res"] == previous_model["study"]["res"]):
                    reason = "Mesh limit reached"
                    break
                if progress:
                    progress(stage=f"Mesh {level + 1}/{levels} · Reducing refinement to fit")
        if reason == "Mesh limit reached":
            break
        metrics = dict(result["metrics" if volume else "observables"])
        if quantity not in metrics or not np.isfinite(metrics[quantity]):
            raise ValueError("Choose an available finite study quantity.")
        value = float(metrics[quantity])
        count = len(result["cells"])
        change = None
        if history:
            if count <= history[-1]["elements"] and not (scattering and model.get("order",1)>history[-1]["order"]):
                reason = "No additional elements"
                break
            previous = history[-1]["value"]
            if value:
                change = 100 * abs(value - previous) / abs(value)
                if not np.isfinite(change):
                    change = None
        row=dict(elements=count,value=value,change=change,step=step)
        if volume:
            row.update(grid=list(model["grid"]),quality=result["quality"]["minimum"],total=result["quality"]["total"])
        if wave:
            row.update(ports=result["ports"],pml=model["pml"],residual=metrics["Relative residual"],warnings=result["linearSolve"].get("warnings",[]))
            if history:
                # The incident amplitude is one. Absolute complex differences
                # preserve phase and remain defined at a reflection zero.
                row["change"]=100*max(abs(complex(*result["ports"][port])-complex(*history[-1]["ports"][port])) for port in ("S11","S21"))
        if scattering:
            areas=[float(metrics[name+" (µm²)"]) for name in ("Scattering","Absorption","Extinction")]
            row.update(order=model.get("order",1),areas=areas, mismatch=metrics["Energy mismatch (%)"], residual=metrics["Relative residual"], shell=model.get("shell",2))
            if history:
                scale=max(abs(areas[2]),areas[0]+areas[1])
                row["change"]=100*max(abs(a-b) for a,b in zip(areas,history[-1]["areas"]))/scale if scale>0 else None
        history.append(row)
        accepted = dict(model=model, data=result)
        thermal = "temperature" in quantity.lower() or "sink" in quantity.lower()
        target_field = "Heat flux" if thermal else "Current density"
        flux = next((f for f in result["fields"] if f["name"] == target_field), None)
        if flux is None and not thermal:
            flux = next((f for f in result["fields"] if f["name"] == "Electric displacement"), None)
        indicators = _cell_scores(result=result, field=flux) if flux else None
        jumps = indicators
        if result.get("goalFallback"):
            history[-1]["marking"] = result["goalFallback"]
        if indicators is not None and weights is not None and np.any(weights):
            # Keep a global floor so smooth dual regions still receive marks.
            indicators = indicators * (0.05 + 0.95 * weights)
            history[-1]["marking"] = "Peak temperature adjoint"
        if len(history) >= 3 and (not scattering or history[-3]["order"]==row["order"]) and all(row["change"] is not None and row["change"] <= tolerance for row in history[-2:]):
            if scattering and any(level_row["mismatch"]>tolerance or 100*level_row["residual"]>tolerance for level_row in history[-2:]):
                if level==levels-1:
                    reason="Optical balance or residual above target"
                    break
            else:
                reason = "Check port modes" if wave and row["warnings"] else "Target met"
                break
        if level == levels - 1:
            break
        model = deepcopy(model)
        if scattering:
            if model.get("hp") and row["order"]==1 and row["mismatch"]>tolerance:
                model["order"]=2
                step="Local second order"
                continue
            # Increase resolution in proportion to the shell count so the
            # absorbing boundary stays at the same physical distance.
            shell=model.get("shell",2)
            stride=shell//gcd(shell,*model["grid"])
            if shell+stride>6:
                reason="Absorber resolution limit reached"
                break
            model["shell"]=shell+stride
            model["grid"]=[n*(shell+stride)//shell for n in model["grid"]]
            for item in model["items"]:
                if item.get("meshSize"):
                    item["meshSize"]*=shell/(shell+stride)
            step="Global"
            continue
        if volume and not wave and (model.get("adaptiveTarget") or model.get("bisections")):
            if len(model.get("bisections", [])) >= 8:
                reason = "Level limit reached"
                break
            selection = "all"
            step = "Global"
            if level % 2 == 0 and indicators is not None and indicators.sum() > 0:
                ranking = np.argsort(-indicators, kind="stable")
                limit = np.searchsorted(np.cumsum(indicators[ranking]), indicators.sum() / 2) + 1
                selection = ranking[:min(limit, 1500)].tolist()
                step = f"Local · {len(selection)} cells"
            model.setdefault("bisections", []).append(dict(mesh=result["meshId"], cells=selection))
            continue
        # Re-evaluate the dominant regions after each solve. Alternate with
        # global refinement so untouched background cannot mask sensitivity.
        if indicators is not None and model["items"] and level % 2 == 0:
            scores = np.bincount(result["labels"], weights=indicators)
            indices = [i for i, item in enumerate(model["items"]) if item["op"] == "layer"]
            candidates = [(scores[label], index) for ordinal, index in enumerate(indices, 1)
                          if (label := ordinal if volume else index + 1) < len(scores)]
            marked = []
            captured = 0.0
            target = 0.5 * scores.sum()
            cutoff = 0.0
            for score, index in sorted(candidates, reverse=True):
                if score <= 0 or score < cutoff or scores[0] > target:
                    break
                item = model["items"][index]
                if volume:
                    base = float(max(np.divide(model["size"], model["grid"])))
                    item["meshSize"] = 0.7 * (item.get("meshSize") or result["localTargets"][index] or base)
                elif item.get("refinement", 1) < 4:
                    item["refinement"] = item.get("refinement", 1) + 1
                else:
                    continue
                marked.append(item.get("name", str(index + 1)))
                captured += score
                if captured >= target and not cutoff:
                    # Include nearly tied partners of symmetric structures.
                    cutoff = 0.99 * score
            if marked:
                step = "Local · " + ", ".join(marked)
                continue
        step = "Global"
        if volume:
            axis_limit = 72 if model.get("compute") == "cpu" and not (wave or scattering or model.get("structural") or model.get("transient") or model.get("equations") or model.get("feedback") is not None) else 48
            if any(n >= axis_limit for n in model["grid"]):
                reason = "Axis limit reached"
                break
            previous_z=model["grid"][2]
            model["grid"] = [min(axis_limit, int(np.ceil(n * 1.25))) for n in model["grid"]]
            if wave and model["pml"]:
                # Preserve the physical absorber depth exactly on integer grids.
                divisor=gcd(previous_z,model["pml"])
                stride=previous_z//divisor
                multiplier=(model["grid"][2]+stride-1)//stride
                model["grid"][2]=stride*multiplier
                model["pml"]=model["pml"]//divisor*multiplier
                if model["pml"]>16 or model["grid"][2]>48:
                    reason="Absorber resolution limit reached"
                    break
            for item in model["items"]:
                if item.get("meshSize"):
                    item["meshSize"] *= 0.8
        else:
            resolution = model["study"]["res"]
            if resolution >= 256:
                reason = "Resolution limit reached"
                break
            model["study"]["res"] = min(256, int(np.ceil(resolution * 1.4)))
    if jumps is not None:
        data = accepted["data"]
        # Normalize only within the accepted mesh. Percent of peak is a
        # spatial diagnostic, never a percentage error in the observable.
        peak = jumps.max()
        relative = 100 * np.sqrt(jumps / peak) if peak else np.zeros_like(jumps)
        field = dict(name="Flux jump indicator", unit="%", values=relative.tolist())
        if volume:
            cells = np.asarray(data["cells"])
            volumes = np.asarray(data["volumes"])
            field["cellValues"] = field["values"]
            field["values"] = (np.bincount(cells.ravel(), weights=np.repeat(relative * volumes, 4))
                               / np.bincount(cells.ravel(), weights=np.repeat(volumes, 4))).tolist()
        data["fields"].append(field)
    accepted["data"]["refinement"] = dict(quantity=quantity,tolerance=tolerance,history=history,reason=reason,
        criterion="Maximum complex S11 or S21 change as % of incident amplitude" if wave else "Largest cross-section change relative to total power cross section, energy mismatch and residual (%)" if scattering else "Relative observable change (%)",
        versions=dict(engine=engine_version,studio=studio_version),passed=reason=="Target met")
    return accepted
