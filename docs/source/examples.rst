Experiments in 2D and 3D
========================

The bundled catalog contains 113 examples and 32 studies. For a first
optical calculation, :ref:`check a cavity sweep <cavity-check>`. To change a
design parameter and plot its effect, follow :doc:`create_study`.

Use **Card view** for field previews and **List view** for a compact catalog.
Select **Solution**, **Geometry** or **Mesh** above the cards. The guided
cavity has a single chart preview. Study cards show completed dashboards.
A check mark indicates that the default solve passed its field and metric
checks and the captured images match the saved inputs.

In the 2D or 3D editor, choose **Save as example** next to Save. Enter
a name, category and description. The current view, project and attached
studies are stored under **My examples** in this browser. Download the
project for a portable backup before clearing site data.

Choose **Featured**, **Name A–Z** or **Physics** to order examples.
Select a star to add a model or study to **Favorites**. The layout and stars
are saved in this browser.

Search the home screen by model name and choose **Solve** or **Solve
equations**. Time-dependent examples start automatically. These observations refer to the supplied
meshes. Check convergence before using a value in a design.

.. toctree::
   :maxdepth: 1
   :caption: Worked studies

   Guided ports, 3D flow and contact <device_physics>
   Three interactive investigations <investigations>
   Polarization in a biaxial guide <biaxial>
   Eight engineering studies <flagships>
   Optical heating and feedback <optical_feedback>

Metamaterials and structured light
----------------------------------

Select **Metamaterials** in the home screen physics filter for four optical
arrays and two thermal devices. Save a baseline with **Keep as reference**,
change one parameter under **Geometry → Parameters**, then solve again.
For the thermal devices, edit the solids directly.

The four 3D Maxwell studies use a 1.2 µm TEM excitation and lossless
dielectric bars with refractive index 2.4. Switch between the solid and
the saved electric field magnitude slice in the gallery. Transmission below is
the fraction of incident power in the transmitted TEM mode before and
after each edit. The initial mesh has 8,640 tetrahedra. Studio fits the
mesh to the edited geometry.

.. list-table::
   :header-rows: 1
   :widths: 31 48 21

   * - Example
     - Experiment
     - Transmission
   * - Split-ring metamaterial
     - Change **gap** from 40 nm to 0 nm to close all four rings.
     - 94.0% → 92.0%
   * - Asymmetric metasurface
     - Increase **bar** from 120 nm to 200 nm to restore equal lengths.
     - 91.4% → 85.9%
   * - Fishnet metamaterial
     - Double **rail** from 40 nm to 80 nm to narrow the apertures.
     - 85.5% → 65.8%
   * - Crossed bilayer grating
     - Reduce **spacing** from 160 nm to 80 nm to bring the layers into contact.
     - 93.2% → 87.9%

These are finite structures in a guide. The numbers are regression
references for the supplied discretization. They do not establish bulk
effective properties, negative refraction or a resonance. The initial ring
gap spans one cell. Refine the gap and compare both transmitted power and
local field before interpreting a change.

**Thermal cloak** places an insulating core of radius 0.6 µm inside a
conducting shell of outer radius 1 µm. The shell conductivity is
21.25 W/(m K), chosen for the insulating-core limit in a 10 W/(m K)
host. Compare the exterior temperature to the undisturbed linear profile
:math:`T = 323.15 - 10x` in kelvin with :math:`x` in µm. Delete the
shell and watch the isotherms bend. Cloaking here concerns the exterior
field. The core can still have a temperature gradient.

**Thermal concentrator** uses twelve conducting fins under the same
temperature bias. Compare the gradient in the central 0.35 µm radius
with the 10 K/µm gradient of the empty channel. The initial mesh gives
about 11.6 K/µm from a linear fit to cell temperatures.

Two more studies are available by name. In **SSH waveguide chain**,
exchange the **short** and **long** spacings and compare the four modes
near the target index. The displayed mode alone cannot establish
topological protection. In **Octagonal holey fiber**, reduce **diameter**
from 2 µm to 1.5 µm and compare the fundamental mode area and effective
index. All sixteen holes change together.

