Engineering flagship studies
============================

Search **flagship** on the home screen. Open a model and choose
**Studies** to compare inputs and measurements. For changes to
the geometry or material library, edit the model first.

For a separate mesh comparison, solve the example and open
**Checks → Original example**. The numbers there describe the supplied preset.
They stay fixed when you edit the model, so you can compare a design change
with the original run.

Each figure pairs a solved field with the corresponding mesh at the same
scale. The 3D views cut through tetrahedra. Outlines mark geometry, and
the mesh counts exclude absorbing layers. A smaller change between meshes
measures sensitivity to that particular refinement. It cannot establish
the accuracy of a material law, boundary treatment or geometry approximation.

Reading model dimensions
------------------------

Gallery descriptions distinguish engineering estimates from documented
dimensions. A domain includes the surrounding medium. An outline measures
the obstacle itself. Studio stores lengths in micrometres even for large
structures. Existing saved projects and archived runs keep their original
dimensions. Open a fresh gallery example to use the current size.

The **Faceted aircraft scatterer** scales the complete mesh to the
`NASA Common Research Model span of 58.76 m <https://ntrs.nasa.gov/api/citations/20170009449/downloads/20170009449.pdf#page=35>`_.
The wavelength increases in the same proportion to preserve resolution
and electrical size. This long-wave example uses a dielectric airframe.
The **Eiffel Tower crosswind** outline uses the
`330 m overall height <https://www.toureiffel.paris/en/news/history-and-culture/300-330-meters-story-towers-height>`_
with simplified proportions.

Engineering showcase
--------------------

Search **engineering showcase** in the model gallery. Each of the 70 models
has a saved field, an eight-sample study and a separate experiment that
varies the mesh with the physical inputs held fixed. Try one of these
starting points.

.. list-table::
   :header-rows: 1
   :widths: 23 30 47

   * - Collection
     - Model
     - Question
   * - Mechanics
     - Eiffel tower lattice
     - Where does the scaled section shorten under a mast load?
   * - Thermal
     - GPU microfin cold plate
     - How does the peak temperature change with die power density?
   * - Maxwell
     - Aircraft radome laminate
     - How much power reaches the second port of the test guide?
   * - Electrical
     - Spark plug gap
     - How does stored energy vary with voltage before discharge?
   * - Photonics and fibers
     - Nested capillary fiber
     - Does the selected mode stay in the hollow core as wavelength changes?
   * - Transport
     - Urban aquifer cross section
     - How does the tracer front pass offset layers in a microscale analogue?
   * - Coupled
     - EV module terminal strip
     - How much does the bonded assembly move when current heats the tabs?

The gallery describes what each model resolves. The structural examples
use extruded sections and prescribed loads. The guide examples describe
transmission between ports. Temperature boundary conditions can stand in for
an external cooling system. The transport demonstrations use prescribed
drift, diffusion and local reactions. Read the assumptions before comparing
with a particular device.

**Mesh sensitivity.** The middle level is the supplied model. The gallery
flags differences greater than 5% relative to the finer result as a prompt
for further refinement. This is a display threshold, not an accuracy
guarantee. In particular, use **Plasmonic nanostar** to investigate how
poorly resolved tips affect the scattering cross section. Check the
spatial field as well as the eigenvalue in optical studies. Distinct modes
can exchange order.

The source checkout includes an offline browser at
``showcase/engineering/index.html``. Each model folder includes an editable
``.ofem`` project, its ``.vtu`` grid with coordinates in micrometres and
``refinement.json`` with the three computed values. To reproduce a single
model in a fresh directory, run the following command after building Studio.

.. code-block:: console

   python tools/save_showcase.py --example "Eiffel tower lattice" --output build/reproduced

Omit the example filter to recompute the full collection. Run
``python tools/package_showcase.py`` to bundle the checked-in projects
and their native previews in ``build/engineering-showcase.zip``.

Real-world engineering · what can a design tell us?
-----------------------------------------------------

On the home page choose **Real-world engineering**. Select a model, open
**Physics** to change the load, then **Solve**. **Create study** opens the
study workspace. Each example also has a parameter sweep in **Studies**.
Under **Mesh**, expand **Advanced** and use **Compare three grids** to inspect sensitivity to the
supplied resolutions. **Geometry** on the hand, Webb and cooling models lets you
switch between a detailed reference and the medium solver surface.

