Resource planning
=================

Start in **Mesh**. Set **Available RAM share** between 5% and 80%.
The default is 40% of currently available memory. Studio uses the smaller
of the host and Linux cgroup headroom where available and assumes 2 GiB
when memory detection fails. A machine with 128 GiB *available* at 60%
gives one job 78,643 MiB before any administrator ceiling. Installed RAM
alone cannot predict that allowance.

Model limits
------------

* **2D scalar fields** use 4–2,048 intervals. Preview checks an approximate
  triangle count and the solve checks fitted nodes. For N nodes and F
  custom fields, the sparse direct estimate in MiB is
  96 + 400 × F² × (N / 50000)^1.15. The corresponding 3D custom estimate
  uses 1600 and exponent 1.4. Up to eight coupled fields share a mesh.
  These estimates assume dense coupling. Sparsity, ordering and boundary
  elimination affect actual fill.
* **Guided modes** allow 1–32 requested modes. The mesh allowance decreases
  with order and retained modes. A small system may have fewer available
  modes. The dedicated optical presets retain their smaller geometry
  resolution bounds. The workbench allows 2,048 long-axis intervals.
* **3D** CPU and automatic steady scalar plans scale with memory. See
  :doc:`volume` for full-wave, scattering, PML, GPU and direct solver
  limits. Direct AC and thermal expansion each retain the 120,000
  tetrahedron safeguard. Direct nonlinear meshes retain 40,000.
* **Adaptation** allows 3–10 meshes including the baseline. A target or
  budget can stop refinement earlier. The planar strip limit is 256 per
  axis. Transient heat retains at most 200 steps and 1.5 million field
  samples. Flow uses separate limits for wake, startup and depth.
* **Sweeps** allow 2–101 samples in the planar and volume sweep tools.
  Two-axis volume optimization allows up to 101 combinations. Tracked mode
  sweeps share one output allowance across all samples. Browser design
  grids retain 10,000 points. For large runs use :doc:`automation`.
* **Display and storage** are separate from solver capacity. The WebSocket
  allowance covers serialized results and progress for one request.
  Parsed arrays and GPU buffers can consume several times that space.
  Reduce the mesh or run in Python when visualization is the bottleneck.
  Project inputs retain 128 KiB per model and archives retain 256 MiB.

Deployment settings
-------------------

Set positive integers in the environment before launching Studio.

.. list-table::
   :header-rows: 1

   * - Variable
     - Default
     - Scope
   * - OPTIFEM_MAX_MEMORY_MIB
     - No additional ceiling
     - Per-job cap on memory estimates
   * - OPTIFEM_MAX_JOBS
     - 2
     - Native server slots, maximum 64
   * - OPTIFEM_BROWSER_MIB
     - 256
     - Solver WebSocket output, maximum 2,048 MiB
   * - OPTIFEM_MAX_CASES
     - 10,000
     - Python designs, maximum 1,000,000 subject to file size
   * - OPTIFEM_CAD_SECONDS
     - 60
     - STEP import and assembly subprocess
   * - OPTIFEM_CAD_STUDY_SECONDS
     - 120
     - STEP study subprocess including refinements

The server queues jobs when their requested shares would exceed 80%
in total. CAD requests reserve 40% for scheduling. The timeouts apply
to CAD only and accept up to 86,400 seconds. Ordinary solver workers
can run until completion or cancellation. The scattering time budget
is an estimate filter. Use operating system limits for hard isolation.

Result delivery and timing
--------------------------

Interactive solves request full results. Studio packs large numerical
arrays into binary frames and reconstructs the arrays for visualization.
Older clients can still request JSON. Study runs choose a compact response
automatically. Scalar runs receive readings, verification and mesh quality
summaries. Mesh and field panels request previews with the original mesh
and only the needed fields and vector companions. Identical coordinates
and connectivity can be reused across samples and are stored once per
run. Field expression monitors and Workbench measurements still use the
full response. Compact transfer reduces browser work while the solver
still constructs its solution in memory.