Particle flow cell
------------------

Open **Particle flow cell** from the **Fluid flow** category and click
**Solve**. The white dots mark one simultaneous release of 13 tracers.
Their paths converge through the narrow section and spread out again.

.. figure:: _static/particle-flow-cell.png
   :alt: Particle tracks and speed contours in the tapered observation region

   Compare arrival times across the inlet band. Use the same detector
   location when comparing two speeds.


Drag the time slider to zero and press **Play**. The dots disappear at
the outlet. **Publish → Paths CSV** records each particle ID, time in milliseconds,
position in micrometres and final status. The step at which a path hits an
edge is truncated to the intersection.

* In **Geometry**, the background is fluid. Shapes are no-slip obstacles.
  Keep both ends fully open. The left edge imposes a parabolic velocity
  and the right edge has a natural zero-traction condition.
* In **Physics**, set peak inlet speed, release count, band width and offset.
  A width of 72% covers 72 µm of this 100 µm inlet. To use your own
  drawing, choose **Fluid flow** in the 2D physics selector. This replaces
  the existing physics. Use Undo to restore it.
* In **Materials**, edit viscosity and density. For heat or dye, enter
  the corresponding diffusivity in mm²/s.
* In **Solver**, select **Steady** for a frozen velocity field, or
  **Startup** for an inlet ramp from rest over half the observation time.
  The first output frame represents rest. Intermediate playback frames
  interpolate the solved fields. Change **Solver → Duration** to set
  the observation time. For example, enter **8000 ms** and solve again.
  The default flow cell now takes 1,600 tracking steps while retaining
  160 playback intervals. The detector uses every internal step.
  **Time steps** controls the startup fluid solve separately.
* In **Results**, select **Pressure**, **Speed** or a transported field.
  The exit-time mean includes only particles that have left so far.

At 2 mm/s, 11 of the 13 tracers leave in 320 ms at each of the four
mesh settings below. This tests an ideal planar liquid flow. A finite
depth, particle size, optical trapping, collisions and Brownian motion
could all change the measured trajectories in a real device.

.. list-table::
   :header-rows: 1

   * - Mesh
     - Fluid triangles
     - Pressure drop (Pa)
     - Mean exit time (ms)
   * - Coarse
     - 298
     - 2.8300
     - 202.91
   * - Medium
     - 1110
     - 2.8694
     - 188.14
   * - Fine
     - 4138
     - 2.8753
     - 185.70
   * - Extra Fine
     - 10806
     - 2.8757
     - 185.19

Tracking uses the peak nodal fluid speed to limit advective travel to
one quarter of the smaller channel dimension per integration step.
This is a sampling heuristic. Check the effect of spatial refinement,
especially near small gaps. The interactive worker allows up to 32,000
steps and one million particle steps per run. A larger request reports
a suggested duration under **Solver**. The exported paths use playback
frames. Use **Publish → Detector CSV** for interpolated arrivals.

.. _turbulent-flow-study:

Turbulent channel
-----------------

Search **Examples** for **Turbulent channel**, open it and choose **Solve**.
The smooth walls are 10 mm apart and the modeled segment is 40 mm long.
The flow is already developed at the entrance. The friction Reynolds
number uses the half-height and friction speed.

.. figure:: _static/turbulent-channel.png
   :alt: Mean streamwise speed and particle trajectories in a plane turbulent channel

   The broad core moves faster than the fluid near the walls. The
   trajectories follow the mean velocity and exclude turbulent dispersion.

#. In **Physics**, set **Friction Re** to 550. For density 1,000 kg/m³
   and viscosity 1 mPa s, expect 2.018 m/s bulk speed, 96.8 Pa pressure
   drop and 12.1 Pa wall shear. The bulk speed integrates the profile.
   The plotted field uses mesh samples, so its displayed mean can differ.
#. In **Results**, switch to **Eddy viscosity ratio** and inspect the
   near-wall decrease. Use **Mesh** to inspect the wall spacing.
