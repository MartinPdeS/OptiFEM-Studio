"""Goal monitoring on successively refined Studio projects."""

from copy import deepcopy
from dataclasses import dataclass
from math import gcd
import OptiFEM
from OptiFEM import __version__ as engine_version
from ._version import __version__ as studio_version
import numpy as np
from .builder import calculate
from .verification_plan import grid_estimate, uniform_scalar
from .limits import OPTICAL_RESOLUTION_MAX, SCALAR_RESOLUTION_MAX, REFINEMENT_MAX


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
    normals = (
        np.column_stack((-edge[:, 1], edge[:, 0]))
        if dimension == 2
        else np.cross(edge, vertices[:, 2] - vertices[:, 0]) / 2
    )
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


def _planar_scores(*, result, project, quantity):
    """Score triangle edges by normalized field jumps, interface contrast and wall shear."""
    cells = np.asarray(result["cells"])
    fields = result["fields"]
    labels = np.asarray(result["labels"])
    edges = np.concatenate([cells[:, [i, (i + 1) % 3]] for i in range(3)])
    edges.sort(axis=1)
    order = np.lexsort(edges.T)
    shared = np.flatnonzero(np.all(edges[order[:-1]] == edges[order[1:]], axis=1))
    first, second = order[shared] % len(cells), order[shared + 1] % len(cells)
    samples = []
    flow = project.get("flow")
    if flow:
        velocity = np.asarray(fields[0]["planar"])
        # Tangential velocity changes across an edge highlight shear layers.
        centers = np.asarray(result["points"])[cells].mean(axis=1)
        separation = centers[second] - centers[first]
        difference = velocity[second] - velocity[first]
        shear = (separation[:, 0] * difference[:, 1] - separation[:, 1] * difference[:, 0]) / np.sum(
            separation**2, axis=1
        )
        samples.extend((velocity, fields[1]["values"]))
        if len(fields) > 2:
            samples.append(fields[2]["values"])
    elif project.get("transient"):
        samples.extend((fields[0]["values"], fields[1]["values"]))
    elif project.get("equations"):
        samples.extend(field["values"] for field in fields)
    elif quantity == "Mode splitting":
        # Both polarizations contribute. Their sum is invariant under a
        # unitary rotation of an unresolved pair of normalized modes.
        pair = [np.asarray(field["values"]) for field in fields if field["name"] in ("Mode 1 · |E|²", "Mode 2 · |E|²")]
        if len(pair) != 2:
            raise ValueError("Select two optical modes to refine their splitting.")
        samples.append(pair[0] + pair[1])
    else:
        mode = quantity.split()[1] if quantity.startswith("Mode ") else "1"
        samples.append(next(field["values"] for field in fields if field["name"] == f"Mode {mode} · |E|²"))
    weights = (labels[first] != labels[second]).astype(float)
    if flow:
        weights += (shear / max(np.abs(shear).max(), 1e-30)) ** 2
    for sample in samples:
        values = np.asarray(sample).reshape(len(cells), -1)
        scale = np.ptp(values, axis=0).max()
        if scale > 1e-12 * np.abs(values).max():
            weights += np.sum(((values[first] - values[second]) / scale) ** 2, axis=1)
    scores = np.bincount(np.concatenate((first, second)), weights=np.tile(weights, 2), minlength=len(cells))
    if flow:
        # Speed is prescribed zero at solid walls, including obstacle edges.
        boundary = np.ones(len(edges), dtype=bool)
        boundary[order[shared]] = boundary[order[shared + 1]] = False
        vertices = np.asarray(result["points"])[edges[boundary]]
        wall = np.abs(vertices.mean(axis=1)[:, 0]) < project["w"] * (0.5 - 1e-9)
        owners = np.flatnonzero(boundary)[wall] % len(cells)
        speed = np.asarray(fields[0]["values"])
        np.add.at(scores, owners, (speed[owners] / max(speed.max(), 1e-30)) ** 2)
    return scores


def _path_change(*, coarse, fine, project):
    """Compare corresponding path samples and detector times as percentages of domain and duration."""
    indices = np.linspace(0, fine["last"], coarse["last"] + 1).round().astype(int)
    delta = np.asarray(fine["positions"])[indices] - np.asarray(coarse["positions"])
    error = np.max(np.abs(delta) / [project["w"], project["h"]])
    if "z" in fine:
        error = max(error, np.max(np.abs(np.asarray(fine["z"])[indices] - coarse["z"])) / project["flow"]["depth"])
    before, after = ({event[0]: event[1] for event in run.get("events", [])} for run in (coarse, fine))
    if before.keys() != after.keys():
        return 100.0
    timing = max((abs(after[key] - before[key]) for key in after), default=0) / fine["duration"]
    return float(100 * max(error, timing))


