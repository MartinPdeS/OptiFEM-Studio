Create a reusable study
=======================

Open a drawing or a volume and choose **Studies** on the workspace
rail, or in the top row on small screens. The builder starts from a copy
of the active model. Choose **Back to 2D editor** or **Back to 3D editor**
to return to the same editor tab. Save the setup with **Keep in project**
before leaving and export readings with **Export CSV**. Only **Apply
inputs to model** replaces the editor inputs.

Choose the model view
---------------------

**Solver** holds the settings used by the editor's Solve button.
**Studies** opens the full workspace for varying inputs and recording
measurements. The model view and the monitored quantity are independent.
For example, display heat flux while tracking peak temperature.

* **Geometry** shows the current inputs without running the solver.
  Zoom a 2D section or rotate a 3D model. Choose **Iso**, **X**, **Y**
  or **Z** to reset the 3D camera.
* **Mesh** uses the actual finite elements. Select **Build mesh** if
  the current inputs have no mesh. The counts below the view describe
  the entire mesh.
* **Field** displays an available solution. Use **Solve for field** if
  needed, then select the quantity to display. In 3D, choose **Surface**,
  **Slice**, **Clip**, **Isosurface** or **Volume**. For a slice or
  clip, choose the normal and move the plane. **Mesh overlay** shows
  element boundaries in 2D and on 3D cuts.

After a run, select a chart point, grid cell or row. The arrows above
the view step between samples. The parameter sliders select the nearest
computed input combination, using the axis ranges to scale distances. The study keeps the most recent full solution
and all scalar readings. Inspecting an earlier field may require another
solve for that sample. This leaves the other readings intact.

Saved setups retain the view, field choice, slice settings, overlay,
3D camera pose and 2D zoom. Reopening a setup requires recomputing the
mesh or field. Interactive 3D views use WebGL.

Preview the run and compare samples
------------------------------------

Before solving, inspect **Run plan** beneath the model. The markers show
the actual inputs, including the seeded draws for Monte Carlo studies.
Select a marker or use **Preview inputs** for an exact sample. A custom
slider position can fall between planned samples. Previewing that value
leaves the run plan unchanged.

For example, open **Voltage and bridge temperature** and choose seven
samples. Select sample 4 to inspect the zero-bias model. Run the study
and choose **Lowest** to locate the coolest sample. **Compare samples**
shows each input and monitored output alongside a reference. The signed
change is the selected reading minus the reference reading. Use **Swap
samples** to reverse the comparison. The reference starts at sample 1.

**Lowest** and **Highest** select the first occurrence of a tied extreme.
The mean and span describe the completed readings. The mean is unweighted,
including for logarithmically spaced inputs. Sorting the table by the
primary monitor preserves sample numbers, the plot and CSV run order.

Read small variations
---------------------

When a nonzero spread is smaller than 0.01% of the magnitude of the
midpoint between the extremes, the chart or map uses that minimum
display span. The peak-to-peak value gives the actual difference
between the largest and smallest readings. An exactly constant
series has a single vertical tick.

Choose **Show changes from sample 1** to plot each reading minus the
first reading on an expanded scale. The table and CSV keep the original
values. The display threshold says nothing about solver accuracy.
Check sensitivity to the mesh and solver tolerance before interpreting
very small differences.

Compare thermal vias
--------------------

#. Search the 3D examples for **Thermal vias**. Open the example and
   select **Studies**. Name the study *Via width*.
#. Choose **Via 1 · X** for the first parameter. Keep the initial bounds
   and choose five samples. The endpoints are included. Check the unit
   beside each bound before typing a new length.
#. Drag the preview slider to inspect the via at each end of the range.
   Click the parameter name to fold away its settings. The slider
   stays visible and updates the model without starting a solve.
   Drag the model to rotate it and scroll to zoom. **Solve one sample**
   evaluates one combination and lists the available measurements.
#. Choose **Peak temperature (K)** as the monitor. Expand **More
   monitors** to include additional columns. Choose **Run study**.
#. Select a marker or table row to inspect that sample's geometry and
   readings. Choose **Export CSV** for the numerical table. For a full
   field plot, apply the selected inputs and solve in the editor.

Choose a method
---------------

* **Sweep** samples one input with linear or logarithmic spacing.
  Use positive bounds for logarithmic spacing.
* **Design grid** evaluates all combinations of two distinct inputs.
  The first input runs across the columns, the second down the rows.
* **Optimize** ranks one or two sampled inputs by minimum, maximum
  or absolute distance to a target. Optionally require a second measurement
  to satisfy an upper or lower limit. Refine the bounds to investigate
  the best feasible sample.
* **Sensitivity** divides the difference in the selected quantity by the
  input interval. This gives a secant slope over the chosen bounds.
* **Monte Carlo** draws independent uniform samples of one or two
  bounded inputs. Record the seed to repeat the draws.
* **Mesh convergence** compares resolution factors relative to a 2D
  or 3D editor model. Check element counts as well as changes in the
  monitor. Rounding can give repeated meshes. Small changes alone
  cannot establish absolute accuracy.

