# Developing OptiFEM Studio

Read [the licensing and contribution terms](LICENSING.md) before submitting code.
External contributions require a separate written rights agreement before
acceptance. Identify the author, employer permissions, affected revisions
and third-party material. Keep signed records outside the repository.

Use Python 3.12–3.14 and Node.js 22. From a virtual environment run

```sh
make editable PYTHON=python
python -m playwright install chromium
make check PYTHON=python
make browser PYTHON=python
make docs PYTHON=python
```

Edit React and TypeScript in `frontend/src`. Commit the rebuilt bundle under
`optifem_studio/assets` so users can install the wheel without Node.js.
Keep finite element kernels in the separate OptiFEM engine.

Use the shared workspace navigation and inspectors for every example.
Keep example names and identifiers out of panel selection. Use model
capabilities to limit individual controls, such as the available mesh
densities for a fitted domain. Check the catalog with
`frontend/tests/inspectors.mjs` and test interactions with `make browser`.

Built-in examples live in `examples/<name>/example.yml` (schema version 2).
The file defines the model, default result plot, field checks and attached
study plans. See the example catalog section of the developer guide for units
and the mapping in `examples/schema-fields.json`. Use a unique name and catalog order.

Run `make previews` to capture the real Studio views with Playwright, solve
the catalog and rebuild the packaged gallery. Use `make previews EXAMPLE="Directional coupler"`
for one model and its attached studies or `make previews STUDY="core-map"`
for one dashboard. Use `make previews CHANGED=1` for missing or stale captures.
Run the full capture after changing the renderer. To resume an interrupted
full render, create a timestamp file before starting, then pass its path to
`tools/render_gallery.py --resume-since` on retries. Only matching receipts
newer than that file are reused. Set `STUDIO_PREVIEW_BROWSER=chrome` for
installed Chrome. For serial captures and catalog checks on a
memory-constrained machine, `STUDIO_PREVIEW_RAM_PERCENT` sets the available
RAM share (5–80) for models without an explicit setting. Mesh inputs stay
unchanged. The testing and previews extras and Chromium are required.
Inspect the images before committing. Keep the generated checks and images
with their definitions. Avoid editing the packaged assets directly.

Run `make serve` in one terminal and `make screenshots` in another to
refresh the illustrated guide from the local server. Use the same
`PORT=8051` on both commands to change ports. The screenshot tool uses
fresh browser contexts. Commit the reviewed images under
`docs/source/_static`. Update `readme.yml` and run `make readme` to
regenerate `README.rst`.

Build distributions with `make build`. The noarch Conda recipe depends on
the compiled engine from the martinpdes channel. Test it with
`conda build conda.recipe -c martinpdes -c conda-forge`.

Add release notes under Unreleased, fetch tags and run `make release-check`.
Public publishing is disabled. See LICENSING.md before preparing any build.

Run `make help` for developer commands. Use `make quality` for Ruff and README
checks, `make coverage` for the terminal and XML reports, and `make build`
to build and validate both distributions. `make clean` removes build outputs,
coverage reports and tool caches.

### Shared browser code

Scientific-Renderer owns camera controls, GPU layers and viewport disposal.
Scientific-Studio owns quantities, dimensional expressions, theme preferences
and choice presentation. Scientific-Plot owns charts, profiles, measurements,
figure editing and exports. Scientific-Studies owns sampling, optimization,
sensitivity and ordered execution. Studio supplies model conventions, units,
solver calls, cache, checkpoints and view state.

Normal builds use pinned files and need no sibling checkouts. To refresh,
place the four repositories alongside this one. Run `npm ci` and `npm test`
in the root of Scientific-Plot and Scientific-Studies or the frontend directory
of Scientific-Renderer and Scientific-Studio. Run
`node frontend/sync-shared.mjs --refresh` here, followed
by `make frontend`, `make check` and `make browser`. Review the changes to
`frontend/shared.json` and the generated files together.

To refresh only selected siblings, run
`node frontend/sync-shared.mjs --refresh Scientific-Plot Scientific-Studies`.
The Scientific-Studio measurement module re-exports Scientific-Plot for
compatibility. Edit the library sources and refresh the pins here.


## Workspace checks

### Live editing

After `make editable` and the Chromium install above, run `make dev` and
open http://127.0.0.1:5173/. Set `DEV_PORT` to change this port. Vite serves
source modules, proxies Studio API calls to a local Python process and
refreshes CSS and compatible React components in place. TypeScript runs in
watch mode. Changes to shared exports can cause a page reload. Restart after
backend or engine edits and run `python tools/compile_examples.py` after
changing example YAML. The development server leaves packaged assets alone.

Use `make dev-motor` to start in the solved motor workspace. The other
shortcuts are `dev-heat`, `dev-rotor`, `dev-optics`, `dev-metamaterial`,
`dev-waveguide` and `dev-mixer`. The first automatic solve saves a binary
result locally under `build/dev-results`. Later visits can replay it when
the full request, Python and numerical dependency versions, engine files
and Studio solver sources match. To prepare all seven examples ahead of
time run `make dev-cache`. Limit it with `CASES="heat motor"`.

The terminal reports saves and replays. Use `make dev-motor FRESH=1` to
disable caching. Clicking Solve always runs the solver. Use fresh solves
for measurements and scientific validation. `make clean` clears the result
cache, local visual baselines and timing history along with build outputs.

### Selecting checks

* `make quick` selects a small set of checks from tracked edits and untracked
  files. `make affected` includes broader browser and solver checks. Shared
  or unknown paths trigger full validation in affected mode. Selection
  uses file paths, so review the plan for cross-cutting changes.