#. Double **Friction Re** to 1,100. Pressure drop and wall shear should
   both quadruple. Scrub back to the start to compare transit times.

The Cess closure assumes steady flow between smooth parallel walls.
To switch an existing laminar case, use an empty planar channel with
**Steady** flow and **Scalar** set to **None**. The **Flow model** choice
then appears under **Physics**. The turbulent model cannot predict
transition, three-dimensional eddies, recirculation behind obstacles
or turbulent mixing. See the `engine reference and DNS checks <https://martinpdes.github.io/OptiFEM/docs/latest/device_design.html#turbulent-mean-flow-between-parallel-walls>`__.

Cylinder wake
-------------

Open **Cylinder wake**, choose **Solve** and press **Play** in Results.
Red indicates counterclockwise rotation and blue clockwise rotation.
The alternating patches downstream form a von Kármán vortex street.
Switch to **Speed** to follow the two streams passing around the cylinder.
The detector counts first crossings by the injected particles.

.. figure:: _static/cylinder-wake.gif
   :alt: Alternating vortices bend particle paths downstream of a circular obstacle in a planar channel.

   The loop shows 210 ms of simulated flow in slow motion. The circles
   mark particles and the dashed orange line marks the detector.
   The vorticity scale stays fixed throughout playback.

The 32 mm by 10 mm channel has a 2 mm cylinder, a parabolic inlet with
150 mm/s peak speed and water-like kinematic viscosity of 1 mm²/s.
The Reynolds number based on peak speed and diameter is 300. The height-based
value in Results is 1,500. After two nominal transit times the solver records
25 velocity, pressure and vorticity snapshots over 210 ms. The timeline
interpolates these snapshots. Particles follow the changing velocity.

* Move the cylinder or replace it with a rectangle in **Geometry**.
  Leave the inlet, outlet and a continuous fluid passage open.
  Hiding an obstacle only changes its drawing visibility.
* In **Physics**, vary the inlet speed. Use **Solver → Duration** to
  change the recording window. For a new case choose **Wake** on a
  steady planar channel with scalar transport off.
* Compare mesh resolutions 96 and 120. At the channel center the transverse
  velocity reverses repeatedly on both grids. Interpolating upward zero
  crossings over two cycles gives mean periods of about 72 and 69 ms.
  The final instantaneous pressure drops differ substantially (4.5 and
  8.5 Pa). For pressure studies compare cycle averages over a longer window
  and refine further before drawing conclusions.

The engine uses a D2Q9 lattice Boltzmann model with Smagorinsky eddy
viscosity, no-slip bounce-back walls and an extrapolated outlet with weak
pressure relaxation. Global mesh resolution sets the uniform lattice spacing.
The triangular mesh samples the results and supports particle tracking.
Resolve narrow gaps on both grids. This is a planar wake study. It cannot
predict the full three-dimensional turbulence spectrum or unresolved
turbulent particle dispersion.

Other flow experiments
----------------------

* **Flow past a cylinder** splits the incoming sample around a post.
  This low-speed example shows steady flow. It does not predict vortex
  shedding.
* **Tesla valve bypass** illustrates the division of flow around a
  deflector. At low Reynolds number the example makes no claim of
  rectification. Exit counts change from 13 to 16 out of 19 from
  Medium to Fine, so refine further before comparing residence times.
* **Heated microchannel** advects heat past a fixed-temperature wall.
  Select **Temperature** and increase the inlet speed. Heat does not
  change viscosity or drive buoyancy in this study.
* **Two-stream mixer** transports dye entering the upper half past
  staggered baffles. Inspect **Dye fraction** and compare diffusivities.
  Refine the mesh to separate numerical spreading from diffusion.
* **Channel startup** shows the transient velocity field and tracer
  motion. Compare **Time steps** at fixed duration.

Heat capacity race
------------------

