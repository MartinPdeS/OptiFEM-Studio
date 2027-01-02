How Studio runs a study
=======================

A voltage sweep can reuse a previous solution, solve a new point or reload a
field for inspection. These paths have different costs. Open **Voltage and
bridge temperature** in the study gallery and follow one sample through the
diagram. The green path is playback.

.. figure:: _static/studio-architecture.svg
   :alt: The browser checks local storage, sends missing samples to Python and OptiFEM, then loads saved views for display.
   :width: 100%

   The browser owns interactive runs. Python owns the background queue and
   worker processes. The OptiFEM engine owns numerical kernels.

How the editor describes a model
---------------------------------

The 2D and 3D editors keep their existing project formats. Both derive a
read-only physics plan from the current project when **Review** opens.
The plan contains labels, equations, active inputs, links, selected boundary
conditions and measurement names. It excludes mesh buffers and solution
arrays. Closing the review discards it.

.. code-block:: text

   2D or 3D project + physics.json + hardware.json
        |
        +-- engineeringModel.ts     compatible choices, edits and checks
        +-- physicsRegistry.ts      defaults, conditional inputs and steps
        +-- physicsLinks.ts         required and optional transfers
        +-- physicsEquations.ts     editor and report equations
        +-- studyMetrics.ts         available study measurements
        |
        +-- physicsPlan.ts  -->  Physics review

   Project snapshot  -->  Python validation and adapters  -->  OptiFEM

   Project archive
        +-- model                   current geometry, materials and inputs
        +-- state.library           study setups, rules, surfaces, plot groups
        +-- state.plans             parameter studies
        +-- state.runs              solved snapshots

For a fitted domain, ``hardware.json`` lists the supported studies and
boundary identifiers. The editor filters physics choices with that list.
Python checks the same list and validates the assignments before solving.
A fitted identifier such as ``y_min`` can denote the shaft bore. The
viewport and solver both use the mesh facets for that selection. Cartesian
box adjacency rules apply only to ordinary planes.

When switching from a drive to transport, Studio keeps its settings in
``savedDrive`` for the return to mechanics. Only ``analysis`` activates a
drive. The coupling map edits the project through the same actions as the
physics and load selectors. Each solver adapter determines the order of
its dependent steps.

The rotating adapter accepts an optional ``thermalLoad``. OptiFEM solves
conduction on the same mesh. Studio passes the cell mean temperature
rise in kelvin, expansion in inverse kelvin and nodal forces in newtons
to one elastic solve. The engine computes equivalent stress from the
combined solution. Scalar load edits can reuse an unsolved mesh preview.
They invalidate solved fields.

Study setups store an explicit list of study-owned inputs in
``workspaceLibrary.ts``. This avoids duplicating the mesh, result arrays
or geometry for each setup. Restoring replaces study-owned keys, drops
obsolete refinement history and runs the normal model parser. Archives
without a library open with an empty one. The catalog test reconstructs
each planar and volume study on renamed geometry and compares its physics
plan, including boundary assignments and measurements.

For example, choosing **Prescribed speed** replaces the shaft balance
with a fixed speed in the rotor equations. The inspector and study axes
use the same input definitions, so the shaft drag disappears and shaft
speed becomes an input. The review identifies the speed as prescribed.
Python still validates the inputs and computes the result independently.

A stored second model would require migrations and synchronization on
every undo, import and edit. Deriving the plan on demand keeps existing
archives readable and avoids updating the review during playback.
Transfer edits go through the editor's undo history. Required transfers
have no edit action. New built-in feedback laws require support in the
solver adapter and the editor.

Run ``node tests/physics-plan.mjs`` from ``frontend/`` to check catalog
compatibility, input visibility, model transitions and transfer changes.
The browser test ``test_physics_review`` checks navigation back to the editor.

Executable field stages
-----------------------

The optional version 1 ``fieldSystem`` in a project is the common input
to :ref:`Coupled fields <coupled-fields>` and ``Model.with_fields``.
Each stage holds equations that share a linear finite element space.
Each input identifies its origin, field, unit, effect, gain and reference.
Study setups and archives carry the definition. Projects without this key
continue through the original solver path.

.. code-block:: text

   Project + fieldSystem
       |-- fieldSystem.ts             editor validation and ordering
       |-- physicsPlan.ts             Review and Study
       +-- builder.calculate
            |-- compile_physics       validate and order dependencies
            |-- original solve        fresh physical mesh and fields
            +-- execute_fields        bind by origin, name and unit
                 |-- solve_equations  OptiFEM assembly and solution per stage
                 +-- result           fields, means, residuals, physicsPlan

The Python compiler validates the dependency graph before meshing.
The executor checks actual output labels and units after the original
solve. A missing or ambiguous input fails the run. The project contains
no numerical arrays for transfers. Renaming a field referenced by another
stage requires updating the dependent input.

