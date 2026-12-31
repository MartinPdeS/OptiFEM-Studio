OptiFEM-Studio
==============

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/images/logo-light.svg#gh-light-mode-only
   :alt: OptiFEM-Studio logo
   :width: 360px

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/images/logo-dark.svg#gh-dark-mode-only
   :alt: OptiFEM-Studio logo
   :width: 360px

|mps-pypi| |mps-downloads| |mps-pypi-release|

|mps-conda| |mps-conda-downloads| |mps-conda-release|

**Licensing.** New Studio changes are proprietary. Earlier MIT grants remain valid.
See ``LICENSING.md`` and ``LICENSE`` in this checkout.

**Draw a device, solve its fields and explore how the design changes the result.**
OptiFEM Studio is a local, browser-based finite element workspace for
photonics, electromagnetics, heat transfer, mechanics and fluid flow. Start with
**181 examples and 77 studies** or take your own 2D drawing or 3D model into
a parameter study. The open-source
`OptiFEM engine <https://github.com/MartinPdeS/OptiFEM>`__ runs on your machine.

`Documentation <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/>`__ · `Example gallery <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html>`__ · `Capabilities and limits <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/capabilities.html>`__ · `Architecture <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/architecture.html>`__ · `Study builder <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/create_study.html>`__ · `Validation checklist <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/STATUS.md>`__ · `Benchmarks <https://github.com/MartinPdeS/OptiFEM-Benchmarks>`__

|mps-docs| |mps-python|

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/images/microbridge-study.png

   **Which microbridge runs hottest?** The temperature surface and power map share 25 separate 3D solves.
   The field panel shows the selected sample with a 0.7 µm neck at 3 V.


Installation
------------

With Python 3.12–3.14, install Studio and start the local server.
The wheel includes the browser interface.

.. code-block:: bash

   python -m pip install OptiFEM-Studio
   OptiFEM-Studio

Open `Studio <http://127.0.0.1:8050/>`__ in your browser.
The study links below use port 8050. If you start Studio with
``OptiFEM-Studio --port 8051``, use that port in the links too.
Press Ctrl+C in the terminal to stop the server.

Check your first optical solve
------------------------------

Open the `EME cavity <http://127.0.0.1:8050/?example=EME%20cavity>`__
and choose **Run study**. The map shows a mode inside the cavity.
The curves show how much power leaves each end as the cavity length changes.

At **3 µm** and **1550 nm**, the default single-mode calculation gives
about **90.14% transmission** and **9.86% reflection**. Choose **Pin profile**,
double **Resolution** from 12 to 24 and run again. Compare the curves
and check that the two power fractions sum to one in **Export CSV**.

The `cavity walkthrough <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/presets.html#explore-a-cavity>`__
explains why power balance alone cannot establish accuracy. For a 3D solve,
start with the `microbridge <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/getting_started.html>`__.

From a model to a design
------------------------

Expand the model name in either inspector to navigate its geometry, materials,
physics, saved studies and results. Right-click a part to create a named
selection. Use **Compare models and fields** to align two solves, share
a color scale or save a view in the **Plot library** for a study.

**Solve** evaluates the current model. Use **Create study** to vary
inputs, optimize material or compare designs. For example, open the
`Lightweight bracket <http://127.0.0.1:8050/?volume&example=Lightweight%20bracket>`__
to inspect its displacement under load. Then run its
`topology study <http://127.0.0.1:8050/?study=bracket-topology>`__
to see where material contributes most to stiffness.

* `Heat sink topology <http://127.0.0.1:8050/?study=sink-topology>`__
  distributes conductive material under a 40% volume budget.
* `Wavelength demultiplexer <http://127.0.0.1:8050/?study=demultiplexer-ports>`__
  and `Broadband mode splitter <http://127.0.0.1:8050/?study=broadband-ports>`__
  optimize two output powers. Check the reported target misses before using
  a layout. Both grids participate in these optimizations.
