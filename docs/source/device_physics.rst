Guided ports, 3D flow and contact
=================================

Open the **3D** gallery to edit a model. Choose **Studies** for the three
17-point sweeps below. Orange identifies the drive and cyan identifies
outlets or the fixed support. The pink plane marks the mechanical stop.

Where does one watt go?
-----------------------

Open **Three-port junction** and solve. In **Physics** choose the guided
port model and enable **Choose port faces**. The first face launches a
single mode or a coherent pair normalized to one watt. Choose additional
output faces to form a junction. Selecting a face already in use swaps
the assignments. In **Results → Scattering matrix**, columns identify
incoming modes and rows identify outgoing modes. The suffix numbers the
modes on that face in order of decreasing propagation constant.

**Power at the side outlet** scans 0.94–1.08 µm. At 1 µm, the default
8 × 4 × 9 grid returns 0.0502 W to −Z, 0.6227 W to +Z and 0.3270 W to +X.
Transmission sums all outlets. Refine the mesh to check the split itself.

Studio accepts two to six full bounding faces. In Python the engine also
accepts groups of boundary triangle indices on independently oriented planes.
The following example uses metres.

.. code-block:: python

   import OptiFEM as fem

   mesh = fem.box_mesh(size=(0.75e-6, 0.4e-6, 0.85e-6), shape=(8, 4, 9))
   groups = [mesh.face_indices(name=f) for f in ("z_min", "z_max", "x_max")]
   device = fem.MaxwellVolume(mesh=mesh, port_faces=groups)
   network = device.ports(wavelength=1e-6)
   print(device.port_counts)
   print(abs(network.scattering[:, 0]) ** 2)

The full-vector solve uses first-order edge elements and the exp(−iωt)
convention. It includes evanescent modes in the termination. Each aperture
needs a simply connected cross section with a conducting rim, positive
lossless isotropic lead materials and a longitudinally uniform continuation.
Keep each aperture within 1–1,200 interior edges. Avoid cutoff. The remaining
walls are perfect conductors. The built-in mode-tracking sweep uses the
standard Z pair. A study with custom ports sorts modes independently at
each wavelength. Check modal identity near crossings.

How does the fluid turn?
------------------------

Open **Turning microchannel** and choose **Physics**. Select the inlet and
traction-free outlet. The normal speed follows a biquadratic profile that
vanishes on the rim. **Flow through a right-angle turn** varies centreline
speed from 0.01 to 0.09 m/s. Compare pressure span and flow imbalance.
Pressure span uses the maximum and minimum across the whole mesh.

**Lid-driven cavity** replaces through-flow with a closed volume. The lid
moves along the next positive axis in cyclic XYZ order. The other walls
have zero velocity. Use **Materials** for density and dynamic viscosity.
Added bodies provide porous resistance through a linear momentum sink.
Zero drag leaves the entire volume open.

The solver uses stabilized linear tetrahedra, an incompressible velocity
and pressure system and Picard iterations. Choose laminar or mixing length
for steady or transient flow. WALE and Smagorinsky require time stepping.
For rectangular volumes, **k–ω SST** advances turbulent energy and
specific dissipation using fixed time steps and lagged viscosity.
Enter intensity as a fraction. The initialization uses the drive speed
and a mixing length of 7% of the smallest span. Resolve the walls and
check sensitivity to time step, intensity and near-wall spacing. Inspect
the effective viscosity and flow balance. This implementation has been
tested on boxes and cavities. Industrial validation remains open.

Transient runs start from rest. Select **Speed** and click **Play time**
to see the flow develop. For adaptive runs, Studio linearly interpolates
nodal speed between accepted steps at the requested output times.
Pressure, velocity vectors and streamlines show the final solution.
Check the time step independently of the mesh. The cavity tests closure
behavior at low Reynolds number. It does not establish accuracy for
developed turbulence. Inspect divergence and balance as well as the final
relative update.

How far do the jaws move?
-------------------------

Open **MEMS microgripper**, choose **Solve** and look along Z. Play
**Deformation**. The orange end of each arm moves toward the other jaw.
Switch to **True scale** to see how little the silicon actually deflects.

In **Physics**, the drive applies −20 mN along X, distributed uniformly
through the shuttle. The two anchor ends are fixed. On the gallery mesh
the shuttle travels 0.151 µm and the gap closes by 1.33 µm, giving a
travel gain of about 8.85. Studio averages displacement over the volume
of each jaw and projects the relative displacement along the line joining
their original centers. The gain divides this closure by the magnitude
of the mean shuttle travel along the drive axis.

Open **Gripper hinge thickness** in **Studies**. Both hinges use the
same width parameter. Compare closure and peak von Mises stress over
the seven widths. Inspect the hinge roots on a finer mesh before drawing
conclusions about peak stress. The model describes free travel up to
contact. It does not calculate the gripping force on a workpiece.