The physical result mesh supplies the connectivity and coordinates in
micrometres. The executor converts coordinates to metres and builds one
base space and an optional refined space. Section fields use cell samples for display. Custom section equations pass
their nodal solution directly to downstream stages to preserve the consistent
mass coupling. These temporary coefficients stay inside the solver.
For volume fields the executor prefers raw cell samples over interpolated
display values. It applies the consistent mass matrix to nodal sources
and takes cell means of nodal coefficient inputs. Transfers between
additional stages retain the nodal solution even for a section.

The optional ``refined`` list contains zero-based stage indices. OptiFEM
interpolates nodal fields between spaces and cell loads inherit their
parent values. Means use the receiving mesh before display interpolation.
The optional ``time`` object sets ``duration`` in seconds and ``steps``.
The executor keeps each stage’s previous state on its own mesh.
For steady feedback, the outer solve applies 50% relaxation and checks
the absolute input mismatch against 1e-12 plus 1e-7 times the larger
absolute input. After 40 unsuccessful solves the run fails.

The execution record lists input associations, methods, unknown counts,
memory estimates, diagnostics and residuals. Binary checkpoints preserve
this record alongside the model. A small algebraic residual alone gives
no assurance of mesh independence or physical validity.

From input to result
--------------------

#. **Plan.** The editor resolves model parameters with the study adapter.
   Starting a run copies the plan and initial sample points. Layout changes
   stay separate from the frozen inputs. The editor subscribes to the selected
   run so a progress update for another job can leave its view unchanged.
#. **Schedule.** The browser processes jobs in order. Within a job it can
   evaluate independent points concurrently. Sequential optimizers wait for
   the previous readings before proposing the next point. A paused or failed
   run retains its completed prefix. Keep the tab open during execution.
#. **Check prior work.** With **Reuse matching readings** enabled, the scheduler
   looks up exact sample coordinates in an IndexedDB index. It checks matching
   readings from compatible completed runs, newest first. Workers share
   simultaneous lookups for the same coordinates. See the
   eligibility rules below.
#. **Solve.** On a miss, the browser sends a job over the local WebSocket.
   The server allocates a worker subject to resource limits. The worker routes
   planar and volume models through the Python adapters to OptiFEM. It can
   return measurements alone or include mesh and field previews. See
   :doc:`resources` for memory limits.
#. **Checkpoint.** A browser transaction records the run revision, readings
   and requested views. A revision mismatch prevents a stale writer from
   overwriting newer results. If storage fills up, Studio can retain readings
   without views or continue in the current tab. Export before closing when
   Studio reports a storage warning.
#. **Inspect.** Select another sample or pin a reference. Studio loads the
   saved field on demand. A missing view can be computed explicitly without
   changing the saved readings. See :doc:`create_study` for the controls.

For **Python → Run in background**, the browser resolves the full design before
submission. The local server stores job state in SQLite, validates each
model and reserves the largest RAM share requested by any sample. This uses
the same job and memory limits as interactive workers. Each admitted design
runs in a separate Python process. The process writes one portable project
per sample and publishes a results table when all samples finish.
See :doc:`create_study` for recovery and storage controls.

Python automation uses its own execution and storage path. It can run without
the browser. See :doc:`automation` and :doc:`binary_studies` for those formats.

What can be reused?
-------------------

.. list-table::
   :header-rows: 1
   :widths: 23 43 34

   * - Operation
     - Required match
     - Example
   * - Reuse a completed sample
     - Same runtime record including solver fingerprint, engine and Studio
       versions. Same source, topology, fixed inputs, field monitor, formulas,
       checks, verification setup, primary metric and sample coordinates.
       Required readings must be finite and requested views available.
     - A finer voltage sweep can reuse matching voltages. Imported tables
       and incomplete runs are excluded from cross-run reuse.
   * - Share a saved mesh
     - Same run ID and geometry fingerprint computed from point coordinates
       and cell connectivity. Only these arrays are shared.
     - Two voltages can share the mesh but have different temperatures,
       material labels and verification evidence.
   * - Change the presentation
     - The requested field and any companion data are already available.
     - Adjust the palette or color limits without a new solve. A deformation
       view still needs displacement data.

A matching mesh alone says nothing about whether an assembled equation or a
factorization remains valid. Changes to materials and boundary conditions can
change the system on the same grid. Solver-specific reuse belongs in OptiFEM.

Code boundaries
---------------

* ``frontend/src/StudyBuilder.tsx`` connects the editor and active run.
  ``studyRuns.ts`` owns scheduling, cancellation, verification and progress.
* ``studyReuse.ts`` decides which samples can supply a result.
  ``studyRunTypes.ts`` defines the persisted run metadata.
* ``studyRepository.ts`` owns IndexedDB transactions and the in-memory mesh
  cache. ``studyStorage.ts`` selects the field data required by a saved view.
  Version 3 indexes sample coordinates during the first open. Earlier
  inline geometry and shared views stay in place.