* `Two-stream mixer <http://127.0.0.1:8050/?study=mixer-design>`__,
  `Thermal cloak <http://127.0.0.1:8050/?study=cloak-design>`__ and
  `Absorbing film <http://127.0.0.1:8050/?study=absorber-design>`__
  open ready-to-run studies with editable objectives and parameter bounds.
* `MEMS microgripper <http://127.0.0.1:8050/?volume&example=MEMS%20microgripper>`__
  converts a short shuttle stroke into inward jaw travel. Sweep both hinge
  widths in `Gripper hinge thickness <http://127.0.0.1:8050/?study=jaw-gain>`__.
* `Buoyant cavity <http://127.0.0.1:8050/?volume&example=Buoyant%20cavity>`__
  and `Actuator pushrod <http://127.0.0.1:8050/?volume&example=Actuator%20pushrod>`__
  demonstrate coupled thermal flow and load-dependent vibration.

Three 3D studies to explore
---------------------------

Switch between **Solution**, **Geometry** and **Mesh** in the gallery.
Each preview comes from the same Studio renderer and saved inputs as the
editor. Study cards show actual completed dashboards. Use **Save as
example** to keep a project and its studies in **My examples** in this browser.

* `Power at the side outlet <http://127.0.0.1:8050/?study=side-port>`__
  launches one watt into a three-port junction. Sweep 17 wavelengths and
  compare the power leaving the straight and side ports.
* `Flow through a right-angle turn <http://127.0.0.1:8050/?study=flow-turn>`__
  varies the inlet speed. Check pressure span and inlet–outlet imbalance
  separately as you refine the mesh.
* `When does the stop engage? <http://127.0.0.1:8050/?study=stop-gap>`__
  varies the clearance of a rigid stop. Watch the load move from the clamp
  to the stop and inspect the penetration allowed by the penalty law.

Five experiments to try
-----------------------

Start Studio, then open a model below. Each link uses your local server.

* `Turbulent cooling plate <http://127.0.0.1:8050/?example=Turbulent%20cooling%20plate>`__
  extracts 40 kW/m² through each wall. Change the turbulent Prandtl number.
  How much does wall temperature change at the same bulk flow rate?
* `Melting fuse film <http://127.0.0.1:8050/?volume&example=Melting%20fuse%20film>`__
  heats a resistive film for 100 ns. Compare the temperature and final
  liquid fraction with latent heat set to zero.
* `Two-stage signal spread <http://127.0.0.1:8050/?example=Two-stage%20signal%20spread>`__
  follows two coupled fields. Open **Physics → Edit equations** and
  select the Pump input to Signal. Set the coupling to zero and solve again.
* `Tracer capture wall <http://127.0.0.1:8050/?example=Tracer%20capture%20wall>`__
  compares an absorbing surface with an insulated wall. Set the +Y
  exchange condition to zero flux to stop capture.

* `Duct closure comparison <http://127.0.0.1:8050/?example=Duct%20closure%20comparison>`__
  compares WALE and Smagorinsky during 4 ms of startup. Use constant
  viscosity as the reference for this low-Reynolds-number flow.

The new WALE, turbulent heat and phase transition examples require an OptiFEM
engine with those models available.

Reproduce the microbridge result
--------------------------------

Does a wider bridge run cooler at fixed voltage? Open the
`microbridge heating map <http://127.0.0.1:8050/?study=bridge-map>`__
to test five neck widths from 0.3 to 0.7 µm at five voltages from 1 to 3 V.

1. Drag **Neck · Y** to see the change in geometry. Open **Edit study**
   to inspect the bounds, sampling plan and dashboard layout.
2. Choose **Solve one sample** to check the current inputs, then
   **Open study → Start run** to compute all 25 combinations.
3. Open **Samples**. Select **Highest** and choose **Field → Temperature (K) → Surface**.
   Compare the two ends of the 3 V row. Choose **Solve for field** if
   Studio needs to recompute an earlier field.

