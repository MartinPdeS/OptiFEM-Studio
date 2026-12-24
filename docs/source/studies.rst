Design and convergence
======================

#. Open **Directional coupler → Study → Design & convergence**.
   Choose **Design grid**. The first two controls vary both rail widths
   together and the edge-to-edge gap. Sliders show a schematic XY
   projection. The preview ignores Boolean clipping and depth.
#. Choose **Ideal transfer at 50 µm**. Run the nine designs. The
   two-mode estimate is the squared sine of π times the supermode
   index splitting times the length divided by wavelength. It assumes
   identical lossless guides and equal excitation of even and odd
   modes. Check the mode shapes, especially near crossings.
#. Select **Highest sample** to inspect the best tested point. Export
   CSV before leaving the dialog. **Use selected inputs** copies that
   design to the editor. Solve to inspect the full fields. Use a smaller
   range around the new design for a finer search. Samples describe a
   finite grid and give no guarantee of a global optimum.
#. For a mesh study, open **Bragg reflector**, choose **Refine mesh**
   and select **Transmission**. The sequence starts at half the base
   resolution with up to eight levels, subject to resource limits.
   With output PML the longitudinal interval stays fixed. Two successive
   relative changes at or below tolerance stop the series. A zero
   baseline followed by a nonzero sample cannot pass. This measures
   mesh sensitivity only. Test domain size, PML and mode identity
   separately. Completed rows remain available after an interrupted run
   until the dialog closes or settings are reset.

In a 2D drawing, drag a dimension label to resize about the center.
Use **Mesh → Feature spacing** to increase subdivisions between projected
geometry anchors. This refines strips across the domain, including narrow
gaps. Red triangles have quality below 0.1. Inspect the element count
before starting a grid. The time estimate uses completed samples.

Multiphysics experiments
------------------------

* **Current bottleneck** — Open **Physics**. Disconnect Joule heat
  and compare the temperature with the connected result. Turn on
  **Temperature → resistivity** for a 2D DC and heat study. In 3D,
  choose **Change physics → Electrothermal feedback** instead.
  The physics coefficient α is the default. Override it per material
  in **Material library** when feedback is active.
  Resistivity is its reference value times 1 + α(T − 293.15 K).
  The iteration uses cell means and 65% relaxation. It stops at a maximum
  unrelaxed defect of 0.0001 K and fails after 40 pairs of solves or
  when resistivity leaves its physical range. Check material validity.
* **Heated strip** — Switch the thermal or electro-optic links in
  Physics. A nonzero material response is required for an index change.
  Choose Electric field or Heat flux to inspect directional arrows.
* **Device experiments → Nanoparticle heating** — The quick estimate
  assumes a geometric absorption cross section and an infinite bath.
  Open the 3D FEM example and choose **Solve**. The Maxwell solution
  integrates loss over each tetrahedron. Incident irradiance times
  each cell's absorption cross section gives its deposited power.
  The thermal solve excludes the optical PML, fixes all six physical
  walls at the bath temperature and uses only optical heating. Inspect
  the temperature, heat imbalance and absorbed power. Vary the bath
  size. Optical fields retain unit incident amplitude and the index
  stays fixed as temperature changes.

**Device experiments** also covers balanced interferometers, thermo-optic
switching, a single-resonance photonic crystal cavity, paraxial graded-index
rays, plug-flow mixing, a single-port absorber, fiber bend clearance,
stable parallel-plate MEMS deflection and directional coupling. These
are parameterized reduced models. Each panel states its assumptions.
The bend study estimates turning-point clearance only. It cannot
predict attenuation in dB. Use **Open fiber FEM study** for the
vector bend solver. The PML absorbs outgoing fields. Compare the
reported total attenuation in dB/m over mesh, domain and PML thickness
sweeps and verify that the mode stays in the core. The response map subsamples columns.
The maximum and CSV use all 101 × 9 points.

Publishing a study
------------------

Under **Results → Publish**, choose **Mesh and field** or **Mesh overlay**
for a 2D report, SVG or PNG. In **Explore → Phase & vectors**, select E
or H and download **Animated SVG**. Open the file in an SVG animation
viewer. The animation reconstructs the transverse phasor over one period.
Its playback speed is illustrative. For a 3D slice, turn on **Transparent
solids** in plot settings to see where the cut crosses the model.
