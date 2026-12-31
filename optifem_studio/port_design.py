"""Translate a resolved Studio drawing into an OptiFEM two-port design."""

import numpy as np
import OptiFEM as fem
from .sensitivity import SensitivityStudy


def design_ports(*, project, result, space, budget, progress=None):
    """Solve the drawn device or a requested adjoint design sample."""
    plan = project["workbench"]
    if (
        project["physics"] != {"optical": True, "electric": "off", "heat": False}
        or any(k in project for k in ("equations", "flow", "bend", "transient"))
        or project["bc"].get("left")
        or project["bc"].get("bottom")
    ):
        raise ValueError("Port design requires optical physics alone on a full rectangular section without symmetry.")
    for key, low, high in (
        ("incident", 1, 16),
        ("modeA", 1, 16),
        ("modeB", 1, 16),
        ("steps", 0, 24),
        ("samples", 1, 7),
        ("end", 1, 1e7),
        ("first", 0, 100),
        ("last", 0, 100),
        ("radius", 0, 1e5),
        ("fill", 1, 100),
        ("offset", 0, 10),
        ("accuracy", 0.0001, 100),
        ("meshLimit", 0.0001, 100),
    ):
        value = plan[key]
        if (
            type(value) not in (int, float)
            or not low <= value <= high
            or (key in ("incident", "modeA", "modeB", "steps", "samples") and type(value) is not int)
        ):
            raise ValueError(f"Choose {key} between {low} and {high}.")
    if plan["modeA"] == plan["modeB"]:
        raise ValueError("Select two distinct output modes.")
    start = project["study"]["wavelength"]
    forward = plan["steps"] == 0 and not plan.get("designSample")
    if type(start) not in (float, int) or not 1 <= start <= 1e7:
        raise ValueError("Choose a positive wavelength between 1 and 10,000,000 nm.")
    if not forward and plan["samples"] > 1 and start >= plan["end"]:
        raise ValueError("Use a positive wavelength and an increasing band for multiple samples.")
    materials = [project["bg"], *(s["mat"] for s in project["items"])]
    if any(m.get("loss") or m.get("tensor") or m.get("model") or m.get("spectrum") for m in materials):
        raise ValueError("Use constant, real scalar indices for port optimization.")
    labels = np.asarray(result["labels"])
    eps = np.square([m["n"] for m in materials])
    if forward:
        # Forward solves use the drawn material at the model wavelength.
        # Only the study runner requests the projected seed and adjoint.
        device = fem.PlanarMaxwell(mesh=space, permittivity=eps[labels])
        solved = device.ports(wavelength=start * 1e-9)
        incoming = plan["incident"] - 1
        if incoming >= solved.left_count or max(plan["modeA"], plan["modeB"]) > len(solved.beta) - solved.left_count:
            raise ValueError("A selected mode is below cutoff. Check the mode numbers and wavelength.")
        intensity = np.abs(solved.fields[space.cells, incoming].mean(axis=1))
        result["fields"].extend([
            dict(name="|Ez|", unit="V/m", values=intensity.tolist()),
            dict(name="Relative permittivity", unit="1", values=eps[labels].tolist()),
        ])
        power = abs(solved.scattering[:, incoming]) ** 2
        for key in ("modeA", "modeB"):
            number = plan[key]
            label = f"Mode {number} power (%)"
            value = float(100 * power[solved.left_count + number - 1])
            result["observables"].append([label, value])
            result["metrics"].append([label, f"{value:.5g}"])
        result["observables"].append(["Power defect", float(abs(power.sum() - 1))])
        return
    matches = [i for i, s in enumerate(project["items"], 1) if s["name"] == plan["region"] and s["op"] == "layer"]
    if len(matches) != 1:
        raise ValueError("Select one uniquely named material layer in Workbench.")
    region = matches[0]
    mask = labels == region
    if not mask.any():
        raise ValueError("Refine the mesh to resolve the design layer.")
    # Bound filter storage by the nine neighbouring bins used by PortOptimizer.
    pairs = 0
    if plan["radius"]:
        sites = space.points[space.cells[mask]].mean(axis=1)
        bins = np.floor((sites - sites.min(axis=0)) / (plan["radius"] * 1e-9))
        occupied, counts = np.unique(bins, axis=0, return_counts=True)
        sizes = dict(zip(map(tuple, occupied), map(int, counts)))
        pairs = sum(count * sizes.get((i + a, j + b), 0) for (i, j), count in sizes.items()
                    for a in (-1, 0, 1) for b in (-1, 0, 1))
    peak = budget.fitted(space, pairs)
    if peak > budget.limit:
        raise ValueError(f"Port design needs about {peak:,} MiB of {budget.limit:,} MiB. Reduce filter radius or resolution.")
    fine = space.refine(marked=np.ones(len(labels), dtype=bool))
    comparison_peak = budget.fitted(fine, pairs)
    if plan.get("dualGrid") and comparison_peak > budget.limit:
        raise ValueError(f"Two-mesh design needs about {comparison_peak:,} MiB. Reduce resolution or increase Available RAM share.")
    result["opticalBudget"]["estimatedMiB"] = max(peak, comparison_peak if comparison_peak <= budget.limit else 0)
    x = space.points[:, 0]
    if np.any(np.isin(space.cells[mask], np.flatnonzero((x == x.min()) | (x == x.max())))):
        raise ValueError("Leave a fixed lead between the design region and each port.")
    background = eps[labels]
    background[mask] = eps[0]
    if eps[region] == eps[0] or eps[region] <= plan["offset"]:
        raise ValueError("Choose distinct material and background indices and a smaller offset.")
    waves = np.linspace(start, plan["end"], plan["samples"]) * 1e-9
    targets = np.linspace(plan["first"], plan["last"], len(waves)) / 100
    ports = fem.PlanarMaxwell(mesh=space, permittivity=background)
    incoming = plan["incident"] - 1
    counts = []
    for wave in waves:
        lead = ports.ports(wavelength=wave)
        counts.append(lead.left_count)
        if incoming >= lead.left_count or max(plan["modeA"], plan["modeB"]) > len(lead.beta) - lead.left_count:
            raise ValueError("A selected mode is below cutoff. Change mode numbers, guide height or wavelength.")
    if len(set(counts)) != 1:
        raise ValueError("The left mode count changes across the band. Narrow the wavelength range.")
    a, b = (counts[0] + plan[key] - 1 for key in ("modeA", "modeB"))
    delta = plan["offset"]
    scenarios = (0, -delta, delta) if delta else (0,)
    optimizer = fem.PortOptimizer
    if plan.get("dualGrid"):
        from OptiFEM.inverse_design import TwoMeshPortOptimizer

        optimizer = TwoMeshPortOptimizer
    solver = optimizer(
        mesh=space,
        design=mask,
        background=background,
        material=eps[region],
        wavelengths=waves,
        incident=incoming,
        targets={a: targets, b: 1 - targets},
        radius=plan["radius"] * 1e-9,
        variations=scenarios,
        aggregation="rms",
    )

    if progress:
        progress(stage="Checking the filtered port adjoint against centered differences")
    seed = np.full(mask.sum(), 0.37)
    directions = np.random.default_rng(42).choice([-1.0, 1.0], size=(2, seed.size))
    audit = SensitivityStudy(evaluate=lambda x: solver.evaluate(variables=x)[:2]).check(
        seed, directions=directions, step=1e-5, rtol=2e-4, atol=1e-7
    )
    if not all(row["passed"] for row in audit):
        raise ValueError("Port adjoint verification failed at the initial design. Check cutoff and material contrast.")
    discrepancy = max(abs(row["adjoint"] - row["finite"]) for row in audit)
    result["observables"].append(["Seed gradient max absolute error", discrepancy])
    result["metrics"].append(["Seed gradient · 4 checks", f"PASS · max error {discrepancy:.3g}"])

    def accepted(state):
        if progress:
            progress(stage=f"Adjoint step {len(state.history) - 1} · loss {state.history[-1]:.5g}")

    end = solver.optimize(initial=seed, iterations=plan["steps"], max_fill=plan["fill"] / 100, checkpoint=accepted)
    density = np.zeros(len(labels))
    density[mask] = end.density
    final = background + density * (eps[region] - eps[0])
    result["fields"].extend(
        [
            dict(name="Design fill", unit="%", values=(100 * density).tolist()),
            dict(name="Relative permittivity", unit="1", values=final.tolist()),
        ]
    )
    power = end.powers.reshape(len(waves), len(scenarios), 2)
    error = 100 * np.abs(power - np.stack([targets, 1 - targets], axis=1)[:, None, :]).max()
    fill = 100 * np.average(end.density, weights=space.measures[mask])
    result["observables"].extend(
        [
            ["Initial loss", end.history[0]],
            ["Final loss", end.history[-1]],
            ["Mean fill (%)", fill],
            ["Worst target miss (pp)", error],
        ]
    )
    if progress:
        progress(stage="Checking the frozen layout on a refined mesh")
    comparison = None
    if comparison_peak <= budget.limit:
        comparison = fem.PlanarMaxwell(mesh=fine, permittivity=final[fine.parent_cells])
    change = 0.0
    refined_error = 0.0
    device = fem.PlanarMaxwell(mesh=space, permittivity=final)
    for i, wave in enumerate(waves):
        tag = f"{wave * 1e9:.8g} nm"
        solved = device.ports(wavelength=wave)
        if comparison is not None:
            checked = comparison.ports(wavelength=wave)
            if checked.left_count != counts[0] or len(checked.beta) != len(solved.beta):
                raise ValueError("Mode count changes under refinement. Resolve the leads or avoid a cutoff.")
            refined = abs(checked.scattering[[a, b], incoming]) ** 2
            change = max(change, 100 * np.max(abs(refined - power[i, 0])))
            refined_error = max(refined_error, 100 * np.max(abs(refined - [targets[i], 1 - targets[i]])))
        intensity = np.abs(solved.fields[space.cells, incoming].mean(axis=1))
        result["fields"].append(dict(name=f"|Ez| · {tag}", unit="V/m", values=intensity.tolist()))
        for j, key in enumerate(("modeA", "modeB")):
            label = f"{tag} → mode {plan[key]} (%)"
            value = 100 * power[i, 0, j]
            result["observables"].append([label, value])
            result["metrics"].append([label, f"{value:.5g}"])
        result["observables"].append([f"{tag} power defect", abs(np.sum(abs(solved.scattering[:, incoming]) ** 2) - 1)])
    result["metrics"].insert(
        0,
        [
            "Design targets · all offsets",
            f"{'PASS' if error <= plan['accuracy'] else 'FAIL'} · {error:.4g} pp / {plan['accuracy']:g} pp",
        ],
    )
    if plan.get("dualGrid"):
        result["metrics"].append(["Gradient sampling", "Two optimization meshes · no holdout"])
    if comparison is not None:
        result["observables"].extend([["Frozen mesh change (pp)", change], ["Refined target miss (pp)", refined_error]])
        result["metrics"].insert(
            1,
            [
                "Frozen mesh · nominal",
                f"{'PASS' if change <= plan['meshLimit'] else 'FAIL'} · {change:.4g} pp / {plan['meshLimit']:g} pp",
            ],
        )
        result["metrics"].insert(
            2,
            [
                "Refined targets · nominal",
                f"{'PASS' if refined_error <= plan['accuracy'] else 'FAIL'} · {refined_error:.4g} pp / {plan['accuracy']:g} pp",
            ],
        )
    else:
        result["metrics"].insert(1, ["Frozen mesh", f"Unchecked · refined grid needs {comparison_peak:,} MiB of {budget.limit:,} MiB"])
    result["metrics"].extend([["Mean fill", f"{fill:.4g}%"], ["Loss", f"{end.history[0]:.4g} → {end.history[-1]:.4g}"]])