Which lattice narrows under compression?
-----------------------------------------

.. list-table::
   :widths: 50 50
   :header-rows: 1

   * - Re-entrant auxetic lattice
     - Conventional honeycomb
   * - .. image:: ../../examples/reentrant-lattice/time.webp
          :alt: Re-entrant cells contract across the compression direction
     - .. image:: ../../examples/honeycomb-reference/time.webp
          :alt: Conventional honeycomb widens across the compression direction

Apply the same −0.1 MPa traction at the right edge of each lattice.
Look along Z and follow the upper and lower rows. The inward knees
bring those rows closer together. Outward knees move them apart.
Compare the direction of motion. The loaded areas and display
magnifications differ between the two structures.

In **Chiral rotor lattice**, the arms connect away from the hub centers.
Follow the corners of neighboring hubs to see opposite rotations.
In **Compliant motion inverter**, compression of the upper pad drives
the lower pad outward. The flexure at the root acts as the pivot.

What moves the carriage?
------------------------

* **Folded flexure stage** uses mirrored springs to guide the carriage.
  In **Folded spring width**, vary all four beams together.
* **MEMS accelerometer** applies a static inertial force density opposite
  the base acceleration. At 1,000 standard gravities the proof mass moves
  about 15 nm along negative X. This is a static sensitivity estimate.
* **Aircraft wing box** applies 80 kPa of upward traction to the top
  skin. Compare tip motion above the front and rear spars, then change
  the rear spar thickness in **Wing box rear spar**.
* **Bimetal thermal actuator** bonds a brass facing to a steel backing.
  Both layers share an effective elastic modulus. Their thermal expansion
  coefficients differ. Set **Region expansion** to 12 µm/(m·K) to match
  the backing and observe how much bending remains.

**Freestanding parts** uses small-strain elasticity on the drawn bodies.
A connected face joins adjacent bodies and empty gaps carry no load.
Each component must have a load path to the fixed plane. Face traction
acts only on material at the outermost plane. Magnified animations
interpolate a static solution. They do not model vibration or contact.

How does compression produce twist?
------------------------------------

Open **Compression twist coupling** and run the model. The two end
plates are connected by diagonal ribs on opposite sides of the midplane.
The upper and lower ribs slope in opposite directions. A 0.12 MPa
compressive load on the 6 × 4 mm end produces 2.88 N of thrust. Look
along X and play **Deformation** to see the loaded plate rotate.

The view starts at **3×**. Click the scale button to see **True scale**.
The animation interpolates between the unloaded and solved shapes.
It illustrates static motion. It does not predict vibration or the
time needed to reach equilibrium. The peak displacement is 0.613 mm
on the gallery grid and 0.616 mm on a 10 × 8 × 5 grid.

How do two diamond cells share travel?
--------------------------------------

In **Double diamond flexure**, look down Z and compare the distance
between the upper and lower knees of each cell. The end plates move
closer together while both cells widen. Switch from **2.5×** to
**True scale** and inspect **Von Mises stress** near the corners.
Peak displacement changes from 0.555 mm on the 12 × 8 × 2 grid to
0.569 mm on a 14 × 8 × 3 grid.

Both examples show the stiff parts inside a softer bonded matrix.
The spaces between ribs contain material. The matrix contributes to
the stiffness even when hidden in the deformation view.

When does the stop engage?
--------------------------

Open **MEMS pressure switch**. A 10 kPa pressure on the 100 × 50 µm
upper face pushes a stiff paddle toward a rigid plane. The first 25 µm
of the strip forms the hinge. At 0.6 µm clearance, the clamp carries
40.8 µN and the stop carries 9.2 µN. Their sum matches the applied 50 µN.
Run **When does the stop engage?** from 0.25 to 1.5 µm. Contact persists
at 1 µm and disappears by 1.125 µm. Select a smaller clearance and
rotate the paddle to inspect **Contact pressure** on its underside.
The last sample has zero pressure everywhere. This model predicts mechanical
contact only. It does not calculate electrical resistance.

How stiff should the trim tab be?
---------------------------------

Open **Reinforced trim tab**. A uniform pressure of 20 kPa applies 1.44 N
to a 9 × 8 mm tab. Compare the corners of the free edge in **Deformation**.
The corner along the spar moves less. Switch to **Von Mises stress** to
see where the two ribs transfer load.

Run **Trim tab travel and stress**. Increasing the reinforcement modulus
from six to eight times the matrix modulus cuts peak travel from 37.3 to
32.2 µm. The latter is the first sample below the 35 µm travel limit,
but peak stress rises from 1.47 to 1.65 MPa. Refine the mesh before
choosing a design, especially near sharp rib ends.

