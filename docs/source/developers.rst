Developer guide
===============

The Studio repository contains the browser editor, local server and
Python adapters. Numerical kernels live in the
`OptiFEM engine <https://martinpdes.github.io/OptiFEM/docs/latest/developers.html>`__.

See :doc:`architecture` for the execution path, storage boundaries and
playback benchmark.

Run from source
---------------

Use Python 3.12–3.14 and Node.js 22. In an activated development environment
at the root of the Studio checkout, run

.. code-block:: console

   make editable PYTHON=python
   python -m playwright install chromium
   make frontend
   make serve PYTHON=python PORT=8050

Open ``http://127.0.0.1:8050``. Keep the server running while you test.
After a browser edit, run ``make frontend`` again and reload the page.
The Python package serves the compiled files in ``optifem_studio/assets/``.
Edit the sources in ``frontend/src/`` and commit the regenerated bundle.

Coordinated wheel tests
-----------------------

For a development engine that has not been released yet, run **Wheel
smoke test** manually on the Studio branch and supply the full lowercase
OptiFEM commit SHA in ``engine_commit``. The job builds the paired wheels
and runs the Studio tests outside the checkout. The tests verify the
required engine interfaces even when optional CAD meshing is unavailable. The matrix covers Python 3.12 through 3.14 on
Linux, Windows and macOS. Leave the input empty to exercise the minimum
supported engine. Release tags always use published wheels.

Candidate 1.0 compatibility checks
----------------------------------

The files in ``tests/compatibility/v1.0/`` are a proposed baseline during
development. No 1.0 release has been published from this checkout.
Before 1.0, an intentional format change may replace a fixture after review.
At 1.0, retain those originals. Add new examples alongside them as the
public API grows. Keep a supported reader for every 1.x project and study
format throughout the major version.

* Run ``python -m pytest tests/test_compatibility.py`` to check Python
  signatures, the loopback launcher, batch execution, checkpoint reuse,
  recorded field units and a saved Python study. Review the current call
  signatures with ``python tests/test_compatibility.py``. The engine checks
  its own exports in ``OptiFEM/tests/test_api_contract.py``.
* Run ``node tests/serialization.mjs`` from ``frontend/`` to open the same
  two projects in the editor reader and check both JSON and YAML plans.
  Both formats use plan version 1. The project envelope is ``ofem/2``.
* Run ``python tools/render_gallery.py --check-studies`` to solve every
  gallery study in Chromium without changing screenshots. The check compares
  completed samples with the catalog receipts. It requires the testing and
  previews extras and a Playwright Chromium installation. In wheel CI the
  launcher runs outside the source tree to exercise the installed package.
* Use ``studio-design/1`` for ordered cases and ``studio-table/1`` for
  readings. These describe resolved inputs and outputs. A Study plan
  also describes how to generate samples and display them.
* Reopen saved results for inspection across versions. Reusing an existing
  batch checkpoint requires matching inputs, study definition, Studio,
  Python and engine versions. Start a fresh output directory after an upgrade.

For the volume fixture, conductivity is 2 S/m, the current path is 4 µm
long and the cross section is 6 µm². The analytical powers are 3 µW at
1 V and 12 µW at 2 V. The section fixture measures power per metre and
checks repeatability on its original mesh. Document the reason and the
numerical evidence for any correction that changes a reference value.

Example catalog
---------------

Each built-in example has an ``example.yml`` and its thumbnail under
``examples/<name>/``. The YAML is the source of the gallery name, category,
description, ordering, caption and starting model. ``schema_version`` must be
2. The ``kind`` is ``section``, ``volume`` or ``guided``. Each ``catalog_order``
must be unique, and ``new`` must be a boolean. The thumbnail must be a PNG
or WebP in the example's own folder. The compiler rejects unknown model field
names. It translates the readable names to the existing project format;
``examples/schema-fields.json`` records that mapping.

For sections, lengths and centers are in µm and
``study.wavelength_nanometers`` is in nm. For volumes, ``size_micrometers``,
``center_micrometers`` and ``mesh_size_micrometers`` use µm, as does
``wavelength_micrometers``. Material refractive index and relative
permittivity are dimensionless. Material conductivity, thermal coefficients,
source terms and the flow controls use the units and ranges shown in the
corresponding Studio editor and described in :doc:`materials`, :doc:`drawing`
and :doc:`volume`; equations use SI coefficients as described in
:doc:`workspace`. Some fields, such as a boundary ``value`` or ``duration``,
have units that depend on the physics and study. Check that context before
copying them. Studio validates supported project values in the section and
volume parsers and at the solver boundary.