.. list-table:: Reference runs at the default settings
   :header-rows: 1

   * - Example and observable
     - Coarse
     - Medium
     - Fine
   * - DDR5, peak rise (K)
     - 8.562
     - 8.571
     - 8.578
   * - Raspberry Pi cooler, peak rise (K)
     - 15.087
     - 15.412
     - 15.543
   * - Stellarator blanket, peak rise (K)
     - 152.917
     - 154.612
     - 155.310
   * - Ada, peak displacement (mm)
     - 0.924
     - 1.100
     - 1.139
   * - Webb, peak displacement (µm)
     - 229.4
     - 241.5
     - 243.1
   * - Antonius, first frequency (Hz)
     - 387.45
     - 322.13
     - 295.17
   * - Rover, current (mA)
     - 192.44
     - 192.26
     - 192.10

**Ada robotic hand** applies 1 kPa to the middle fingertip of the
`Open Bionics hand <https://github.com/Open-Bionics/Ada_3D_model_files>`_.
The medium model transfers 0.262 N to the fixed wrist. Its sealed
neo-Hookean envelope omits the tendon system. Check the clamp reaction
alongside displacement since the loaded patch changes slightly with the mesh.

**Webb mirror thermal drift** uses part 11 of the
`NASA printable model <https://science.nasa.gov/asset/webb/webb-telescope-model-for-3d-printing-detailed-version/>`_.
The fixed rear support stays at 293.15 K. Heating the simplified aluminium
assembly at 24.24 W/m³ raises peak temperature by 2.60 K on the medium mesh.
The printable geometry is enlarged to the approximate
`6.5 m mirror diameter <https://science.nasa.gov/mission/webb/fact-sheet/>`_. Predicting optical
performance of the flight telescope is outside its scope.

**Antonius violin plate** uses an outline estimated from a
`Met photograph <https://www.metmuseum.org/art/collection/search/503008>`_.
It approximates the top as a flat, isotropic 4 mm plate clamped across the
neck and tail ends. Compare normalized mode shapes. The first frequency
drops 8.4% from medium to fine and remains unresolved. The model omits
arching, strings, the sound post and air loading.

**Rover motor board trace** uses one branch of the
`JPL Open Source Rover board <https://github.com/nasa-jpl/open-source-rover/tree/master/electrical/pcb/control_board>`_.
The two terminals span an assumed 35 µm copper layer. Grey background
routes show where this branch sits. Only the highlighted conductor is
solved. Halving the 10 mV drop quarters the Joule power. The left contact
provides the only cooling path.

**DDR5 server heatsink** uses the
`four-module assembly <https://github.com/martona/ddr5-rdimm-heatsink>`_.
Four modules generate a combined 33.57 W. Each module has an assumed
1.6 mm board between two 0.4 mm thermal pads and two 2.5 mm spreaders. The fitted model bonds the
parts and omits the screw holes and slots. Inspect a slice through the
rails and compare it with the original nine parts in **Geometry**.

**Raspberry Pi 5 cooler study** reconstructs the nominal envelope from
the `mechanical drawing <https://datasheets.raspberrypi.com/cooling/raspberry-pi-active-cooler-mechanical-drawing.pdf>`_.
The processor footprint releases 7.68 W into a 2 mm plate. The pin bank
and fan are illustrative. Both cooler examples fix the fin or pin tips
at 293.15 K and omit airflow and interface resistance.

**Stellarator blanket cooling** uses
`Proxima Fusion's scaled stellarator <https://github.com/proximafusion/open_stellarator_models>`_.
Compare the reference coils with the fitted blanket. The coil envelope is estimated
at 16 m by analogy with `Wendelstein 7-X <https://www.ipp.mpg.de/3766317/W7X_en.pdf#page=2>`_. Heat is generated throughout the blanket
and removed through five outer bands. This is a conduction study only.
The model does not simulate plasma confinement or predict reactor loads.

In **Materials**, select a part on the fitted mesh or in the region list.
Edit **Thermal k** or assign a library material. The heatsink has separate
assignments for fins, base plate, spreaders, pads and boards. Each assignment
covers all repeated parts of that type. The Pi cooler separates pins and
plate. The blanket separates the five cooled strips from the surrounding
wall. The fan and coils appear only in the reference geometry.

In **Studies**, vary the internal heating across five samples. With constant
conductivity and fixed sink temperatures, doubling the heating doubles the
temperature rise. Use **Peak above sink** to check this relationship.

