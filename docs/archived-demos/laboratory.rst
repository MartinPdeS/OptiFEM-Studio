Digital laboratory
==================

Choose **Studies** alongside **2D** and **3D** on the home page.
Use the search box and physics filter to narrow the list. Select a card
to open a full page. Switch studies from the sidebar or, on a small
screen, from the menu above the controls. **Back to gallery** restores
the search and filters.

Each experiment opens with a system schematic. The color key identifies
the main components and the caption explains how they interact. The
schematic is illustrative and keeps its proportions as you adjust
parameters. In **Inverse design** and **3D photonic bands**, it changes
with the specimen or periodic cell. Use the computed fields and plots
below it for quantitative results.

For a side-by-side comparison, choose **Open in new tab** or Ctrl-click
(Command-click on macOS) a gallery card. The link identifies the study.
The new tab starts with default inputs and leaves the first run in place.

The device studies use
the OptiFEM laboratory module. If you see only the older analytical models,
install matching engine and Studio builds that include the laboratory.

Each study runs when selected. Drag a slider or type a value to recompute.
The blue experiment button applies a suggested change to the original
settings. **Reset** restores the original run. Move the pointer across the
map to sample the nearest point. Choose **Pin reference** before changing a control to keep both fields
on a shared color scale. Wake comparisons advance at equal convective
time. Check each time label if the inlet speeds differ. **Figure PNG**
exports a 3200 × 1800 plate with the input values, axes and color range.
Export JSON preserves the numerical arrays.

Featured studies
----------------

.. figure:: _static/wake-laboratory.png
   :alt: Opposing vorticity lobes behind a cylinder with a three-grid drag comparison

   Drag changes by 0.55% between the last two grids. The planar array
   still differs substantially from the isolated-cylinder reference.

Select a study in the illustrated list or append the query shown below
to the Studio URL. Use **Reset** between experiments.

.. list-table::
   :header-rows: 1
   :widths: 28 34 38

   * - Experiment
     - Change
     - Check
   * - Splitter (``?experiment=splitter``)
     - Select **Target a 70/30 split**.
     - Compare the two transmitted modes and reflected power.
   * - Flow cytometer (``?experiment=sheath``)
     - Increase both sheath rates.
     - Compare detector span, 27 crossings and total outlet flow.
   * - Spiral (``?experiment=spiral``)
     - Increase bead radius.
     - Compare centrifugal slip with the exact arc integral. Secondary drift is prescribed.
   * - Wake (``?experiment=wake``)
     - Play the frames, then reduce Reynolds number.
     - Compare signed vorticity with the same scale. **Video HD** records the 32 solved frames.
   * - Optical trap (``?experiment=flow_trap``)
     - Double the carrier speed.
     - Offset doubles for the same calibrated spring and bead.
   * - Nanoparticle (``?experiment=nanothermal``)
     - Double irradiance at 532 nm.
     - Compare the radial integral with the infinite-water temperature rise.
   * - GPU (``?experiment=gpu``)
     - Halve coolant flow.
     - Outlet temperature rise doubles at constant power and heat capacity.
   * - Biosensor (``?experiment=biosensor``)
     - Set the index to 1.33.
     - The perturbative resonance shift vanishes at the reference index.
   * - Cell sorter (``?experiment=sorting``)
     - Reverse the dielectric contrast.
     - The trajectory mirrors about the channel center.
   * - MEMS mirror (``?experiment=bimorph``)
     - Heat the bilayer.
     - Compare numerical tip displacement with the constant-curvature solution.
   * - Interferometer (``?experiment=mzi``)
     - Double the bias.
     - Check the two ideal output powers sum to 100% as the phase changes.

Read the label above each convergence history. Some curves refine a
quadrature or time step, others measure nonlinear iteration or mesh
sensitivity. The reference checks apply to the stated approximations.
A converged reduced model can still omit important physics.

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
divided by the magnitude of the previous one. If it was zero, the change is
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

   .. figure:: _static/splitter-study.png
      :alt: Electric field, initial and optimized modal powers, and accepted steps

      The target markers indicate 70% and 30% of incident power. With
      a 160 nm filter and ten steps the outputs reach 69.40% and 29.56%.
      About 1.03% returns through the input port.

   Open **Seed gradient** to inspect three independent signed directions
   at steps of 0.0001 and 0.00005 in raw fill. Each centered derivative
   must agree within 1e-9 plus 1e-5 times its magnitude. The check
   differentiates the objective at the projected seed. A perturbation
   can cross the fill cap or switch the worst fabrication scenario.
   Inspect flagged comparisons before interpreting a design.
   **Export JSON** includes the checks at full precision.
   See :doc:`developers` to run a second optimizer.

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