Open **Checks → Performance** after an ordinary solve. Model execution,
verification and reduction, packing and browser decoding are timed
separately. The remainder includes queueing, worker startup, transfer and
scheduling. Rendering is excluded. Worker peak memory covers the lifetime
of a reusable worker up to the reading, including earlier requests.
**Save timing data** exports the measurements. The byte count describes
the binary payload before any WebSocket compression. For repeatable
packing comparisons run ``python tools/result_delivery.py`` in the checkout.

Local calibration
-----------------

A local macOS run used independent Python processes for a uniform
2 µm by 1 µm conductor, conductivity 4 S/m and applied voltage 2 V.
Each solve returned 8 W/m. At 16,384, 65,536 and 184,900 triangles,
the estimated peaks were 148, 346 and 914 MiB. Process high-water
measurements before browser serialization were 109, 216 and 493 MiB.
This check covers a regular scalar mesh only. Measure representative
coupled, optical or 3D models before scheduling large batches.

Measure 3D Maxwell performance
------------------------------

For a guided junction, record the tetrahedron count, free edge count,
wavelength, material model and port selection. Keep the same inputs
when comparing engine versions. Time assembly, matrix products and the
complete solve separately. A faster matrix product can have little
effect on total time when factorization dominates.

The development OptiFEM checkout includes a repeatable CPU benchmark.
Run it from the engine repository with that checkout installed.

.. code-block:: console

   python validation/maxwell_volume.py

Each of five fresh processes assembles a uniform dielectric box with
29,070 tetrahedra and 31,377 free edges, then applies the operator ten
times. Compare the median assembly time, time per product and peak
process memory in bytes. The benchmark checks the product norm. It
excludes the linear solve, port extraction, serialization and rendering.
For a device comparison, also check the output powers against a reference
on the same mesh and repeat on a finer mesh.

Specialized limits retained after review
----------------------------------------

Use the general workbench for larger studies. Several workflows allocate
extra matrices, keep many snapshots or use a separate mesher. Increasing
the RAM share alone does not change the following checks.

.. list-table::
   :header-rows: 1
   :widths: 28 72

   * - Workflow
     - Scope of the safeguard
   * - Geometry
     - Up to 24 builder shapes or solids. Local planar refinement is
       1–4 and up to eight mesh quality passes are available.
   * - Optical presets
     - Resolution 2–48 or 2–10 for the step-index fiber. The fiber outer
       radius can reach 100 core radii. These presets use their own mesh
       construction and solver settings.
   * - Channel flow
     - Up to 16,000 steady triangles, 12,000 for wake flow or 6,000
       for startup. Depth extrusion and retained steps reduce the budget.
       Tracer playback allows 64 particles and 4–40 output steps.
   * - Custom time integration
     - At most 200 steps and 1.5 million steps times unconstrained
       system size before applying boundary conditions.
   * - Volume solvers
     - Explicit direct scalar, transient and feedback paths retain
       12,000 base bricks and 100,000 tetrahedra. Metal and CUDA steady
       scalar plans allow 24,000 and 200,000 respectively. Fixed-size
       plans accept up to 48 intervals per axis. The CPU planner can
       switch to matrix-free assembly above 200,000 tetrahedra.
   * - Wave and structural studies
     - Fixed-size guide plans retain 2,000 bricks and 16,000 tetrahedra.
       Scattering spectra allow 3–101 wavelengths. Imported absorbed
       power maps allow 4,096 nodal values. Direct nonlinear mechanics
       accepts up to 100 load increments.
   * - STEP
     - 8 MiB input, 75,000 tetrahedra per thermal mesh attempt.
       Separate analysis allows 12,000 tetrahedra. Direct ports use
       up to 6,000 tetrahedra and two to six selected apertures.
   * - Study files
     - Browser study definitions use up to 4 MB. Sequential designs
       allow 500 evaluations. Python interchange files use up to
       64 MiB. Keep large designs in separate checkpoint directories.
