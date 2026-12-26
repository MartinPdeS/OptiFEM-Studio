"""Reproducible engineering studies shared by Studio, scripts and benchmark runs."""

from html import escape
import json
from time import perf_counter
import numpy as np
import OptiFEM as fem
from OptiFEM import laboratory
from ._version import __version__
from .sensitivity import SensitivityStudy

# Control metadata is also consumed by the browser. Bounds limit worker cost.
STUDIES = {
    "phase": dict(
        title="Thermally tuned phase shifter",
        control="Bias · V",
        low=0.1,
        high=1,
        step=0.05,
        default=0.5,
        unit="rad",
        observable="Phase shift",
        axis="Axial intervals",
        target=2,
    ),
    "router": dict(
        title="Wavelength splitter",
        control="Accepted step budget",
        low=1,
        high=24,
        step=1,
        default=10,
        unit="%",
        observable="Mean routed power",
        axis="Triangles",
        target=5,
    ),
    "taper": dict(
        title="Optical fiber taper",
        control="Exit radius · µm",
        low=3,
        high=4.1,
        step=0.1,
        default=3.4,
        unit="rad",
        observable="Excess phase",
        axis="Core intervals",
        target=1,
    ),
    "particle": dict(
        title="Laser-heated nanoparticle",
        control="Irradiance · mW/µm²",
        low=0.05,
        high=1,
        step=0.05,
        default=0.5,
        unit="K",
        observable="Surface rise",
        axis="Radial shells",
        target=2,
    ),
    "flow": dict(
        title="Flow cytometer",
        control="Each sheath · nL/s",
        low=0.5,
        high=3,
        step=0.25,
        default=1.5,
        unit="Pa",
        observable="Pressure drop",
        axis="Tetrahedra",
        target=5,
    ),
}


