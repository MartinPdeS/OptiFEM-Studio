"""Translate a stored planar coupling graph to typed OptiFEM physics blocks."""

import numpy as np
from ._inputs import _number
from .limits import HISTORY_SAMPLES
from .storage import destination, samples


def compose_section(*, project, section, sources, result, budget, progress, solve):
    """Validate the graph before preview and expose all fields on the material grid."""
    from OptiFEM.guided_feedback import ScalarLaw, solve_guided_feedback

    plan = project["composition"]
    study = project["study"]
    bc = project["bc"]
    physics = project["physics"]
    if (
        not isinstance(plan, dict)
        or not physics["optical"]
        or not physics["heat"]
        or physics["electric"] not in ("off", "current")
        or any(k in project for k in ("flow", "analysis", "equations", "transient", "bend"))
        or project.get("workbench", {}).get("kind") == "ports"
        or bc["left"]
        or bc["bottom"]
        or study["count"] != 1
        or any("tensor" in m for m in sources)
    ):
        raise ValueError(
            "Use one straight optical mode, scalar media, a full section and heat transfer. Add auxiliary equations in the coupling map."
        )
    links = project.get("coupling", {})
    if (
        not isinstance(links, dict)
        or any(type(v) is not bool for v in links.values())
        or set(links) - {"joule", "thermal", "pockels"}
    ):
        raise ValueError("Invalid field connections.")
    if physics["electric"] == "current" and (
        not links.get("joule", True) or (links.get("pockels", True) and any(m["r"] for m in sources))
    ):
        raise ValueError("Coupled modes support Joule heating. Disconnect the Pockels link and enable current to heat.")
    if set(plan) != {
        "power",
        "bath",
        "mechanics",
        "motion",
        "clamp",
        "transfer",
        "heatRefine",
        "solidRefine",
        "method",
        "tolerance",
        "iterations",
        "relaxation",
        "retry",
        "duration",
        "steps",
        "heatSteps",
        "laws",
    }:
        raise ValueError("Check guided feedback settings.")
    if any(type(plan[k]) is not bool for k in ("mechanics", "heatRefine", "solidRefine", "retry")):
        raise ValueError("Use Boolean coupling switches.")
    if (
        plan["motion"] not in ("fixed", "move", "remesh")
        or (not plan["mechanics"] and plan["motion"] != "fixed")
        or plan["clamp"] not in ("x_min", "x_max", "y_min", "y_max")
    ):
        raise ValueError("Check structural restraint and optical mesh motion.")
    if plan["transfer"] not in ("interpolate", "conservative") or plan["method"] not in (
        "segregated",
        "anderson",
        "newton_krylov",
    ):
        raise ValueError("Choose a supported transfer and iteration method.")
    for key, limit in (("steps", 100), ("heatSteps", 32), ("iterations", 100)):
        if type(plan[key]) is not int or not 1 <= plan[key] <= limit:
            raise ValueError(f"Choose 1–{limit} for {key}.")
    if not isinstance(plan["laws"], list) or len(plan["laws"]) > 4:
        raise ValueError("Use at most four auxiliary fields.")
    duration = _number(value=plan["duration"], low=0, high=1e12) * 1e-9
    steps = plan["steps"] if duration else 1
    cells = section.space.cells
    count = len(cells)
    factor = 4 if plan["motion"] == "remesh" else 1
    limit = min(budget.triangles, 50000)
    if count * factor > limit or (steps + 1) * count > HISTORY_SAMPLES or steps * plan["iterations"] > 2000:
        raise ValueError("Coupled study exceeds its mesh or time budget. Reduce resolution, time steps or iterations.")
    from ._resources import scalar_memory

    estimate = budget.estimate(cells=count * factor)
    estimate["estimatedMiB"] += scalar_memory(
        len(section.space.points) * 4, 1 + 2 * int(plan["mechanics"]) + len(plan["laws"])
    )
    estimate.pop("seconds", None)
    result["opticalBudget"] = estimate
    if estimate["estimatedMiB"] > estimate["limitMiB"]:
        raise ValueError("Coupled fields exceed the memory budget. Coarsen the mesh.")
    labels = section.labels

    def material(key, default, low=-1e18, high=1e18):
        return np.array([_number(value=m.get(key, default), low=low, high=high) for m in sources])[labels]

    laws = []
    for i, law in enumerate(plan["laws"]):
        if (
            not isinstance(law, dict)
            or set(law)
            != {
                "unit",
                "domain",
                "k",
                "capacity",
                "reaction",
                "source",
                "drive",
                "returnGain",
                "indexGain",
                "substeps",
                "refine",
            }
            or law["unit"] != "K"
        ):
            raise ValueError("An auxiliary thermal equation must have unit K and all coefficients.")
        if type(law["refine"]) is not bool or type(law["substeps"]) is not int or not 1 <= law["substeps"] <= 32:
            raise ValueError("Select 1–32 equation substeps and a valid grid.")
        names = ["", *(item["name"] for item in project["items"])]
        domain = law["domain"]
        if not isinstance(domain, str) or (domain and names.count(domain) != 1):
            raise ValueError("Reselect the auxiliary field domain after a rename or removal.")
        mask = 1 if not domain else labels == names.index(domain)
        if not np.any(mask):
            raise ValueError("The chosen source region has no cells.")
        laws.append(
            ScalarLaw(
                name=f"u{i + 1}",
                conductivity=_number(value=law["k"], low=1e-12),
                capacity=_number(value=law["capacity"], low=1),
                reaction=_number(value=law["reaction"], low=1e-12),
                source=mask * _number(value=law["source"]),
                drive=mask * _number(value=law["drive"]),
                return_gain=mask * _number(value=law["returnGain"]),
                index_gain=mask * _number(value=law["indexGain"]),
                substeps=law["substeps"],
                refine=law["refine"],
            )
        )
    current = None
    if physics["electric"] == "current":
        slope = (
            material("alpha", _number(value=project["feedback"], low=-1, high=1), -1, 1) if "feedback" in project else 0
        )
        current = (material("sigma", 1, 1e-18), slope, [(b["type"], _number(value=b["value"])) for b in bc["electric"]])
    target = _number(value=study["target"], low=0, high=100) or 0.97 * max(material("n", 1))
    bath = _number(value=plan["bath"], low=1, high=1e5)
    options = dict(
        section=section,
        power=_number(value=plan["power"], low=1e-12, high=1e6),
        bath=bath,
        target_index=target,
        wavelength=_number(value=study["wavelength"], low=1, high=1e8) * 1e-9,
        order=study["order"],
        conductivity=material("k", 1, 1e-12),
        capacity=material("capacity", 2e6, 1),
        source=material("q", 0),
        thermo_optic=material("dn", 0) if links.get("thermal", True) else 0.0,
        conversion=material("conversion", 1, 0, 1),
        current=current,
        young=material("young", 70, 1e-6, 1e5) * 1e9,
        poisson=material("poisson", 0.2, -0.99, 0.499),
        expansion=material("expansion", 12, -1e5, 1e5) * 1e-6 if plan["mechanics"] else 0.0,
        clamp=plan["clamp"],
        motion=plan["motion"],
        heat_refine=plan["heatRefine"],
        solid_refine=plan["solidRefine"],
        heat_boundaries=[
            (b["type"], _number(value=b["value"]), _number(value=b.get("ambient", bath))) for b in bc["heat"]
        ],
        transfer=plan["transfer"],
        laws=laws,
        duration=duration,
        steps=steps,
        heat_substeps=plan["heatSteps"],
        cell_limit=limit,
        method=plan["method"],
        tolerance=_number(value=plan["tolerance"], low=1e-10, high=1e-2),
        iterations=plan["iterations"],
        relaxation=_number(value=plan["relaxation"], low=0.01, high=1),
        retry=plan["retry"],
    )
    if not solve:
        return

    def stage(time, iteration):
        progress(stage=f"Coupled modes · {time * 1e9:.4g} ns · optical solve {iteration}")

    solved = solve_guided_feedback(**options, progress=stage if progress else None)
    modes = solved["modes"]
    values = solved["fields"]
    electric, magnetic = np.split(solved["phasors"], 2, axis=1)
    result["phasors"] = [samples(np.column_stack([electric.real, electric.imag, magnetic.real, magnetic.imag]))]
    result["diagnostics"] = dict(unknowns=modes.system_size, residuals=modes.residual_history)
    result["coupled"] = dict(
        history=solved["history"],
        counts=solved["counts"],
        opticalCells=len(solved["mesh"].cells),
        retries=solved["retries"],
        steps=[
            dict(
                timeNs=f["time"] * 1e9, neff=f["neff"].real, peak=float(f["temperature"].max()), absorbed=f["absorbed"]
            )
            for f in solved["frames"]
        ],
    )

    def display(name, unit, data, **extra):
        result["fields"].append(dict(name=name, unit=unit, values=samples(data), **extra))

    display("Temperature", "K", bath + values["heat"][cells].mean(1))
    display("Mode 1 · |E|²", "V²/m²", solved["intensity"])
    display("Optical heating", "W/m³", solved["heating"])
    display("Refractive index", "", solved["index"].real)
    if "solid" in values:
        displacement = values["solid"] * 1e9
        vectors = displacement[cells].mean(1)
        display("Displacement", "nm", np.linalg.norm(vectors, axis=1), planar=samples(vectors))
        result["coupled"]["displacementNm"] = samples(displacement)
    if current:
        display("Potential", "V", solved["voltage"][cells].mean(1))
        display("Joule heating", "W/m³", values["current"][cells].mean(1))
    for law in laws:
        display(law.name, "K", values[law.name][cells].mean(1))
    if duration:
        series = [np.full(count, bath), *(f["temperature"][cells].mean(1) for f in solved["frames"])]
        store = destination.get()
        if store is not None:
            for i, frame in enumerate(series):
                store.append("history-0", i * duration / steps, frame, unit="K")
        result["timeline"] = dict(
            duration=plan["duration"],
            samples=[] if store else [[a.tolist() for a in series]],
            ranges=[[float(np.min(series)), float(np.max(series))]],
        )
    measurements = {
        "Mode 1 Re(neff)": float(modes.effective_indices[0].real),
        "Mode 1 area (µm²)": float(modes.effective_area[0] * 1e12),
        "Peak temperature (K)": float(solved["frames"][-1]["temperature"].max()),
        "Absorbed power (W/m)": solved["absorbed"],
        "Converted heat (W/m)": solved["converted"],
        "Transferred heat (W/m)": solved["deposited"],
        "Transfer mismatch (%)": 100 * abs(solved["converted"] - solved["deposited"]) / max(1e-30, solved["converted"]),
        "Mode overlap": solved["overlap"],
        "Optical solves": solved["solves"],
        "Coupled iterations": sum(map(len, solved["history"])),
        "Worst final normalized defect": max(max(h[-1].values()) for h in solved["history"]),
    }
    if "solid" in values:
        measurements["Peak displacement (nm)"] = float(np.linalg.norm(displacement, axis=1).max())
    if current:
        measurements["Joule power (W/m)"] = solved["joule"]
    result["observables"].extend(measurements.items())
    result["metrics"].extend([[name, f"{value:.7g}"] for name, value in measurements.items()])
