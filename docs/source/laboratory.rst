Digital laboratory
==================

Open **Device experiments** on the home page. The eleven device studies use
the OptiFEM laboratory module. If you see only the older analytical models,
install matching engine and Studio builds that include the laboratory.

Each study runs when selected. Drag a slider or type a value to recompute.
The blue experiment button applies a suggested change to the original
settings. **Reset** restores the original run. Move the pointer across the
map to sample the nearest point. Each map has its own color range, so
compare the numbers when switching runs.

.. figure:: _static/digital-laboratory.png
   :alt: Studio showing ring temperature, heat removal and three mesh resolutions

   A 100 W/m heater and 6.95 W/m optical absorption raise the hottest
   part of the ring by 16.64 K. The outlines show the nominal boundaries.

Interactive 3D photonic bands
-----------------------------

With an engine providing ``solve_bloch_3d``, choose **3D photonic bands**.
Pick a periodic woodpile, dielectric sphere or air pore. These are cubic
unit cells of period 1 µm, independent of the finite guide examples.
Set the dielectric index to 1 to recover vacuum dispersion. The first
two bands at X should give a/λ = 0.5.

Click a point on the diagram or select a band and move the wavevector
slider. Inspect the electric or magnetic magnitude on XY, YZ and XZ
slices. The normalization fixes the RMS magnetic amplitude to 1 A/m.
The static Γ limits show geometry only. **Fine basis** increases the
number of transverse plane waves from 54 to 250 at fixed 24³ voxels.
Check how the apparent gaps change. Shading describes only the sampled
path through reciprocal space. The CSV contains reduced wavevectors
and frequencies ordered by value at each sample.

How to read the checks
----------------------

**Convergence** reports a sequence of calculations at the current settings.
The last change is the absolute difference between the last two values
divided by the magnitude of the final one. At zero the difference is
absolute. A small change only tests the quantity and refinement shown.
For example, the peak temperature can stabilize while the optical field
still changes. A conservation check can pass even on an inadequate mesh.

Eight experiments
-----------------

Optical tweezers
   Move **Release** to follow a 40 nm radius polystyrene bead starting
   0.6 beam waists from the focus. The deterministic Stokes model uses
   water viscosity 0.89 mPa s. At 60 mW, finite differences approach the
   Gaussian stiffness of 0.37281 pN/µm. Switching to 30 mW doubles the
   relaxation time and halves the binding depth. A transverse trajectory
   alone cannot establish stable three-dimensional trapping.

Inverse-designed splitter
   Switch between the normalized field and the smoothed dielectric
   fill. Change the mode target to 70% and increase the filter radius.
   The adjoint optimizer tries to divide input power between two modes
   in one conducting channel. At equal targets, the default design
   transmits about 49.43% and 49.21%. Reflections account for the rest.
   The history tracks accepted steps on a fixed mesh. Recheck the
   design after meshing or converting fractional fill into solid material.

Thermo-optic microring
   Select **Temperature rise**, turn off the heater and inspect the
   residual optical heating. The 4 µm square contains a ring of mean
   radius 0.94 µm and a straight bus, both 0.36 µm wide. Their index is
   2.1 + 0.002i at ambient temperature and increases by 0.000186 per kelvin.
   Each iteration solves the spatial electric field, integrates absorbed
   power on triangles and solves conduction with a distributed heat sink.
   The maximum temperature update must fall below 0.00001 K. Compare 40,
   60 and 80 intervals per axis. This single-polarization planar model
   assumes invariance through the depth. For a reduced optical spectrum
   with 3D thermal conduction see :doc:`microring`.

Nanoparticle ensemble
   Start with one glass sphere, then expand the array. Compare integrated
   scattering with extinction from the forward field. The default six
   beads give approximately 30.73 and 30.77 nm² respectively. Angular
   quadrature resolves the lobes. The point-dipole model omits higher
   multipoles even at the finest sampling.

Photonic crystal nanocavity
   Increase the number of quarter-wave mirror pairs around the half-wave
   defect. In this one-dimensional transfer-matrix model the lossless
   peak stays at 100% transmission at 1550 nm. Scan the wavelength to
   follow the dashed line. Narrow peaks can be poorly sampled even if the
   grid happens to hit the center. Check the integrated transmission over
   1450–1650 nm as the number of spectral intervals doubles.

Fiber-to-chip grating
   Move the point on the overlap map using the tilt and offset sliders.
   For a 640 nm period, effective index 2.6 and wavelength 1550 nm the
   phase-matched tilt is 10.26°. Optimize the offset separately. The
   24 µm aperture radiates upward with amplitude decay 0.08 per µm.
   The Gaussian mode radius is 5.2 µm. Refinement subdivides the aperture
   for the overlap integral. Real devices can lose power into the substrate.

MEMS deformable mirror
   Increase the bias from 20 to 40 V. The initial uniform-pressure
   estimate of 3.95 nm grows fourfold. The nonlinear prediction grows
   faster as the gap closes. Equal-area annuli integrate the pressure
   against a single clamped bending mode with Young's modulus 160 GPa
   and Poisson ratio 0.22. The phase map assumes normal reflection.

Microfluidic separator
   Compare the outlet positions of beads with radii 1 and 3 µm in a
   100 µm channel. The default separation approaches 32.90 µm over
   10 mm. Double the flow speed to shorten the residence time. The
   midpoint integrator is checked against the exact standing-wave
   migration law for acoustic contrast 0.15 and viscosity 1 mPa s.
   The bands show particle paths, not a concentration distribution.

Reproduce a run
---------------

**Export JSON** saves inputs, units, sampled maps, metrics and convergence
history. The first row of each exported map is at the minimum vertical
coordinate. Run the same study in Python with the matching OptiFEM build.

.. code-block:: python

   import json
   from pathlib import Path
   from OptiFEM.laboratory import run_experiment

   saved = json.loads(Path("ring.json").read_text())
   report = run_experiment(study=saved["study"], parameters=saved["parameters"])
   print(report["metrics"])
   print(list(zip(report["levels"], report["values"])))

Three experiments with a reference
-----------------------------------

* **Coherent mode converter**. Set the contrast to zero, then restore it
  and reverse the input phase. The field and top metrics combine two
  coherent inputs. Each table column instead launches one mode with unit
  power. Select an entry to see amplitude and phase. **Export S matrix**
  writes complex amplitudes, power fractions and propagation constants.
  The four channels are scalar modes of a planar guide with conducting
  walls. Check the change across resolutions before trusting a small signal.
* **Heated Mach–Zehnder**. Double the bias and compare the temperature
  rise with the quadratic heat balance. The history tracks Newton iterations,
  not mesh resolution. The heater is lumped and the optical arms are lossless.
* **Cooled microchip**. Halve the thickness and compare the computed peak
  with the exact sinusoidal-source solution. All six faces are held at 300 K.
  The reported error concerns the temperature rise above this boundary.

In **Inverse-designed splitter**, increase the permittivity offset to test
both signs as well as the nominal design. The optimizer minimizes the largest
sampled loss. Lower **Maximum fill** to constrain the area-weighted filtered
density. The three samples cannot guarantee performance between them.