.. list-table:: Default mesh at 3 V
   :header-rows: 1

   * - Sample
     - Neck width
     - Joule power
     - Peak temperature
   * - 21
     - 0.3 µm
     - 152.3 µW
     - 311.60 K
   * - 25
     - 0.7 µm
     - 254.9 µW
     - 314.71 K

**The wider bridge ran 3.11 K hotter.** At the same applied voltage it
dissipated about 67% more power. These readings come from the example's
default mesh with OptiFEM 0.35.0. Repeat both widths on a finer mesh
to check how much the temperature difference changes.

Choose a study by the question you want to answer
-------------------------------------------------

Each link opens an editable setup in the local
`Studies gallery <http://127.0.0.1:8050/?gallery=studies>`__.
Change the bounds, select a monitor or run the supplied plan.

.. list-table:: Photonics and optical materials
   :header-rows: 1
   :widths: 28 24 48

   * - Study
     - Run plan
     - What to look for
   * - `50:50 splitter <http://127.0.0.1:8050/?study=coupler-balance>`__
     - 41 wavelengths
     - Find the wavelength closest to 50% ideal power transfer after 50 µm.
   * - `Bragg reflector <http://127.0.0.1:8050/?study=bragg-stopband>`__
     - 31 wavelengths
     - Find the reflection peak, then narrow the search around it.
   * - `Fabry–Pérot cavity <http://127.0.0.1:8050/?study=cavity-spectrum>`__
     - 25 wavelengths
     - Compare transmission peaks with reflection minima.
   * - `Fiber dispersion <http://127.0.0.1:8050/?study=fiber-dispersion>`__
     - 1260–1620 nm, 37 points
     - Track the fundamental mode's effective index across the telecom bands.
   * - `Elliptical core <http://127.0.0.1:8050/?study=core-map>`__
     - 7 heights × 7 wavelengths
     - Locate the largest index separation between the first two modes.
   * - `Fabrication tolerances <http://127.0.0.1:8050/?study=strip-tolerance>`__
     - 48 Monte Carlo draws
     - Tighten the thickness tolerance and compare the spread in mode index.
   * - `Pockels strip <http://127.0.0.1:8050/?study=pockels-bias>`__
     - −10 to 10 V, 21 points
     - Compare the mode index under equal and opposite bias.

.. list-table:: Heat, electricity and flow
   :header-rows: 1
   :widths: 28 24 48

   * - Study
     - Run plan
     - What to look for
   * - `Microbridge <http://127.0.0.1:8050/?study=bridge-map>`__
     - 5 widths × 5 voltages
     - Compare the hot spot and dissipated power at fixed voltage.
   * - `Thermal vias <http://127.0.0.1:8050/?study=thermal-vias>`__
     - 0.45–0.55 µm, 21 widths
     - Measure the cooling gained by widening a single via.
   * - `Current bottleneck <http://127.0.0.1:8050/?study=current-bottleneck>`__
     - −2 to 2 V, 33 points
     - Check whether reversing the current changes the peak temperature.
   * - `Electrode gap <http://127.0.0.1:8050/?study=electrode-gap>`__
     - 17 anode diameters
     - Track the peak electric field as two spherical electrodes approach.
   * - `Laser-heated bead <http://127.0.0.1:8050/?study=bead-heating>`__
     - 20 irradiances
     - Compare absorbed optical power with the rise in peak temperature.
   * - `Flow past a cylinder <http://127.0.0.1:8050/?study=cylinder-pressure>`__
     - 5 speeds × 5 viscosities
     - Find the pressure drop needed to maintain a given inlet speed.