Add-drop ring filter
--------------------

Choose **Add-drop ring filter**. Set the temperature rise and follow the
dashed line across the wavelength map. The two traces below it give
through and drop power at that temperature. Move the pointer or use the
slider to read both values. **Export spectrum** writes all 8,001 samples
with wavelength in nm and power in percent.

Widen the input gap. Less power enters the ring. Adjust drop coupling
to explore the extraction trade-off. Compare the sampled peak with the
on-resonance reference to detect missed narrow lines. The map uses a
coarser grid for display. This model assumes one circulating mode,
opposite couplers and spatially uniform heating. Loss at peak is the
incident fraction missing from the two outgoing channels.

Ring-assisted interferometer
----------------------------

Select **Ring-assisted interferometer** and vary **Gap tolerance**.
The two channels target the bar output at the center wavelength and
the cross output 0.12 nm higher. The design search samples the nominal
gap and both endpoints. **Bar priority** weights the two worst losses.
Select a point on the Pareto curve to inspect a compromise, or choose
**Apply optimum** for the best sampled weighted score.

The spectrum follows the selected phase at the nominal gap. Compare the
12, 60 and 360 phase trials to judge search resolution. **Export spectrum**
saves 401 wavelength samples. This study uses ideal splitters and a
single-mode ring model. The gap samples do not bound all fabrication errors.

Broadband polarization rotator
-------------------------------

Set the fast axis to 45° and select **Apply optimum**. The design search
tests up to 321 thicknesses against 151 wavelengths and three fabrication
offsets. The nominal map and 1550 nm Mueller matrix follow the selected
thickness. **Export Mueller spectrum** saves all sixteen entries per
wavelength. Rotate the fast axis to 25° to see why thickness alone cannot
restore perfect conversion. The model assumes a lossless retarder with
constant birefringence at normal incidence.


Field experiments
-----------------

* **Broadband pulse propagation** shows an electric pulse splitting and
  returning through periodic boundaries. Narrow the pulse and compare
  the signed error on the space-time map.
* **Laminar microchannel** imposes a parabolic velocity profile at both
  ends. Double the peak speed and inspect transverse velocity, which
  vanishes in the fully developed reference solution.
* **Acoustic standing wave** drives one end of a rigidly terminated tube.
  Raise the frequency toward the quarter-wave resonance.
* **Acoustic cavity resonance** finds a free pressure mode. Shorten the
  cavity and compare the sixth resonance with three times sound speed
  divided by length. The 1698 Hz measurement applies to the original
  610 mm tube only.
* **Opposed magnetic windings** uses sinusoidal current lobes. Compare
  the potential with a linear core and with air at fixed current.
  Saturation is excluded.

3D sheath focusing
------------------

Open **3D sheath focusing**. Rotate the channel and scrub the particle
time to inspect the 27 paths crossing the detector at 225 µm. Switch to
speed or pressure to see the midplane. Export **Crossings CSV** for
individual particle IDs, arrival times and three-dimensional positions.

.. figure:: _static/sheath-focusing.png
   :alt: Three-dimensional particle trajectories passing two side ports and a downstream detector

   Compare the sample width with the pressure drop on each grid.

Keep the sample at 2 nL/s and increase both sheath rates from 1.5 to
3 nL/s. The simulated transverse span falls from 20.42 to 13.22 µm on
the finest grid while pressure drop rises from 1.18 to 1.80 Pa. Increase
just one side to steer the stream. Check the refinement curve and the
arrival count before interpreting a narrow span. The pulse displays optical power in nW. Use **Signal CSV** for sample
intervals, power, expected counts and simulated photoelectrons.

**Optimize sheath flow** compares nine pairs on the intermediate grid.
Choose a target position and pressure limit, then select **Find rates**.
Apply a feasible pair and verify the pressure again on the finest grid.
The search covers discrete settings and gives no guarantee between them.

Detector and flow experiments
-----------------------------

