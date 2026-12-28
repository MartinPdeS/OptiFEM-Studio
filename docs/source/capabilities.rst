Capability matrix
=================

This inventory covers six repositories. The versions identify the tagged baselines.
Studio 0.35 requires the OptiFEM 0.39 series for multiport scattering,
transient flow and nonlinear mechanics. See :doc:`engineering` for operating instructions and limits.

Evidence levels
---------------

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