Two circular heaters receive the same power density of 8 × 10¹⁴ W/m³.
Their volumetric heat capacities are 1 and 4 MJ/(m³ K). Play the
80 ns history and probe the center of each disk. The left disk heats
faster. At the final frame the hottest cells on the two sides are near
332 K and 308 K. Heat also flows out of each disk, so the temperatures
depend on more than heat capacity alone.

Comb capacitor
--------------

Each electrode joins three fingers to a common bar. Open **Mesh** to
inspect the 125 nm gaps. Solve and choose **Electric field → Slice**
at z = 0. Follow one gap out past a finger tip to see the fringing field.
Switch to **Potential** to check that each finger shares its bar's voltage.
The two electrodes are held at 1 V and 0 V. Compare fields away from the
sharp corners when refining the mesh.

Reactive screen
---------------

A steady flow carries tracer from left to right at 0.012 m/s. Three
absorbing strips leave two openings. On the line x = 0, compare the
tracer at y = 0 with y = ±0.65 µm. Both openings leave a stronger signal
than the middle strip. The plot is a steady concentration field.

Fabry-Perot cavity
------------------

Two lossless dielectric layers with index 2 and thickness 125 nm enclose
a 500 nm air gap. Solve at a free-space wavelength of 1 µm and inspect
the standing wave in **Results**. Change the wavelength to 1.2 µm and
solve again. Transmission falls from about 99.7% to 42.6% on this grid.
Check that reflection rises and that the two powers still sum to nearly
one. The model uses a guided TEM wave.

Serpentine heater
-----------------

A 4 V bias drives a winding conducting trace above a cooled edge.
Compare **Joule heating** with **Temperature**. The highest local power
density occurs near an inside bend. The hottest region lies near the
input lead, far from the cooled edge. Refine the bends before comparing
local peaks.

Defect lattice
--------------

Seven silicon rails share a 640 nm pitch. Solve for the first optical
mode and inspect its intensity. Under **Parameters**, change
``defect = 500 nm`` to ``defect = 320 nm`` so all seven rails have the same
width. Solve again. The first mode spreads across the array and its
effective area increases from about 0.20 to 1.20 µm². Compare the
areas and spatial profiles because each intensity map has its own scale.

Self-heating microbridge
------------------------

**What changes when the conductor heats itself?** Two pads feed a neck
1 µm long, 0.5 µm wide and 0.4 µm thick. The entire conductor has a
reference conductivity of 250 S/m. The domain spans 4 × 3 × 2 µm.
A 3 V bias drives the current and the lower face stays at 293.15 K.

.. figure:: _static/bridge-mesh.png
   :alt: Mesh through the two pads and narrow rectangular neck

   Inspect the transition from each pad to the neck.

#. Solve with **Electrothermal feedback**. Select **Temperature → Surface**.
   The default 49,248 tetrahedra give a peak near 313.57 K. The original
   16 × 12 × 10 grid gives 313.75 K on 11,520 tetrahedra.
#. Record **Joule power** under the solution metrics. Switch to
   **Physics → Model → Change physics → Joule heating** and solve again.
   Keep the same bias and mesh. Positive resistivity slope reduces the
   total power at fixed voltage in the feedback run.
#. Compare **Current density** with **Temperature**. Current crowds near
   abrupt corners. Heat spreads into the surrounding material, so the two
   maxima need not coincide. Refine the neck and track total power as
   well as peak temperature.

.. figure:: _static/bridge.png
   :alt: Surface temperature of a bridge with a hot neck

   The surface map shows the temperature in kelvin. The arrows in the
   Physics panel describe the coupling between conduction and heating.

Twin bead capacitor
-------------------

**How strongly does a narrow gap concentrate the field?** Two 1 µm
diameter spheres have centers at x = ±0.68 µm. Their complete surfaces
are held at 1 V and 0 V. The outer domain carries zero normal electric flux.

.. figure:: _static/capacitor-mesh.png
   :alt: Tetrahedra in and around two spheres separated by 360 nm

   Check the mesh across the 360 nm gap before interpreting the field.

#. In **Physics → Boundaries**, select each electrode in turn. Its
   entire surface should light up.