.. list-table:: Design, calibration and verification
   :header-rows: 1
   :widths: 28 24 48

   * - Study
     - Run plan
     - What to look for
   * - `Adjoint splitter <http://127.0.0.1:8050/?study=adjoint-splitter>`__
     - 17 fill caps
     - Optimize a layer for 50:50 modal power at 1 µm and inspect the design fill.
   * - `Defect resonance <http://127.0.0.1:8050/?study=defect-resonance>`__
     - 33 adaptive samples
     - See where the wavelength grid becomes denser around a cavity resonance.
   * - `Thermo-optic bias <http://127.0.0.1:8050/?study=heater-target>`__
     - 21 Bayesian trials
     - Find a voltage that brings the heater close to 295 K.
   * - `Particle detector <http://127.0.0.1:8050/?study=particle-detector>`__
     - 25 inlet speeds
     - Count particles crossing the detector during a fixed observation window.
   * - `Ring heater <http://127.0.0.1:8050/?study=thermo-tuning>`__
     - 21 heater loads
     - Plot effective index against peak temperature.
   * - `Push-pull modulator <http://127.0.0.1:8050/?study=bias-symmetry>`__
     - 33 bias settings
     - Compare the optical response of oppositely biased domains.
   * - `Photonic pillar <http://127.0.0.1:8050/?study=pillar-strain>`__
     - 19 irradiances
     - Track the displacement of an expanding optical device.
   * - `Pin-fin cooling <http://127.0.0.1:8050/?study=die-load>`__
     - 21 heat loads
     - Measure the temperature rise as a buried die dissipates more heat.
   * - `Mie sphere <http://127.0.0.1:8050/?study=sphere-spectrum>`__
     - 17 wavelengths
     - Check which samples exceed 1% energy mismatch alongside the scattering cross section.

**Study Designer** lets you prepare a study and preview the sampling distribution.
Each **Start run** takes a snapshot, so editing the definition leaves
earlier runs intact. **Runs** keeps checkpoints in the browser so you can leave the builder,
compare runs or resume an interrupted study. Keep the tab open for
background computation. Choose **Edit study** to arrange a 2 × 2 dashboard
alongside the study inputs. Use **Add plot** to combine model views,
solved fields, charts, readings and tables. Drag panels to swap them.
Link 3D cameras to inspect geometry and fields from the same angle. Selecting an
earlier sample with a field visible can trigger another solve.
Select **Open study → Start run** to follow the results as they arrive.
**Explore** aligns up to three readings on one axis. Drag across a region
to recompute its statistics and export the visible data, SVG or PNG.
**Report** exports results, figures and Python replay scripts.

**Run the same design from Python.** Open a fixed sweep, choose
**Python → Download design.json**, then run from the download folder.

.. code-block:: console

   python -m optifem_studio.automation design.json run --resume

Import ``run/results.json`` through **Python** to review the samples in Studio.
Each sample has an independent ``.ofem`` project. Use the
`analysis and automation guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/automation.html>`__
for CSV, NumPy and ParaView examples.

Turn your own model into a study
--------------------------------

Use **Solver** for a single geometry. Choose **Create study** in either editor
to open a designer tab while keeping the original model available.

1. Open `Thermal vias in 3D <http://127.0.0.1:8050/?volume&example=Thermal%20vias>`__
   and select **Create study → Sweep**. Choose **Via 1 · X** and five samples.
2. Monitor **Peak temperature (K)**. Inspect the planned inputs beneath
   the model and choose **Open study → Start run**. Open **Samples** and select a point to see its geometry.
3. Switch between **Geometry**, **Mesh** and **Field**. Choose **Slice**
   with a **Y** normal to look through the vias. Use **Compare samples**
   to read changes relative to a reference.
4. Choose **Edit study**, then **Keep in project**, return with **Back to 3D editor** and
   save the project. **Publish to gallery** saves a copy in this browser.

The `study guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/create_study.html>`__
covers constraints, field probes, seeded random draws and resuming an interrupted run.

**Design a regulated heat spreader.** Open
`Inverse design <http://127.0.0.1:8050/?design=material>`__ with
OptiFEM 0.39.x. Set a 40% material budget, four
Schwarz regions, projection sharpness 2 and heater feedback 50 %/K.
Choose **Optimize material** and inspect the gradient checks, power
and mesh history. The `engineering guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/engineering.html#model-study-and-result>`__
shows how to replay a run and compare solvers in Python.

