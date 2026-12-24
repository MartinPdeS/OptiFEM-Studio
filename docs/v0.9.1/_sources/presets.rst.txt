Preset studio
=============

Open **Examples** and choose **EME cavity** for the workflows below.

Build and compare a study
^^^^^^^^^^^^^^^^^^^^^^^^^

Choose a preset under **Model** and set its dimensions and indices.
**Coupling** sets the core response. **Study** controls wavelength,
target index, mode count, resolution, field order and symmetry.

Run the heated strip at 2 V. Choose **Pin profile**, change the bias to
3 V and press **Run study**. The dashed curve keeps the original sample
coordinates and values. **Unpin** removes it. Mode numbers refer to each
solve independently. Check mode identity before comparing branches.

**Save** downloads a guided study archive. **Open** restores it.
Run the study to recompute the solution after editing.

Inspect a cross section
^^^^^^^^^^^^^^^^^^^^^^^

#. Run **Heated strip**. Select a field in **Results** to inspect
   electrical, thermal and optical quantities.
#. Choose **Directional coupler** and click **Run study**.
   Choose the second mode, then **Ex** and **Real** to compare the signs on
   the two rails. The overall complex phase is arbitrary.
#. Select **Mesh** to inspect cell boundaries. Each pixel uses the
   corresponding triangle's centroid value. Quadratic triangles are drawn
   as four straight subtriangles. Toggle **Core** to display the nominal core outline.
#. Click the map to move the dotted probe. **Auto** starts with a vertical
   cut near the center for temperature and a horizontal cut at the
   largest sampled absolute value for other fields. Choose **Horizontal**
   or **Vertical** to change direction. The probe stays at the selected
   point when switching physics and resets on the next successful run.
#. Edit the gap in µm and click **Run study**. The results and CSV
   correspond to the last successful solve. Check the residual and repeat
   at higher resolution before using a splitting or coupling length.
#. Try **Silicon strip** with **Ex parity**. This applies an electric
   mirror normal to x and a magnetic mirror normal to y. **Ey parity**
   reverses the two. For **Step-index fiber**, choose **C4 · m = 1** to
   compute a helical quarter sector. Effective areas refer to the displayed
   domain. See `sectors <https://martinpdes.github.io/OptiFEM/docs/latest/sectors.html>`_ for full-domain scaling.

Both rectangular dielectric presets surround the device with 0.8 µm
of cladding per side and 0.7 µm above and below. All presets use a
conducting outer boundary. For open boundaries use the
`absorber study <https://martinpdes.github.io/OptiFEM/docs/latest/gallery/2D/pml_search.html>`_. The displayed intensity is
squared electric field magnitude, with peak centroid magnitude normalized
to 1 V/m. **Log** uses base ten of absolute values with a relative floor
of ten decades. Choose linear scaling to inspect field signs.

Explore a cavity
^^^^^^^^^^^^^^^^

Choose **EME cavity** with **Full domain**, then solve. The map shows
a mode of the uniform middle section. The **Port response** graph shows reflected
and transmitted fractions for excitation by the corresponding numbered
port mode, summed over all output modes. The last point uses the entered
length. Export the 101-point sweep as CSV. Use lengths short enough to
resolve the fringes. The mode numbering follows distance to each section's
shift. Compare field shapes before interpreting corresponding ranks.

For multiple interfaces, complex amplitudes and the limits of the
propagating-mode approximation, see `eme <https://martinpdes.github.io/OptiFEM/docs/latest/eme.html>`_.

Bias a strip
^^^^^^^^^^^^

Select **Heated strip** or **Pockels strip**, choose **Full domain**, enter
the bias in volts and solve. Select **Intensity**
to inspect the tracked optical mode. CSV export includes the bias and
the real effective-index shift relative to zero bias. The accepted bias
range is −20 to 20 V. These presets illustrate the coupling methods with
synthetic default parameters.

* **Heated strip** applies voltage across the x faces. DC conductivities
  in core and background default to 25 and 5 S/m. The thermal conductivities
  are 5 and 1.4 W/(m K). The bottom is fixed at 293.15 K and all other
  surfaces are insulated. The core dn/dT is 0.00018 per K. Compare the
  vertical temperature cut at positive and negative bias.
* **Pockels strip** uses static relative permittivities of 28 and 3.9 in
  the core and background. The core xx impermeability responds to the x
  field with 30 pm/V. Reversing the bias reverses the linear contribution
  to the index shift.

Here the static raster displays cell averages of potential or temperature
and barycenter samples of field magnitude. See `multiphysics <https://martinpdes.github.io/OptiFEM/docs/latest/multiphysics.html>`_ to
