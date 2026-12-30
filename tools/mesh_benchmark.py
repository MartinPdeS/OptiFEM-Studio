"""Run the Studio heat presets against a uniformly heated slab in fresh processes."""

import argparse
import json
import os
import platform
from pathlib import Path
from statistics import median
import subprocess
import sys
from time import perf_counter
import numpy as np
from optifem_studio.builder import calculate

try:
    import resource
except ImportError:
    resource = None

presets = [24, 64, 128, 256, [16, 12, 10], [24, 18, 16], [40, 32, 26], [64, 52, 48]]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--case", type=int, choices=range(len(presets)))
parser.add_argument(
    "--extra-fine-3d", action="store_true", help="Request the largest CPU grid subject to the live memory guard."
)
parser.add_argument("--baseline", type=Path, help="Compare against a JSON Lines run on this machine.")
parser.add_argument(
    "--max-increase", type=float, default=0.25, help="Allowed fractional increase in median time and peak RSS."
)
args = parser.parse_args()
if not 0 <= args.max_increase < float("inf"):
    parser.error("Choose a finite, nonnegative allowance.")
if args.baseline and args.case is not None:
    parser.error("Compare complete runs without --case.")
if args.case is None:
    environment = dict(system=platform.platform(), python=platform.python_version(), numpy=np.__version__, threads=1)
    grids = presets if args.extra_fine_3d else presets[:-1]
    reference_rows = []
    if args.baseline:
        with args.baseline.open(encoding="utf-8") as stream:
            records = [json.loads(line) for line in stream if line.strip()]
        if not records or records[0] != environment:
            parser.error("Repeat the baseline on the same platform with matching Python, NumPy and thread settings.")
        reference_rows = records[1:]
        if [row["grid"] for row in reference_rows] != grids:
            parser.error("Compare the same mesh presets in both runs.")
    print(json.dumps(environment), flush=True)
    regressions = []
    for index, grid in enumerate(grids):
        child = subprocess.run(
            [sys.executable, __file__, "--case", str(index)],
            check=True,
            text=True,
            stdout=subprocess.PIPE,
            env=dict(
                os.environ,
                OMP_NUM_THREADS="1",
                OPENBLAS_NUM_THREADS="1",
                VECLIB_MAXIMUM_THREADS="1",
                MKL_NUM_THREADS="1",
            ),
        )
        row = json.loads(child.stdout)
        print(json.dumps(row), flush=True)
        if not reference_rows:
            continue
        baseline = reference_rows[index]
        if "skipped" in row or "skipped" in baseline or row["elements"] != baseline["elements"]:
            regressions.append(f"{grid} cannot be compared because a solve was skipped or the mesh changed")
            continue
        for metric in ("warm_median_s", "peak_rss_MiB"):
            before, after = baseline[metric], row[metric]
            if before is None and after is None and metric == "peak_rss_MiB":
                continue
            if before is None or after is None or not 0 < before < float("inf") or not 0 < after < float("inf"):
                regressions.append(f"{grid} has invalid measurements for {metric}")
            elif after > before * (1 + args.max_increase):
                regressions.append(
                    f"{grid} {metric} increased by {after / before - 1:.1%} ({before:.4g} to {after:.4g})"
                )
    if regressions:
        raise SystemExit("\n".join(regressions))
    raise SystemExit

density = presets[args.case]
# Both sections have a fixed bottom at 300 K and all remaining sides insulated.
medium = dict(n=1.5, loss=0, sigma=1, eps=1, dn=0, r=0, k=2, q=3e12)
thickness_um = 2
if isinstance(density, int):
    free = dict(type="free", value=0)
    model = dict(
        format=2,
        w=4,
        h=thickness_um,
        items=[],
        bg=medium,
        study=dict(res=density),
        physics=dict(heat=True, electric="off", optical=False),
        bc=dict(heat=[free, free, dict(type="fixed", value=300), free]),
    )
else:
    model = dict(
        format=3,
        size=[4, 3, thickness_um],
        grid=density,
        items=[],
        bg=medium,
        physics="heat",
        sink="z_min",
        temperature=300,
        compute="cpu",
        workers=1,
    )
reference = medium["q"] * (thickness_um * 1e-6) ** 2 / (3 * medium["k"])
timings = []
for repeat in range(4):
    start = perf_counter()
    try:
        result = calculate(project=model, solve=True)
    except ValueError as error:
        if "RAM" not in str(error) and "memory" not in str(error):
            raise
        print(json.dumps(dict(grid=density, skipped=str(error))))
        raise SystemExit
    timings.append(perf_counter() - start)
    temperature = np.asarray(next(field["values"] for field in result["fields"] if field["name"] == "Temperature"))
    cells = len(result["cells"])
    if model["format"] == 3:
        rise = np.average(temperature[np.asarray(result["cells"])].mean(axis=1) - 300, weights=result["volumes"])
    else:
        rise = (temperature - 300).mean()
    del result
    if not np.isfinite(rise) or abs(rise - reference) > 0.01 * reference:
        raise ArithmeticError("Slab mean differs from the analytical rise by more than 1%")
peak = None
if resource and sys.platform in ("linux", "darwin"):
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024**2 if sys.platform == "darwin" else 1024)
print(
    json.dumps(
        dict(
            grid=density,
            elements=cells,
            mean_rise_K=rise,
            reference_K=reference,
            relative_error=abs(rise - reference) / reference,
            cold_s=timings[0],
            warm_median_s=median(timings[1:]),
            warm_range_s=[min(timings[1:]), max(timings[1:])],
            peak_rss_MiB=peak,
        )
    )
)