**For photonic inverse design**, draw a design layer and open
**Workbench → Port design** in the 2D editor. Set the desired output
mode powers and choose **Open study**. Set **Design steps**, then
choose **Open study → Start run**. The reciprocal adjoint
guides the material distribution. Check both the target error and the
change in power when the mesh is refined with permittivity held fixed.
See the `two-mode design guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/workbench.html#design-a-two-mode-device>`__
for port assumptions and size limits.

How Studio runs a study
-----------------------

The browser schedules samples and saves checkpoints locally. A Python
worker sends each new solve to OptiFEM. Reopen a saved run to compare
fields without rerunning the solver. Samples on the same mesh can share
coordinates and connectivity while keeping separate field values.

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/studio-architecture.svg
   :alt: Browser scheduler and storage connected to the local server, Python worker and OptiFEM engine
   :target: https://martinpdes.github.io/OptiFEM-Studio/docs/latest/architecture.html

See the `architecture guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/architecture.html>`__
for reuse rules and a reproducible playback benchmark.

Check accuracy and performance
------------------------------

For guided modes and sphere scattering, set a percentage target under
**Mesh → Adaptive**. Inspect **Solution quality → Adaptive refinement → Breakdown**
for two successive changes below the target. Repeat with a larger
domain to check sensitivity to the outer boundary.

The `OptiFEM benchmark repository <https://github.com/MartinPdeS/OptiFEM-Benchmarks>`__
publishes the test inputs, limits and measurements. The following
snapshot covers **OptiFEM 0.34.0**. Studio 0.37.1 requires the 0.39 engine series.
For a new 3D run, record the mesh size, assembly time, solve time and
peak memory separately. See the `resource guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/resources.html>`__.

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Evidence
     - Reported result
   * - `Validation checklist <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/91add3845c48b24b56de133dbf3c24e3daa215fe/STATUS.md>`__
     - ✅ **92 of 92** cases passed their specified checks. Each row gives the final error and limit.
   * - `SuPyMode comparison <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md#fiber-modes>`__
     - Maximum absolute difference in scalar effective index of **2.79 × 10⁻⁵** across ten fiber sections on the finer grid.
   * - `PyMieSim comparison <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md#sphere-scattering>`__
     - Scattering cross sections differed by **0.82–3.63%** on the finer meshes. Refinement increased the difference for two of the three spheres.
   * - `Maxwell solver timings <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md#maxwell-performance>`__
     - At 10,836 unknowns, switching from LU to FGMRES reduced total time from **4.09 to 0.69 s** and peak process memory from **422 to 146 MiB**.

Use the `five Studio benchmark reports <https://github.com/MartinPdeS/OptiFEM-Benchmarks/tree/main/results/studio-flagships>`__
to replay individual workflows with Python. The separate
`CPU, Metal and MPI measurements <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/scaling-development.md>`__
cover hardware scaling. Check the mesh, material and solver settings
before applying a published result to a new device.

Explore the example gallery
---------------------------

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/examples-gallery.png
   :alt: Studio gallery with computed fields in two and three dimensions
   :target: https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html

Studio bundles the `example definitions <https://github.com/MartinPdeS/OptiFEM-Studio/tree/master/examples>`__
for offline use. The separate `OptiFEM Examples catalog <https://github.com/MartinPdeS/OptiFEM-Examples>`__
can change independently. Use the bundled inputs to reproduce a gallery result.

**Test a photonic fabrication decision.** Find the widest
`channel <http://127.0.0.1:8050/?study=channel-passband>`__ below
0.1 dB insertion loss at 1550 nm, or select a
`woodpile thickness <http://127.0.0.1:8050/?study=woodpile-reflector>`__
that reflects at least 60% at five wavelengths. Compare
`etch depths <http://127.0.0.1:8050/?study=slab-etch>`__ and
`inspect a damaged cell <http://127.0.0.1:8050/?study=vacancy-inspection>`__
using matched reference and defect geometries.

