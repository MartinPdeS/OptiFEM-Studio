Developer guide
===============

The Studio repository contains the browser editor, local server and
Python adapters. Numerical kernels live in the
`OptiFEM engine <https://martinpdes.github.io/OptiFEM/docs/latest/developers.html>`__.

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
