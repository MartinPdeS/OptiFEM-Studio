Experiments in 2D and 3D
========================

The bundled catalog contains 314 examples and 194 studies. For a first
optical calculation, :ref:`check a cavity sweep <cavity-check>`. To change a
design parameter and plot its effect, follow :doc:`create_study`.

For a moving assembly, try the :ref:`motor, wind rotor and scanner <machine-examples>`.
For a rotating machine, open :ref:`Jet turbine rotor <jet-turbine-rotor>`.
Follow the inlet flow through stationary vanes and compare the blade
displacement at two shaft speeds.

Use **Card view** for field previews and **List view** for a compact catalog.
Select **Solution**, **Geometry** or **Mesh** above the cards. The guided
cavity has a single chart preview. Study cards show completed dashboards.

Solution cards play short, pre-rendered loops while they are visible.
Hover over a preview to identify the motion. **Time playback** follows
the simulation timeline. **Displacement** previews cycle between the
undeformed surface and the displaced shape at a fixed camera angle.
The motion is magnified for visibility and the cycle duration is illustrative.
Colours show the solved displacement magnitude throughout the cycle.
Direction markers trace solved vectors at an
illustrative speed. Rotating views move the camera around a fixed solution.
For a planar field surface, height represents the plotted value.

Choose **Pause previews** to see the saved still plots. The gallery starts
paused when your system requests reduced motion. Geometry, mesh, the blank
volume and the guided cavity chart stay still.

A check mark indicates that the default solve passed its field and metric
checks and the captured images match the saved inputs.

In the 2D or 3D editor, choose **Save as example** next to Save. For a 2D
field, select **Show colorbar in thumbnail** to include the field range and
unit. The preview updates immediately and the editor keeps its colorbar.
Enter a name, category and description. The current view, project and attached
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

   Optics, electromagnetics and DC <field_engineering>
   Sixteen engineering models <engineering_gallery>
   Guided ports, 3D flow and contact <device_physics>
   Three interactive investigations <investigations>
   Polarization in a biaxial guide <biaxial>
   Eight engineering studies <flagships>
   Optical heating and feedback <optical_feedback>

For four photonic crystal design studies, see
:ref:`Design with photonic crystals <photonic-design>` in the 3D guide.

Three component studies
-----------------------

These examples use representative dimensions and material properties.
The numbers below describe the supplied meshes and loads. They are
simulation results without manufacturer measurements.

**SiC traction inverter module** models heat spreading in a three-phase
power stage. Five silicon carbide dies each dissipate 8 W. The V high-side
die dissipates 14 W during a 100 ms pulse. The underside of the copper
base stays at 60 °C. In **Switch loss imbalance**, compare the six-die
total with the peak temperature. Electrical switching losses are inputs.

**Pin-fin microchannel cold plate** models the pressure required to drive
coolant through 17 pins in five staggered rows. At a 20 mm/s inlet speed,
the planar calculation predicts about 52 Pa of pressure drop. Use
**Cold plate pressure budget** to compare inlet and gap speeds. The
calculation omits cover friction, manifolds and heat transfer.

**Multilayer ceramic chip capacitor** has eight alternating plates and
seven dielectric gaps. In **Chip capacitor bias**, compare 2 V with 4 V.
The linear dielectric gives twice the peak field and four times the
energy. The simplified stack uses thick plates to resolve their ends.
Treat edge peaks as mesh dependent.

Six design questions
--------------------

Search for each example by name, solve it, then open its attached study.
The four steady solutions use a rotating preview. The filter and detector
show elapsed simulation time.

* **Four-port waveguide crossing** — How much power leaks sideways?
  The input is 1 W. Compare forward power at +Z with both X ports.
  The default model sends about 0.84 W forward and 0.13 W sideways.
* **Microwave interference shield** — Is the missing power reflected or
  absorbed? At a wavelength of 10 mm the two sheets transmit about 4.3%
  and reflect 51%. Subtract both fractions from one to estimate absorption.
* **Microfluidic gradient generator** — How much pressure does it take to
  preserve two distinct streams? Watch the outlet dye deviation as you
  increase inlet speed. The mean stays close to one half.
* **Contaminant breakthrough filter** — When does tracer reach the outlet?
  Compare the maximum concentration on the +X face with the volume mean.
  The inlet steps to one. The beds remove tracer by first-order reaction
  with constant capacity-independent rates. The model describes transport
  delay and leakage through gaps, without bed saturation.
* **Guarded plate capacitor** — How does pad width affect capacitance?
  The frame and pad share a terminal, so the charge includes both.
  Inspect the electric field near the guard edges as the gap narrows.
