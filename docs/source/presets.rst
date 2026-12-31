Guided optical studies
======================

Open the home gallery and choose **EME cavity** for the workflows below.

Build and compare a study
^^^^^^^^^^^^^^^^^^^^^^^^^

Choose a preset and set its dimensions in **Geometry**. Set wavelength
and any electrical bias in **Physics**. Edit refractive indices and
coupling coefficients in **Materials**. Choose a density in **Mesh**,
then open **Advanced** for numerical resolution and element order.
Set target index, mode count and symmetry in **Solver**.

Run the heated strip at 2 V. Choose **Pin profile**, change the bias to
3 V and press **Solve**. The dashed curve keeps the original sample
coordinates and values. **Unpin** removes it. Mode numbers refer to each
solve independently. Check mode identity before comparing branches.

**Save** downloads a guided study archive. **Open** restores it.
Run the study to recompute the solution after editing.

Inspect a cross section
^^^^^^^^^^^^^^^^^^^^^^^

#. Run **Heated strip**. Select a field in **Results** to inspect
   electrical, thermal and optical quantities.
#. Choose **Directional coupler** and click **Solve**.
   Choose the second mode, then **Ex** and **Real** to compare the signs on
   the two rails. The overall complex phase is arbitrary.
#. In **Results**, enable **Mesh** to inspect cell boundaries. Each pixel uses the
   corresponding triangle's centroid value. Quadratic triangles are drawn
   as four straight subtriangles. Toggle **Core** to display the nominal core outline.
#. Click the map to move the dotted probe. **Auto** starts with a vertical
   cut near the center for temperature and a horizontal cut at the
   largest sampled absolute value for other fields. Choose **Horizontal**
   or **Vertical** to change direction. The probe stays at the selected
   point when switching physics and resets on the next successful run.
#. Edit the gap in µm and click **Solve**. The results and CSV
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

.. _cavity-check:

Explore a cavity
^^^^^^^^^^^^^^^^

How much light passes through a 3 µm cavity? Open **Gallery → EME cavity**.
Studio places one uniform section between two identical ports. **Core index**
sets the middle section and **Cladding index** sets both ports. The map
shows a transverse mode of the middle section. To see the effect of
multiple reflections, inspect the power curves as the length changes.

#. In **Geometry**, set width to 2 µm, height to 1.2 µm and length to 3 µm.
#. In **Materials**, use a core index of 2 and a cladding index of 1.45.
#. Set **Wavelength** to 1.55 µm in **Physics**. In **Mesh**, choose
   **Medium** (resolution 12) and **Quadratic** order under **Advanced**.
#. In **Solver**, set **Target index** to 1.96 and **Modes** to 1.
   Keep **Full domain** symmetry and select **Solve**.
#. Read **Transmission** at the final length. Expect about 90.14% of
   incident power to leave through the far port and 9.86% to return.
   Select **Pin profile**, set **Resolution** to 24 and run again.
   Both percentages should agree at the displayed precision.
#. Choose **Export CSV**. For each incident port mode there are 101
   lengths from zero to the entered length. Here the spacing is 0.03 µm.
   The header and final row for port 1 should look like this after rounding.

.. code-block:: text

   length_um,port_mode,transmission,reflection
   3.0,1,0.90142524,0.09857476

The CSV reports fractions. Add the last two columns for each row.
In this lossless model the sum should be close to one. Each column sums
over all retained output modes for the indicated input. **Mismatch**
measures the relative jump in tangential fields at the interfaces.
Power can balance even when the retained modes poorly represent the fields.

Check three sources of error separately. Increase **Resolution** for
the transverse mesh. Increase **Modes** to test truncation, comparing
field shapes because each section orders modes by distance to its target
index. Shorten **Length** to sample a narrow fringe more densely over
the overlapping interval. The number of length samples stays fixed.

For more sections see the `engine EME guide <https://martinpdes.github.io/OptiFEM/docs/latest/eme.html>`__.
The :doc:`capability matrix <capabilities>` distinguishes the preset from
the Python tools in OptiFEM 0.39.1.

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