**Turn a mirror into a filter.** In the
`300 GHz grating mirror study <http://127.0.0.1:8050/?study=mirror-band>`__,
find the narrowest ribs that reflect at least 97% at five wavelengths.
Then run the `tunable air-gap filter <http://127.0.0.1:8050/?study=filter-tuning>`__
to see how two gratings transmit near resonance as their spacing changes.

**Follow a particle through a flow cell.** Open **Particle flow cell**
and choose **Solve**. Change the inlet speed and compare detector arrival
times. Increase **Solver → Duration** if the particle needs more time.

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/particle-flow-cell.png
   :alt: Particle tracks passing through a constriction in the velocity field

**Watch a vortex wake form.** Open **Cylinder wake**, choose **Solve**
and press **Play** in Results. Red marks counterclockwise rotation
and blue marks clockwise rotation. The loop covers 210 ms of simulated flow.

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/cylinder-wake.gif
   :alt: Alternating vortices behind a cylinder as particles pass a dashed detector line

**Compare optical heating in two beads.** Open **Thermo-optic pair**,
solve and display **Index shift**. Reverse the sign of **dn/dT** and
compare the scattering cross sections. The host keeps its original index.
Explore the `optical feedback examples <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/optical_feedback.html>`__.

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/thermo-optic-pair.png
   :alt: Index shift and fitted tetrahedra in two unequal absorbing beads

**STEP requirements.** Install the engine's CAD extra in the same
environment as Studio with
``python -m pip install "OptiFEM[cad]>=0.39.7,<0.40"``.

**Check a STEP assembly.** In the 3D editor, choose **Geometry →
Assembly → Choose STEP file**. Use trusted, self-contained text
``.step`` or ``.stp`` files up to 8 MiB. Compare each solid's face
count and volume in µm³ with the source model. Inspecting a file
leaves the current project unchanged. Studio runs the engine's
``checked_import`` with the CAD extra in a separate process, without
requesting geometry repair. Open shells, loose faces and overlapping
volumes require review in the source CAD application.

**Import editable boxes.** If every solid is an axis-aligned box,
choose each material and select **Import boxes**. Library values
apply to the active physics. Check material properties again before
changing physics. Studio keeps the STEP coordinates. In a blank
volume, **Fit empty domain to boxes** resizes the domain around the
origin. Otherwise the new boxes must fit inside the current domain
without overlapping existing solid bounds. The project limit is
24 solids. Use named surfaces instead of triangle contacts before
importing. The mesh preview must reproduce each box volume to a
relative tolerance of 10⁻⁷. The whole import is one undoable edit.
No STEP materials or boundary assignments are transferred.

**Mesh a curved STEP assembly.** Choose materials for up to 24 closed
solids. Under **Mesh STEP solids**, set the target spacing in µm and
curvature resolution in segments per circle. For bonded faces enter
every intended solid pair, such as ``1-2, 1-3``. Leave the list empty
for separated parts. Choose **Generate tetrahedra**. Missing or
undeclared bonds, isolated point and edge contacts, and volume overlaps
require review. The mesh uses the original CAD surfaces. This workflow
is separate from editable box import and does not change the project.

Studio checks per-solid volumes, individual face areas and boundary
triangulations. The chosen percentage limits relative volume and face
area errors. Deviation sampled at triangle centroids and edge midpoints
must stay within a quarter of the target spacing. These samples do not
bound the maximum error everywhere. Rotate the exterior preview or isolate a
solid to inspect the triangulation. Increase the curvature resolution
or reduce spacing if the geometric fit fails. The worker allows 60 s
and checks the 75,000-cell cap after generation.

In **Local sizing and verification**, choose profile intervals for
cones and surfaces of revolution, trim intervals for curved planar
outlines and a rim ratio for narrow planar features. Zero disables a
field. Set **Maximum fit passes** to two or three for automatic profile
or curvature retries. Review the spacing and errors for each pass.