* **Pulsed hot-spot detector** — Can a cool surface hide a hot interior?
  During the 20 ms heating interval, compare the maximum temperature
  anywhere over time with the hottest point on the +Z face at the end.
  The pixels report local temperature without electrical readout.

Five engineering experiments
-----------------------------

Find each model in the home gallery and select **Solve**. Open the corresponding
study in **Studies** and choose **Start run** to compare twelve combinations.
The thresholds are illustrative design targets. Check mesh sensitivity and
material properties before applying these results to hardware.

Can a passive mixer meet a pressure budget?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

In **Split-fin micromixer**, two streams pass five staggered fins. The colors
show steady dye fraction. The moving markers follow the velocity field.
Run **Mixing under a pressure budget** and compare inlet speeds from 1 to
4 mm/s at three center fin heights. The default 56 µm fin at 2 mm/s costs
about 9 Pa. Smaller outlet deviation indicates more uniform dye distribution.
Check the flux-weighted mean as well. On the default mesh it is about 0.47,
so refine the inlet and check numerical diffusion before interpreting small
differences in uniformity.

Where does a foil heater run hot?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

In **Etched foil heater**, six slots cut into opposite sides of a film
force current around narrow turns. Compare **Current density** with
**Temperature** during the 100 ms pulse. **Foil heater pulse sizing**
varies the third slot width and voltage. At 1 V the default film dissipates
about 2.63 W. With fixed conductivity, doubling voltage quadruples power.
Refine the slot corners before drawing conclusions about local hot spots.

How much does a central thermal via help?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

**LED thermal via ring** applies 2.88 W of heat to a 1.2 mm square die.
A copper pad connects it to nine filled vias. The board underside stays
at 25 °C. In **LED cooling and via diameter**, keep die heating at
10 GW/m³ and compare center via diameters of 400 and 800 µm. At 150 ms
the peak falls from about 309 to 306 K. The input specifies waste heat
directly. The model does not predict optical efficiency.

Can a buried electrode detect a wet patch?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

**Capacitive wetting sensor** places interleaved electrodes under 300 µm
of glass. A cylindrical patch represents a liquid with relative permittivity
22. In **Wetted area and sensor response**, increase its diameter from
1.5 to 4.5 mm at fixed voltage. Capacitance rises from about 0.70 to
0.85 pF. At fixed diameter the stored energy scales with voltage squared.
This electrostatic approximation omits ionic conduction and wetting dynamics.

How stiff should a bonded insert be?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

In **Overmolded dovetail joint**, a polymer transfers load between a flared
insert and a fork. Both **Surface** and **Deformation** isolate the inserts.
Choose **Deformation** and **Play deformation** to see how the two
parts move under load. The surrounding material, including the gap between
inserts, is solid polymer and remains part of the calculation.
Switch to **Slice** at mid-depth along Z to inspect stress in the polymer.
The 3 MPa default traction acts on 4 mm², so the clamp
reaction should be 12 N. Run **Insert stiffness and tensile load** to
compare displacement and stress as the inserts stiffen. Both inserts
share the same modulus ratio. Interfaces are perfectly bonded, so this
example cannot predict pullout or debonding.

How tightly can two sheath streams focus a sample?
--------------------------------------------------

Open **Hydrodynamic focusing flow cell** and select **Physics**. The sample
enters from the left at 2 nL/s. Each side branch supplies 3 nL/s. Both
branches turn into a 40 µm wide throat in a 50 µm deep channel. Choose
**Solve** and scrub the time slider to see the sample in gold and the
sheath tracers in teal. The animation tracks particles in a steady 3D
velocity field. The map shows the midplane.

The detector at 72% of the channel length records the lateral positions
of 17 sample tracers seeded across 42 µm at mid-depth. The distance between
the two outermost crossings is about 6.4 µm. The midpoint of those two
crossings gives the band center relative to the channel axis. These
measurements describe the seeded particles. A concentration profile would
also require a transport model. If any particle misses the detector,
increase the tracking duration before comparing widths.

Open **Sheath balance and focusing** under **Studies**. Compare the diagonal
of the 5 × 5 grid with off-diagonal settings. Increasing both pumps from
1 to 5 nL/s narrows the span from about 12.7 to 4.4 µm and raises the
largest inlet pressure drop from 5.5 to 15.7 Pa. Keeping total flow at
8 nL/s while setting upper and lower rates to 5 and 1 nL/s shifts the
sample about 8 µm toward the lower wall. Check the outlet flux and refine
both the planar mesh and depth intervals before choosing a pump setting.

How much capacitance does a feedthrough add?
--------------------------------------------

