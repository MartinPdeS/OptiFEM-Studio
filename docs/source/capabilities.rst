Capability matrix
=================

See :doc:`guided_feedback` for the coupled waveguide capability register.
The engine can also run independently
from Python. New engine functions may appear in a development checkout
before a release or a corresponding Studio editor.

Choose a workflow
-----------------

.. list-table::
   :header-rows: 1
   :widths: 23 38 39

   * - Question
     - What Studio can do
     - Where to go further
   * - How does a cavity transmit light?
     - :ref:`Sweep the cavity length <cavity-check>` with identical ports,
       a uniform middle section and propagating modes. Export power fractions.
     - In OptiFEM 0.39.1, use ``EMEPlan`` for repeated length
       sweeps and decaying internal modes. Use ``adaptive_expansion`` for
       a taper. Both require compatible transverse meshes.
   * - Where does power leave a 3D junction?
     - Choose :doc:`guided port faces <device_physics>` and inspect the
       scattering matrix. The leads require lossless isotropic materials
       and conducting rims.
     - For open, absorbing leads OptiFEM 0.39.1 has a separate
       ``MaxwellVolume.open_ports`` path. Check aperture coverage, mode
       identity and sensitivity to the absorbing layer.
   * - Is a small fiber loss credible?
     - Compare :ref:`fiber loss <fiber-loss-check>` on successive meshes.
       Identify the same field pattern and check the outer boundary.
     - OptiFEM 0.39.1's ``qualify_nested_fiber`` tests one
       six-tube design. Inspect signed loss in dB/km, mesh drift and
       absorber sensitivity before quoting a value. A small eigenproblem
       residual alone cannot resolve leakage.
   * - Can I add my own equation to a model?
     - :ref:`Coupled fields <coupled-fields>` adds up to eight steady
       or transient components with optional mesh refinement. The custom equation
       editor replaces the original solve with a steady or transient system.
     - Additional stages can transfer source terms, diffusion, reaction
       and velocity. To feed back into a Maxwell solve, use the supported
       :doc:`optical feedback models <optical_feedback>` or Python.
   * - Can I run a large study without keeping a browser open?
     - Export a fixed design and :doc:`resume it from Python <automation>`.
       Import the completed sample table for comparison.
     - See :doc:`binary_studies` for HDF5 fields and cluster jobs.
       Check :doc:`resources` before returning large fields to the browser.
   * - Can I bring in an existing design?
     - Use :doc:`STEP studies <volume>` for solids or import flat GDSII
       boundaries and supported DXF profiles via :doc:`engineering`.
     - Flatten GDSII to one cell with at most 24 profiles and 3–16
       vertices per convex boundary. Check scale and reassign materials
       and boundary conditions. Studio cannot read COMSOL project files.

Check the Python environment used to launch Studio before following a
Python example. This prints the engine path and the available
entry points. It does not test optional solver dependencies.

.. code-block:: python

   import OptiFEM as fem

   print(fem.__file__)
   for name in ("EMEPlan", "adaptive_expansion", "qualify_nested_fiber"):
       print(name, hasattr(fem, name))
   print("Open ports", hasattr(fem.MaxwellVolume, "open_ports"))

Evidence levels
---------------

The six-repository inventory below records evidence from specific tagged
baselines. The versions in its rows identify the tests behind each claim.

**Implemented** means there is an executable path. **Verified** means
there is a repeatable numerical reference or functional test for the
stated scope. **Experimentally validated** requires a comparison with
measured data and a stated uncertainty. **Production-ready** requires
documented operating limits and acceptance evidence for a specific use.
No row below claims experimental validation or production qualification.
**Missing** identifies a specific capability outside the listed path.

.. list-table::
   :header-rows: 1
   :widths: 23 38 39

   * - Repository
     - Implemented and checked
     - Boundary or missing evidence
   * - `OptiFEM 0.35.0 <https://github.com/MartinPdeS/OptiFEM/tree/v0.35.0>`__
     - Verified numerical references in ``validation/reference_cases.py``.
       ``validation/report.py`` generates a report and supports comparison
       against a baseline. The benchmark workflow records scaling results.
     - A timed run applies to its hardware and model. A performance guarantee
       across platforms is missing.
   * - OptiFEM
     - Planar channel wakes. ``tests/test_channel_wake.py`` checks a channel
       profile and failed operating limits. Studio compares cylinder periods
       at two resolutions in ``tests/test_channel.py``.
     - Missing a measured shedding-frequency comparison with matching blockage,
       Reynolds number and inlet profile. The planar model cannot resolve
       three-dimensional turbulence.
   * - `OptiFEM Studio 0.29.0 <https://github.com/MartinPdeS/OptiFEM-Studio/tree/v0.29.0>`__
     - Verification exports, design studies, comparison views and reporting.
       ``tests/browser_smoke.py`` exercises workflows in Chromium.
     - Coverage depends on the physics and available solver outputs.
       An unchecked observable has no convergence estimate.
   * - OptiFEM Studio
     - Wake readings, wavelength sweeps, hotspot coordinates, coupling paths
       and coarse design comparisons. See ``frontend/check.mjs`` for synthetic
       signals and ``tests/browser_smoke.py`` for interaction checks.
     - Missing multi-resonance fitting and experimental validation of Q.
       The preview cache reuses matching estimates only. Changed shapes
       still need a fresh coarse solve.
   * - `Scientific-Mesh 0.6.0 <https://github.com/MartinPdeS/Scientific-Mesh/tree/v0.6.0>`__
     - Goal refinement, boundary layers and interface repair in
       ``tests/test_mesh.py``. Sphere convergence in ``tests/test_native.py``.
     - These tests cover selected geometries. Check interface preservation
       and element quality on each imported model.
   * - `Scientific-CAD 0.5.0 <https://github.com/MartinPdeS/Scientific-CAD/tree/v0.5.0>`__
     - Implicit Boolean fields and sketch tests in ``tests/test_native.py``.
       STEP face recovery and IGES tests in ``tests/test_geometry.py``.
     - File exchange uses an optional backend. Face recovery after arbitrary
       topology changes is unverified.
   * - `Scientific-Renderer 0.4.0 <https://github.com/MartinPdeS/Scientific-Renderer/tree/v0.4.0>`__
     - Standalone rendering layers and stream tubes tested in ``frontend/check.mjs``.
     - Layer tests cannot establish solver accuracy or GPU compatibility
       on every device.
   * - `Scientific-Studio 0.3.0 <https://github.com/MartinPdeS/Scientific-Studio/tree/v0.3.0>`__
     - Quantity parsing, dimension expressions and contextual choices tested
       in ``frontend/check.mjs``.
     - Individual editors own their physics-specific unit and input limits.

Updating this inventory
-----------------------

For a new claim, record the repository version, executable example or test,
quantity being checked, and limits. Promote a claim only when there is
evidence for the stronger level. When planning work, inspect the linked
implementation and tests before treating a capability as missing.