Each run supports up to 100 samples. **Stop study** retains completed
rows. Choose **Resume study** in Monitors to continue from the first
unfinished sample while the study stays open. **Run study** starts over.
Changing ranges, sampling settings or the field calculation clears the
table. Export results before changing the setup. A mode index follows solver
order at each sample. Inspect mode character near crossings.

Measure a field
---------------

For editor models, enable **Field monitor**. Use **Solve one sample** to identify
the fields by number. For example, when ``f1`` is temperature in kelvin,
enter ``f1 - 293.15`` and set the output unit to K. Choose **Point** and
enter coordinates in micrometers, or choose **Mean**, **Minimum** or
**Maximum**. Select **Field monitor** in the monitor list to plot it or
use it as an objective.

Studio evaluates the expression on reported samples. A 2D probe reads
the containing cell and the mean uses triangle areas. In 3D a point uses
linear interpolation of nodal values and the mean integrates the linear
interpolant with tetrahedral volume weights. Extrema refer to the reported
samples. The output unit is a user label. Verify the expression's units
and field order. For line integrals and per-region measurements in 2D,
see :doc:`workbench`.

Advanced editor tools
---------------------

For a sweep or optimization, start with **Study type**. To use the
specialized editor workflows, select **New from current model** and
expand **Advanced editor tools** in Parameters. These actions leave the
builder and use the original editor inputs. Save any changes first.

* **Field series** opens the editor controls for a tracked optical sweep
  in 2D or a series of field solutions in 3D. Choose **Solver** to return
  to a single solve.
* **Design tools** opens adaptive searches, constraint comparisons and,
  for supported models, sensitivity analysis.

Keep, publish and share
-----------------------

* **Keep in project** stores up to twelve named study snapshots. Save the
  project as an ``.ofem`` file. Open **Studies → Project studies** to
  restore one. Change the name to keep a separate version. Each snapshot
  retains its original model even when the editor geometry changes.
* **Publish to gallery** adds a private copy to **Studies → My studies**
  in this browser on this server address. Choose **Open study** to
  change the setup or **Save a copy** to keep an alternative.
* **Export study** writes an ``.ofstudy`` file. In another Studio session,
  choose **Import study** on the home page, review it and choose **Save study**.
  Study files contain inputs and measurement definitions. Export computed
  values separately with **Export CSV**.

Built-in studies
----------------

Select **Studies** on the home page. Filter by method or physics and
search for a model, input or monitor. Each card shows the method,
sample count and primary monitor. It opens the same builder used in
the 2D and 3D editors.
Use **Solve one sample** to check one model or **Run study** in the top
right to compute the full series. Select a chart point, grid cell or
table row to inspect its geometry and readings.

The left toolbar shows or hides **Parameters** and **Monitors**.
The model and results share one workspace. Use the expand icon beside
the model name or the plotted measurement to give that section more room.
The results icon appears once a sample has been solved. Select the restore
icon or press Escape to return to the combined view with the same sample.
On small screens the toolbar sits below the title. **Parameters** and
**Monitors** scroll to their sections. The OptiFEM logo returns to the gallery or the originating editor.
Save changes before leaving.

.. list-table::
   :header-rows: 1

   * - Study
     - Samples
     - What to compare
   * - Via width and peak temperature
     - 21
     - Peak temperature as one via widens from 0.45 to 0.55 µm.
   * - A 50:50 optical splitter
     - 41
     - Closest sampled wavelength to 50% ideal transfer over 50 µm.
       The estimate assumes equal excitation of two lossless supermodes.
   * - Microbridge heating map
     - 5 × 5
     - Peak temperature and Joule power versus neck width and voltage.
   * - Cavity transmission peaks
     - 25
     - Transmission and reflection from 0.85 to 1.15 µm. Narrow the
       bounds around a peak and repeat to resolve its location.
   * - Fabrication tolerances
     - 48
     - The mean and sample standard deviation of the first mode index
       under independent uniform width and thickness variations.
   * - Voltage and bridge temperature
     - 33
     - Heating at opposite voltages of equal magnitude.
   * - Electric field in a narrowing gap
     - 17
     - Peak electric field as anode diameter increases. Check sensitivity
       to the local mesh before comparing nearby samples.
   * - Fiber mode dispersion
     - 37
     - First mode index from 1260 to 1620 nm.
   * - Find the Bragg reflection peak
     - 31
     - Maximize reflection from 0.75 to 1.35 µm. Select the best sample,
       then narrow the wavelength interval to resolve the peak.
   * - Pumping past a cylinder
     - 5 × 5
     - Compare pressure drop and peak speed at five inlet speeds from
       1 to 5 mm/s and five dynamic viscosities from 0.5 to 2 mPa·s.
   * - Reversing the optical bias
     - 21
     - Compare the mode index and peak electric field at −10, 0 and
       +10 V. Inspect the signed index change when reversing the bias.
   * - Laser heating of an absorbing bead
     - 20
     - Vary irradiance from 0.2 to 4 GW/m² with a fixed wavelength.
       Compare absorbed power and peak temperature for fixed wall temperatures.
   * - Shape and polarization splitting
     - 7 × 7
     - Index separation of the first two modes against elliptical core
       height and wavelength. Check the mode shapes before assigning
       polarization labels.