* `make affected PLAN=1 BASE=origin/master` prints the commands without
  running them. Supply `FILES="frontend/src/resultsPanel.css"` to inspect
  one change in isolation. Set `BASE` to a commit or branch, defaulting to HEAD.
* `make typecheck` reuses TypeScript build information. `make test-parallel`
  and `make browser-parallel` use up to two workers by default. Available
  memory, container limits and CPU count can lower the count. Reserve consecutive
  ports from `STUDIO_TEST_PORT` for browser workers. Set `WORKERS=1` for
  memory-intensive studies. Keep `make check` and `make browser` as the
  full validation commands.
* `make benchmark` times a rebundle, two incremental type checks and a
  thermal browser run. `make dashboard` prints the latest and previous
  durations in seconds for each command recorded in `build/feedback.jsonl`.

### Visual comparisons

Run `make visual` to solve heat, motor, mixer and waveguide examples in
Chromium. It checks Plot controls for clipping and overlap in desktop dark
and 1024 × 768 light layouts with default and expanded controls. Inspect
`build/visual/current`, then use `make visual UPDATE=1` to record local
baselines. Use the same browser and machine for comparisons. Unrecorded
views receive layout checks only. Choose examples with `CASES="heat motor"`.
Subsequent runs save a diff and fail when more than 0.5% of pixels differ
by at least 25 levels in any RGB channel. Moving fields can require manual
review. These checks use fresh results and rebuild the packaged bundle.

For quick UI feedback after the first build, run ``make frontend-fast``
to rebundle the current sources. ``make browser-studies`` runs just the
study scenarios against that build. Set ``STUDIO_TEST_PORT`` to use a
different local port. Run ``make frontend`` for a checked build.

Run a focused browser scenario with `python tests/browser_smoke.py -k heat_pulses`.
Each scenario uses an isolated context. `make browser` runs them all.
Run `node tests/playback.mjs` from `frontend` to check physical time alignment
independently. The quantities, renderer and selection scenarios run the same way.
`make frontend` checks TypeScript and all client scenarios before bundling.

The solver and browser share `optifem_studio/limits.json`. Change numerical
budgets there and rebuild the client. Both archive readers use `optifem_studio/archive.json`.
Test earlier schema rejection and round trips when editing the format. Workspace panels receive their own state and actions
from `usePlanarWorkspace` or `useVolumeWorkspace`.

### Solver and study boundaries

Keep `builder.calculate` and `volume.calculate_volume` as the entry points.
A change to numeric input validation belongs in `_inputs.py`. Both editors
expand resistivity slopes in `_feedback.py` and pass them to OptiFEM.
Keep the planar text metrics and the volume numeric metrics compatible
with existing saved projects.

The 3D builder prepares a `VolumeStudy` per mesh. Maxwell and port adapters
live in `_volume_maxwell.py`, and conduction and heat adapters live in
`_volume_transport.py`. Pass full solver arrays to `VolumeStudy.display`.
It removes absorbing layers, preserves cell readings and computes the
volume-weighted display field. Its node weights belong to one mesh only.

For study previews, `optifem_studio/study_preview.json` lists the result
properties and companion vectors shared by Python and TypeScript. Keep the
field selection separate so a request for a single scalar does not retain
every solved field. Use `resolveStudyView` for cache reuse, playback and
rendering. A deformation needs displacement data even when the displayed
scalar is present.

Study editing and tab connections live in `StudyEntry.tsx`. Keep viewer
preferences in `splitStudyPlan` so changing a plot leaves frozen solver
inputs intact. The inspector, sample plots and tables live in
`StudyInspector.tsx` and `StudySamples.tsx`. Run
`node tests/study-views.mjs` from `frontend` and the focused
`tests/test_delivery.py` checks after editing preview behavior.

### Dedicated catalog checkout

Studio includes an offline snapshot. To use the separate catalog while
developing, set `OPTIFEM_EXAMPLES` to the absolute path of the catalog
root containing `schema-fields.json`. Both capture and numerical validation
write their reports to this directory. With sibling repositories, run
`OPTIFEM_EXAMPLES="$PWD/../OptiFEM-Examples" make frontend` and start Studio.
Use `make frontend` without the override to restore the bundled snapshot.

## Audit sibling checkouts

Run `make ecosystem` with the ten repositories in the same parent folder.
It reads the installed distribution versions, source revisions, direct engine
references and duplicate function candidates. It verifies both example
libraries without replacing Studio assets. See `build/ecosystem/inventory.md`
and `inventory.json` for the results and file-level evidence. A direct reference
alone cannot tell you whether a feature is available in the interface.

Use `make ecosystem REPORT=../OptiFEM-Benchmarks/build/report/report.json`
after a full benchmark run to check embedded source hashes, numerical gates
and measurement records. The checks use the current Python environment.
See [the ecosystem audit](ECOSYSTEM_AUDIT.md) before updating the separate
MIT catalog. To check a single external library without rebuilding Studio,
set `OPTIFEM_EXAMPLES` and run `python tools/compile_examples.py --validate-only`.

## Preparing the 1.0 baseline

Keep candidate projects and API examples in `tests/compatibility/v1.0/`.
Run `python -m pytest tests/test_compatibility.py` and, from `frontend/`,
`node tests/serialization.mjs`. Both run during the normal checks.
Compare `python tests/test_compatibility.py` with the saved signatures
before accepting an API change. See the developer guide for format and
numerical checks. Freeze the reviewed fixtures when 1.0 ships.
