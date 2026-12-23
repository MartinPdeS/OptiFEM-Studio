Three experiments in 3D
=======================

Search the home screen for each example by name. Each pair of images
shows the mesh and a solution computed with the shipped inputs.
The numbers below are checks for those meshes. Refine the geometry
and check the boundary assumptions before using them in a design.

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
   The 11,520 tetrahedra give a peak near 313.75 K.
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
   per-material averaging, the maximum is about 3.12 MV/m. Raw cell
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
   316.66 K, about 23.5 K above the sink.
#. In **Materials**, assign the background material to **Insulation**.
   Its conductivity rises to 1.4 W/(m K). Keep the core heating fixed.
#. Solve again and compare the temperature rise above the sink. Using
   the background material keeps the shell geometry in the mesh, so the
   comparison isolates the change in thermal conductivity.

.. figure:: _static/heater.png
   :alt: Cutaway temperature field showing a hot core and cooler surroundings

   The steep temperature drop across the shell shows its thermal resistance.