Open **Ceramic feedthrough**. Inspect the revolved profile, four skirts,
grounded flange and central pin in **Geometry**. Solve at 48 V and inspect
the potential slice near the flange. Studio computes capacitance from
stored energy using :math:`C = 2U/V^2`. The 900 µm pin gives about
0.95 pF on the default grid.

Run **Feedthrough pin sizing** to vary pin diameter and voltage. At fixed
diameter, doubling voltage should quadruple energy and leave capacitance
unchanged. The outer domain is finite and the grid approximates curved
surfaces. Refine near the electrode edges and check domain size before
interpreting the peak field. The study limit is an illustrative filter.

Three design decisions in 3D
-----------------------------

Search the home gallery for a model below and choose **Solve**. To compare
designs, open its named study under **Studies** and choose **Start run**.
The heatmaps show 12 combinations each. The limits are illustrative and
the results refer to the tested grid. Check material data and refine the
mesh before using a result for a design decision.

How wide should the connector bond be?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

**Power connector pulse** joins two copper pads with a 0.4 mm long,
0.2 mm thick resistive bond in a thermally conductive insulating material.
A DC voltage is applied across the end faces for 20 ms. The package starts
at 25 °C and the base remains at that temperature. Choose **Play time** to
locate the hot spot, then inspect **Current density** at the final state.

Run **Connector current versus bond width**. At a fixed voltage a wider
bond lowers resistance, drawing more current and increasing total power.
The study varies both width and voltage to maximize terminal current
magnitude while keeping the peak at or below 80 °C.

.. list-table:: Highest sampled current within the temperature limit
   :header-rows: 1

   * - Bond width
     - Voltage
     - Current
     - Peak
   * - 0.4 mm
     - 0.22 V
     - 21.5 A
     - 74.4 °C
   * - 0.8 mm
     - 0.19 V
     - 36.4 A
     - 72.1 °C
   * - 1.2 mm
     - 0.19 V
     - 53.6 A
     - 75.7 °C

Studio computes the two-terminal current magnitude from Joule power
divided by the absolute bias. This example assumes constant conductivities
and perfect contact at material boundaries. Doubling the in-plane grid
from 20 × 10 to 40 × 20 raised the 0.4 mm result by 3.8 K. The narrow
bond needs further refinement if a few kelvin matter.

How much flow remains as a filter clogs?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

**Coolant filter fouling** starts a viscous fluid from rest in a
240 × 120 × 80 µm channel. Three staggered porous regions leave alternating
openings. Play **Speed** to follow startup and select **Pressure** to
inspect the last frame at 1.2 ms. Each run uses a constant drag coefficient.
Fouling is represented by changing that coefficient between runs.

Run **Flow capacity under filter fouling**. The highest sampled outlet
flows within a 38 Pa final pressure span are 18.7, 14.0 and 9.3 µL/min for
region drag coefficients of 1, 5 and 9 million Pa·s/m², respectively.
The inlet speed setting specifies the peak of a prescribed profile.
Pressure span measures the maximum minus minimum pressure over the domain.
It can differ from the difference between average port pressures.
At the default drive of 0.06 m/s, doubling the longitudinal mesh
resolution changed the pressure span from 33.7 to 35.2 Pa. Doubling the
time steps from 8 to 16 left the final span within 0.01 Pa.
This model omits particle capture and growth of deposits.

How much preload can the support carry?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

**Reinforced sensor support** compresses an 8 mm long cantilever with
two 0.4 mm face sheets and a 1 GPa core. The space between the sheets
uses the background material, which represents the core. The first mode
shape shows where the support tends to flex. Its amplitude is normalized. Choose
**Displacement** for the static movement under load.

Run **Support preload versus skin stiffness**. Compression uses negative
traction. With the buckling load factor constrained to at least two,
the highest sampled clamp reactions are 19.2, 25.6 and 32.0 N for skin
stiffnesses of 1.5, 2 and 2.5 times the core modulus. The default 8 MPa
compression on a 3.2 mm² face gives 25.6 N. The first frequency is about
3.69 kHz. Refining the mesh from 16 × 4 × 4 to 20 × 5 × 4 changes it
to 3.60 kHz and the buckling factor from 2.26 to 2.20.
The model assumes uniform density, perfect bonding and a linear
prestress analysis. It omits yielding, imperfections and postbuckling.

How much power can a processor sustain for 50 ms?
-------------------------------------------------

Open **Processor power burst** and choose **Solve**. Select **Temperature**
and **Play time** to watch the compute region heat up. The memory region
dissipates 2 W throughout the burst. The compute region dissipates 14 W
by default. A rectangular air void interrupts the path from the compute
region through the thermal interface to a copper spreader.