@dataclass(frozen=True, slots=True, kw_only=True)
class _RefinementTarget:
    """Fixed observation and physics across all candidate meshes."""

    quantity: str
    volume: bool
    planar: bool
    wave: bool
    scattering: bool
    optical: bool
    flow: bool
    particles: bool
    stochastic: bool


def refine_study(*, project, quantity, tolerance=1.0, levels=4, progress=None, on_level=None, plan=None):
    """Track a selected observable across successive fitted meshes.

    Parameters
    ----------
    project : dict
        Resolved Studio inputs, in editor units. The original is preserved.
    quantity : str
        Exact name of a numeric observable, including its unit.
    tolerance : float
        Maximum successive change in percent. Index studies check every tracked
        real index. Scattering checks each area against its own larger magnitude.
    levels : int
        Number of solves including the baseline, between three and ten.
    progress : callable, optional
        Receives solver stages as keyword arguments.
    on_level : callable, optional
        Receives a compact reading for each accepted spatial mesh.
    plan : VerificationPlan, optional
        Local interactive session for replay, solver fallback and uniform studies.

    Returns
    -------
    dict
        Final resolved model and solved data with a refinement history.
        Two successive small changes, including a global step, indicate
        stability only for this observable and sequence of meshes.
    """
    if (
        type(levels) is not int
        or not 3 <= levels <= REFINEMENT_MAX
        or type(tolerance) not in (int, float)
        or not 0 < tolerance <= 25
    ):
        raise ValueError(f"Choose 3–{REFINEMENT_MAX} levels and a change target above 0 and at most 25%.")
    volume = project["format"] == 3
    wave = volume and project["physics"] == "wave"
    scattering = volume and project["physics"] == "scattering"
    if not volume and project.get("workbench", {}).get("kind") == "ports":
        raise ValueError("Use the frozen mesh check in the port design report.")
    if scattering and quantity != "Scattering (µm²)":
        raise ValueError("Monitor Scattering (µm²) to check optical cross sections.")
    if wave and quantity != "Transmission":
        raise ValueError("Monitor Transmission to verify both complex ports.")
    if volume and (
        project["physics"] not in ("heat", "current", "joule", "static", "wave", "scattering", "fluid", "solid")
    ):
        raise ValueError("Choose a supported 3D physics model.")
    if any(isinstance(target, dict) and "meshId" in target for target in project.get("contacts", {}).values()):
        raise ValueError("Use named surfaces before refining. Triangle IDs change with the mesh.")
    model = deepcopy(project)
    uniform = plan is not None and plan.uniform
    if uniform and (not uniform_scalar(project) or levels != 4):
        raise ValueError("Use four uniform grids for a steady, unpartitioned scalar model.")
    flow = project.get("flow") if not volume else None
    transient = project.get("transient")
    optical = not volume and not project.get("equations") and project["physics"]["optical"]
    planar = not volume and bool(optical or flow or transient or project.get("equations"))
    branch = OptiFEM.ModeTracker(minimum_overlap=0.6) if optical else None
    particles = flow and flow.get("particles", 0) > 0
    stochastic = particles and flow.get("diameter") and flow.get("brownian")
    if flow and quantity not in (
        "Pressure drop (Pa)",
        "Peak speed (mm/s)",
        "Peak midplane speed (mm/s)",
        "Drag (µN/m)",
        "Lift (µN/m)",
        "Section drag coefficient",
    ):
        raise ValueError("Monitor pressure drop, peak speed or an enabled obstacle force for channel refinement.")
    evolution = project["equations"][0].get("evolution") if project.get("equations") else None
    time_study = evolution or transient or (flow if flow and flow["steps"] else None)
    if not volume and model.get("adaptiveMesh"):
        model["adaptiveTarget"] = tolerance
    target = _RefinementTarget(
        quantity=quantity,
        volume=volume,
        planar=planar,
        wave=wave,
        scattering=scattering,
        optical=bool(optical),
        flow=bool(flow),
        particles=bool(particles),
        stochastic=bool(stochastic),
    )
    accepted = None
    history = []
    reason = "Level limit reached"
    step = "Baseline"
    for level in range(levels):
        if progress:
            progress(stage=f"Mesh {level + 1}/{levels} · {step}")
        proposed_grid = model.get("grid")
        result = plan.lookup(model) if plan is not None else None
        reused = result is not None
        if reused:
            stop = stop_detail = None
            if progress:
                progress(stage="Reusing matching solution")
        else:
            result, stop, stop_detail = _solve_level(
                model=model,
                accepted=accepted,
                level=level,
                levels=levels,
                target=target,
                progress=progress,
                branch=branch,
                automatic=plan is not None,
                uniform=uniform,
            )
        if stop:
            reason = stop
            break
        if volume and model["physics"] == "solid" and model["grid"] != proposed_grid:
            step = "Global · intermediate mesh"
        weights = result.pop("_goalWeights", None)
        row, stop = _measure_level(
            model=model,
            result=result,
            target=target,
            step=step,
            history=history,
            accepted=accepted,
        )
        if stop:
            reason = stop
            break
        if plan is not None:
            row["reused"] = reused
            if wave or scattering:
                row["solver"] = model.get("linearSolver", "auto")
            plan.record(model, result, row)
        history.append(row)
        if on_level is not None:
            on_level({key: row[key] for key in ("step", "value", "elements", "change")})
        accepted = dict(model=model, data=result)
        indicators = _spatial_indicators(
            model=model,
            planar=planar,
            quantity=quantity,
            result=result,
        )
        jumps = indicators
        if result.get("goalFallback"):
            history[-1]["marking"] = result["goalFallback"]
        if indicators is not None and weights is not None and np.any(weights):
            # Keep a global floor so smooth dual regions still receive marks.
            indicators = indicators * (0.05 + 0.95 * weights)
            history[-1]["marking"] = "Peak temperature adjoint"
        if (
            len(history) >= (4 if uniform else 3)
            and (not scattering or history[-3]["order"] == row["order"])
            and all(row["change"] is not None and row["change"] <= tolerance for row in history[-2:])
        ):
            if (wave or scattering) and any(
                (scattering and level_row["mismatch"] > tolerance) or 100 * level_row["residual"] > tolerance
                for level_row in history[-2:]
            ):
                if level == levels - 1:
                    reason = "Port residual above target" if wave else "Optical balance or residual above target"
                    break
            elif wave and any(level_row["warnings"] for level_row in history[-2:]):
                if level == levels - 1:
                    reason = "Check port modes"
                    break
            else:
                reason = "Target met"
                break
        if level == levels - 1:
            break
        model = deepcopy(model)
        if uniform:
            step = "Global"
            if (volume and max(model["grid"]) > 24) or (
                not volume and model["study"]["res"] * 2 > SCALAR_RESOLUTION_MAX
            ):
                reason = "Axis limit reached"
                break
            if volume:
                model["grid"] = [2 * n for n in model["grid"]]
            else:
                model["study"]["res"] *= 2
            continue
        if scattering:
            if model.get("hp") and row["order"] == 1 and row["mismatch"] > tolerance:
                model["order"] = 2
                step = "Local second order"
                continue
            # Increase resolution in proportion to the shell count so the
            # absorbing boundary stays at the same physical distance.
            shell = model.get("shell", 2)
            stride = shell // gcd(shell, *model["grid"])
            if shell + stride > 6:
                reason = "Absorber resolution limit reached"
                break
            model["shell"] = shell + stride
            model["grid"] = [n * (shell + stride) // shell for n in model["grid"]]
            for item in model["items"]:
                if item.get("meshSize"):
                    item["meshSize"] *= shell / (shell + stride)
            step = "Global"
            continue
        if (
            volume
            and (model["physics"] not in ("fluid", "solid") or (model["physics"] == "solid" and indicators is not None))
            and not wave
            and not transient
            and not model.get("equations")
            and (model.get("adaptiveTarget") or model.get("bisections"))
        ):
            if len(model.get("bisections", [])) >= REFINEMENT_MAX - 1:
                reason = "Level limit reached"
                break
            selection = "all"
            step = "Global"
            if level % 2 == 0 and indicators is not None and indicators.sum() > 0:
                ranking = np.argsort(-indicators, kind="stable")
                limit = np.searchsorted(np.cumsum(indicators[ranking]), indicators.sum() / 2) + 1
                selection = ranking[: min(limit, 1500)].tolist()
                step = f"Local · {len(selection)} cells"
                if model["physics"] == "solid":
                    step = f"Traction jump · {len(selection)} cells"
            record = dict(mesh=result["meshId"], cells=selection)
            if selection != "all":
                flux = _target_flux(result=result, quantity=quantity)
                if flux:
                    # Store the relative tensors so reload and mesh preview
                    # reproduce the exact split without solving the parent.
                    metric = OptiFEM.flux_metric(
                        points=np.asarray(result["points"]) * 1e-6,
                        cells=result["cells"],
                        flux=flux["vectors"],
                        marked=selection,
                    )
                    record["metric"] = metric[:, *np.triu_indices(3)].tolist()
            model.setdefault("bisections", []).append(record)
            continue
        # Re-evaluate the dominant regions after each solve. Alternate with
        # global refinement so untouched background cannot mask sensitivity.
        # Graded layer grids retain all interface planes and grow globally.
        # Extra field strips would break the selected row progression.
        if planar and not model.get("layerGrading") and level % 2 == 0 and indicators.sum() > 0:
            centers = np.asarray(result["points"])[np.asarray(result["cells"])].mean(axis=1)
            strips = model.setdefault("adaptiveStrips", [[], []])
            previous_count = sum(map(len, strips))
            for axis, extent in enumerate((model["w"], model["h"])):
                bins = max(4, round(model["study"]["res"] * extent / max(model["w"], model["h"])))
                coords = centers[:, axis] / extent
                if flow and flow.get("turbulent") and axis == 1:
                    coords = np.arcsin(np.clip(2 * coords, -1, 1)) / np.pi
                indices = np.clip(((coords + 0.5) * bins).astype(int), 0, bins - 1)
                scores = np.bincount(indices, weights=indicators, minlength=bins)
                for index in np.argsort(-scores)[: max(1, bins // 4)]:
                    if scores[index] <= 0 or len(strips[axis]) >= 256:
                        break
                    seed = float(coords[np.flatnonzero(indices == index)[np.argmax(indicators[indices == index])]])
                    if seed not in strips[axis]:
                        strips[axis].append(seed)
            if sum(map(len, strips)) > previous_count:
                step = "Local · field gradients"
                continue
        if not planar and indicators is not None and model["items"] and level % 2 == 0:
            scores = np.bincount(result["labels"], weights=indicators)
            indices = [i for i, item in enumerate(model["items"]) if item["op"] == "layer"]
            candidates = [
                (scores[label], index)
                for ordinal, index in enumerate(indices, 1)
                if (label := ordinal if volume else index + 1) < len(scores)
            ]
            marked = []
            captured = 0.0
            score_target = 0.5 * scores.sum()
            cutoff = 0.0
            for score, index in sorted(candidates, reverse=True):
                if score <= 0 or score < cutoff or scores[0] > score_target:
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
                if captured >= score_target and not cutoff:
                    # Include nearly tied partners of symmetric structures.
                    cutoff = 0.99 * score
            if marked:
                step = "Local · " + ", ".join(marked)
                continue
        step = "Global"
        if volume:
            dynamic = (
                (model["physics"] == "solid" and model.get("solid", {}).get("tangentSolver") == "gmres")
                or (wave and model.get("linearSolver", "auto") in ("auto", "matrix_free", "auxiliary"))
                or (
                    model.get("compute") in ("cpu", "auto")
                    and not (
                        wave
                        or scattering
                        or model.get("transient")
                        or model.get("equations")
                        or model.get("feedback") is not None
                    )
                )
            )
            axis_limit = 2**31 - 1 if dynamic or scattering else 48
            if model.get("hardware") and model["grid"] == [22, 22, 22]:
                reason = "Finest supplied hardware mesh reached"
                break
            if model.get("windTunnel") == "motorBike" and model["grid"] == [40, 17, 17]:
                reason = "Finest supplied motorcycle mesh reached"
                break
            if any(n >= axis_limit for n in model["grid"]):
                reason = "Axis limit reached"
                break
            previous_z = model["grid"][2]
            model["grid"] = [min(axis_limit, int(np.ceil(n * 1.25))) for n in model["grid"]]
            if wave and model["pml"]:
                # Preserve the physical absorber depth exactly on integer grids.
                divisor = gcd(previous_z, model["pml"])
                stride = previous_z // divisor
                multiplier = (model["grid"][2] + stride - 1) // stride
                model["grid"][2] = stride * multiplier
                model["pml"] = model["pml"] // divisor * multiplier
                if model["pml"] > 16 or model["grid"][2] > axis_limit:
                    reason = "Absorber resolution limit reached"
                    break
            for item in model["items"]:
                if item.get("meshSize"):
                    item["meshSize"] *= 0.8
        else:
            resolution = model["study"]["res"]
            if (
                optical
                and model.get("adaptiveMesh")
                and dict(result["metrics"]).get("Optical interfaces") == "Quadratic"
            ):
                # A wavelength-driven mesh can already exceed the nominal
                # resolution. Advance past the realized background spacing.
                cells = np.asarray(result["cells"])
                triangles = np.asarray(result["points"])[cells[np.asarray(result["labels"]) == 0]]
                edges = np.linalg.norm(triangles - np.roll(triangles, 1, axis=1), axis=2)
                resolution = max(resolution, max(model["w"], model["h"]) / np.quantile(edges, 0.8))
            maximum = OPTICAL_RESOLUTION_MAX if optical else SCALAR_RESOLUTION_MAX
            if resolution >= maximum:
                reason = "Resolution limit reached"
                break
            model["study"]["res"] = min(maximum, int(np.ceil(resolution * 1.4)))
    temporal, reason = _check_time_grid(
        accepted=accepted,
        particles=particles,
        progress=progress,
        quantity=quantity,
        stochastic=stochastic,
        time_study=time_study,
        tolerance=tolerance,
        transient=transient,
        reason=reason,
    )
    if stochastic and reason == "Target met":
        reason = "Brownian paths need ensemble checks"
    if jumps is not None:
        data = accepted["data"]
        # Normalize only within the accepted mesh. Percent of peak is a
        # spatial diagnostic, never a percentage error in the observable.
        peak = jumps.max()
        relative = 100 * np.sqrt(jumps / peak) if peak else np.zeros_like(jumps)
        field = dict(
            name="Refinement indicator"
            if planar
            else "Traction jump indicator"
            if project["physics"] == "solid"
            else "Flux jump indicator",
            unit="%",
            values=relative.tolist(),
        )
        if volume:
            cells = np.asarray(data["cells"])
            volumes = np.asarray(data["volumes"])
            field["cellValues"] = field["values"]
            field["values"] = (
                np.bincount(cells.ravel(), weights=np.repeat(relative * volumes, 4))
                / np.bincount(cells.ravel(), weights=np.repeat(volumes, 4))
            ).tolist()
        if not (flow and flow["steps"]):
            data["fields"].append(field)
    if optical and len(history) >= 3:
        # Adaptive meshes generally lack a uniform refinement ratio. Report
        # observed sensitivity instead of extrapolating a continuum limit.
        recent = history[-2:]
        for name in recent[-1]["indexChanges"]:
            change = max(row["indexChanges"][name] for row in recent)
            accepted["data"]["metrics"].append([f"{name} · max change over last two refinements", f"{change:.3g}"])
    accepted["data"]["refinement"] = dict(
        quantity=quantity,
        tolerance=tolerance,
        history=history,
        reason=reason,
        temporal=temporal,
        criterion="Maximum change in total reflected or transmitted power (% of incident power)"
        if wave and model.get("guidedMode")
        else "Maximum complex S-matrix change as % of incident amplitude"
        if wave and model.get("twoPort")
        else "Maximum complex S11 or S21 change as % of incident amplitude"
        if wave
        else "Largest relative change across tracked real indices (%)"
        if optical and quantity.endswith(" Re(neff)")
        else "Largest individual cross-section change, energy mismatch and residual (%)"
        if scattering
        else "Largest change in observable, speed, paths or crossing times (%)"
        if particles and not stochastic
        else "Maximum change in observable, mean and peak speed (%)"
        if flow
        else "Peak change relative to excursion from initial temperature (%)"
        if volume and transient and quantity in ("Final peak temperature (K)", "Peak over time (K)")
        else "Maximum relative mean change and equation residual (%)"
        if project.get("equations")
        else "Relative observable change (%)",
        versions=dict(engine=engine_version, studio=studio_version),
        passed=reason == "Target met",
    )
    if uniform:
        accepted["data"]["refinement"]["estimate"] = grid_estimate(history)
    if stop_detail:
        accepted["data"]["refinement"]["stopDetail"] = stop_detail
    return accepted


def _target_flux(*, result, quantity):
    """Select the solved flux corresponding to the requested observable."""
    thermal = "temperature" in quantity.lower() or "sink" in quantity.lower()
    target_field = "Heat flux" if thermal else "Current density"
    flux = next((f for f in result["fields"] if f["name"] == target_field), None)
    if flux is None and not thermal:
        flux = next((f for f in result["fields"] if f["name"] == "Electric displacement"), None)
    return flux


def _spatial_indicators(*, model, planar, quantity, result):
    """Select the local flux, solid traction jump or planar residual."""
    if "_tractionScores" in result:
        return np.asarray(result.pop("_tractionScores"))
    flux = _target_flux(result=result, quantity=quantity)
    indicators = (
        _planar_scores(result=result, project=model, quantity=quantity)
        if planar
        else _cell_scores(result=result, field=flux)
        if flux
        else None
    )
    return indicators


def _check_time_grid(*, accepted, particles, progress, quantity, stochastic, time_study, tolerance, transient, reason):
    """Double time resolution independently on the accepted spatial mesh."""
    temporal = []
    if time_study:
        # Vary only the time grid on the last accepted mesh. Preserve the
        # requested playback and the spatial history for direct comparison.
        equations = accepted["model"].get("equations")
        key = "transient" if transient else "flow"
        coarse = accepted["data"]
        steps = time_study["steps"]
        limit = 200 if transient or equations else 40
        checked = False
        for _ in range(2):
            if 2 * steps > limit:
                break
            candidate = deepcopy(accepted["model"])
            if equations:
                candidate["equations"][0]["evolution"]["steps"] = 2 * steps
            else:
                candidate[key]["steps"] = 2 * steps
            if progress:
                progress(stage=f"Time check · {2 * steps} steps")
            try:
                fine = calculate(project=candidate, solve=True, progress=progress)
            except ValueError as error:
                if not any(
                    term in str(error)
                    for term in ("triangles", "time steps", "startup steps", "mesh resolution", "field samples")
                ):
                    raise
                break
            error = 0.0
            if equations:
                # Compare every final field on the same spatial mesh.
                for field, reference in zip(coarse["fields"], fine["fields"], strict=True):
                    a, b = np.asarray(field["values"]), np.asarray(reference["values"])
                    scale = max(np.abs(a).max(), np.abs(b).max())
                    if scale:
                        error = max(error, float(100 * np.max(np.abs(b - a)) / scale))
            else:
                for index in range(1 if transient else len(fine["channel"]["frames"][0])):
                    if transient:
                        a, b = (np.asarray(run["timeline"]["samples"][0]) for run in (coarse, fine))
                    else:
                        a, b = (
                            np.array([frame[index]["values"] for frame in run["channel"]["frames"]])
                            for run in (coarse, fine)
                        )
                    scale = np.ptp(b) if transient or index else np.abs(b).max()
                    if scale > 1e-12 * np.abs(b).max():
                        error = max(error, float(100 * np.max(np.abs(b[::2] - a)) / scale))
            if particles and not stochastic:
                error = max(error, _path_change(coarse=coarse["channel"], fine=fine["channel"], project=candidate))
            metrics = fine["metrics"] if candidate["format"] == 3 else fine["observables"]
            temporal.append(dict(steps=2 * steps, change=error, value=dict(metrics)[quantity]))
            if error <= tolerance:
                checked = True
                break
            # Keep the original spatial study intact. A finer time grid
            # requires a fresh spatial check before claiming convergence.
            coarse = fine
            steps *= 2
        if reason == "Target met" and (not checked or len(temporal) > 1):
            reason = "Increase time steps" if temporal else "Time check exceeds budget"
    return temporal, reason


def _solve_level(*, model, accepted, level, levels, target, progress, branch, automatic=False, uniform=False):
    """Retry a proposed mesh within budget while leaving the accepted mesh intact."""
    volume, wave, scattering = target.volume, target.wave, target.scattering
    optical, quantity = target.optical, target.quantity
    # Bisect a failed refinement without changing the load or solver tolerances.
    # Only a converged mesh with additional elements can enter the history.
    for attempt in range(3):
        try:
            peak_goal = (
                volume
                and model.get("adaptiveTarget")
                and not model.get("transient")
                and not model.get("equations")
                and model["physics"] == "heat"
                and quantity in ("Peak above sink (K)", "Peak temperature (K)")
                and level % 2 == 0
                and level + 1 < levels
            )
            if peak_goal:
                result = calculate(project=model, solve=True, progress=progress, peak_goal=True)
            elif optical:
                result = calculate(project=model, solve=True, progress=progress, branch=branch)
            else:
                result = calculate(project=model, solve=True, progress=progress)
            return result, None, None
        except OptiFEM.ModeSweepError:
            if accepted and optical:
                return None, "Optical mode changed", None
            raise
        except (ValueError, OptiFEM.ConvergenceError) as error:
            # A rejected direct allocation has not started the linear solve.
            # Replan the same physical grid with GMRES under the same budgets.
            if (
                automatic
                and scattering
                and attempt == 0
                and model.get("linearSolver", "auto") in ("auto", "direct")
                and "RAM estimate" in str(error)
                and "Choose GMRES" in str(error)
            ):
                model["linearSolver"] = "iterative"
                if progress:
                    progress(stage="Direct solve exceeds RAM budget · checking GMRES")
                continue
            if accepted is None:
                raise
            newton = isinstance(error, OptiFEM.ConvergenceError)
            if newton:
                if not (volume and model["physics"] == "solid" and "Finite strain Newton" in str(error)):
                    raise
            elif not any(
                text in str(error)
                for text in (
                    "tetrahedra",
                    "bricks",
                    "triangles",
                    "budget",
                    "anchors",
                    "reduce the resolution",
                    "Custom scalar RAM budget",
                    "Reduce mesh resolution",
                    "reduce mesh resolution",
                )
            ):
                raise
            if newton and getattr(error, "history", None):
                accepted["data"]["failedNewtonHistory"] = error.history
            reason = str(error) if newton else "Mesh limit reached"
            if (
                uniform
                or scattering
                or (wave and model.get("pml"))
                or model.get("bisections")
                or model.get("hardware")
                or model.get("windTunnel")
                or attempt == 2
            ):
                return None, reason, None if newton else str(error)
            previous_model = accepted["model"]
            if volume:
                model["grid"] = [(old + new) // 2 for old, new in zip(previous_model["grid"], model["grid"])]
                for index, item in enumerate(model["items"]):
                    if item.get("meshSize"):
                        original = (
                            previous_model["items"][index].get("meshSize") or accepted["data"]["localTargets"][index]
                        )
                        if not original:
                            original = float(max(np.divide(previous_model["size"], previous_model["grid"])))
                        item["meshSize"] = (item["meshSize"] + original) / 2
            else:
                model["study"]["res"] = (previous_model["study"]["res"] + model["study"]["res"]) // 2
                for old, item in zip(previous_model["items"], model["items"]):
                    if item.get("refinement", 1) != old.get("refinement", 1):
                        item["refinement"] = old.get("refinement", 1)
            if model == previous_model or (not volume and model["study"]["res"] == previous_model["study"]["res"]):
                return None, reason, None if newton else str(error)
            if progress:
                message = "Retrying intermediate mesh after Newton failure" if newton else "Reducing refinement to fit"
                progress(stage=f"Mesh {level + 1}/{levels} · {message}")


def _measure_level(*, model, result, target, step, history, accepted):
    """Compare like-for-like observables before accepting a higher resolution."""
    volume, wave, scattering = target.volume, target.wave, target.scattering
    optical, quantity, planar = target.optical, target.quantity, target.planar
    flow, particles, stochastic = target.flow, target.particles, target.stochastic
    metrics = dict(result["metrics" if volume else "observables"])
    if quantity not in metrics or not np.isfinite(metrics[quantity]):
        raise ValueError("Choose an available finite study quantity.")
    value = float(metrics[quantity])
    count = len(result["cells"])
    change = None
    if history:
        if count <= history[-1]["elements"] and not (scattering and model.get("order", 1) > history[-1]["order"]):
            return None, "No additional elements"
        previous = history[-1]["value"]
        if value:
            change = 100 * abs(value - previous) / abs(value)
            if not np.isfinite(change):
                change = None
    row = dict(elements=count, value=value, change=change, step=step)
    if planar:
        row["resolution"] = model["study"]["res"]
        if optical:
            row["overlap"] = min(result["tracking"]["confidence"])
            if accepted:
                prior = dict(accepted["data"]["observables"])
                row["indexChanges"] = {
                    name: abs(value - prior[name])
                    for name, value in metrics.items()
                    if name in prior and (name.endswith(" Re(neff)") or name == "Mode splitting")
                }
                if quantity.endswith(" Re(neff)"):
                    names = {name for name in prior if name.endswith(" Re(neff)")}
                    if names != {name for name in metrics if name.endswith(" Re(neff)")}:
                        return None, "Optical mode count changed"
                    if any(not np.isfinite(metrics[name]) or not metrics[name] for name in names):
                        return None, "Invalid optical index"
                    row["changes"] = {
                        name: 100 * row["indexChanges"][name] / abs(metrics[name]) for name in sorted(names)
                    }
                    row["change"] = max(row["changes"].values())
        if flow:
            # The turbulent channel prescribes pressure drop analytically.
            # Always check the velocity actually sampled on the mesh too.
            speed = max(result["fields"][0]["values"])
            row["peakSpeed"] = speed
            triangles = np.asarray(result["points"])[np.asarray(result["cells"])]
            areas = np.abs(np.linalg.det(triangles[:, 1:] - triangles[:, :1])) / 2
            row["meanSpeed"] = float(np.average(result["fields"][0]["values"], weights=areas))
            if history and change is not None:
                for metric in ("peakSpeed", "meanSpeed"):
                    difference = abs(row[metric] - history[-1][metric])
                    row["change"] = max(row["change"], 100 * difference / max(row[metric], 1e-30))
        if history and particles and not stochastic:
            row["pathChange"] = _path_change(coarse=accepted["data"]["channel"], fine=result["channel"], project=model)
            if change is not None:
                row["change"] = max(row["change"], row["pathChange"])
    if volume:
        row.update(grid=list(model["grid"]), quality=result["quality"]["minimum"], total=result["quality"]["total"])
    if (
        volume
        and model.get("transient")
        and quantity in ("Final peak temperature (K)", "Peak over time (K)")
        and history
    ):
        # Absolute Kelvin can hide changes that dominate the temperature rise.
        initial = model["transient"]["initial"]
        scale = max(abs(value - initial), abs(previous - initial))
        row["change"] = 100 * abs(value - previous) / scale if scale else None
    if model.get("equations"):
        # Planar display metrics are rounded to three significant digits.
        residual = metrics["Relative residual"] if volume else result["diagnostics"]["residuals"][0]
        row["residual"] = float(residual)
        if not np.isfinite(row["residual"]) or row["residual"] < 0:
            raise ValueError("Invalid equation residual.")
        if history and row["change"] is not None:
            row["change"] = max(row["change"], 100 * row["residual"])
    if wave:
        residuals = [metrics["Relative residual"]]
        if model.get("twoPort"):
            residuals.append(metrics["Reverse residual"])
        if not np.isfinite(residuals).all() or min(residuals) < 0:
            raise ValueError("Invalid port residual.")
        row.update(
            ports=result.get("ports"),
            pml=model["pml"],
            residual=max(residuals),
            warnings=result["linearSolve"].get("warnings", []),
        )
        if result.get("networkCheck"):
            row["networkCheck"] = result["networkCheck"]
            if not result["networkCheck"]["passed"]:
                row["warnings"] = [*row["warnings"], "Check reciprocity and coherent power."]
        if result.get("modal"):
            modal = result["modal"]
            row["channels"] = [modal["left"], len(modal["beta"]) - modal["left"]]
            if "names" in modal:
                row["portNames"] = modal["names"]
                row["portPowers"] = [metrics["Outgoing " + face + " (W)"] for face in model["portFaces"]]
                if history and row["portNames"] != history[-1]["portNames"]:
                    return None, "Propagating mode count changed"
            if history and row["channels"] != history[-1]["channels"]:
                return None, "Propagating mode count changed"
            # Modal phases can flip across meshes. Compare total powers.
            row["reflection"] = metrics["Reflection"]
            if history:
                row["change"] = 100 * max(
                    abs(value - history[-1]["value"]), abs(row["reflection"] - history[-1]["reflection"])
                )
                if "portPowers" in row:
                    row["change"] = max(
                        row["change"],
                        100 * max(abs(a - b) for a, b in zip(row["portPowers"], history[-1]["portPowers"])),
                    )
        elif history:
            # The incident amplitude is one. Absolute complex differences
            # preserve phase and remain defined at a reflection zero.
            row["change"] = 100 * max(
                abs(complex(*result["ports"][port]) - complex(*history[-1]["ports"][port])) for port in result["ports"]
            )
    if scattering:
        areas = [float(metrics[name + " (µm²)"]) for name in ("Scattering", "Absorption", "Extinction")]
        if not np.isfinite([*areas, metrics["Energy mismatch (%)"], metrics["Relative residual"]]).all():
            raise ValueError("Non-finite optical cross section, energy mismatch or residual.")
        row.update(
            order=model.get("order", 1),
            areas=areas,
            mismatch=metrics["Energy mismatch (%)"],
            residual=metrics["Relative residual"],
            shell=model.get("shell", 2),
        )
        if history:
            row["changes"] = {
                name: 100 * abs(a - b) / max(abs(a), abs(b)) if a or b else 0.0
                for name, a, b in zip(
                    ("Scattering", "Absorption", "Extinction"), areas, history[-1]["areas"], strict=True
                )
            }
            row["change"] = max(row["changes"].values()) if any(areas) else None
    return row, None