In the checkout, **showcase/hardware** contains solved Studio projects and
VTU grids. Regenerate them with
``python tools/save_hardware.py --output build/hardware-runs``.
For source attribution, dimensions and file names, see
``optifem_studio/assets/hardware.txt``. To regenerate the meshes, place the
four source files in a directory and run
``python tools/mesh_hardware.py --source inputs --output build/hardware-meshes``.
Both commands require fresh output directories. For the three cooling models,
use the four STEP files listed in the same attribution file and run
``python tools/mesh_cooling.py --source inputs --output build/cooling``.
The reference surface groups in ``frontend/src/hardware.ts`` use the triangle
counts printed by the generator (Gmsh 4.15.2).

Wind tunnels · where does the air go?
--------------------------------------

Search **flagship wind tunnel** in the model gallery. Start with the
**Four-element high-lift wing**. Switch between speed and pressure, then
zoom into the three slots in the mesh. Run the eight inlet speeds from
0.25 to 0.833 mm/s. Compare drag and signed lift per metre of span. Move one
flap and repeat the study with the same inlet speeds.

Other sections show the roof and wheel wakes of an endurance prototype,
a freight truck, an express train, a motorcycle and a bush plane. Compare
the slot between two yacht sails with the turning passages of a turbine
stator. The bridge and finned radiator show how air bypasses obstructions.

In **Eiffel Tower crosswind**, compare the jet through the arch with the
wake behind the observation deck. The piers and tapered shaft are solid
sections. The lattice is drawn on their faces. Likewise, the aircraft
landing gear and motorcycle wheels affect the flow, while windows, spokes
and panel lines are visual details. Use **Mesh** to inspect the boundaries.

Profile sources and simplifications
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

The gallery stores editable solids and runs offline. Colour represents
the computed field. Grey tones distinguish parts.

* The motorcycle follows the side projection of the
  `OpenFOAM motorBike mesh <https://github.com/OpenFOAM/OpenFOAM-2.2.x/blob/master/tutorials/resources/geometry/motorBike.obj.gz>`_.
  Projecting the triangles onto the x–z plane gives a silhouette for each
  component. The model uses simplified convex outlines on a 30 mm
  grid, circular tyres and an elliptical helmet. The wheelbase is 1.5 m.
* The plane follows the side elevation of the
  `U-6A Beaver <https://commons.wikimedia.org/wiki/File:De_Havilland_Canada_U-6A_Beaver_3-view_line_drawing.png>`_.
  The tower follows the arch and deck proportions in
  `GDJ's silhouette <https://commons.wikimedia.org/wiki/File:Eiffel_Tower_Silhouette.svg>`_.
* The tractor and trailer follow a
  `conventional truck diagram <https://commons.wikimedia.org/wiki/File:Conventional_18-wheeler_truck_diagram.svg>`_.
  The train shortens the
  `Class 407 formation <https://commons.wikimedia.org/wiki/File:Deutsche_Bahn_Class_407_w-pantograph.png>`_
  to two cars. Side photographs of a
  `Formula car <https://commons.wikimedia.org/wiki/File:FIA_F1_Austria_2022_Nr._1_Verstappen_(side).jpg>`_
  and a
  `Porsche 919 <https://commons.wikimedia.org/wiki/File:Porsche_919_20_at_LM.jpg>`_
  give approximate proportions. Camera perspective limits their accuracy.
* The wing uses
  `NACA 2412 coordinates <https://m-selig.ae.illinois.edu/ads/coord/naca2412.dat>`_
  from the UIUC database. The element positions and angles are illustrative.
  The slat and flaps have increased thickness and blunt trailing edges.
  The stator divides the
  `T106 profile <https://how5.cenaero.be/node/20>`_
  into overlapping sections with a thickened trailing edge.
* The sail sections use a 40% draft position and depths of 12% and 10%
  of chord, following the
  `sail trim diagram <https://sailmagazine.com/diy/mainsail-trim-101/>`_.
  The panels have finite thickness to preserve continuous mesh boundaries.
  The bridge adapts the alternating diagonals of a
  `Warren truss <https://commons.wikimedia.org/wiki/File:Warren_truss.svg>`_
  with openings between the lower chord segments.
