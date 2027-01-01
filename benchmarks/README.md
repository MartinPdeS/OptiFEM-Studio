# Optical reference measurements

[Raw SI data](optics.jsonl) · [Benchmark source](../tools/optical_references.py)

## Fundamental scalar mode against SuPyMode

At 1550 nm the step-index fiber has a 4.5 µm core radius and a
cladding index of 1.444. Five independent sections scale the radius
and ±16 µm window together from 100% down to 80% in 5% steps.
Each comparison matches the finite-difference exterior Dirichlet nodes.
OptiFEM assigns each triangle by its centroid. The table shows the
largest absolute effective-index difference across the five sections.

| Core index | FD resolution | Maximum | Scale at maximum |
|---|---:|---:|---:|
| 1.45 | 61 | 3.45e-05 | 100% |
| 1.45 | 121 | 1.87e-05 | 80% |
| 1.47 | 61 | 0.000133 | 80% |
| 1.47 | 121 | 2.79e-05 | 80% |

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
|---:|---|---:|---:|---:|
| 120 | 1.2 | 19932 | 0.46% | 7.85e-32 m² |
| 120 | 1.2 | 25536 | 0.82% | 7.85e-32 m² |
| 200 | (1.5+0.05j) | 21444 | 4.47% | 2.73% |
| 200 | (1.5+0.05j) | 28296 | 1.08% | 0.84% |
| 300 | (1.2+0.01j) | 22536 | 3.33% | 1.79% |
| 300 | (1.2+0.01j) | 26352 | 3.63% | 2.26% |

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

Recorded versions include python 3.13.7, engine_source 0.34.0, OptiFEM 0.33.0.dev0, PyMieSim 6.3.7, SuPyMode 2.8.1, numpy 2.2.6.

## Interactive rendering

Use Node 22 and Studio's Python testing environment. Run `make frontend` after
editing the viewer. From the repository root, run

```sh
make benchmark-renderer
```

The first benchmark alternates two grid locators on a fixed mesh of 24,576
tetrahedra. It discards the first pair and prints seven timings per backend.
Every run compares the entire 53 × 53 × 53 ownership and weight buffers.
The timed operation starts with packed coordinates and connectivity and ends
with the grid map. It includes the WebAssembly memory copy and excludes field
values, the FEM solve, shader compilation and drawing. The regular regression
test also checks a sloping boundary, reversed orientation, duplicate cells and
an empty region. Timing thresholds depend on the machine.

The second benchmark opens a local Studio server on port 8194 and uses
Playwright with installed Chrome. To customize the run, invoke
`python tools/benchmark_wavefield.py --port 8194 --channel chrome --repeats 3`.
It solves the plasmonic bowtie, selects a 19% mask, P99.9 scale, 0.55 cycles/s,
WebGPU interpolation and glow. It reports the actual interpolation backend,
browser animation callbacks per second, distinct phase updates per second and
95th percentile frame intervals. Each sample covers at least 2.2 seconds.
Steady playback must advance without worker messages or 3D texture uploads.
Both propagation and signed playback must restore the original canvas size
on pause. Browser callbacks are a responsiveness proxy, not a GPU timer.

### Data flow

```mermaid
flowchart LR
  FE[OptiFEM C++ grid locator] --> Py[Python binding]
  FE --> WASM[Embedded WebAssembly]
  WASM --> Preview[Coarse optical grid]
  WASM --> Worker[Refinement worker]
  TS[TypeScript fallback] --> Worker
  Worker --> Grid[Cached cell IDs and weights]
  Grid --> WGSL[WebGPU interpolation]
  Grid --> CPU[CPU interpolation]
  WGSL --> GL[WebGL 2 volume renderer]
  CPU --> GL
  Preview --> GL
  Mesh[Complex nodal data] --> Signed[GPU marching tetrahedra during playback]
  HDF5[Saved result] --> API[Bounded binary windows]
  API --> Nodes[WebGPU or WebGL 2 node viewer]
```

The worker keeps one mesh and one refinement grid. It coalesces pending
changes, reuses the device and weights, and reads all field channels back
together. Changing the grid invalidates the resident map. Leaving refinement
terminates the worker. Optical rendering uses a phase-independent upper bound
per brick and skips only regions below the mask and adaptive integration
threshold. Signed playback computes triangle crossings on the GPU. Paused
and exported contours use the original CPU calculation.

The checked-in WebAssembly payload keeps normal frontend builds independent
of a compiler. To update it, place the matching OptiFEM checkout beside
Studio, set `ZIG` to the Zig 0.14.1 executable, run
`python tools/build_lattice.py` and rebuild. The generated module records the
SHA-256 of `OptiFEM/cpp/lattice.hpp`. The engine binding
`OptiFEM._native.lattice_map(points, cells, size, shape)` accepts contiguous
float64 xyz points and uint32 tetrahedra and returns owned arrays in zyx
order. Uncovered nodes have owner 0xffffffff and zero weights.

### Inspect a saved result

Set `OPTIFEM_RESULT_FILE` to the path of a completed HDF5 result before
starting Studio. Open `http://127.0.0.1:8050/?result` with the default port.
The viewer reads real scalar fields on 3D nodes. Overview and Detail stride
through the file. Contiguous pages let you inspect every node in file order.
Each request contains at most 16,384 rows of xyz coordinates in metres and
one scalar value. At most 65,536 nodes are displayed. Camera fitting and the
legend use the current sample. Sparse sampling can omit local extrema.

[Recorded rendering samples](rendering.jsonl) cover a single Apple silicon
machine. The map took 8.96 ms median in WebAssembly (8.41–15.72 ms) and
123.60 ms in TypeScript (107.67–214.66 ms). This measures the locator only.
In Chrome, the bowtie ran at 28.4–29.8 phase updates/s for propagation and
29.8–29.9 for signed surfaces. The browser delivered about 60 callbacks/s.
These results used WebGPU interpolation and a 2592 × 1560 paused canvas.