def run_flagship(*, project, progress=None, sample=None):
    """Run a bounded case. A missed threshold returns a reviewable report."""
    try:
        from OptiFEM.engineering import (
            heated_phase,
            layered_box,
            fiber_taper,
            lp01_index,
            difference_ports,
            raster_permittivity,
        )
    except ImportError as error:
        raise ValueError("Install the paired development engine with OptiFEM.engineering.") from error
    if not isinstance(project, dict) or not isinstance(project.get("study"), str) or project["study"] not in STUDIES:
        raise ValueError("Choose a flagship study.")
    study = project["study"]
    spec = STUDIES[study]
    value = project.get("value", spec["default"])
    target = project.get("target", spec["target"])
    if (
        type(value) not in (int, float)
        or not spec["low"] <= value <= spec["high"]
        or type(target) not in (int, float)
        or not 0.001 <= target <= 50
    ):
        raise ValueError("Check input range and verification target.")
    if study == "router" and int(value) != value:
        raise ValueError("Use an integer step budget.")
    if set(project) - {"study", "value", "target"} - ({"checkpoint"} if study == "router" else set()):
        raise ValueError("Unknown study input.")
    start = perf_counter()
    levels = []
    checks = []
    extra = {}
    metrics = {}

    def stage(label):
        if progress:
            progress(stage=label)

    def record(resolution, measurement, work, begin):
        if not np.isfinite(measurement):
            raise ValueError("Unresolved measurement on refinement.")
        change = None
        if levels:
            previous = levels[-1]["value"]
            change = (
                abs(previous - measurement)
                if study == "router"
                else 100 * abs(previous - measurement) / max(abs(measurement), 1e-30)
            )
        levels.append(
            dict(
                resolution=int(resolution),
                value=float(measurement),
                work=int(work),
                change=change,
                seconds=perf_counter() - begin,
            )
        )

    def check(label, error, limit, unit, advice):
        if not np.isfinite(error) or error < 0:
            raise ValueError("Unresolved verification error.")
        checks.append(
            dict(label=label, error=float(error), limit=limit, unit=unit, passed=bool(error <= limit), advice=advice)
        )

    if study == "phase":
        # Four independently solved levels for a fixed, homogeneous arm.
        for n in (6, 12, 24, 48):
            stage(f"DC → heat → expansion → phase · {n} intervals")
            begin = perf_counter()
            mesh = layered_box(
                size=[20e-6, 2e-6, 1e-6],
                shape=[n + 1, 7, 3],
                layers={"y_min": (2, 1.5e-7, 1.5), "y_max": (2, 1.5e-7, 1.5)},
            )
            result = heated_phase(
                mesh=mesh,
                voltage=value,
                conductivity=1e4,
                thermal=100,
                expansion=2.6e-6,
                young=170e9,
                poisson=0.22,
                index=2.4,
                thermo_optic=1.86e-4,
                wavelength=1.55e-6,
            )
            record(n, result["phase"], len(mesh.cells), begin)
        mean = 1e4 * value**2 / (12 * 100)
        check(
            "Uniform heating · exact mean",
            100 * abs(result["mean"] / mean - 1),
            0.2,
            "%",
            "Refine along the current path.",
        )
        check(
            "Heat balance",
            100 * abs(result["removed"] / result["power"] - 1),
            0.001,
            "%",
            "Inspect sink faces and current transfer.",
        )
        check("Linear residual", result["residual"], 1e-8, "", "Tighten the linear solver tolerance.")
        metrics = {
            "Electrical power · mW": 1000 * result["power"],
            "Mean rise · K": result["mean"],
            "Extension · nm": result["elongation"] * 1e9,
            "Interferometer output · %": 100 * np.cos(result["phase"] / 2) ** 2,
        }
        profile = dict(
            label="Axial temperature rise · K",
            x="Position · µm",
            points=np.column_stack(
                [np.linspace(0, 20, n + 1), result["temperature"].reshape(n + 1, -1).mean(1)]
            ).tolist(),
        )
        note = "One 20 µm interferometer arm with fixed-temperature contacts. Joule heating drives thermal expansion and first-order optical phase. The analytical mean checks heat conduction. The uniform optical mode neglects photoelasticity."
    elif study == "taper":
        z = np.linspace(0, 0.002, 7)
        radii = np.linspace(4.1, value, len(z)) * 1e-6
        setup = dict(wavelength=1.55e-6, aperture=0.14, cladding=1.444)
        for n in (3, 5, 7):
            stage(f"LP01 · seven axial sections · {n} core intervals")
            begin = perf_counter()
            result = fiber_taper(positions=z, radii=radii, resolution=n, outer_radius=32e-6, **setup)
            record(n, result["phase"], result["cells"], begin)
        theory = np.array([lp01_index(radius=r, **setup) for r in radii])
        check(
            "Infinite-cladding LP01",
            np.max(abs(theory - result["indices"])),
            1e-5,
            "index",
            "Enlarge the cladding and increase core resolution.",
        )
        check(
            "Guided sections",
            sum(result["indices"] <= setup["cladding"]),
            0,
            "",
            "Increase the radius or reduce wavelength.",
        )
        metrics = {
            "Entrance index": result["indices"][0],
            "Exit index": result["indices"][-1],
            "Largest index difference": max(abs(result["indices"] - theory)),
        }
        profile = dict(
            label="Effective index", x="Position · mm", points=np.column_stack([z * 1000, result["indices"]]).tolist()
        )
        note = "Scalar weak guidance at 1550 nm. Seven local modes give accumulated phase above the cladding phase. The reference solves the Bessel dispersion equation. This radial study assumes adiabatic propagation and does not estimate radiation loss."
    elif study == "particle":
        stage("Dipole absorption and radial heat conduction")
        begin = perf_counter()
        report = laboratory.run_experiment(study="nanothermal", parameters={"intensity": value, "radius": 15})
        for n, rise in zip(report["levels"], report["values"], strict=True):
            record(n, rise, n, begin)
            levels[-1]["seconds"] = None
        metrics = report["metrics"]
        exact = metrics["Absorbed (µW)"] * 1e-6 / (4 * np.pi * 0.6 * 15e-9)
        check(
            "Infinite-water conduction",
            100 * abs(rise / exact - 1),
            0.2,
            "%",
            "Increase radial resolution and retain the far-field tail.",
        )
        check("Passive heat source", int(exact <= 0), 0, "", "Check the sign of the imaginary permittivity.")
        profile = dict(
            label="Radial rise · K",
            x="Radius · nm",
            points=[[1.25 * i, v] for i, v in enumerate(report["maps"]["Temperature rise (K)"][80][80:])],
        )
        note = "15 nm radius at 532 nm in water. A radiation-corrected dipole supplies absorbed power. The exact spherical conduction reference checks the heat integral only. One laboratory call times all radial grids together."
    elif study == "flow":
        for level in range(4):
            stage(f"Sheath flow and particle transport · level {level + 1}")
            begin = perf_counter()
            flow = fem.sheath_study(sample_rate=2e-12, sheath_rates=np.array([value, value]) * 1e-12, level=level)
            count = len(flow["mesh"].cells)
            record(count, flow["pressures"][0] - flow["pressures"][1], count, begin)
        paths = flow["paths"]
        detector = fem.cytometer(paths=paths, diameter=1e-6, wavelength=488e-9, particle_index=1.59, power=1e-3)
        tiny = fem.cytometer(paths=paths, diameter=10e-9, wavelength=488e-9, particle_index=1.59, power=1e-3)
        contrast = (1.59 / 1.333) ** 2
        rayleigh = (
            8 * np.pi / 3 * (2 * np.pi * 1.333 / 488e-9) ** 4 * (5e-9) ** 6 * ((contrast - 1) / (contrast + 2)) ** 2
        )
        check(
            "Rayleigh limit · 10 nm control",
            100 * abs(tiny["total"] / rayleigh - 1),
            1,
            "%",
            "Check optical units and small-particle assumptions.",
        )
        check(
            "Flow balance",
            100 * abs(flow["outlet"] * 1e12 / (2 + 2 * value) - 1),
            1,
            "%",
            "Refine the junction and outlet.",
        )
        check(
            "Missed crossings",
            abs(27 - len(flow["events"]["time"])),
            0,
            "",
            "Inspect particle paths and increase the tracking window.",
        )
        metrics = {
            "Outlet · nL/s": flow["outlet"] * 1e12,
            "Peak detector power · nW": max(detector["power"]) * 1e9,
            "Expected electrons": sum(detector["expected"]),
        }
        profile = dict(
            label="Detector signal · nW",
            x="Time · ms",
            points=np.column_stack([paths["time"] * 1000, detector["power"] * 1e9]).tolist(),
        )
        note = "27 passive tracers, 1 µm diameter optical spheres, 488 nm illumination. The independent small-sphere reference checks the optical limit. Flow balance checks conservation. Neither measures pressure accuracy."
    else:
        stage("Auditing reciprocal gradients")
        size = [2e-6, 1.2e-6]
        mesh = fem.rectangle_mesh(size=size, shape=(22, 14))
        x, y = mesh.points[mesh.cells].mean(1).T
        region = abs(x - 1e-6) < 0.64e-6
        waves = [0.92e-6, 1.10e-6]
        optimizer = fem.PortOptimizer(
            mesh=mesh,
            design=region,
            background=1,
            material=3,
            wavelengths=waves,
            targets={2: [1, 0], 3: [0, 1]},
            radius=130e-9,
            variations=[0, -0.03, 0.03],
            aggregation="rms",
        )
        initial = np.full(region.sum(), 0.37)
        checkpoint = project.get("checkpoint")
        if checkpoint is not None:
            if (
                not isinstance(checkpoint, dict)
                or checkpoint.get("format") != "router-1"
                or not isinstance(checkpoint.get("variables"), list)
            ):
                raise ValueError("Use a router-1 checkpoint.")
            initial = np.asarray(checkpoint["variables"], float)
            if (
                initial.shape != (region.sum(),)
                or not np.isfinite(initial).all()
                or np.any((initial < 0) | (initial > 1))
            ):
                raise ValueError("Invalid checkpoint variables.")
        audit = SensitivityStudy(lambda p: optimizer.evaluate(variables=p)[:2])
        rows = audit.check(
            np.full(region.sum(), 0.37), directions=np.random.default_rng(42).normal(size=(2, len(initial))), atol=1e-7
        )
        check(
            "Seed gradient audit",
            sum(not row["passed"] for row in rows),
            0,
            "",
            "Inspect directional derivatives before optimization.",
        )
        if not checks[-1]["passed"]:
            raise ValueError("Router gradient audit failed.")

        def accepted(state):
            stage(f"Accepted step {len(state.history) - 1} · loss {state.history[-1]:.5g}")
            if sample:
                sample(dict(format="router-1", variables=state.variables.tolist(), loss=list(state.history)))

        end = optimizer.optimize(initial=initial, iterations=int(value), max_fill=0.60, checkpoint=accepted)
        eps = np.ones(len(x))
        eps[region] += 2 * end.density
        original = eps.copy()
        powers = []
        defects = []
        for level in range(3):
            stage(f"Frozen design verification · {len(mesh.cells)} triangles")
            begin = perf_counter()
            pair = []
            for j, wave in enumerate(waves):
                ports = fem.PlanarMaxwell(mesh=mesh, permittivity=eps).ports(wavelength=wave)
                if len(ports.beta) != 4:
                    raise ValueError("Two propagating modes per lead are required.")
                column = abs(ports.scattering[:, 0]) ** 2
                defects.append(abs(column.sum() - 1))
                pair.append(100 * column[2 + j])
            powers.append(pair)
            record(len(mesh.cells), np.mean(pair), len(mesh.cells), begin)
            if level:
                levels[-1]["change"] = float(max(abs(np.subtract(pair, powers[-2]))))
            if level < 2:
                mesh = mesh.refine(marked=np.ones(len(mesh.cells), bool))
                eps = eps[mesh.parent_cells]
        stage("Independent finite-difference port calculation")
        grid = raster_permittivity(mesh=optimizer.mesh, epsilon=original, shape=[97, 65])
        reference = [
            100 * difference_ports(size=size, epsilon=grid, wavelength=wave)[j] for j, wave in enumerate(waves)
        ]
        check(
            "Independent port calculation",
            max(abs(np.subtract(pair, reference))),
            5,
            "pp",
            "Refine both port discretizations at fixed material layout.",
        )
        check("Lossless port balance", 100 * max(defects), 0.01, "pp", "Check lead modes and boundary conditions.")
        metrics = {
            "920 nm → mode 1 · %": pair[0],
            "1100 nm → mode 2 · %": pair[1],
            "Initial loss": end.history[0],
            "Final loss": end.history[-1],
            "Mean fill · %": 100 * end.density.mean(),
        }
        profile = dict(label="Accepted objective", x="Step", points=list(map(list, enumerate(end.history))))
        extra = dict(
            checkpoint=dict(format="router-1", variables=end.variables.tolist()),
            gradient=rows,
            channels=powers,
            reference=reference,
            layout=((grid.T - 1) / 2).tolist(),
        )
        note = "A filtered, continuous dielectric routes 920 nm and 1100 nm to different modes under ±0.03 material offsets. Verification freezes the nominal layout and checks both channels individually. Power errors are percentage points. A density filter cannot guarantee printable features."
    check(
        "Last two grid changes",
        max(row["change"] for row in levels[-2:]),
        target,
        "pp" if study == "router" else "%",
        "Increase resolution or reconsider the design before relying on the result.",
    )
    if study in ("particle", "phase"):
        length = 135e-9 if study == "particle" else 20e-6
        estimate = fem.refinement_estimate(
            spacings=[length / r["resolution"] for r in levels],
            values=[r["value"] for r in levels],
        )
        extra["estimate"] = estimate
        if estimate["correction"] is not None:
            axis = "Axial" if study == "phase" else "Radial"
            metrics[f"{axis} correction · {spec['unit']}"] = estimate["correction"]
            note += (
                f" {axis} Richardson correction uses only this refinement direction and excludes physical uncertainty."
            )
    if not np.isfinite(list(metrics.values())).all() or not np.isfinite(profile["points"]).all():
        raise ValueError("Non-finite study output.")
    return dict(
        study=study,
        input=dict(project),
        spec=spec,
        target=target,
        control=value,
        levels=levels,
        checks=checks,
        passed=all(row["passed"] for row in checks),
        metrics={k: float(v) for k, v in metrics.items()},
        profile=profile,
        note=note,
        seconds=perf_counter() - start,
        engine=fem.__version__,
        studio=__version__,
        **extra,
    )


