Eight engineering studies
=========================

For studies with adjustable targets, see :doc:`flagship_workflows`.

Search **flagship** on the home screen. Open a model and choose
**Experiments**. Select a setting under the plot, predict the response,
then click **Run experiment**. The filled points are rounded reference
calculations. Rings mark your own solves while the dialog stays open.
Choose another setting to compare, or **Open in Results** to load the
latest solved inputs into the editor. Close the dialog to keep your draft.
Experiments always start from the original example.

For a separate mesh comparison, solve the example and open
**Checks → Original example**. The numbers there describe the supplied preset.
They stay fixed when you edit the model, so you can compare a design change
with the original run.

Each figure pairs a solved field with the corresponding mesh at the same
scale. The 3D views cut through tetrahedra. Outlines mark geometry, and
the mesh counts exclude absorbing layers. A smaller change between meshes
measures sensitivity to that particular refinement. It cannot establish
the accuracy of a material law, boundary treatment or geometry approximation.

Gold nanorods · which polarization drives the gap?
---------------------------------------------------

Open **Plasmonic nanorod dimer → Experiments**. Try these five tests.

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
checks and refinement tables. Run ``cd frontend`` followed by
``python previews.py --flagships`` to regenerate the paired figures
and gallery thumbnails. Return to the repository root and run
``make frontend`` to bundle them.

The script uses the editor presets. For the refined film, chip and comb
models the two additional base grids are 24 × 18 × 12 and 28 × 21 × 14.
Fitted interfaces add planes. The values above are rounded regression
references from one local run. Controls such as voltage scaling test
physical consistency independently of mesh stability.