Both examples use the reference face area and direction. The compressible neo-Hookean solid fills the domain.
Added bodies act as bonded inclusions with a shared stiffness ratio.
Use load increments for the damped Newton solve. Linear tetrahedra can
lock near incompressibility. Contact is frictionless against one fixed
plane with a penalty in MPa/µm. The contact pressure is meaningful on
exterior nodes. Check penetration while increasing the penalty. Both
nonlinear 3D models use the configured RAM share. The direct solver
estimate grows faster above 40,000 tetrahedra to account for sparse
factorization. For larger nonlinear solids, consider Schwarz GMRES.

Mesh sensitivity
----------------

The following readings use the same physical inputs on three grids per
example. The grids list interval counts in X, Y and Z. The last grid is
not an independent reference.

.. list-table::
   :header-rows: 1

   * - Observable
     - Coarser
     - Gallery
     - Finer
   * - Side outlet (W)
     - 6×3×7 · 0.3299
     - 8×4×9 · 0.3270
     - 10×5×11 · 0.3255
   * - Turning channel pressure span (Pa)
     - 8×4×4 · 25.66
     - 10×6×6 · 31.45
     - 12×8×8 · 34.36
   * - Cavity pressure span (Pa)
     - 7×4×4 · 325.8
     - 9×6×6 · 379.7
     - 11×8×8 · 421.6
   * - Switch stop reaction (µN)
     - 12×6×3 · 7.28
     - 16×8×4 · 9.19
     - 20×10×5 · 10.10
   * - Trim tab peak displacement (µm)
     - 12×8×3 · 22.55
     - 18×8×4 · 26.04
     - 24×12×6 · 29.86

Pressure spans, contact force and tab displacement still change appreciably.
For the turning channel the global flow mismatch stayed below 10⁻⁹ percent
on all three meshes even as the pressure span changed.

Organize and compare a model
----------------------------

Expand the model name in either inspector to open the tree. Right-click a
part, select **Assign selection** and name the group. Drop more parts on its
heading. Select the members together in 2D or isolate them in 3D. A part can
belong to one such group. Membership travels with it when dimensions change.
Moving between groups preserves the order of Boolean operations. Deleting and
recreating a part requires assigning it again.

Expand **Parameters** to see which expressions and parts use each variable.
Use the magnifying glass to search commands. Save studies with **Keep in
project** and open them from **Studies**. Each study retains its input
snapshot. A changed model does not silently rewrite a saved study. Project
archives preserve undo and redo for model inputs. Study runs, view navigation
and edits in a separate designer have their own state.

Solve, keep the reference run and change a dimension. The tree marks earlier
inputs. Solve the new version and open **Compare models and fields** next
to the model name. Compare geometry, mesh or fields. Camera motion in 3D
and magnification in 2D are linked. The shared scale uses both fields unless
you set a fixed range. Differences require matching units, nodes and cells.
**Difference** computes B minus A. **Relative** divides the absolute difference
by the maximum absolute reference value and reports a percentage. A zero
reference has no relative map.

In the same window, choose **Plot library → Save current plot**. In the study
designer open the settings for a model panel and choose the saved plot.
The library is local to this browser and dimension. A study stores a copy
of its applied definition. Use **Streamlines** on a vector field. A streamline
traces one velocity field at one instant. **Deformation** uses the actual
displacement in a saved solid solution. A field unavailable in the selected
sample requires another field choice or a new solve.

From a STEP solid to a solve
-----------------------------

Open **Assembly**, choose a STEP file, assign the solids and generate
tetrahedra. Check the geometry fit and face areas before solving.

* **Guided ports** lists up to 64 connected planar patches of three or more
  exterior triangles, ordered by area. Face centers are in µm and areas in
  µm². Rotate the preview to check the numbered launch and receiving faces.
  Use two to six simply connected apertures with straight lossless leads.
  Set a uniform index for the entire mesh, wavelength and input mode. The
  solver checks center and area again after meshing. The exported JSON
  contains the complex scattering matrix as real and imaginary pairs.
  The preview shows the projected electric field magnitude. The direct
  STEP network supports up to 6,000 tetrahedra.
* **Fluid volume** extracts one existing fluid solid from the fitted mesh.
  Model the internal passage as a solid in CAD first. Select distinct
  axis-aligned bounding planes for the inlet and outlet. The remaining
  boundary is stationary. Confirm integrated flow balance. The displayed
  speed is restricted to that solid. The STEP mesh limit is 12,000 cells.

In the editable 3D guided model choose **Port aperture** for the intersection
of a named solid and an exterior box face. One aperture is supported per
bounding face. The STEP workflow above supports oblique faces.

Thermal flow and structural stability
-------------------------------------

