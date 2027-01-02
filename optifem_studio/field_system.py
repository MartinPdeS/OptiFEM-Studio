"""Compile and execute coupled scalar systems on a solved Studio mesh.

A stage is a simultaneous system. Edges between stages carry synchronized fields
in their declared units. No fields are read from an earlier run.
"""

from graphlib import CycleError, TopologicalSorter
import re
from time import perf_counter

import numpy as np
from OptiFEM import FunctionSpace
from OptiFEM.coupling import FieldTransfer

from ._inputs import _number
from ._resources import available_memory, scalar_capacity, scalar_memory, working_memory
from .equations import solve_equations
from .limits import EQUATION_MAX, HISTORY_SAMPLES
from .storage import samples


def compile_physics(project):
    """Return a JSON execution plan. Resolve native ports against the actual solve."""
    dimension = project.get("format")
    if dimension not in (2, 3):
        raise ValueError("Field systems require a section or volume.")
    native = next((key for key in ("composition", "analysis", "flow", "equations") if key in project), "physics")
    plan = dict(version=1, dimension=dimension, native=native, stages=[])
    if "fieldSystem" not in project:
        return plan
    system = project["fieldSystem"]
    if (
        not isinstance(system, dict)
        or set(system) - {"time", "refined", "feedback"} != {"version", "stages"}
        or type(system["version"]) is not int
        or system["version"] != 1
    ):
        raise ValueError("Expected a version 1 field system.")
    stages = system["stages"]
    if not isinstance(stages, list) or not 1 <= len(stages) <= EQUATION_MAX:
        raise ValueError(f"Define 1–{EQUATION_MAX} coupled stages.")
    refined = system.get("refined", [])
    if not isinstance(refined, list) or any(type(i) is not int or not 0 <= i < len(stages) for i in refined):
        raise ValueError("Select existing stages for refinement.")
    if "time" in system:
        time = system["time"]
        if (
            not isinstance(time, dict)
            or set(time) != {"duration", "steps"}
            or type(time["steps"]) is not int
            or not 1 <= time["steps"] <= 200
        ):
            raise ValueError("Choose a duration and 1–200 time steps.")
        _number(value=time["duration"], low=time["steps"] * 1e-15, high=1e12)
        plan["time"] = dict(time)
    producers = {}
    for i, rows in enumerate(stages):
        if not isinstance(rows, list) or not rows or len(rows) + len(producers) > EQUATION_MAX:
            raise ValueError(f"Use at most {EQUATION_MAX} additional fields across nonempty stages.")
        for row in rows:
            if (
                not isinstance(row, dict)
                or not isinstance(row.get("name"), str)
                or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,30}", row["name"])
            ):
                raise ValueError("Use simple field identifiers.")
            name = row["name"]
            if name in producers:
                raise ValueError(f"Duplicate output {name}. Give every field a unique name.")
            if not isinstance(row.get("unit"), str) or not row["unit"].strip():
                raise ValueError(f"Declare a unit for {name}. Use 1 for dimensionless fields.")
            if not {"diffusion", "reaction", "source", "drift", "coupling", "regions", "faces"} <= row.keys():
                raise ValueError(f"Incomplete scalar equation for {name}.")
            for key, width in (("coupling", len(rows)), ("faces", 2 * dimension), ("drift", dimension)):
                if not isinstance(row[key], list) or len(row[key]) != width:
                    raise ValueError(f"{name} requires {width} entries for {key}.")
            if not isinstance(row["regions"], dict):
                raise ValueError(f"Check region coefficients for {name}.")
            if (
                "evolution" in row
                or ("time" in system and "iteration" in row)
                or ("iteration" in row and (not isinstance(row["iteration"], dict) or row["iteration"].get("refined")))
            ):
                raise ValueError(
                    "Use stage mesh and time controls. Transient stages require a direct or nonlinear solve."
                )
            producers[name] = (i, row["unit"])
    declared = {}
    if native == "analysis":
        from .physics import manifest, settings

        kind, options = settings(project)
        declared = {name: (unit or "1", vector) for name, unit, vector in manifest["outputs"][kind]}
        if dimension == 3 and project.get("thermalLoad"):
            declared.update({"Temperature": ("K", False), "Heat flux": ("W/m²", True)})
        for name in producers:
            if name in declared:
                raise ValueError(f"Output {name} shadows a model field.")
    if "feedback" in system:
        loop = system["feedback"]
        if "time" in system or project.get("transient") or project.get("topology") or project.get("composition"):
            raise ValueError("Feedback requires a steady model and steady stages.")
        if not isinstance(loop, dict) or set(loop) != {"field", "unit", "target", "gain", "reference"}:
            raise ValueError("Specify a feedback field, unit, target, gain and reference.")
        field, target = loop["field"], loop["target"]
        if not isinstance(field, str) or field not in producers or producers[field][1] != loop["unit"]:
            raise ValueError("Reconnect the feedback field and check its unit.")
        _number(value=loop["reference"])
        if not _number(value=loop["gain"]):
            raise ValueError("Set a nonzero feedback gain.")
        if not isinstance(target, str):
            raise ValueError("Select a model input for feedback.")
        if native == "analysis":
            if target not in options or len(manifest["controls"][target]) != 5:
                raise ValueError("Select a continuous analysis control for feedback.")
            for key, (switch, value) in manifest["visibleWhen"].items():
                if key == target and switch in options and options[switch] != value:
                    raise ValueError("Choose an active feedback control.")
            if target == "exitSpeed" and "vaneAngle" not in options:
                raise ValueError("Choose an active feedback control.")
            baseline = options[target]
        elif native == "equations":
            matches = [r for r in project["equations"] if r["name"] == target]
            if len(matches) != 1 or "evolution" in project["equations"][0]:
                raise ValueError("Select an existing steady equation source.")
            baseline = matches[0]["source"]
        elif native == "physics" and dimension == 2 and project["physics"].get("heat") and target == "q":
            baseline = project["bg"]["q"]
        else:
            raise ValueError("Feedback requires an engineering control, section heat source or equation source.")
        plan["feedback"] = dict(loop, baseline=_number(value=baseline))
    dependencies = {i: [] for i in range(len(stages))}
    for i, rows in enumerate(stages):
        connected = False
        for row in rows:
            inputs = row.get("inputs", [])
            if not isinstance(inputs, list) or len(inputs) > EQUATION_MAX:
                raise ValueError(f"Use up to {EQUATION_MAX} source inputs per equation.")
            for port in inputs:
                if (
                    not isinstance(port, dict)
                    or set(port) - {"effect"} != {"from", "field", "unit", "gain", "reference"}
                    or port["from"] not in ("model", "stage")
                    or not all(isinstance(port[key], str) and port[key].strip() for key in ("field", "unit"))
                ):
                    raise ValueError("Specify a source field, origin, unit, gain and reference.")
                source = port["field"]
                effect = port.get("effect", "source")
                if effect not in ("source", "reaction", "diffusion", "velocity"):
                    raise ValueError(f"Unknown input effect for {source}.")
                if effect == "velocity" and (
                    port["from"] != "model" or port["unit"] not in ("m/s", "mm/s", "µm/s") or port["reference"] != 0
                ):
                    raise ValueError("Velocity requires a model vector in m/s, mm/s or µm/s and zero reference.")
                if not _number(value=port["gain"]):
                    raise ValueError(f"Remove the zero gain connection from {source}.")
                _number(value=port["reference"])
                connected = True
                if port["from"] == "model":
                    if declared:
                        if source not in declared or declared[source][0] != port["unit"]:
                            raise ValueError(f"Reconnect {source} in Coupled fields. Check the model and units.")
                        if effect == "velocity" and not declared[source][1]:
                            raise ValueError(f"{source} requires a velocity vector per cell.")
                    if source in producers:
                        raise ValueError(f"Output {source} shadows a model input.")
                    continue
                if source not in producers:
                    raise ValueError(f"Missing stage output {source} for {row['name']}.")
                producer, unit = producers[source]
                if port["unit"] != unit:
                    raise ValueError(f"{source} supplies {unit}, expected {port['unit']}. Reconnect the input.")
                dependencies[i].append(producer)
        if not connected:
            raise ValueError(f"Connect a source to stage {i + 1}.")
    try:
        order = list(TopologicalSorter(dependencies).static_order())
    except CycleError as exc:
        path = " → ".join(str(i + 1) for i in exc.args[1])
        raise ValueError(f"Cycle between stages {path}. Put feedback terms in one coupled system.") from exc
    for i in order:
        plan["stages"].append(
            dict(
                index=i,
                refined=i in refined,
                method=stages[i][0]
                .get("iteration", {})
                .get("method", "nonlinear" if any(row.get("expression") for row in stages[i]) else "direct"),
                units={row["name"]: row["unit"] for row in stages[i]},
                outputs=[row["name"] for row in stages[i]],
                inputs=[dict(port, target=row["name"]) for row in stages[i] for port in row.get("inputs", [])],
            )
        )
    return plan


