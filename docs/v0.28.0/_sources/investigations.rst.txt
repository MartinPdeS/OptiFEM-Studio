Three investigations
====================

Start with a question, change one setting and compare the results. The
thumbnails show computed fields or trajectories from the supplied examples;
their color scales are individual to each image.

Can light couple between two waveguides?
----------------------------------------

.. figure:: _static/investigation-coupler.webp
   :alt: Optical mode intensity in two neighboring waveguide cores

   A computed mode of the starting cross section. Brightness represents
   relative mode intensity, not optical power transferred along the device.

Open **Directional coupler** from **Examples** and solve it. The model
starts with two 500 nm wide rails separated by 200 nm. Inspect the two modes
and their effective refractive indices. Select **Keep as reference**.

In **Geometry**, set **Rail 1** center x to −0.55 µm, leaving Rail 2 in
place. The gap is now 400 nm. Solve again and compare the mode shapes and
effective indices. Refine the mesh before relying on a small difference.
This cross-sectional eigenmode model does not itself simulate the transfer of
power along a finite-length coupler.

Where is the electric field strongest?
--------------------------------------

.. figure:: _static/investigation-capacitor.webp
   :alt: Electric-field slice between two spherical electrodes

   A computed central slice of the electric-field magnitude. The dark disks
   mark the electrodes; the colors use this image's own scale.

Open **Twin bead capacitor** and solve it. Select **Electric field → Slice**
at z = 0 and probe the center at (0, 0, 0). The 1 µm diameter spheres start
360 nm apart and are held at 1 V and 0 V. Keep the result as a reference.

Move the centers from x = ±0.68 µm to x = ±0.60 µm, making the gap 200 nm.
Solve again and compare the center field. Refine both spheres and repeat the
comparison: the surface peak is sensitive to mesh resolution and averaging.
The outer domain uses zero normal electric flux, so changing the domain can
also change the result.

How much pressure buys a narrower stream?
-----------------------------------------

.. figure:: _static/sheath-focusing.png
   :alt: Computed particle paths narrowing through a flow channel, with a dashed detector line

   Simulated particle trajectories through the channel and a downstream
   detector at x = 225 µm.

Open **Device experiments → 3D sheath focusing**. Keep the sample flow at
2 nL/s and record the sample width and pressure drop. Choose **Double both
sheath flows**, changing both side flows from 1.5 to 3 nL/s. Compare the
width, pressure drop and number of detected particles. Play the paths and
export **Crossings CSV** to inspect individual crossings.

On the documented finest grid, the span of the 27 seeded trajectories falls
from 20.42 to 13.22 µm while the pressure drop rises from 1.18 to 1.80 Pa.
These are model results, not experimental measurements. Check the refinement
curve and arrival count before interpreting a narrow span. See the
:doc:`laboratory guide <laboratory>` guide for detector and optical
assumptions.
