Optics, electromagnetics and DC
===============================

Choose a topic in the home gallery and switch from **Solution** to **Mesh**
to see where the elements concentrate. Search for any model below by name.
Solve once at the saved settings and keep the result before changing a
dimension. The comparisons below use the bundled meshes and idealized
materials. Local maxima near sharp corners can vary with mesh spacing.

Engineering showcases
---------------------

Choose **Inspect mesh** below a showcase to build the actual mesh without
solving. **Feature close-up** centers the view on the capillary wall, gap,
tab, screen edge or heater. Click anywhere to recenter. For a volume,
choose the cut normal and move **Depth** through the device. Colors report
the parent element quality, from red near zero to cyan near one.
The statistics cover all physical elements, including those outside the
cut. Clear **Quality** to distinguish the device from the background.

**Run convergence** compares one quantity across successive meshes.
The inspector keeps the displayed mesh at the gallery settings. The
table reports the element count of each separate solve. The relative
change uses the newer value as the denominator. The 1% target requires
two consecutive changes within tolerance. Check local fields separately.

* **Hollow-core antiresonant fiber** uses six silica capillaries with
  400 nm walls. Follow the air-core mode by overlap during refinement.
  The finite outer boundary limits interpretation of leakage.
* **Plasmonic bowtie nanoantenna** varies the local target from 32 to
  28 to 24 nm at a fixed 800 nm wavelength. Compare scattering across
  the three meshes. The 40 nm gap and sharp tips need further resolution
  for quantitative enhancement estimates. The thumbnail clips the
  field magnitude at 8 to reveal the gap.
* **EV battery module busbar** uses eight tabs in a scaled interconnect
  and three graded layers against the upper face. Check resistance at
  1 mV. Inspect the distribution near the two lugs separately.
* **High-voltage cable termination** starts its capacitance check with
  a coarser 14 × 14 × 24 grid and 190 µm local targets. The solver
  refines the dielectric and sleeve before increasing global density.
* **Thermo-optic silicon switch** uses a 34 mV film heater and quadratic
  modes on a graded cross section. The study starts at resolution 32.
  Compare mode splitting with zero bias. A cross section alone cannot
  determine the transmission of a finite switch.

Optical confinement and coatings
--------------------------------

* **Dual-slot refractometer** puts two 100 nm liquid channels between
  three silicon rails. Change both liquid indices from 1.33 to 1.34.
  Compare the effective indices at 1550 nm, matching the field pattern
  across runs in case the mode order changes.
* **Eight-core fiber ring** couples eight circular cores around an empty
  center. Reduce the index of Core 1 and inspect the six modes. Compare
  their effective areas and look for localization away from that core.
* **Bonded laser interface** models the passive cross section of a
  III–V ridge above silicon. Double the 90 nm bond gap and compare the
  field in the upper and lower guides. This calculation omits gain and
  longitudinal tapering.
* **Multimode nitride bus** opens on mode 5 at 850 nm. Its effective area
  is about 1.03 µm², compared with 0.75 µm² for mode 1. Narrow the bus
  and check which field patterns remain confined.
* **Telecom window coating** matches an index-4 window to air on both
  sides. At 1550 nm each index-2 film has an optical thickness of
  387.5 nm, one quarter wavelength. Run *Telecom coating bandwidth*
  and compare the reflectance minimum with the bare window. The ideal
  plane-wave model predicts zero reflection at the design wavelength.
  Refine all three axes to check the small residual.

Microwave and electrostatic designs
-----------------------------------

The three wave examples launch the fundamental TEM mode along +z. They
measure power at the ports of the simulated guide. The electrostatic
examples hold the electrodes at fixed potentials.

* **Microwave post filter** offsets the second row of ceramic posts by
  half a pitch. Compare transmission at a 6 mm vacuum wavelength with
  and without the second row.
* **Sandwich radome panel** separates two 375 µm skins with foam.
  Change the foam parameter to move both skins together with their
  interfaces. Compare reflected power at 7.5 mm.
* **Terahertz cross resonator** uses a membrane and two intersecting
  dielectric arms. Change the span parameter and inspect the change
  in axial power flow relative to the incident wave. Switch to total
  power flow to check the direction of energy transport.
* **Coplanar signal launch** holds a strip at 5 V between two returns.
  In *Coplanar line loading*, increasing the strip width narrows both
  slots. Compare the capacitance of this 1.2 mm segment against the
  peak field near the strip edges.
* **Twin-lead cable** places two round conductors inside polymer jackets.
  Set both jacket permittivities to 1 and compare capacitance at 12 V.
  The outer boundaries truncate the surrounding air region.

DC conduction
-------------

In 2D the reported Joule power is per meter of depth. Multiply by a
uniform film thickness in meters to obtain watts. The 3D models report
total terminal current and resistance.

* **DC strain gauge bridge** starts with one arm at 800 S/m and the
  other three at 1000 S/m. Probe the two sense pads. Set Gauge 1 to
  1000 S/m and check that the differential voltage approaches zero.
  The conductivity change represents the electrical effect of strain.
* **DC conductivity cell** drives seven alternating fingers at 100 mV
  across a liquid film. Run *DC conductivity calibration* to see how
  the voltage drop along the fingers affects the power response.
* **Slotted DC busbar** carries current around four mounting holes and
  a rectangular clearance. Compare its resistance of about 149 µΩ with
  the 86 µΩ predicted by length divided by conductivity and area for
  the solid bar. The low-conductivity inserts approximate voids.
* **Staggered DC via chain** routes current between two copper layers
  through three vias. Reduce the middle via diameter and compare
  resistance with the initial value of about 486 µΩ.
* **Laser-trimmed DC resistor** uses an L-shaped insulating cut. Extend
  the horizontal cut while keeping its left end connected to the plunge
  cut. Compare total dissipation at fixed voltage with the concentration
  of current at the tip. Switch to **Joule heating** to see how this
  affects local dissipation.