#. Solve and select **Electric field → Slice** at z = 0. With the default
   per-material averaging, the maximum is about 3.37 MV/m on the default
   74,274 tetrahedra. The coarser 16 × 12 × 10 grid gives about 3.11 MV/m. Raw cell
   values and nodal averages across interfaces give different peaks. For scale, dividing the applied voltage
   by the gap gives 2.78 MV/m for parallel plates.
#. Probe the center at (0, 0, 0). Reduce both absolute x coordinates to
   0.60 µm. The gap is now 200 nm. Refine both spheres before comparing
   the center field. The surface peak is sensitive to facet resolution.

.. figure:: _static/capacitor.png
   :alt: Electric field on a central slice with the maximum between the beads

   The potential is constant inside each electrode. The strongest field
   lies between the facing surfaces.

Insulated microheater
---------------------

**How much heat does a coating trap?** A spherical core of radius 0.4 µm
generates 2 × 10¹⁴ W/m³. Its conductivity is 12 W/(m K). A shell extends
to radius 0.75 µm with conductivity 0.25 W/(m K). The lower boundary is
held at 293.15 K. The remaining domain faces are insulated.

.. figure:: _static/heater-mesh.png
   :alt: Fitted mesh of a heater surrounded by a spherical shell

   The core and shell share a center. Both curved interfaces affect
   how accurately the mesh represents the heated volume.

#. Solve and open **Temperature → Clip** at z = 0. Check the peak near
   317.13 K, about 24 K above the sink on the default grid. For
   comparison, the 16 × 12 × 10 grid gives 316.68 K.
#. In **Materials**, assign the background material to **Insulation**.
   Its conductivity rises to 1.4 W/(m K). Keep the core heating fixed.
#. Solve again and compare the temperature rise above the sink. Using
   the background material keeps the shell geometry in the mesh, so the
   comparison isolates the change in thermal conductivity.

.. figure:: _static/heater.png
   :alt: Cutaway temperature field showing a hot core and cooler surroundings

   The steep temperature drop across the shell shows its thermal resistance.

Finite-depth channels
---------------------

Open **Particle flow cell** and select **Physics**. Enable **Finite depth**
to include the upper and lower walls. Obstacles span the depth. Compare
layer counts at fixed depth before changing the drawing resolution.
Studio displays midplane fields and projects the three-dimensional
tracks onto the drawing. Use **Publish → Detector CSV** for crossing coordinates
including depth. Select **Stokes drag** for dilute small particles.
Particles do not interact or modify the fluid. Check the effect of
time resolution before interpreting arrival times.

For finite-depth tracking, vary injection depth spread and diameter
coefficient of variation, then choose **3D paths** in Results.
Scrub time to inspect arrival at the detector. Compare a baseline
with an imposed standing acoustic wave or dielectrophoretic force.
Use the same seed to isolate the effect of the force. The particle
model uses prescribed fields and one-way tracking. For feedback
from particles to fluid see the engine's Brownian suspension example.

For a straight turbulent channel, compare the Cess mean profile
with the k–ω SST transport solution at fixed friction Reynolds number.
The additional kinetic energy and specific dissipation fields describe
mean turbulence statistics. Neither closure resolves individual eddies.

Compare with a reference
------------------------

A **Related benchmark** link on an example opens the corresponding
case in the `public benchmark library <https://martinpdes.github.io/OptiFEM-Benchmarks/>`_.
For example, open A15 from **Two-mode interference** to check the
conducting-guide mode benchmark. Compare the geometry, material inputs,
boundary conditions and measured quantity before comparing numbers.
The link identifies related evidence. It does not certify the example
or a modified model.

Turbulent cooling plate
-----------------------

Open **Turbulent cooling plate**, solve, and select **Temperature**.
Water enters at a bulk temperature of 340 K. A heat flux of −40 kW/m²
on each wall removes 3.2 kW per metre of span over the 40 mm channel.
The bulk temperature falls by about 0.04 K. The wall is colder than the
bulk. The reported wall temperature comes from the resolved wall profile,
while the field plot shows triangle averages.