* The cooler uses half the tube diameter and pitches from
  `a fin-and-tube study <https://researchportal.tuni.fi/files/21090494/Deposition_of_dry_particles_on_a_fin_and_tube_heat_exchanger_by_a_coupled_soft_sphere_DEM_and_CFD.pdf#page=8>`_.
  The resulting diameter is 4.88 mm and the pitches are 11 and 12.7 mm.
  The fins are simplified planar obstructions.

The gallery uses fixed tunnel walls and very low inlet speeds. Increasing
all lengths by a factor and dividing velocity by the same factor preserves
the original Reynolds number. Tracer travel time increases with the square
of that factor. These steady laminar studies illustrate flow patterns.
Road or flight conditions would require a different flow model.

In the source checkout, open ``showcase/wind-tunnels/index.html`` to browse
the saved runs. Open an ``.ofem`` file in Studio to inspect the solved mesh
and fields. Each matching ``.vtu`` file contains the same triangles with
coordinates in micrometres, speed and velocity in mm/s and pressure in Pa.
To reproduce the files in a fresh directory, run
``python tools/save_wind_tunnels.py --output build/tunnels``.

Motorcycle wind tunnel · how much detail does the mesh resolve?
------------------------------------------------------------------

Open **Motorcycle wind tunnel**. Rotate the model to inspect the rider,
fairing and wheels of the `OpenFOAM motorBike benchmark
<https://github.com/OpenFOAM/OpenFOAM-2.2.x/blob/master/tutorials/resources/geometry/motorBike.obj.gz>`_.
Click **Solve** and switch **Reference geometry** to **Flow boundary**.
The streamlines stay in place as you switch. They come from the same
three-dimensional velocity solution. Small gaps visible in the original
design are sealed in the calculation. Use **Surface** and **Pressure** to
inspect the computed wall pressure, or **Slice** to look through the wake.

The model uses the benchmark geometry in a 5 × 2 × 2 m tunnel. The stationary
wheels clear the floor. The peak inlet speed is 0.0001 m/s. Air density is
1.2 kg/m³ and dynamic viscosity is 1.82 × 10⁻⁵ Pa·s. The side walls,
floor, ceiling and rider assembly impose no slip. The four-speed study
compares pressure span and outflow under steady laminar conditions.

================  ============  ===================  ===============
Wall triangles    Tetrahedra    Pressure span (nPa)  Inflow (mm³/s)
================  ============  ===================  ===============
1,200             4,884         76.12                171135
2,400             10,738        76.48                174005
4,400             21,861        82.65                175500
================  ============  ===================  ===============

Both surface fidelity and air mesh density change with refinement.
Inlet and outlet flow balance to within 0.001% on each mesh, while
pressure span increases by 8.1% from medium to fine. Pressure convergence
remains unresolved. The span measures the difference between extreme
pressures in the domain. Full-scale drag would require a separate force
calculation, appropriate road and wheel conditions and validation.

To regenerate the meshes from the bundled OBJ, run
``python tools/mesh_motorbike.py --output build/motorbike`` with a fresh
output directory. The script samples the surface, closes gaps, fills
enclosed cavities, smooths and simplifies the envelope, then meshes the
surrounding air with Gmsh. See ``optifem_studio/assets/motorBike.txt``
for attribution and licensing.

Gold nanorods · which polarization drives the gap?
---------------------------------------------------

Open **Plasmonic nanorod dimer**. Try these five tests.

* **Narrow the gap** from 40 to 20 nm. The interpolated total electric
  amplitude at the center rises from about 9.63 to 10.64 V/m, even as
  scattering falls from 0.270 to 0.202 µm². This is a nodal sample.
  The 30 nm local target needs further refinement for gap accuracy.
* **Rotate polarization** to compare transverse and longitudinal drive.
* **Find the resonance** at five wavelengths from 700 to 900 nm. The
  largest sampled scattering area occurs at 850 nm. Use a denser sweep
  around it before estimating a resonance wavelength.
* **Change metal** to apply the Johnson and Christy silver table to both
  rods. At 800 nm the scattering area is about 0.307 µm².
* **Refine the rods** and compare the last two meshes below.

Two rectangular gold rods, each
60 × 60 × 140 nm, face each other across 40 nm of air. At 800 nm,
the wave travels along x and the electric field points along z. Choose
**|E total|** and cut at y = 0. Opposite charges on the facing ends
concentrate the field in the gap.

.. figure:: _static/plasmonic-nanorod-dimer.png
   :alt: Total field concentrated between two gold rods and a section of the locally refined mesh.

   The 30 nm local target produces 8,752 physical tetrahedra.
   The color scale uses a power of 0.6 to show the weaker outer lobes.

