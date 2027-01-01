# OptiFEM ecosystem audit

31 December 2026 · local development checkouts · macOS arm64

## Where to invest next

1. **Check the partitioned acoustic cavity across platforms.** B01's worst frequency discrepancy is 4.974% against a 5% screening limit. Compare the same five modes on Linux, macOS and Windows. Report changes in mode ordering, frequencies in Hz, boundary geometry and observed mesh drift. Preserve the published threshold.
2. **Profile the optical inclusion fiber before rewriting solvers.** The finest P01 level compares two vector element orders against an independent discretization. Time reference computation, assembly, factorization and extraction independently. Retain the modal residual test and the absolute splitting comparison. A faster solve that changes branch identity fails this comparison.
3. **Connect guided optics to the existing engine verification paths.** Start with a loss study that records mode overlap, mesh and absorber sensitivity separately. Test it on the supported reference geometry before generalizing to arbitrary fibers.
4. **Recover rejected mechanical assemblies.** Reproduce the pulley timeouts and cylinder admission failures with the existing CAD corpus. Track all submitted files, import time, positive volume, face identity, patch-test error and peak memory. Use the existing failures for development, then freeze an unseen family for acceptance.

## Measurements and changes

The [0.39.7 numerical baseline](../OptiFEM-Benchmarks/results/engine-0.39.7/README.md)
covers 92 passing studies, 563 refinement levels and 1,689 evaluations.
P01 and X02 accounted for 64.5% of the measured evaluation time on the
second run. These figures include reference work and were measured on a
shared host. Prioritize a controlled profiling experiment before changing
the underlying algorithms.

The benchmark dashboard now shows timings, near-limit cases and environment
differences. The two 147,456-triangle acoustic plots use nodal interpolation at
triangle centroids, preserving distinct nodes across the partition. Coordinate
units are separate from mode shape amplitude. The raw eigenvectors are retained.

The public and bundled catalogs contain 626 YAML files together. Three paired
parsing trials with the order alternating between pairs used PyYAML 6.0.3,
preloaded text and the same interpreter. SafeLoader took 4.15–4.41 s
(median 4.28 s). CSafeLoader took 0.531–0.541 s (median 0.537 s).
All serialized records matched exactly. The change speeds parsing only.
The tools fall back to SafeLoader when the compiled loader is unavailable.

All seven editable packages now resolve to the checked-out versions in the
shared environment. Three external comparison packages still have metadata
that differs from the imported modules. See the [readiness report](build/ecosystem/readiness.json).
Resolve that drift in a compatible environment before release qualification.
Two pre-existing dependency conflicts involving RosettaX and PyMieSimX are
outside these checkouts.

## What already exists

| Area | Evidence | Remaining work |
|---|---|---|
| Linear systems | [SolverPlan](../OptiFEM/OptiFEM/studies.py) analyzes sparse systems, admits a solve within a memory estimate and supports repeated loads. [Device selection](../OptiFEM/OptiFEM/backends.py) supports optional Metal and CUDA for compatible CG. | Measure repeated load reuse in a real sweep. Invalidate reuse on operator, material or mesh changes. A device capability does not imply a speedup. |
| Coupling | [Coupled devices](../OptiFEM/OptiFEM/coupled_devices.py) already include thermal, acoustic and electromechanical workflows. Studio also has a [guided feedback register](docs/source/guided_feedback.rst). | Preserve independent residual and conservation checks at each transfer. |
| Mesh and CAD | [Engineering record](../OptiFEM/MESHING_ROADMAP.md) covers tensor refinement, interface-aware transfer and clearance sizing. The existing [IC04 holdout](../OptiFEM-Benchmarks/results/mechanical-holdout/README.md) passed 15 of 21 admitted files, from 24 submitted. | The remaining nine include three admission failures, two rejections and four timeouts. This audit did not rerun IC04. |
| Guided optics | The [capability matrix](docs/source/capabilities.rst) distinguishes Studio's cavity and port workflows from engine support for evanescent modes, open lossy leads and nested fiber qualification. | Expose branch tracking and individual pass criteria before expanding the GUI to additional geometries. |
| Renderer and shared controls | Studio pins the shared source files in [shared.json](frontend/shared.json). The engine [pins geometry code](../OptiFEM/tools/geometry.json) separately. | Verify pins against actual sibling files, including uncommitted changes. A matching version does not prove equal sources. |
| Validation | [Benchmark results](../OptiFEM-Benchmarks/STATUS.md) cover numerical references, experiments, external comparisons and engineering models. | A passing numerical test applies to its declared observable. For example, the channel wake still needs independent measurements at matching blockage, inlet and Reynolds number. |