**Buoyant cavity** uses a 3 mm cube, fixed temperatures of 301 K and
300 K on the X walls, insulated remaining walls and gravity along negative
Z. The steady laminar Boussinesq model iterates heat advection and flow
until the larger of the normalized thermal and velocity updates reaches
the requested tolerance. Use small relative density changes. The example
reaches a residual of about 7.9 × 10⁻⁶ after 13 iterations on its 6³ grid.
Check spatial convergence separately.

For driven transient flow, enable **Adaptive time steps**. Each trial
compares one backward Euler step with two half steps. The local defect
is the root mean square nodal velocity difference divided by the drive
speed. Accepted steps keep the two-half-step state. Check final observables
with a tighter tolerance to assess accumulated error.

**Actuator pushrod** uses small-strain equilibrium and initial-stress
geometric stiffness. A stiff spine connects two end fittings in a polymer
rod. The model assumes a uniform density of 1,400 kg/m³. Run **Pushrod
thrust and resonance** to keep the first mode above a 7.4 kHz drive band.
At −6 MPa the 2.4 × 1.6 mm end carries 23.04 N. The first frequency is
7.437 kHz and the linear buckling factor is 7.90. At −7 MPa the frequency
falls below the limit. At the default load, increasing the X grid setting
from 12 to 16 shifts the predicted resonance from 7.848 to 7.437 kHz.
That shift exceeds the 37 Hz margin above the drive band. Use this sweep
to compare loads. A design decision requires further refinement.
The modal amplitude is normalized. Deformation shows the
static motion. The analysis excludes follower loads, contact and
postbuckling and supports up to 2,000 displacement unknowns.

Design under a material budget
-------------------------------

Open **Lightweight bracket** or **Heat sink design** and choose
**Solve**. The bracket returns displacement for a full solid. The heat
sink returns temperature for a full conductor. The model keeps its
mechanical load or heat flux when you open the attached study.

In the model tree, expand **Studies** and select **Bracket topology
optimization** or **Heat sink topology optimization**. Adjust **Material
budget**, **Filter radius** and **Design steps**. Choose **Open study →
Start run**. Select the first and last rows to compare material fraction
and compliance. The design domain is an empty box
with up to 4,000 tetrahedra. The structural case minimizes work under
a prescribed face traction. The thermal case minimizes thermal compliance
under a prescribed heat flux and a fixed-temperature sink.

The density filter preserves the volume-weighted budget. Cubic interpolation
retains 1% of the solid coefficient in the weak phase. The filter smooths
features without guaranteeing a printable minimum dimension. The examples
compare the optimized field to uniform 40% density on the same grid.
Ten updates reduced simulated mechanical compliance by 80.7% and thermal
compliance by 85.4%. Recheck any thresholded layout on a finer mesh before
using it. The saved field is a continuous material distribution.

In **Wavelength demultiplexer** or **Broadband mode splitter**, **Solve**
evaluates the drawn insert at 920 nm. For the design history, open the
attached **Port optimization** study and choose **Start run**.
The model uses a planar scalar electromagnetic
formulation. **Optimize on two meshes** gives equal weight to the original
fabrication scenarios and the nominal refined solve. Children inherit
their parent's design density. Four centered directional checks compare
the projected adjoint to finite differences at the starting design.

At 24 steps the splitter's worst original-grid power miss was 10.35
percentage points and the nominal refined miss was 10.14. For the
demultiplexer they were 11.35 and 13.22. Both designs missed the requested
five-point target. Both meshes participated in optimization. Independent
validation needs a third mesh. A passed gradient check establishes local
derivative agreement only.

Single-parameter design studies
-------------------------------

Open **Studies** and choose one of these designs. Inspect the bounds,
then select **Start run**. Each search evaluates a finite set of candidates.
Changing the bounds or sample count can change the best candidate.

* **Mixing versus pressure drop** varies the lower baffle width from
  12 to 76 µm. Minimize the flux-weighted standard deviation of outlet dye
  fraction while keeping the pressure drop at or below 1.7 Pa. Check the
  outlet mean against the equal inlet split.
* **Tune a thermal cloak** varies the shell conductivity from 16 to
  26 W/(m K). The objective is the area-weighted RMS temperature difference
  between the background region and an undisturbed linear profile.
* **Design an absorbing film** varies the film thickness from 0.08 to
  0.72 µm. The objective is the fraction of incident power unaccounted
  for by reflection and transmission in the two TEM ports. Check other
  radiation or mode channels before interpreting that deficit as absorption.

With the gallery defaults, select **Inspect best feasible sample** to
return to the winning inputs. The mixer chose 52 µm (sample 11 of 17),
with a dye deviation of 0.00155. Wider baffles improved mixing but exceeded
the pressure limit. The cloak reached 0.0214 K RMS at 21 W/(m K) (sample
11 of 21). The film reached 62.9% unreturned power at 0.72 µm (sample 17
of 17). This last result is at the search boundary. Expand the thickness
range to investigate whether the response continues to rise.
