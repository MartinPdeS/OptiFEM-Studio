# Developing OptiFEM Studio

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

Built-in examples live in `examples/<name>/example.yml`, with their thumbnail
in the same folder. Copy an existing example of the same kind, assign a unique
name and catalog order, and update the model, description and caption. Use
`schema_version: 1`; the field mapping is in `examples/schema-fields.json`.
Model values use Studio's editor units and project validation rules; see the
example catalog section of the developer guide before changing inputs.

Run `make previews` to solve examples and regenerate thumbnails, then
`make frontend`. To refresh one thumbnail, first compile the examples, run
`cd frontend && python previews.py --example "Directional coupler"`, then
compile again and build the frontend. Inspect the results, units and resolution.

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
From a clean checkout, `make release patch` (or `minor` or `major`) creates
a version commit and annotated tag and pushes both. The tag workflow runs
checks before publishing the Python package, Conda package and versioned docs.

Run `make help` for developer commands. Use `make quality` for Ruff and README
checks, `make coverage` for the terminal and XML reports, and `make build`
to build and validate both distributions. `make clean` removes build outputs,
coverage reports and tool caches.

### Shared browser code

Scientific-Renderer owns camera controls, GPU layers and viewport disposal.
Scientific-Studio owns quantities, dimensional expressions, theme preferences
and choice presentation. Keep model conventions and view state in this app.

Normal builds use pinned files and need no sibling checkouts. To refresh,
place both repositories alongside this one and run `npm ci --prefix frontend`
in each library. Run `node frontend/sync-shared.mjs --refresh` here, followed
by `make frontend`, `make check` and `make browser`. Review the changes to
`frontend/shared.json` and the generated files together.


## Workspace checks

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
