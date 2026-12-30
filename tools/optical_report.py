"""Render the saved cross-package comparisons as a GitHub report."""

import json
from pathlib import Path

metadata, *rows = [json.loads(line) for line in Path("benchmarks/optics.jsonl").read_text().splitlines()]
print("""# Optical reference measurements

[Raw SI data](optics.jsonl) · [Benchmark source](../tools/optical_references.py)

## Fundamental scalar mode against SuPyMode

At 1550 nm the step-index fiber has a 4.5 µm core radius and a
cladding index of 1.444. Five independent sections scale the radius
and ±16 µm window together from 100% down to 80% in 5% steps.
Each comparison matches the finite-difference exterior Dirichlet nodes.
OptiFEM assigns each triangle by its centroid. The table shows the
largest absolute effective-index difference across the five sections.

| Core index | FD resolution | Maximum | Scale at maximum |
|---|---:|---:|---:|""")
for index in (1.45, 1.47):
    for resolution in (61, 121):
        subset = [r for r in rows if r["index"] == index and r["resolution"] == resolution]
        if sorted(round(r["ratio"] * 100) for r in subset) != [80, 85, 90, 95, 100]:
            raise ValueError("Incomplete scale sweep")
        error, ratio = max((abs(r["fem"] - r["supymode"]), r["ratio"]) for r in subset)
        print(f"| {index} | {resolution} | {error:.3g} | {ratio:.0%} |")
print("""
A preliminary five-slice taper run lost the weakly guided branch
(overlap below 0.04). We therefore rebuild each physical section
and use only the first slice. These results test effective indices,
not taper tracking, vector polarizations or radiation loss.

## Sphere cross sections against PyMieSim

At 1 µm in vacuum, compare fitted tetrahedra with Mie efficiencies
times geometric area. The 2.16 µm cube includes 480 nm absorbing
layers on each side. The two meshes request 240 and 200 nm bulk
spacing and a particle spacing of radius/3 and radius/4 respectively.
FGMRES uses four workers and a relative residual target of 1e-6.

| Radius (nm) | Index | Cells | Scattering error | Absorption error |
|---:|---|---:|---:|---:|""")
for radius in (120, 200, 300):
    spheres = [r for r in rows if r.get("radius_nm") == radius]
    if len(spheres) != 2 or spheres[0]["cells"] >= spheres[1]["cells"]:
        raise ValueError("Expected two distinct meshes per sphere")
    for row in spheres:
        errors = [abs(a - b) for a, b in zip(row["fem_m2"], row["mie_m2"], strict=True)]
        sca, absorption = row["mie_m2"]
        loss = f"{errors[1]:.2e} m²" if radius == 120 else f"{errors[1] / absorption:.2%}"
        print(f"| {radius} | {row['index']} | {row['cells']} | {errors[0] / sca:.2%} | {loss} |")
print("""
Errors are absolute differences divided by the reference magnitude,
except for lossless absorption where the reference is zero to roundoff.
Mesh refinement can increase the discrepancy. Two meshes at fixed layer
thickness cannot establish an error bound. The linear residual measures
the discrete solve alone.

## Reproduce

Run from the Studio checkout with OptiFEM including its CAD dependencies,
PyMieSim and SuPyMode available.

```sh
python tools/optical_references.py > benchmarks/optics.jsonl
python tools/optical_report.py > benchmarks/README.md
```

The editable OptiFEM checkout reported a different package metadata
version from its source. The run used [this engine revision](https://github.com/MartinPdeS/OptiFEM/tree/c9a781b81ae40ea9f928f12b388b749ecccd3a5e).
""")
print("Recorded versions include " + ", ".join(f"{key} {value}" for key, value in metadata.items()) + ".")