Rotate polarization from 90° to 0° while keeping the propagation
direction fixed. Scattering falls from **0.26963 to 0.00357 µm²**.
This compares two orientations at one wavelength. Locate the resonance
with a wavelength sweep using the Johnson and Christy gold table in
the :doc:`material library <materials>`.

.. list-table::
   :header-rows: 1

   * - Local target on each rod
     - Tetrahedra
     - Scattering (µm²)
     - Absorption (µm²)
   * - 70 nm
     - 3,962
     - 0.15222
     - 0.01699
   * - 45 nm
     - 5,928
     - 0.22026
     - 0.02553
   * - 30 nm
     - 8,752
     - 0.26963
     - 0.03264
   * - 20 nm
     - 16,264
     - 0.26274
     - 0.03217

Keep the 6 × 6 × 6 base grid and two absorbing layers fixed. The last
change is 2.6% relative to the finer result and reverses direction.
The 30 nm energy mismatch is only 0.89%, despite much larger changes on
coarser meshes. Use direct LU for this example. Check the gap field,
background clearance and absorbing layers independently before using
a local enhancement factor.

Chip cooling · is the spreader worth adding?
---------------------------------------------

Open **Microchip cooling**. Four 2 × 1 × 0.5 µm sources generate 200 µW
in the upper left core and 80 µW in each neighbor. The base is held at
293.15 K. A 250 nm spreader with thermal conductivity 130 W/(m K)
distributes the load over a larger area of the base.

.. figure:: _static/microchip-cooling.png
   :alt: Four powered cores above a spreader with a hot upper left core and matching mesh.

   Temperature rise at z = 0.5 µm. The full-volume maximum can differ
   from the maximum on this plane.

Change the spreader conductivity to the host value of 1.4 W/(m K)
to retain identical geometry. The peak rise increases from **8.19 to
18.01 K**. Refining the spreader model from 9,216 to 37,050 and 64,800
tetrahedra gives 8.193, 8.291 and 8.304 K. The last change is 0.15%.
This idealized chip assumes perfect thermal contact at every interface.

Photonic crystal · can a defect transmit through two mirrors?
-------------------------------------------------------------

Open **Photonic crystal cavity**. The 1D crystal consists of two
periodic mirrors around a half-wave air defect. Each mirror has two
index-1.5 films of thickness 1/6 µm separated by 0.25 µm of air.
At a vacuum wavelength of 1 µm each film and mirror gap is a quarter
optical wavelength. The symmetric lossless stack has unit transmission
at the defect resonance by cancellation of the reflected waves.

.. figure:: _static/photonic-crystal-cavity.png
   :alt: Driven cavity field with a central maximum between dielectric stacks and the longitudinal grid.

   A TEM wave excites the central defect. The calculation measures
   driven transmission in a finite guide.

At 24, 36 and 48 z intervals with 4 × 4 transverse intervals the
transmissions are 99.94%, 99.74% and **99.62%**. All three are within
one percentage point of the ideal reference. The absolute error grows
slightly, so refine the transverse grid and test the ports before
extracting a linewidth. Detune to 1.1 µm to reduce the preset
transmission to 38.5%.

Graded-index fiber · how strongly is the mode confined?
-------------------------------------------------------

Open **Graded-index fiber**. Six concentric shells sample a parabolic
index profile at their radial midpoints. The radius is 6 µm, the
cladding index is 1.444 and the center extrapolates to 1.465.
At 1550 nm the fundamental mode concentrates near the high-index center.

.. figure:: _static/graded-index-fiber.png
   :alt: Normalized fundamental mode centered on six concentric index shells with fitted grid.

   The central 16 × 14 µm window shows the raw triangular samples
   of normalized intensity.

The preset gives **1.45797022** for the real effective index and
38.15 µm² for the effective area. The two polarizations differ in
index by less than 0.000001 on this mesh. At resolutions 24, 36 and 48
the first index is 1.45796973, 1.45797022 and 1.45797024. The final change
is below 0.00000003. The six-shell approximation remains fixed. Vary
the shell count and outer boundary separately to assess the continuous fiber.

Transient microheater · how fast does the film warm up?
--------------------------------------------------------