The ``visualization.default`` key names a plot in ``visualization.plots``.
Use a field name exactly as returned by the solver. For example, the
default mixer view is defined as follows.

.. code-block:: yaml

   visualization:
     default: solution
     plots:
       solution:
         field: Dye fraction
         display: Map
         palette: Auto
         mesh: true
         mesh_opacity: 0.35
   validation:
     finite_fields: true
     required_fields: [Dye fraction]
     metrics:
       - name: Outlet dye mean
         expected: 0.5
         tolerance: 0.005

Set ``mesh: true`` on the default plot to draw element edges over the solution
thumbnail and the first solved view. Use ``mesh_opacity`` from 0 to 1 to
adjust the lines (defaults of 0.6 for maps and 0.55 for 3D). This works on
maps, slices, clips, surfaces and deformations. Surface overlays use the
actual mesh faces even on curved solids. The separate mesh thumbnail is
unchanged. Run ``make previews EXAMPLE="Directional coupler"`` with the
edited model's name to refresh its images.

The gallery requests animated WebP files only for visible solution cards.
``preview_motion`` in ``tools/catalog_receipts.py`` chooses a simulation
timeline when available. Mechanical previews use the deformation view
with the mesh hidden. The renderer moves the surface using solved nodal
vectors and the editor's displacement magnification.

For steady planar fields, set ``thumbnail_motion: directions`` only when
the companion vector field helps explain the result. Use
``thumbnail_motion: rotate`` sparingly for a volume or planar height plot
where a change of viewing angle reveals extra detail.
Keep the solution poster as a fallback for paused and offscreen cards.

For a 3D Maxwell wave example, set ``thumbnail_motion: wavefield`` to
capture one full phase cycle of the strongest electric component in the
Wavefield view. The camera stays fixed and the isosurfaces use 60% of
the component peak. The still shows the zero-degree phase.
For a TEM model with optical contrast, use ``thumbnail_motion: redistribution``
and set the default plot to ``display: Wavefield``. The preview captures
the same scattering lines and geometry outlines as the first solve.
Set ``line_width`` in the plot to a percentage from 25 to 200.
The paused preview uses the initial camera. Animated previews orbit from
that angle.

Section thumbnails use the full canvas and omit the field colorbar by
default. Set ``thumbnail_colorbar: true`` alongside ``thumbnail_caption`` in
``example.yml`` to include the colorbar in the still and animated solution
previews. Run ``make previews CHANGED=1`` to refresh them. This setting
does not change the editor, the length scale or the numerical checks.

Set ``thumbnail_surface: true`` alongside ``thumbnail_caption`` to show a
volume field on the model surfaces in the gallery. The still and animated
previews share this setting. For a TEM model with optical contrast, use ``thumbnail_motion: redistribution``
and set the default plot to ``display: Wavefield``. The preview captures
the same scattering lines and geometry outlines as the first solve.
Set ``line_width`` in the plot to a percentage from 25 to 200.
The paused preview uses the initial camera. Animated previews orbit from
that angle.
Set ``paths: true`` in the solution plot to include vector lines.
Choose at most one thumbnail mode per example.

For a volume with a vector field, set ``thumbnail_streamlines: true``
alongside ``thumbnail_caption`` to capture a loop of markers moving along
the solved streamlines. The still preview uses the same view. Marker speed
is illustrative. The editor keeps its original solution plot.

For a volume choose ``Slice``, ``Surface``, ``Clip``, ``Isosurface`` or
``Deformation``, an axis (0, 1 or 2) and normalized position (0 to 1).
Use a ``camera`` preset (``iso``, ``x``, ``y`` or ``z``) or specify a
``direction`` vector from the model center toward the camera. For example,
``direction: [0.46, -1, 0.38]``, ``up: x`` and ``zoom: 1.46`` show the
Bragg reflector lengthwise. The up axis must differ from the viewing direction.
For slices, ``cross`` adds orthogonal planes, ``opacity`` controls the shell,
and ``flow`` enables streamlines with seed ``density`` 4, 6 or 9. Use ``paths``
for surface streamlines and ``level`` for the normalized isosurface threshold.
An optional ``range`` holds the lower and upper field values. The guided
cavity uses ``Profile``. The ``studies`` list contains an ID, hint,
order and plan for each dashboard, including its axes, metrics and plots.
Standalone studies carry their own source in ``examples/studies/``.

Run ``make previews CHANGED=1`` for missing or changed captures.
Run ``make previews EXAMPLE="Two-stream mixer"`` after editing a model.
Run ``make previews STUDY=mixer-design`` after editing only that study.
Omit both variables to regenerate the entire gallery. The task builds
the browser application, starts a local server, renders the requested
catalog entries in Chromium, checks the default solves and rebuilds the
offline bundle. The full run can take several minutes.