Global cell intersection checks are optional. **Strict + intersections**
additionally bounds the distance from every triangle point to its own
trimmed face. Supply an independently justified CAD error allowance in
nm covering representation, classification, evaluation and scaling.
The limit is a quarter of the requested spacing, unchanged across fit
retries at one heat level. This one-sided check does not bound reverse
coverage or solution error. These options require a recent OptiFEM
CAD build. Saved STEP studies preserve the selected controls.

**Download Gmsh mesh** exports ASCII MSH 2.2 linear tetrahedra in
metres with a named physical volume group per solid. The names record
the selected materials. Set constitutive properties and boundary
conditions separately in the receiving solver.

**Solve heat flow through STEP solids.** In **Mesh STEP solids**,
enable **Steady heat conduction**. Check each scalar conductivity in
W/(m·K). Supply your own values if material defaults are unavailable.
Choose X, Y or Z and distinct temperatures in kelvin at the minimum
and maximum coordinate planes. Every connected component must have
complete boundary triangles on both planes. The model assumes perfect
bonds, insulated remaining faces and no internal sources. It requires
an engine with ``OptiFEM.cad_conduction``.

**Solve STEP heat** runs on the checked tetrahedra. Enable **Refine
to resistance target** for up to four levels within 120 s. Each level
remeshes the original geometry with spacing divided by 1.35 and 25%
more segments per circle, rounded up to at most 96. Two consecutive
resistance changes within target on increasing cell counts signal
stability. Changes use the finer resistance as denominator. The test
does not bound the solution error. If a finer level fails validation,
review the warning before using the last successful result.

Rotate or isolate solids to view interpolated temperature with surface
shading. **Probe node** reads the actual nodal value. Gmsh export
includes all temperatures as ``NodeData``. **Download convergence CSV**
records the mesh and heat metrics per level. **Save STEP study** stores
the original STEP file, material names, conductivity overrides and
settings separately from the project. Reopen this ``.ofstep`` file via
**Choose STEP file** with the same unique material names available.
Studio reinspects the solids before restoring settings. Run the study
again to regenerate the field and refinement history.

**Grade a waveguide mesh.** Open **Directional coupler** and select
**Mesh → Grade horizontal layers**. Rows grow from each horizontal
interface and outer wall toward the middle of the layer. Compare
**Row growth** of 1 and 1.3 at the same resolution, then increase
resolution and check how the mode splitting changes. **Row heights**
shows the measured range in nm. This option requires an OptiFEM build
with ``OptiFEM.layer_mesh``, rectangular optical layers and no local
refinement. Selecting **Adaptive** switches back to field refinement.

**Resolve a 360 nm gap.** In **Twin bead capacitor**, inspect the
tetrahedra between two 1 µm electrodes. Choose **Electric field → Slice**
after solving. Refine both beads and compare the field at the gap
center with a point probe. In **Mesh → Boundary assignments**, check
the fitted triangle counts for Anode and Cathode. Select either row
to inspect its physical surface in **Physics**. Replacing a solid
with another of the same name requires a new assignment.
**Sphere volumes** compares each electrode’s fitted volume in µm³
with the analytic volume. Change the mesh density to see how the
signed difference changes.

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/capacitor-mesh.png
   :alt: Fitted tetrahedral mesh around two spherical electrodes
   :width: 48%
.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/capacitor.png
   :alt: Electric field concentrated between the electrodes
   :width: 48%

Save and share your work
------------------------

* **Project** (``.ofem``) saves the model, project studies and any
  included solution fields. Studio cannot import COMSOL projects.
* **Export study** (``.ofstudy``) shares the setup, parameter bounds and
  monitors. Choose **YAML** for an editable text version. **Import study**
  accepts ``.ofstudy``, ``.yaml`` and ``.yml`` files.
* **Export CSV** saves computed readings in their original sample order.
  Send it alongside the study file so others can compare their run with yours.

**Before upgrading**, keep a copy of your projects and record the Studio
and OptiFEM versions used to solve them. The current browser and batch
readers require ``ofem/2``. Keep the original environment available for
older archives. See the `project file guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/workspace.html>`__
for saved fields, recovery and size limits.

License
-------