In **3D sheath focusing**, choose **Optics** and double laser power at fixed flow and check
that peak optical power doubles. Shot noise makes the count ratio
fluctuate. Vary particle diameter to change Mie scattering, then vary
the outer collection angle. The central 2° stop excludes the incident
beam. The model assumes independent lossless spheres, Gaussian illumination
and a 70% efficient detector. Diameter only changes optical response here.

In **Two-way suspension**, start with zero drive, then apply a force to
each of three spheres. Inspect the induced velocity and pressure in the
midplane of the closed cube. The peak near a point force depends on the
mesh. The general channel editor continues to track particles one way.

In a particle channel choose **Stokes drag** and **Acoustic field** to
solve a driven Helmholtz problem with a lower-wall pressure source,
rigid remaining boundaries and 2% imaginary loss in squared wavenumber.
Use equal particle and fluid density. **DEP electrodes** instead solves
Laplace's equation with a centered lower pad spanning 24% of the length
and a grounded upper wall. Both fields are solved on the fluid mesh.

In **Custom physics · reaction–diffusion**, enter ``-k*u`` for decay or
``k*u*(1-u)`` for logistic growth. Compare the three spatial resolutions
at fixed duration. For arbitrary model geometry, use the existing
equation editor in either dimension. **Nonlinear source** adds a
right-hand side in inverse seconds. Choose unit ``1`` for every unknown.
For two fields u and v, use ``k1*(v-u)`` and ``k1*(u-v)`` for exchange.
Keep a prescribed value or a linear reaction to anchor steady problems.

Material allocation and measurement fitting
-------------------------------------------

Open **Studies → Inverse design** with matching development
builds that include OptiFEM's ``material_response``. Choose **Photonic
splitter** for the separate mode-matching study.

The 20 × 10 mm plate has a fixed left edge. For heat and electrical
transport it has unit depth and receives 1 W or 1 A distributed over
the upper half of the right edge. The 2 mm thick solid has Poisson
ratio 0.3 and carries 1 N downwards across the entire right face.
The objective is the load-weighted mean rise, voltage or downward
displacement. Conductivity varies from 1 to 20 W/(m K) or 1 to 100 S/m.
Young's modulus varies from 1 to 70 GPa. Each coefficient interpolates
between its endpoints with the square of the local material fraction.

The duct restrictor minimizes volumetric flow under a pressure gradient
of 1 Pa/m. Fully developed axial flow vanishes on all four walls.
Dynamic viscosity varies from 1 to 10 mPa s across the section. The
calibration mode assumes a uniform viscosity and uses Pa/m and m³/s.

The 12 × 6 design grid stays fixed. A normalized cone filter with
weights max(0, radius + 1 − distance) smooths design variables before
a sigmoid maps them into fractions. A common shift preserves the chosen
mean exactly up to roundoff. Margin columns stay uniform. A bias of
10 tests opposite linear ramps from −0.10 to +0.10 in the unfiltered
logits along the vertical axis. This is a sensitivity scenario, without
a probability model. The optimizer minimizes the largest sampled
response divided by the nominal uniform response. The curve shows
accepted steps. Two directions at two centered step sizes check the
nominal gradient before optimization.

The mesh badge compares nominal final responses after doubling all
mesh intervals at fixed design. For scalar models it uses the larger
of the last two relative changes across four grids. Mesh history gives
a Richardson correction only for monotone changes with stable positive
observed orders. For the 3D solid it checks one change between two
grids to limit memory. Each change uses the finer response as denominator.
A pass cannot establish convergence or validate the material law.
Save the JSON for the inputs, design, gradient audit, scenario losses
and mesh comparison. **Reopen saved inputs** restores the settings
or original measurements. Rerun to recompute the results.

For **Fit measurements**, replace the synthetic CSV. The calibration
model uses a uniform specimen and a full right-edge load, including
for the plate. For example, use watts and kelvin for the heat spreader.

.. code-block:: text

   load,response,sigma,set
   0,300,0.01,fit
   1,300.2,0.01,fit
   2,300.4,0.01,fit
   3,300.6,0.01,test

The predicted response equals an offset plus load times the unit
coefficient FEM response divided by the fitted coefficient. Weighted
least squares estimates the offset and slope using only fit rows.
This example recovers 10 W/(m K). The reported standard error uses
first-order propagation with independent known response uncertainties
and exact loads. It excludes geometry, model and discretization error.
A scaled condition number above 10⁸ or a nonpositive slope stops the
fit. Inspect held-out root mean square error in response units and
signed residuals divided by sigma before using a fitted coefficient.
