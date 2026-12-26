# Where does a 3D Maxwell solve spend time?

For 10,836 unknowns, the direct linear solve consumed 98% of wall
time. Flexible GMRES reduced total time by 5.9× and process peak
memory by 65%. Even then the linear solve consumed 81% of elapsed
time. Prioritize solver setup, preconditioning and iteration counts
before optimizing element integration for this case.

| Unknowns | Method | Element assembly (ms) | Linear solve (ms) | Total (ms) | Peak RSS (MiB) |
|---:|---|---:|---:|---:|---:|
| 1,206 | LU | 2.2 | 22.9 | 33.6 | 46.1 |
| 1,206 | FGMRES | 2.1 | 14.6 | 24.9 | 44.7 |
| 4,401 | LU | 7.1 | 435.7 | 469.1 | 90.0 |
| 4,401 | FGMRES | 11.6 | 126.4 | 177.6 | 68.6 |
| 10,836 | LU | 17.4 | 4002.4 | 4085.2 | 421.5 |
| 10,836 | FGMRES | 23.1 | 563.9 | 692.4 | 145.8 |

A cube of index 1.2 + 0.02i occupies the middle third of a 2 µm
box along each axis. Vacuum wavelength is 1.5 µm. Each run uses
one worker and 7, 10 or 13 nodes per axis. The script compares
scattering areas between solvers at a relative tolerance of 1e-5.
This tests solver agreement on a shared grid.

Each method and size runs in a fresh macOS ARM64 process. Values
are medians of three profiled calls after one warm-up. Assembly
covers local matrices and loads. Solve includes global system setup.
Total includes geometry processing and optical outputs, excluding
mesh creation. Peak resident memory includes Python, the mesh and
the warm-up. Profiling adds overhead. These figures apply to this
machine and workload only.

[Raw measurements](performance.jsonl) · [Profiling script](../tools/optical_performance.py)

```sh
OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python tools/optical_performance.py
```
