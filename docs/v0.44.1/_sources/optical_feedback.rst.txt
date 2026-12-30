Optical heating and feedback
============================

Open the home gallery, search for one of the three names below and press
**Solve**. Select a field in **Results**. The left panels show the
solution and the right panels show the physical tetrahedral mesh on the
same plane. Each model starts at 293.15 K and 2 GW/m² with a 1 µm wave.
The material coefficients are illustrative.

Laser-heated bead
-----------------

.. image:: _static/laser-heated-bead.png
   :alt: Temperature rise across the bead and the fitted spherical mesh

Start with **Optical heating**. Record the peak temperature, halve the
irradiance and solve again. The rise above 293.15 K should halve because
the optical index and thermal conductivity stay fixed. All six walls
are held at the bath temperature. The absorbing optical shell is
excluded from heat conduction.

Thermo-optic pair
-----------------

.. image:: _static/thermo-optic-pair.png
   :alt: Index shift in two unequal beads and their surrounding mesh

Choose **Index shift** in Results. The larger bead reaches the greater
shift on this mesh. In **Physics** reverse the sign of **dn/dT** and
compare scattering as well as temperature. The background keeps its
original index. The displayed coefficient of 160 means 0.00016 per K.

Expanding photonic pillar
-------------------------

.. image:: _static/expanding-photonic-pillar.png
   :alt: Displacement magnitude through a heated rectangular pillar and the mesh

**Expansion feedback** treats the entire physical box as one isotropic
solid fixed at the lower z wall. Temperature changes the inclusion
index directly and also generates strain. **Index / strain** multiplies
the local volumetric strain. Set it to zero to isolate the direct
thermal response. The displacement map still shows expansion. Optical
interfaces stay at their original coordinates.

Check the result
----------------

**Feedback iterations** counts Maxwell solves. **Final index change**
reports the last update, with a target of 10⁻⁷. **Largest |Δn|** compares
the converged index with the cold index. Check heat balance, refine the
mesh and vary the absorbing shell independently before drawing design
conclusions. The optical field remains normalized to 1 V/m. Irradiance
scales the absorbed power used in the heat solve.