Open **Transient microheater**. Apply 1.5 V across a 4 µm film with
a 0.5 × 0.2 µm cross section and electrical conductivity 1,600 S/m.
Play the 100 ns history. Fixed electrical properties couple DC heating
into transient conduction in one direction. Heat spreading slows the
rise even though the input power stays constant.

.. figure:: _static/transient-microheater.png
   :alt: Transverse temperature rise after 100 nanoseconds and grid across the resistive film.

   The central cut shows the film above a fixed-temperature base.
   The temperature starts at 293.15 K.

The film alone dissipates σAV²/L = **90 µW**. Adding the weakly conducting
host predicts 90.00033 µW, matching the finite-element power. With
12,672 tetrahedra, 24, 48 and 96 backward Euler steps yield final peak
rises of 2.1638, 2.1717 and 2.1756 K. At 24 steps, increasing the mesh
to 38,304 and 59,136 tetrahedra gives 2.2193 and 2.2568 K. Spatial
resolution dominates the observed change. Refine both scales for a
temperature prediction.

Interdigitated capacitor · how much do the fingers store?
----------------------------------------------------------

Open **Comb capacitor**. The six fingers alternate between 1 V and
ground. Examine the electric field in the 125 nm gaps and follow the
fringing field beyond the tips. Recover capacitance from the integrated
energy U using C = 2U/V².

.. figure:: _static/comb-capacitor.png
   :alt: Electric field in five narrow gaps between electrodes with a section of the tetrahedral mesh.

   The field is strongest across neighboring fingers. Sharp corners
   make a pointwise peak particularly sensitive to the mesh.

The preset stores **3.6753 × 10⁻¹⁶ J**. Halving the voltage quarters
the energy, as required by linear electrostatics. For 10,800, 50,400
and 67,500 tetrahedra the capacitances are 0.7351, 0.6478 and 0.6374 fF.
The last change is 1.6%, but the preset is 15% above the finest value.
Use the refined sequence for design comparisons.

Thermally tuned waveguide · how much phase shift is available?
--------------------------------------------------------------

Open **Ring-heated guide**. An annular source of 6 × 10¹³ W/m³
heats a 720 nm core with a positive thermo-optic coefficient of
0.00015/K. Solve once, set the ring source to zero and solve again.
Subtract cold from hot on the same grid.

.. figure:: _static/ring-heated-guide.png
   :alt: Temperature gradient across the heater, spacer and optical core with a fitted triangular mesh.

   The heater surrounds the core. The bottom boundary removes heat,
   breaking the thermal symmetry.

At 1550 nm the preset effective index moves from 1.80775991 to
1.81005107. This gives an estimated **338 µm** for a π phase shift
using λ/(2Δn) for a uniform heated length. At resolutions 18, 24 and
36 the shifts are 0.0022876, 0.0022912 and 0.0022948. The last change
is 0.16%. Track the same mode in each pair. The estimate neglects
longitudinal temperature gradients and transitions at the ends.

Nanoparticle scattering · how close is the Mie reference?
---------------------------------------------------------

Open **Mie sphere**. A 200 nm radius sphere of index 1.2 + 0.01i
is illuminated along x at 1 µm in vacuum. The scattered field forms
two bright lobes in the central plane.

.. figure:: _static/mie-sphere.png
   :alt: Near field scattered by a dielectric sphere and the corresponding mesh with a fitted boundary.

   The scattered field excludes the incident plane wave. The absorbing
   shell lies outside the illustrated physical domain.

The independent 13-order Mie calculation in
``tests/test_scattering.py`` gives scattering, absorption and extinction
areas of **0.00882163, 0.00456512 and 0.01338674 µm²**. The preset gives
0.00885720, 0.00460107 and 0.01370110 µm². Scattering at 5, 6 and 8
intervals per axis is 0.00843908, 0.00883806 and 0.00885720 µm².
The corresponding absolute relative errors are 4.34%, 0.19% and 0.40%.
The two-cell absorbing shell changes physical thickness with refinement.
Test it separately before attributing the difference to the sphere mesh.

Reproduce the studies
---------------------

From the checkout, install the testing and preview extras and run
``npm ci --prefix frontend``. Use ``make flagships`` for the numerical
checks and refinement tables. Use ``make previews`` for the live gallery captures.

The script uses the editor presets. For the refined film, chip and comb
models the two additional base grids are 24 × 18 × 12 and 28 × 21 × 14.
Fitted interfaces add planes. The values above are rounded regression
references from one local run. Controls such as voltage scaling test
physical consistency independently of mesh stability.