The compiler checks model and image fingerprints against the saved capture
records. It rejects a changed model, plot, study or image without a fresh
capture. Run ``make catalog`` to refresh numerical checks separately.
Results are in ``build/catalog.json`` and ``examples/validation.json``.
A successful solve and matching image establish reproducibility of the
example settings. Accuracy still requires a separate convergence study.

Follow a solve
--------------

.. list-table::
   :header-rows: 1
   :widths: 26 74

   * - Stage
     - Code to inspect
   * - Project state
     - ``workspace.tsx`` manages planar studies and ``volume.tsx`` manages
       volumes. Check the matching project types in ``model.ts`` or ``solid.ts``.
   * - Job
     - ``frontend/src/solver.ts`` submits a mesh or solve request.
       ``optifem_studio/server.py`` exposes the local application.
   * - Numerical inputs
     - Trace ``calculate`` in ``builder.py`` for a section or
       ``calculate_volume`` in ``volume.py`` for a volume. Verify the unit
       conversion before calling the engine.
   * - Field display
     - ``results/electromagnetics.ts`` projects complex samples.
       ``results/EMControls.tsx`` presents the available choices. Check
       the selected quantity in the map, probes and CSV together.

Example change: a field component
---------------------------------

Start from :doc:`biaxial`. Decide whether the result already contains
the complex samples. A new projection of existing samples can run in
the browser. If the engine must return additional data, exercise the
Python route first. Open an older project and check that missing fields
do not appear as zero-valued measurements.

Test a known phasor in ``frontend/tests/electromagnetics.mjs``. Then use
the browser scenario to check that the real field at 90° matches the
imaginary component in the exported CSV. Check both the units and values.

.. code-block:: console

   python -m pytest tests/test_routes.py -k optical
   make frontend
   python tests/browser_smoke.py -k "component_maps or inline_properties"
   make check PYTHON=python
   make browser PYTHON=python
   make docs PYTHON=python

Shared components and releases
-------------------------------

* **Rendering and controls.** Scientific-Renderer provides the camera
  and GPU layers. Scientific-Studio supplies quantities and choices.
  Use the pinned copies for ordinary builds. To refresh them, follow
  `the shared browser instructions <https://github.com/MartinPdeS/OptiFEM-Studio/blob/master/CONTRIBUTING.md#shared-browser-code>`__.
* **Resource planning.** Both sides read ``optifem_studio/limits.json``.
  Rebuild the frontend after a budget change and test both an accepted
  case and one beyond the limit.
* **Examples.** Register a volume in ``frontend/src/solid.ts`` and the
  catalog, run ``make previews PYTHON=python``, inspect the resulting
  thumbnail and rebuild the bundle. Include a reference and an explicit
  mesh comparison in the guide.
* **Packaging.** Match the engine version range in ``pyproject.toml``
  and ``conda.recipe/meta.yaml``. Run ``make release-check PYTHON=python``
  and check the built guide at ``build/docs/index.html``.


Check a design derivative
-------------------------

Run ``python tools/splitter_design.py`` from an editable Studio checkout.
The example uses a 2 µm by 1.2 µm conducting guide at a vacuum wavelength
of 1 µm. A grid with 24 by 16 subdivisions resolves the two transmitted modes.
The objective is their mean squared power error relative to 70% and 30%
of incident power. Each variable controls the continuous fill of one
triangle before the 160 nm spatial filter.

.. literalinclude:: ../../tools/splitter_design.py
   :language: python

The bounded L-BFGS run reaches about 69.83% and 29.53% at its ten-step
limit. Studio uses projected descent to support an area-weighted fill
cap. The two paths use the same reciprocal port derivatives. The stopping
point can differ. The checks concern the fixed discrete objective.
For independent physical comparisons see the
`fiber and sphere measurements <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md>`__
and the `Maxwell timings <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md#maxwell-performance>`__.

For another physics model, pass a callback to
``optifem_studio.sensitivity.SensitivityStudy``. Given a real parameter
vector, return either the objective and gradient or a ``Linearization``
of the solved residual F(u,p) = 0. Supply the objective value, state
derivative g with dJ = Re(gᴴ du), explicit parameter derivative,
a solve for Fᵤᴴ λ = g and the action Fₚᴴ λ. Include source and boundary
derivatives. Use a real block system for a residual that is not
complex-linear in the state increment. OptiFEM subtracts the real
pullback from the explicit derivative. Use physically scaled directions
and an interior point for centered differences.

.. literalinclude:: ../../tests/test_sensitivity.py
   :language: python
   :start-at: import numpy as np
   :end-before: def test_wrong_derivative
