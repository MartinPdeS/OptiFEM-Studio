Binary studies and cluster jobs
===============================

Binary storage requires OptiFEM 0.39.1 or later in the 0.39 series.
Install the Studio ``results`` and engine ``studies`` extras together.

.. code-block:: console

   python -m pip install "OptiFEM-Studio[results]" "OptiFEM[studies]>=0.39.1,<0.40"

Check for ``OptiFEM.ResultStore``
before submitting jobs to workers with older installations. The editor's
standard JSON workflow is unchanged.

Solve and inspect a project
---------------------------

Start with a saved Studio model in ``project.json``. The output directory must
exist and support hard links. Each successful solve publishes a new immutable
file. Use trusted local HDF5 files only.

.. code-block:: python

   import json
   from pathlib import Path
   import OptiFEM as fem
   from optifem_studio.execution import Model

   project = json.loads(Path("project.json").read_text(encoding="utf-8"))
   model = Model(project=project)
   record = model.solve(output="run.h5", resume=True)
   print(record["observables"], record["verification"])

   with fem.ResultStore("run.h5") as store:
       for field in record["fields"]:
           print(field["name"], field["unit"], field["arrays"])
       key = record["fields"][0]["arrays"]["values"]
       print(store[key].attrs["location"], store[key][:10])

Coordinates are in metres. The field unit is stored on the dataset.
For a linear simplex mesh, use ``store.probe(key, points)`` for scalar
samples at an array of physical coordinates. Cell data are piecewise
constant and the first containing cell wins on shared faces. For nodal
fields, ``store.region(key, low=lower, high=upper)`` yields bounded blocks.
To keep a read-only NumPy memory map beyond the file context, call
``store.mapped(key, "samples.npy")``. Allow space for an uncompressed copy.

Transient runs append frames to ``frames/history-0/values`` with times in
seconds in ``frames/history-0/time``. Assembly and the active solve still
require RAM. Adaptive studies keep trial meshes in memory and save the
accepted result. To serve read-only arrays, set ``OPTIFEM_RESULT_FILE`` to
one trusted path before starting Studio. Inspect ``GET /api/result``, then
fetch a NumPy window such as
``/api/result/fields/field-0-values?start=0&count=256&stride=2`` or
``/api/result/frames/history-0?frame=1&count=256``. Load the response with
``numpy.load(BytesIO(payload), allow_pickle=False)``. Limit requests to
65,536 rows and 8 MiB of sample data.

Verify and compare
------------------

For a 3D conductor with voltage along x, request a study of total power
with a one percent mesh tolerance. Choose an observable available in your
project.

.. code-block:: python

   from optifem_studio.execution import Study

   power = "Joule power (W)"
   result = model.solve(study=Study("refine", power, 1.0))
   print(result.verify())
   result.export("refined.h5")

   nominal = model.solve()
   print(nominal.gradient(objective=power, steps={"voltage": 0.01}).derivatives)

Check the individual limits and ``meshChecked``. A residual check alone
cannot establish mesh convergence. Studio gradients use two perturbation
sizes. For independent comparisons use
``nominal.compare("reference.csv", field=name, coordinate_scale=1e-6)``
with a scalar field name, coordinates in micrometres and values in the
field unit. CSV rows contain coordinates followed by a value. Prefix
comments with a percent sign. Inspect the error map and relative L2
error, and specify application tolerances with ``rtol`` and ``atol``.

For migration, ``fem.read_mphtxt(data=path.read_bytes(), scale=1e-6)``
reads supported linear Mesh v4 text in micrometres and returns a space,
cell labels and boundary groups. Check every group before applying loads.
``fem.read_parameters(text="a 2[mm]\\nb 3*a")`` handles ordered arithmetic
with units. Import material CSV using
``optifem_studio.materials.material_csv`` with explicit columns
``("nm", "n", "extinction")`` and a source, or ``("K", "k", "cp")``
with SI values, an HTTPS source and a nominal temperature in kelvin.
Merge the returned properties into a named catalog record.
Proprietary MPH projects and arbitrary expressions are unsupported.

Distribute a design
-------------------

For the conductor, create a portable design with voltage in volts.

.. code-block:: python

   from optifem_studio.automation import grid

   design = grid(model, {"voltage": [1.0, 2.0, 3.0, 4.0]})
   Path("design.json").write_text(json.dumps(design), encoding="utf-8")

Choose one launcher. Use the same software and shared directory on all
workers. Slurm arrays must start at zero and use consecutive indices.

.. code-block:: shell

   python -m optifem_studio.jobs design.json runs
   mpiexec -n 2 python -m optifem_studio.jobs design.json runs
   sbatch --array=0-3 --wrap='python -m optifem_studio.jobs design.json runs'

Each worker prints a JSON line per case. Repeat the command to resume.
Completed cases are checked against inputs, study, runtime fingerprint and
chunk checksums. Use a fresh directory after changing the environment or
external inputs. Interrupted cases restart from the
beginning. A hard interruption may leave an unpublished temporary file.

Compare simulation environments
-------------------------------

Open **Checks → Simulation environment** to compare a saved solve with
the current server. **Save environment** downloads a JSON manifest.
Before rerunning the case on another worker, compare it in the target
environment. A mismatch lists the changed fields and exits with status 1.

.. code-block:: shell

   python -m optifem_studio.environment --check optifem-environment.json

Run the command without arguments to print the local manifest. The
fingerprint includes Python, platform, architecture, selected numerical
dependency versions, requested thread counts and SHA-256 digests of the
installed Studio and OptiFEM code and packaged data. Restart workers
after editing or rebuilding either installation. Matching fingerprints
cannot guarantee identical floating-point results across hardware or
drivers. Keep the model, external inputs and installation artifacts
alongside the manifest. Older projects remain readable. Start a new run
to obtain a fingerprint for reuse.

Engine controls
---------------

For assembled sparse systems use the engine directly. This dimensionless
example has a constant solution of 0.5.

.. code-block:: python

   space = fem.rectangle_mesh(size=(1, 2), shape=(8, 7))
   mass = space.mass()
   load = space.integral_weights()
   system = fem.Model(space=space, matrix=space.stiffness() + 2 * mass)
   solved = system.solve(load, memory_bytes=512 * 1024**2)
   print(solved.verify(), solved.plan.info, solved.plan.attempts)
   print(system.affine_gradient(solved, objective=load, operators={"reaction": mass}))

The plan estimates memory and checks residuals. Actual factorization
memory can exceed estimates. Use ``solved.plan.solve(new_load)`` for more
loads on the same operator. Coupled models accept physics blocks, links
and meshes. Optional PETSc plans run on a single process.

For one driven 3D Maxwell system, install the engine ``mpi`` extra and
run identical inputs and controls on all ranks with ``solver="mpi"``
and one job per rank. Sparse rows and Krylov vectors are distributed.
Mesh and element data remain replicated. The experimental ``mpi_cuda``
path requires CuPy and one visible GPU per rank.

With the engine ``autodiff`` extra, ``OptiFEM.autodiff.sparse_solve``
accepts COO rows, columns, double-precision PyTorch values and a load
vector as keyword arguments. It computes first derivatives through CPU
solves for fixed connectivity. ``OptiFEM.autodiff.scalar_modes`` supports
small dense real scalar mode problems on linear triangles with Dirichlet
walls. Use isolated modes for differentiation.
