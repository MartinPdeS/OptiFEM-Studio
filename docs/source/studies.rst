Design and convergence
======================

Choose a study
--------------

For one solution, use **Solve** directly. Open **Solver** to change how
the model is solved. The available controls depend on the physics.

* **Solve** uses the current inputs. For an optical mode search,
  check the wavelength, number of modes, target index and field order.
* **Steady** and **Transient** appear for supported heat problems.
  Choose **Transient** to set the initial temperature, duration and steps.
  Flow studies use their own regime and recording controls.

Open **Create study** for sweeps and optimization. In the :doc:`study builder
<create_study>`, try a short sweep before a large design grid.

#. In **Study Designer**, choose the inputs, bounds and measurements. Check the
   distribution of the planned samples. Use **Solve one sample** to
   estimate run time. Mesh checks can add several solves per sample.
#. Choose **Open study**, then **Start run**. In **Runs**, follow progress or pause a run.
   The run keeps its own definition while you edit the next study.
#. Open **Dashboard** to explore the plots. Use **Samples**
   to inspect a particular geometry, field and row of measurements.
   Export the sample table with **Export CSV**.
#. To repeat a study, select the original in **Runs** and choose
   **Reproduce**. Review the copied definition and choose **Open study → Start run**.
   To continue an interrupted calculation, resume the original run.

For editor-specific tools, expand the shortcuts at the bottom of
**Parameters** and choose
**Sweep and inspect fields** for mode
tracking in 2D or for individual field solutions in 3D. In a compatible
3D TEM guide, choose **Sweep → PML layers** to compare output absorber
thicknesses. Choose **Optimize → Search** to rank designs or **Slope**
to compare two endpoints.

In the 3D editor, use **Runs → Configurations** to save inputs before a solve. Use
**Keep as reference** to retain solved data for comparison. After solving,
open **Results → Solution quality** to inspect the available evidence or
**Results → Simulation inputs** to review the saved values. Use
**Create study** to vary a parameter across several solves.

Compare designs and meshes
--------------------------

#. Open **Directional coupler → Create study → Open in the 2D editor → Compare design candidates**.
   Choose **Design grid**. The first two controls vary both rail widths
   together and the edge-to-edge gap. Sliders show a schematic XY
   projection. The preview ignores Boolean clipping and depth.
#. Choose **Ideal transfer at 50 µm**. Run the nine designs. The
   two-mode estimate is the squared sine of π times the supermode
   index splitting times the length divided by wavelength. It assumes
   identical lossless guides and equal excitation of even and odd
   modes. Check the mode shapes, especially near crossings.
#. Select **Highest sample** to inspect the best tested point. Export
   CSV before leaving the dialog. **Use selected inputs** copies that
   design to the editor. Solve to inspect the full fields. Use a smaller
   range around the new design for a finer search. Samples describe a
   finite grid and give no guarantee of a global optimum.
#. For a mesh study, open **Bragg reflector**, choose **Mesh → Refine to target**
   and select **Transmission**. The sequence starts at half the base
   resolution with up to eight levels, subject to resource limits.
   With output PML the longitudinal interval stays fixed. Two successive
   relative changes at or below tolerance stop the series. A zero
   baseline followed by a nonzero sample cannot pass. This measures
   mesh sensitivity only. Test domain size, PML and mode identity
   separately. Completed rows remain available after an interrupted run
   until the dialog closes or settings are reset.

In a 2D drawing, drag a dimension label to resize about the center.
Use **Mesh → Feature spacing** to increase subdivisions between projected
geometry anchors. This refines strips across the domain, including narrow
gaps. Red triangles have quality below 0.1. Inspect the element count
before starting a grid. The time estimate uses completed samples.

Multiphysics experiments
------------------------

* **Current bottleneck** — Open **Physics**. Disconnect Joule heat
  and compare the temperature with the connected result. Turn on
  **Heat → Current** in the coupling map for a 2D DC and heat study. In 3D,
  choose **Change physics → Electrothermal feedback** instead.
  The physics coefficient α is the default. Override it per material
  in **Material library** when feedback is active.
  Resistivity is its reference value times 1 + α(T − 293.15 K).
  The steady iteration uses cell means and 65% relaxation. It stops at a maximum
  unrelaxed defect of 0.0001 K and fails after 40 pairs of solves or
  when resistivity leaves its physical range. Check material validity.
* **Heated strip** — Switch the thermal or electro-optic links in
  Physics. A nonzero material response is required for an index change.
  Choose Electric field or Heat flux to inspect directional arrows.
* **Optical heating** — See :doc:`optical_feedback` for the 3D models.
  The Maxwell solution
  integrates loss over each tetrahedron. Incident irradiance times
  each cell's absorption cross section gives its deposited power.
  The thermal solve excludes the optical PML, fixes all six physical
  walls at the bath temperature and uses only optical heating. Inspect
  the temperature, heat imbalance and absorbed power. Vary the bath
  size. Optical fields retain unit incident amplitude and the index
  stays fixed as temperature changes.

Publishing a study
------------------

Under **Results → Publish**, choose **Mesh and field** or **Mesh overlay**
for a 2D report, SVG or PNG. In **Results → Phase**, select E
or H and choose **Export → Animated SVG**. Open the file in an SVG animation
viewer. The animation reconstructs the transverse phasor over one period.
Its playback speed is illustrative. For a 3D slice, turn on **Transparent
solids** in plot settings to see where the cut crosses the model.