#. Under **Physics → Transport**, vary **Turbulent Pr** from 0.7 to 1.1.
   Compare **Outlet wall temperature** and **Nusselt number**.
#. Keep the inlet, wall flux and friction Reynolds number fixed. Verify
   that the mean outlet temperature stays the same. The energy balance
   sets the bulk rise independently of turbulent diffusivity.
#. Select **Cess** instead of **k–ω SST**. Compare speed, pressure drop
   and Reynolds shear. The same wall stress need not give the same speed.

Both closures assume thermally and hydrodynamically developed flow in a
smooth, empty channel. The imposed inlet value is a velocity-weighted mean.
The transverse temperature profile is already present at the inlet.
The hydraulic diameter is twice the full gap. The thermal model omits
property feedback, entrance effects, axial diffusion and viscous heating.

Duct closure comparison
-----------------------

Open **Duct closure comparison**, solve and play the first 4 ms of flow
through an 80 µm deep duct. At Reynolds number 20 this is a laminar
control. Under **Materials → Viscosity model**, compare **LES · WALE**
with **LES · Smagorinsky**. Check **Final peak eddy viscosity ratio**
and **Final pressure drop**. Repeat on a finer grid. The wall-adapting closure uses
the symmetric traceless part of the squared velocity gradient and the cube
root of cell volume as filter width. Compare **Constant** on the same
geometry. A coarse startup calculation illustrates the closure controls.
It cannot establish convergence of turbulence statistics.

Two-stage signal spread
-----------------------

Open **Physics → Edit equations** in either editor. The field diagram
shows the linear coefficients on the left side of each equation. Select
**Pump** on the row pointing to **Signal**. Its negative coefficient
adds a positive source proportional to Pump. Set it to zero to decouple
the fields. The separate nonlinear source editor accepts dimensionless
fields and rates. Connections in expressions are entered in that editor.

Select **Transient** to add storage times the time derivative to each
equation. Choose a positive storage coefficient and an initial value per
field. Duration in seconds and the number of backward Euler steps apply
to the whole system. The solver returns the final fields. Repeat at
twice the step count to estimate time discretization error. Use **Create
Study** to compare integration durations or storage coefficients.

For a reference calculation, select **Two-field exchange** and choose
**Replace draft**. With insulated walls the two uniform fields start at
1 and 0, and their sum remains one. After 1 ms the exact difference is
exp(−2). With 40 implicit steps the discrete difference is 1.05⁻⁴⁰.
Applying a template replaces the equation draft, preserving the geometry.

Tracer capture wall
-------------------

Open **Tracer capture wall** and choose **+Y** on the boundary map.
Exchange imposes D ∇u · n = h (ambient − u). Ambient is zero and
h is 0.002 m/s. Increase h to remove more tracer, or select **Flux**
and enter zero for an impermeable diffusive boundary. The imposed
condition applies to the diffusive term. Account for advective transport
separately when checking total flux.

Melting fuse film
-----------------

Open **Melting fuse film**, select **Materials → Resistive film**, and
inspect **Thermal transition**. The transition spans 295–301 K with
8 MJ/m³ of latent heat. At 2.6 V the supplied model reaches about 299 K
and a maximum cell liquid fraction near 0.69 after 100 ns. Disable latent
storage by setting **Latent heat** to zero and compare the temperature
rise. Keep the conductivity ratios fixed to isolate storage.

The reversible liquid fraction is a cubic smoothstep through the interval.
Each implicit step uses the enthalpy change between the previous and
trial cell temperatures. Conductivity includes the linear temperature
slope, the phase multiplier and a separate exponential relaxation from
unity toward **Aged k / initial k**. A zero relaxation time disables
ageing. Only temperature has playback. Conductivity and phase are final
cell fields, and the peak fraction metric uses cell values before nodal
averaging. Check mesh and time refinement before interpreting peaks.
This example uses illustrative properties and omits fluid motion, rupture,
hysteresis and changes in electrical connectivity.
