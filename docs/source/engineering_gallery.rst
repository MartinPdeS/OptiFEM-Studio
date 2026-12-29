Sixteen engineering models
==========================

Search the home gallery by the model names below. Run the default simulation
first, then change one input and compare the same observable. For a
two-parameter comparison, search **Studies** for the study title in
italics. Each of the six studies runs twelve combinations.

Flow and transport
------------------

* **Dual-throat flow cell** accelerates a sample twice through 36 µm
  openings. Compare the speed in the chamber with the throat peak of
  about 7.4 mm/s. All 19 sample tracers reach the detector within 380 ms.
* **Staggered pillar sieve** routes 21 point tracers around 13 posts.
  Change the row spacing and compare pressure drop. Point tracers have
  no diameter, so this model cannot measure size exclusion.
* **Bypass perfusion chamber** splits flow around an island. Follow the
  paths around the three supports in the wider branch. Extend the tracking
  time before interpreting a missing arrival as trapping.
* **Folded diffusion mixer** pushes two streams past four baffles. In
  *Baffle width and mixing time*, filter for pressure drops below 14 Pa.
  For a 28 µm first baffle, raising inlet speed from 1 to 2.5 mm/s
  increases the outlet concentration standard deviation from about
  0.037 to 0.160. The faster flow gives dye less time to diffuse.
  Refine the mesh to check small differences between designs.

Heat and current
----------------

* **Twin-weld battery tab** joins copper and nickel with two welds.
  In *Weld diameter and current capacity*, hold the pulse at 60 mV
  and compare upper weld diameters of 350, 650 and 950 µm. Current
  rises from about 67 to 89 A, while the middle diameter gives the
  lowest peak temperature of the three. Changing the weld also changes
  the total input power. The 20 ms pulse cannot establish a continuous
  current rating.
* **Thermal printhead array** heats three film pixels for 2 ms.
  In *Printhead pixel loading*, increase the middle pixel width at fixed
  volumetric heating. Watch total power rise as the heated volume grows.
  The two outer pixels each dissipate 10 W.
* **Dual-path current shunt** splits current between parallel arms.
  In *Shunt geometry and heating*, compare arm heights at 2 V. Increasing
  the sensing arm from 200 to 280 µm takes the peak temperature across
  the study's 310 K threshold. Power is reported per metre of depth.
* **Interlocking heat exchanger fins** embeds six copper fins in a
  conducting bond. Inspect the heat flux between adjacent tips and
  the opposing base. The side temperatures stay 60 K apart and heat
  travels by steady conduction.
* **Brake rotor thermal pulse** applies 250 ms of heating to an annular
  track on a square steel backing. Inspect a slice through the centre
  to see how far heat penetrates. Circumferential averaging removes
  the motion of the contact patch.

Electric fields
---------------

* **Capacitive displacement gauge** uses a circular pickup and target.
  In *Target gap and readout voltage*, the target centre stays fixed.
  Thicknesses of 200, 600 and 1000 µm give gaps of 500, 300 and 100 µm
  and capacitances near 0.267, 0.401 and 0.976 pF. At one gap, quadrupling
  voltage multiplies stored energy by sixteen and leaves capacitance
  unchanged.
* **Insulation void in a laminate** places a thin air pocket inside a
  dielectric stack. Compare the field in the pocket with the average
  of 62.5 kV/m across the stack. Local peaks depend on mesh resolution
  and the shape of the pocket tips. This electrostatic model does not
  predict breakdown.

Optical modes at 1550 nm
------------------------

* **Triangular three-core fiber** has three 5.5 µm cores. Change the
  apex diameter and compare the field distribution across all three
  modes. Inspect polarisation before assigning nearly equal effective
  indices to distinct spatial modes.
* **Vertically coupled nitride guides** separates two rails by 260 nm.
  Increase their centre spacing and track the difference between the
  two effective indices. Check the field symmetry at each spacing.
* **Suspended diamond rib** sits on a 120 nm membrane. Change the top
  width while keeping the base fixed and examine how far the mode
  spreads into the membrane.

Bonded structures
-----------------

* **Foam-filled box spar** carries axial compression through a core,
  side webs and skins. In *Spar stiffness and compression*, compare
  stiffness ratios of 10 and 30 at 1 MPa. Peak displacement falls from
  about 7.31 to 4.10 µm. The reaction stays near 8 N, consistent with
  the loaded area of 8 mm². The study checks displacement only and
  does not test buckling.
* **Perforated anchor plate** transfers load through a tapered insert
  with three polymer-filled holes. Slice through the holes, inspect
  stress in the surrounding polymer and compare the support reaction
  with the applied 12 N. The interface remains bonded throughout.
