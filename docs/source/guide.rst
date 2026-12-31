User guide
==========

For a first solve, follow :doc:`getting_started`. To try a change to an
existing model, start with the :doc:`biaxial guide <biaxial>` or the
:doc:`thermal via study <create_study>`.

.. toctree::
   :maxdepth: 1
   :caption: Build a model

   Workspace and project files <workspace>
   2D Workbench <workbench>
   2D geometry and physics <drawing>
   3D geometry and physics <volume>
   Engineering studies <engineering_analyses>
   Energy and device studies <energy_devices>
   Materials and dispersion <materials>
   Optical presets <presets>

.. toctree::
   :maxdepth: 1
   :caption: Solve and assess

   From geometry to a design decision <design_decisions>
   Resource planning <resources>
   Binary studies and cluster jobs <binary_studies>
   Create a reusable study <create_study>
   Design sweeps and convergence <studies>
   Analysis and Python automation <automation>
   Verification and design sensitivity <engineering>
   Capabilities and evidence <capabilities>

For governing equations and discretization, see :doc:`theory`.

When a result looks wrong
-------------------------

.. list-table::
   :header-rows: 1
   :widths: 35 65

   * - Symptom
     - First check
   * - A material value changes with wavelength
     - Check the dispersion model in :doc:`materials`. Use a constant
       only if the material should stay fixed over the sweep.
   * - A finer mesh exceeds the available memory
     - Check the estimate in **Mesh**. In a 2D optical study, inspect
       mode count, polynomial order and available RAM share together.
   * - Two modes seem to swap
     - Compare field patterns and polarization on either side of the
       crossing. A mode number alone cannot identify a branch.
   * - A local peak grows under refinement
     - Check whether it sits at a sharp corner. Compare an integral
       over a fixed physical region and record how the peak moves.
   * - A solve stops
     - Open **Diagnostics** for the affected input and **Console** for
       the last completed stage. Keep the project for reproduction.