New first-party Studio changes are **proprietary**. See ``LICENSE`` and
``LICENSING.md`` for the scope of the reservation and the MIT baseline.
Check the terms shipped with the specific version you use.

Contributing
------------

|mps-ci| |mps-coverage|

For development setup, tests, and pull requests, see the `contributing guide <https://github.com/MartinPdeS/OptiFEM-Studio/blob/HEAD/CONTRIBUTING.md>`__.

Contact
-------

For questions, contact Martin Poinsinet de Sivry-Houle.

.. |mps-python| image:: https://img.shields.io/pypi/pyversions/optifem-studio.svg?style=flat&labelColor=282D35&logoColor=white&label=Python&logo=python&color=505E70
   :height: 22px
   :alt: Supported Python versions
   :target: https://pypi.org/project/optifem-studio/

.. |mps-pypi| image:: https://img.shields.io/pypi/v/optifem-studio.svg?style=flat&labelColor=282D35&logoColor=white&label=PyPI&logo=pypi&color=23679C
   :width: 110px
   :height: 22px
   :alt: PyPI version
   :target: https://pypi.org/project/optifem-studio/

.. |mps-downloads| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fpepy.tech%2Fbadge%2Foptifem-studio&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Total+downloads&logo=simpleanalytics&color=23679C
   :width: 165px
   :height: 22px
   :alt: Total PyPI downloads
   :target: https://pepy.tech/projects/optifem-studio

.. |mps-pypi-release| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fpypi.org%2Frss%2Fproject%2Foptifem-studio%2Freleases.xml&query=substring%28%2Frss%2Fchannel%2Fitem%5B1%5D%2FpubDate%2C+6%2C+11%29&style=flat&labelColor=282D35&logoColor=white&label=Released&logo=pypi&color=23679C
   :width: 167px
   :height: 22px
   :alt: Latest PyPI release date
   :target: https://pypi.org/project/optifem-studio/#history

.. |mps-docs| image:: https://img.shields.io/github/actions/workflow/status/MartinPdeS/OptiFEM-Studio/deploy_documentation.yml?style=flat&labelColor=282D35&logoColor=white&label=Docs&logo=readthedocs
   :height: 22px
   :alt: Documentation
   :target: https://martinpdes.github.io/OptiFEM-Studio/docs/latest/

.. |mps-ci| image:: https://img.shields.io/github/actions/workflow/status/MartinPdeS/OptiFEM-Studio/tests.yml?style=flat&labelColor=282D35&logoColor=white&label=Tests&logo=githubactions
   :height: 22px
   :alt: Tests
   :target: https://github.com/MartinPdeS/OptiFEM-Studio/actions/workflows/tests.yml

.. |mps-coverage| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fraw.githubusercontent.com%2FMartinPdeS%2FOptiFEM-Studio%2Fpython-coverage-comment-action-data%2Fbadge.svg&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Coverage&logo=codecov&color=505E70
   :height: 22px
   :alt: Test coverage
   :target: https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html

.. |mps-conda| image:: https://img.shields.io/conda/vn/martinpdes/optifem-studio?style=flat&labelColor=282D35&logoColor=white&label=Conda&logo=anaconda&color=286A50
   :width: 110px
   :height: 22px
   :alt: Conda version
   :target: https://anaconda.org/martinpdes/optifem-studio

.. |mps-conda-downloads| image:: https://img.shields.io/conda/dn/martinpdes/optifem-studio?style=flat&labelColor=282D35&logoColor=white&label=Total+downloads&logo=simpleanalytics&color=286A50
   :width: 165px
   :height: 22px
   :alt: Total Conda downloads
   :target: https://anaconda.org/martinpdes/optifem-studio

.. |mps-conda-release| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fanaconda.org%2Fmartinpdes%2Foptifem-studio%2Fbadges%2Flatest_release_date.svg&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Released&logo=anaconda&color=286A50
   :width: 167px
   :height: 22px
   :alt: Latest Conda release date
   :target: https://anaconda.org/martinpdes/optifem-studio