def execute_fields(*, plan, project, result, progress, nodal=None):
    """Bind the physical domain once and preserve linear nodal and constant cell loads."""
    start = perf_counter()
    dimension = plan["dimension"]
    stages = project["fieldSystem"]["stages"]
    memory = working_memory(available_memory()[0], project.get("ramPercent", 40))
    if len(result["points"]) > scalar_capacity(memory, max(map(len, stages)), dimension):
        raise ValueError("Additional equations exceed the scalar RAM budget. Reduce the mesh or stage width.")
    native = {}
    for field in result["fields"]:
        matches = native.setdefault(field["name"], [])
        # Repeated references to the same section flux are one source.
        if not any(other is field for other in matches):
            matches.append(field)
    for stage in plan["stages"]:
        for name in stage["outputs"]:
            if name in native:
                raise ValueError(f"Output {name} already exists in the model.")
        for port in stage["inputs"]:
            if port["from"] == "model":
                matches = native.get(port["field"], [])
                if len(matches) != 1 or (matches[0]["unit"] or "1") != port["unit"]:
                    raise ValueError(
                        f"{port['target']} needs one {port['field']} ({port['unit']}) field. "
                        "Reconnect this input in Coupled fields."
                    )
    # Studio coordinates are µm. Use the physical result mesh, excluding PML
    # and inactive regions, with its original ordering and no spatial search.
    space = FunctionSpace(points=np.asarray(result["points"]) * 1e-6, cells=np.asarray(result["cells"]))
    labels = np.asarray(result["labels"])
    if dimension == 2:
        numbers = np.cumsum([0, *(item["op"] == "layer" for item in project["items"])])
        labels = numbers[labels]
    base, base_labels = space, labels
    fine = None
    if any(stage["refined"] for stage in plan["stages"]):
        if len(base.cells) > 30000:
            raise ValueError("Use up to 30,000 base cells for stage refinement.")
        fine = base.refine(marked=np.arange(len(base.cells)))
        if len(fine.points) + len(base.points) > scalar_capacity(memory, max(map(len, stages)), dimension):
            raise ValueError("Refined stages exceed the scalar RAM budget.")
        prolong = FieldTransfer(source=base, target=fine)
        restrict = FieldTransfer(source=fine, target=base)
    time = plan.get("time")
    steps = 1
    previous, series = {}, {}
    if time:
        if (
            result.get("timeline")
            or project.get("transient")
            or (project.get("equations") and "evolution" in project["equations"][0])
        ):
            raise ValueError("Use a steady model as the input for transient stages.")
        steps = time["steps"]
        count = len(base.cells if dimension == 2 else base.points)
        size = sum(len(field["values"]) for field in result["fields"]) + count * sum(map(len, stages))
        if (steps + 1) * size > HISTORY_SAMPLES:
            raise ValueError("Reduce time steps or mesh resolution to store coupled history.")
        frames = [[field["values"]] * (steps + 1) for field in result["fields"]]
    for step in range(1, steps + 1):
        outputs = {}
        for stage in plan["stages"]:
            space = fine if stage["refined"] else base
            labels = base_labels[fine.parent_cells] if stage["refined"] else base_labels
            rows = stages[stage["index"]]
            history = None
            if time:
                history = []
                rows = [dict(rows[0], evolution=dict(duration=time["duration"] / steps, steps=1)), *rows[1:]]
            stage["unknowns"] = len(space.points) * len(rows)
            stage["estimatedMiB"] = scalar_memory(len(space.points), len(rows), dimension)
            if progress:
                progress(stage="Solving " + ", ".join(stage["outputs"]))
            loads = {}
            for port in stage["inputs"]:
                source = port["field"]
                effect = port.get("effect", "source")
                if effect == "velocity":
                    field = native[source][0]
                    vector = np.asarray(field.get("planar" if dimension == 2 else "vectors"), dtype=float)
                    if vector.shape != (len(base.cells), dimension) or not np.isfinite(vector).all():
                        raise ValueError(f"{source} requires a velocity vector per cell.")
                    port["location"] = "cell"
                    scale = {"m/s": 1.0, "mm/s": 1e-3, "µm/s": 1e-6}[port["unit"]]
                    key = port["target"], "velocity"
                    loads[key] = loads.get(key, 0) + (vector[fine.parent_cells] if stage["refined"] else vector) * (
                        scale * port["gain"]
                    )
                    continue
                if port["from"] == "stage":
                    origin, values = outputs[source]
                    location = "node"
                    if origin is not space:
                        values = (prolong if origin is base else restrict).apply(values=values)
                elif nodal is not None and source in nodal:
                    location = "node"
                    values = prolong.apply(values=nodal[source]) if stage["refined"] else nodal[source]
                else:
                    field = native[source][0]
                    location = "cell" if dimension == 2 or "cellValues" in field else "node"
                    values = np.asarray(field.get("cellValues", field["values"]), dtype=float)
                    if stage["refined"]:
                        values = values[fine.parent_cells] if location == "cell" else prolong.apply(values=values)
                count = len(space.cells) if location == "cell" else len(space.points)
                if values.shape != (count,) or not np.isfinite(values).all():
                    raise ValueError(f"{source} requires finite scalar samples on the physical {location} grid.")
                port["location"] = location
                term = port["gain"] * (values - port["reference"])
                if not np.isfinite(term).all():
                    raise ValueError(f"Nonfinite source from {source}. Check the gain and reference.")
                if effect != "source" and location == "node":
                    term = term[space.cells].mean(axis=1)
                key = port["target"], location if effect == "source" else effect
                if key in loads:
                    loads[key] += term
                else:
                    loads[key] = term
            fields, means, residual = solve_equations(
                space=space,
                labels=labels,
                equations=rows,
                memory=memory,
                progress=progress,
                loads=loads,
                previous=previous.get(stage["index"]),
                history=history,
            )
            if not np.isfinite(residual) or residual < 0:
                raise ValueError("Nonfinite coupled residual. Check the constraints and coefficients.")
            stage["residual"] = max(stage.get("residual", 0), residual)
            if time:
                previous[stage["index"]] = history[-1]
            for j, (name, unit, values) in enumerate(fields):
                if not np.isfinite(values).all():
                    raise ValueError(f"Nonfinite solution for {name}.")
                outputs[name] = space, values
                for state in [history[0][j], values] if time and step == 1 else [values]:
                    display = restrict.apply(values=state) if stage["refined"] else state
                    shown = samples(display[base.cells].mean(axis=1) if dimension == 2 else display)
                    if time:
                        series.setdefault(name, []).append(shown)
                if step == steps:
                    result["fields"].append(dict(name=name, unit=unit, values=shown))
                    if time:
                        frames.append(series[name])
            if "feedback" in plan:
                for j, (name, _, _) in enumerate(fields):
                    if name == plan["feedback"]["field"]:
                        plan["feedback"]["mean"] = means[j][1]
            if step != steps:
                continue
            result.setdefault("scaledResidual", {})["Coupled " + ", ".join(stage["outputs"])] = stage["residual"]
            stage["diagnostics"] = [["Final time (s)", time["duration"]]] if time else means[len(fields) :]
            readings = means[: len(fields)]
            if dimension == 2:
                result["observables"].extend(readings)
                result["metrics"].extend([[key, f"{value:.8g}"] for key, value in readings])
            else:
                result["metrics"].extend(readings)
    if time:
        result["timeline"] = dict(
            duration=time["duration"] * 1e9,
            samples=frames,
            ranges=[[float(np.min(v)), float(np.max(v))] for v in frames],
        )
    result["physicsPlan"] = plan
    key = "seconds" if dimension == 2 else "studySeconds"
    result[key] = result.get(key, 0) + perf_counter() - start