Open **Processor power versus bond void width** in **Studies** and choose
**Start run**. Each column in the heatmap represents a different void width.
Read upward to find the highest tested load at or below 358.15 K (85 °C).
The study reports total package power. Subtract 2 W for compute power.
Each active region occupies 2 mm³, so each 1 GW/m³ adds 2 W.

.. list-table:: Highest tested loads meeting the illustrative temperature limit
   :header-rows: 1

   * - Void width
     - Compute power
     - Package power
   * - 0.5 mm
     - 14 W
     - 16 W
   * - 1.0 mm
     - 12 W
     - 14 W
   * - 1.5 mm
     - 12 W
     - 14 W
   * - 2.0 mm
     - 10 W
     - 12 W

At a void width of 1.5 mm the predicted peak falls from 91.0 °C to
83.8 °C when compute power drops from 14 W to 12 W. At 14 W, doubling
each mesh direction separately changed the peak by less than 0.1 K
on the 24 × 16 × 10 grid. Doubling the 20 time steps raised it by 0.28 K.
Check both before relying on a small margin.

This example assumes a single 6 × 4 × 0.4 mm silicon die, a 100 µm
interface with a full-depth void 1.5 mm long, and a 0.5 mm copper spreader.
The package starts at 40 °C. Its base stays at 40 °C and the other outer
faces are insulated. Heat generation is uniform in each active region.
The study covers one burst with illustrative material properties. Repeated
bursts, cooling hardware and device-specific ratings require separate checks.

Metamaterials and structured light
----------------------------------

Select **Metamaterials** in the home screen physics filter for two
millimetre-wave devices, three optical arrays and two thermal devices.

How can the same grating reflect or transmit near 300 GHz?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Start with **300 GHz grating mirror**. Each layer has three dielectric
ribs on a 100 µm pitch. The ribs are 100 µm thick with a refractive
index of 3.4. Three layers separated by 250 µm air gaps reflect most
of the incident power at a free-space wavelength of 1000 µm.

Run **Grating mirror rejection band**. Each row of the **Reflection**
heatmap fixes the rib width. Read across all five wavelengths from
900 to 1100 µm. The design goal is to use the least dielectric while
reflecting at least 97% at every sampled wavelength. The weakest
reflection is 88.96% for 30 µm ribs, 97.55% for 50 µm ribs and 97.27%
for 70 µm ribs. Choose 50 µm among these options. Looking only at
1000 µm would favour the wider ribs.

Now open **Tunable air-gap filter**. Two of the same gratings form a
Fabry–Pérot cavity. Adjust **gap** under **Geometry → Parameters**.
Both gratings move symmetrically, keeping the cavity centred and
the port locations fixed. Run **Air-gap filter tuning** and follow
the brightest cell in each **Transmission** row.

.. list-table:: Transmitted TEM power on the default grid
   :header-rows: 1

   * - Air gap
     - At 1000 µm
     - Best sampled wavelength
     - At that wavelength
   * - 450 µm
     - 59.04%
     - 950 µm
     - 96.10%
   * - 500 µm
     - 98.93%
     - 1000 µm
     - 98.93%
   * - 550 µm
     - 48.49%
     - 1100 µm
     - 95.42%

Only the 500 µm gap passes 95% at 1000 µm. The last row peaks at
the edge of the sweep. Extend the range and reduce the wavelength
step before estimating the peak location or bandwidth.

**Check mesh sensitivity.** Both examples use Auxiliary GMRES and
a 12 × 6 × 36 base grid. At 1000 µm, increasing it to 18 × 8 × 36
changes nominal mirror reflection from 98.32% to 98.38% and nominal
filter transmission from 98.93% to 99.35%. At the other two sampled
maxima, transmission drops to 94.83% and 94.64% on the finer grid.
Refine further before accepting a borderline design.

**Read the fields.** The first solve opens the gallery’s **Scattering**
view. To inspect the electric field, choose **Signed field**, select
**Ey**, set the level to 60% and press **Play cycle**. Red and blue
show the signed field during one slowed harmonic cycle. Compare the
standing wave before the mirror with the field inside the cavity.
The TEM fixture uses symmetry walls and one polarisation. The materials
are lossless and nondispersive, so **Unreturned power (%)** checks
numerical power balance. The studies do not model finite aperture
edges, oblique incidence or material absorption.

Optical arrays
^^^^^^^^^^^^^^

The three optical examples use a 1.2 µm TEM excitation and lossless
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

Search the home gallery for **Turbulent channel**, open it and choose **Solve**.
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