def export_study(*, report):
    """Produce portable files from a completed in-process report."""
    spec = report["spec"]
    project = json.dumps(report["input"], allow_nan=False)
    script = f'''"""Replay with OptiFEM {report["engine"]} and Studio {report["studio"]} development sources."""
import json
from pathlib import Path
from optifem_studio.flagships import run_flagship, export_study

# {spec["control"]}. The mesh target is in {"percentage points" if report["study"] == "router" else "percent"}.
project = json.loads({project!r})
result = run_flagship(project=project)
print(result["metrics"])
for check in result["checks"]:
    print("PASS" if check["passed"] else "FAIL", check["label"], check["error"], check["unit"])
files = export_study(report=result)
Path("{report["study"]}.html").write_text(files["html"],encoding="utf-8")
'''
    rows = report["levels"]
    csv = (
        "resolution,work,value_"
        + ("percent" if spec["unit"] == "%" else spec["unit"])
        + ",change_"
        + ("pp" if report["study"] == "router" else "percent")
        + ",seconds\n"
    )
    csv += "".join(
        ",".join(
            str(row[key]) if row[key] is not None else ""
            for key in ["resolution", "work", "value", "change", "seconds"]
        )
        + "\n"
        for row in rows
    )
    checks = "".join(
        f"<tr><td>{'✅ Pass' if c['passed'] else '❌ Review'}</td><td>{escape(c['label'])}</td><td>{c['error']:.5g} {c['unit']}</td><td>{c['limit']} {c['unit']}</td><td>{'' if c['passed'] else escape(c['advice'])}</td></tr>"
        for c in report["checks"]
    )
    details = "".join(f"<li>{escape(name)} <b>{value:.6g}</b></li>" for name, value in report["metrics"].items())
    table = "".join(
        f"<tr><td>{r['resolution']}</td><td>{r['work']}</td><td>{r['value']:.7g}</td><td>{r['change'] if r['change'] is not None else '—'}</td><td>{round(r['seconds'], 5) if r['seconds'] is not None else '—'}</td></tr>"
        for r in rows
    )
    x, y = np.array(report["profile"]["points"]).T
    line = " ".join(
        f"{a:.3f},{b:.3f}"
        for a, b in zip(
            10 + 580 * (x - x.min()) / (np.ptp(x) or 1), 120 - 110 * (y - y.min()) / (np.ptp(y) or 1), strict=True
        )
    )
    html = f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>{escape(spec["title"])}</title>