* ``optifem_studio/server.py`` manages local processes. ``worker.py`` executes
  requests, ``execution.py`` dispatches model calculations and ``delivery.py``
  packs the response. The public planar and volume calculation entry points
  remain unchanged.

The browser retains up to four recently used meshes with at most 16 MiB of
estimated numeric payload in total. Array overhead, active plots and field
values use additional memory. Larger meshes load directly from storage.
Treat shared coordinates and connectivity as read-only. Removing a run or
changing the database version clears the cache in that tab.

Read run timings
----------------

Open **Queue** and expand **Performance** after a study. The panel adds up
solver execution, result reduction, binary packing and browser decoding for
newly profiled samples. It also reports received bytes, mesh transfers
avoided and solver reuse reported by the worker. A reused reading retains
its original evidence but adds no timing to the current run. Refinement
solves are outside these totals. Parallel sample times can overlap, so use
elapsed time for the duration of a run. The report JSON includes these
totals under ``run.performance`` when profiles are available.

Measure playback
----------------

After :doc:`setting up the development environment <developers>`, run

.. code-block:: console

   make benchmark-study PYTHON=python
   python tools/benchmark_study.py --side 201 --samples 12 --repeats 7

The benchmark uses a disposable Chromium profile and a synthetic triangular
grid. It writes one distinct scalar field per sample. Each trial alternates
the order of two passes. One clears the mesh cache before every sample and
the other clears it once before the pass. The benchmark checks field values,
coordinates and connectivity outside the timed reads. Both passes read each
sample's own field from IndexedDB.

Compare the median and range of complete passes on the same machine and
browser. For the default 12 samples on one mesh, expect 12 mesh reads per
uncached pass and one per cached pass. The report separates initial writes
and the first read from the pass statistics. Timings exclude rendering,
network transfer and numerical solves. Use the browser test
``test_study_saved_views`` to check the real solver and playback together.

Measure transport reuse
-----------------------

Run the following command on an idle machine with a fixed thread budget.

.. code-block:: console

   OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 python tools/benchmark_transport.py

The benchmark warms the Python process, then alternates seven pairs of
five-point steady Joule sweeps. The cold pass solves each point independently.
The reuse pass starts with an empty cache and shares it within the sweep.
Both include model execution and result construction, excluding archive
writes, network traffic and rendering. The script compares nodal fields,
units and the analytical power of a uniform conductor outside the timed
interval. Compare the median and range on the same machine.

Measure interactive work
------------------------

The Queue panel reports time before execution, sample lookup, solve round
trips and checkpoint writes. Round trips include worker scheduling, the
solver, packing, transfer and browser decoding. Parallel samples overlap.
The last write cannot include its own duration in the saved record.

Use the browser Performance panel to inspect the most recent
``studio.playback.read`` and ``studio.playback.predicted`` measurements.
With a completed run, Studio requests one neighboring view in the direction
of travel when the current view has at most 8 MiB of estimated numeric data.
``studio.selection.frame`` measures from selection to the second animation
frame after the selected data is available. This is a browser latency proxy,
not a GPU completion timestamp. The largest scalar comparisons run in a
dedicated worker. Dense study surfaces temporarily reduce pixel density
during camera motion without decimating the numerical mesh.

To start one interactive Python worker when launching the server, set
``OPTIFEM_WARM_WORKER=1``. This reserves memory before the first solve.
Workers retain eligible steady thermal operators and unit voltage solutions
across compatible loads. Resolved Python designs use the same eligibility
rules within one job. Mesh, coefficients and boundary conditions remain
part of the validation.

Interactive rendering
---------------------

Studio imports pinned Scientific-Renderer sources. Continuous nodal
surfaces can share vertices and stream scalar updates independently of
geometry. Per-cell data and barycentric wireframe shading use separate
face vertices to preserve discontinuities and triangle edges.

The viewport builds a bounding volume hierarchy for large mesh layers in
a worker. Until it arrives, Three.js performs the original ray intersection.
Both paths keep the face index and interpolation weights for probe readings.
During deformation the vertex shader applies displacement for display
and picking is suspended. Volume playback can replace grid values without
reallocating matching textures. The opacity lookup table and clipping
plane also control which samples can be probed.

Enable diagnostics to compare CPU submission time with asynchronous GPU
timing on supported browsers. The data size counts visible attribute and
texture payloads. Driver memory and transient render targets are separate.

Future decisions
----------------

Measure solver, transfer, storage and rendering costs separately before
changing backends. Remote scheduling would also require authentication and remote storage. A new GPU or WebAssembly kernel would need a
representative workload and numerical comparison with the CPU path. These
are possible extensions to the diagram.

Browser-based delivery
----------------------

Studio runs in the browser. The Python wheel includes the compiled frontend,
so users can launch the local server without installing Node.js or a desktop
runtime. The optional PyInstaller launcher for an individual ``.ofapp``
simulation also opens the browser.

Interactive searches need their tab. Background jobs keep running after
the tab closes while the local server is alive. After server shutdown,
reopen the queue and explicitly resume interrupted work.