## Direct references and duplicated work

Run `make ecosystem` to regenerate the [API inventory](build/ecosystem/inventory.md)
and [file-level evidence](build/ecosystem/inventory.json). The scanner found 184 exported
engine names, 77 explicitly referenced in the Studio backend and 36 in the benchmark
package. These are counts of names, including result types. They do not measure feature
coverage. For instance, a guide's `verify` method can call `verify_modes` without
mentioning the latter in the calling test. See [optical tests](../OptiFEM/tests/test_optical_design.py).

The scanner found no exact cross-project matches among module-level Python function
bodies at least ten lines long in the engine, backend and benchmark package.
It cannot rule out equivalent algorithms, wrappers, methods or duplication in C++ and
TypeScript. Preserve independent reference solvers. The intentional embedded snapshots
have hash checks. The two example catalogs are separate distribution channels.

## Workflow comparison

[COMSOL's documented mesh refinement workflow](https://www.comsol.com/support/knowledgebase/1261)
allows users to select an error measure, adaptation strategy and refinement budget.
Studio already [refines selected quantities](optifem_studio/refinement.py).
A useful next step is to show the chosen observable, refinement history, stopping
reason and budget together for each physics type.

[Ansys HFSS documents multiple-frequency adaptation](https://ansyshelp.ansys.com/public/Views/Secured/Electronics/v242/en/Subsystems/HFSS/Content/HFSS/SettingtheSolutionFrequency.htm)
with a maximum change in scattering parameters across selected frequencies.
Studio already checks changes in complex port coefficients across refinements.
I found no single Studio control that enforces a shared mesh across selected frequencies
and requires every frequency to pass. An acceptance case should include a narrow
resonance, a weak port, a mode cutoff and a deliberately exhausted pass budget.
These comparisons concern documented workflows. No commercial solver was run.

## Reproducing the audit

Use sibling checkouts of OptiFEM, OptiFEM-Studio, OptiFEM-Examples, OptiFEM-Benchmarks,
Scientific-CAD, Scientific-Mesh, Scientific-Renderer and Scientific-Studio.
Use the same interpreter for every command with the development dependencies installed.

```sh
make ecosystem
make -C ../OptiFEM-Benchmarks full
make ecosystem REPORT=../OptiFEM-Benchmarks/build/report/report.json
```

The optional report check verifies the current engine fingerprint, embedded sources,
refinement schedules, repetitions, complex reference errors and measured memory.
See `build/ecosystem/readiness.json` for problems and comparison dependency warnings.
Development qualification permits local edits. Candidate qualification requires clean
version tags and consistent dependency records.

## Catalog boundaries

The [offline Examples gallery](../OptiFEM-Examples/index.html) uses the last MIT
snapshot, af473530, with 310 models including the blank volume and 191 studies.
Studio has 314 models and 194 studies. Its additional models are the axial turbine,
torsion mirror, traction motor and wind turbine. It also has three newer metal
propagation plots. Preserve the [licensing boundary](LICENSING.md) when refreshing
the external library. The four older example folders and original stop-gap study
are available [in the archive](../OptiFEM-Examples/legacy/0.35.0).