Time-dependent 3D heating
-------------------------

#. Open **Self-heating microbridge**. In **Solver**, select **Transient**. Set a duration of 1000 ns, 20 steps and an initial
   temperature of 293.15 K. The sink is fixed from the initial frame.
#. Click **Solve**. Select **Temperature** and scrub the time bar.
   With the example defaults, the peak reaches about 308 K after
   1 µs. Open **Time history** to inspect the domain center.
   Use **Probes → Place probe** for another location. **Export trace** saves
   the most recent probe's interpolated temperature in K against ns.
#. Select **Isosurface**. The level remains fixed during playback.
   Studio clips each tetrahedron at the threshold and integrates the
   volume on the high side, using linear interpolation between vertices.
   The percentage refers to the entire physical mesh including background.
   At 350 ns, a 299.84 K threshold encloses approximately 0.50 µm³
   in this example. Refine the time step and mesh separately.
#. **Export animation** records the active canvas in browsers with
   MediaRecorder support. Save the project to keep the numerical history
   and selected frame. Other fields, including heat flux and electrical
   quantities, are available at the final time only. Full field downloads
   use the final state.

In **Materials → Material library → Project materials**, adjust volumetric heat capacity in J/(m³ K)
and the fractional thermal conductivity slope β in 1/K. The default
capacity is 2 × 10⁶ J/(m³ K). The transient law is
k(T) = k₀ [1 + β (T − 293.15 K)] with β initially zero.
With electrothermal feedback, resistivity follows the analogous law
with coefficient α. Heat capacity stays constant. Coefficients use
element mean temperatures. Restrict both linear laws to ranges supported
by your material data. Nonpositive conductivity or resistivity stops
the solve.

Studio advances heat transfer by backward Euler with a CPU factorization.
The applied voltage, heat sources and sink stay fixed. Joule heating uses
a quasi-static DC solve. With temperature feedback, each step repeats
until the largest nodal change is at most 10⁻⁵ K before relaxation
or fails after 40 iterations. The transient iteration applies 80% of
each correction. The heat residual reports the largest free-node
linear balance defect across accepted steps. History storage allows
200 steps and at most 1.5 million nodal temperature samples.


Pausing a parameter sweep
-------------------------

In the study builder, choose **Runs** to pause or continue a calculation.
Completed readings are checkpointed in the browser when storage is
available. See :doc:`create_study` for recovery after a reload.

In the editor's sweep tools, cancel a running independent sweep and
choose **Resume sweep** in 2D
or **Resume study** in 3D. Completed samples stay in memory until a
different sweep starts or the workspace closes. The interrupted sample
restarts. Reloading the browser discards this checkpoint. Results appear
in parameter order after completion.

Studio schedules up to two concurrent independent section solves or
small CPU volume solves. Optical mode tracking follows the previous
field and runs sequentially without checkpoints. Large volumes,
GPU studies and transients keep sequential scheduling. Cancelling a job
terminates its native worker. A successful worker can handle up to 32
jobs before recycling. Compatible steady CPU and direct heat solves can
reuse one thermal system per worker when the mesh, conductivity and
sink conditions match. The worker peak records the process lifetime.

Share a simulation app
-----------------------

Open **Publish → Build simulation app** in either model editor.
Choose which supported model parameters a reader can change, give
each a descriptive label and set the limits in its displayed units.
Preview a solve before choosing **Save app**. For a flow cell, expose
particle diameter and inlet speed while keeping the mesh fixed.

Open the ``.ofapp`` file with Studio's file picker. Change the
exposed values and run again to compare the reported metrics.
Each run needs a Studio server with a compatible engine. The file
contains the complete model in readable JSON. Hiding controls does
not protect confidential geometry or material data. The builder
covers single editor models and their supported study inputs.

Choose **Preview** to save named parameter variants. Select the metrics
to display after a preview solve. Redefining an input clears its variants.
**Report HTML** captures the current values, visible results and runtime.
**Compare project revisions** reads a previous .ofem file and displays
the first 100 input differences without replacing the open project.

Build a platform-specific application
--------------------------------------

Install the optional packaging extra in the build environment. Use a
clean environment containing the intended engine and solver dependencies.
Build on the target operating system and distribute the whole Simulation
directory, including its internal files.

.. code-block:: console

   python -m optifem_studio.pack fiber.ofapp --output dist
   dist/Simulation/Simulation --port 8050

Use Simulation.exe on Windows. The executable starts its own loopback
server and opens a browser. Use ``--no-browser`` for unattended operation
and open ``http://127.0.0.1:8050/?application``. Test your model on the
target machine before distribution. The model remains readable. GPU
runtimes and optional CAD import tools are excluded from this bundle.

Batch studies on shared storage
--------------------------------

Launch one process on each worker with the same ordered inputs,
distinct ranks and a shared revision directory.

.. code-block:: console

   python -m optifem_studio.batch a.ofem b.ofem --output rev1 --ranks 2 --rank 0 --resume
   python -m optifem_studio.batch a.ofem b.ofem --output rev1 --ranks 2 --rank 1 --resume

The filesystem must support hard links. Completed archives include
the submitted model, observable, runtime versions and elapsed solve
time. A changed input or version requires a new output directory.
Use a fresh revision after local source changes with identical versions.