<style>body{{max-width:900px;margin:3rem auto;padding:0 2%;font:16px/1.5 system-ui;color:#162d44}}h1,h2{{line-height:1.15}}h2{{margin:1.4em 0 .4em}}table{{border-collapse:collapse;width:100%;font-size:14px}}th,td{{text-align:left;padding:.45em;border-bottom:1px solid #b5c5ce}}svg{{width:100%;max-height:160px}}section{{break-inside:avoid}}small{{color:#38616a}}</style>
<small>OptiFEM {report["engine"]} · Studio {report["studio"]} · {report["seconds"]:.3f} s</small>
<h1>{escape(spec["title"])}</h1><p>{escape(spec["control"])} · {report["control"]} &nbsp; | &nbsp; {escape(spec["observable"])} · <b>{rows[-1]["value"]:.6g} {spec["unit"]}</b></p>
<p>{escape(report["note"])}</p><ul>{details}</ul>
<section><h2>{escape(report["profile"]["label"])}</h2><svg viewBox="0 0 600 130"><path d="M10 10V120H590" stroke="#789" fill="none"/><polyline points="{line}" stroke="#007870" stroke-width="2" fill="none"/></svg>
<small>{escape(report["profile"]["x"])} · {x.min():.5g} to {x.max():.5g} &nbsp; | &nbsp; Range · {y.min():.5g} to {y.max():.5g}</small></section>
<section><h2>Verification</h2><table><tr><th>Result</th><th>Check</th><th>Error</th><th>Limit</th><th>Action</th></tr>{checks}</table></section>
<section><h2>Refinement</h2><table><tr><th>{spec["axis"]}</th><th>Cells or shells</th><th>{spec["observable"]} ({spec["unit"]})</th><th>Change ({"pp" if report["study"] == "router" else "%"})</th><th>Seconds</th></tr>{table}</table></section>
<p>Changes compare successive levels. The target checks recent changes and does not bound physical error. Use Print to save this report as PDF.</p></html>"""
    return dict(html=html, csv=csv, python=script)


if __name__ == "__main__":
    import argparse
    from pathlib import Path

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", choices=[*STUDIES, "all"])
    parser.add_argument("--target", type=float)
    parser.add_argument("--value", type=float)
    parser.add_argument("--output", type=Path, default=Path("build/flagships"))
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    if args.study == "all" and args.value is not None:
        parser.error("Choose one study to change its control.")
    for name in STUDIES if args.study == "all" else [args.study]:
        request = {"study": name, **{k: v for k, v in vars(args).items() if k in {"value", "target"} and v is not None}}
        report = run_flagship(project=request)
        files = export_study(report=report)
        for suffix, content in dict(
            json=json.dumps(report, indent=2, allow_nan=False), html=files["html"], csv=files["csv"], py=files["python"]
        ).items():
            (args.output / f"{name}.{suffix}").write_text(content, encoding="utf-8")
        print(name, "PASS" if report["passed"] else "REVIEW", report["seconds"], flush=True)
