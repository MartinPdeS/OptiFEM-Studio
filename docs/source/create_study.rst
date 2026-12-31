Create a reusable study
=======================

Choose **Create study** in the 2D or 3D editor. Studio opens a copy of
your model in a new browser tab, leaving the editor available. If your
browser blocks the new tab, the designer opens over the editor.

#. In **Study Designer**, set the inputs, sampling method,
   measurements and checks. **Solve one sample** tests one combination.
#. In **Dashboard**, choose the plots, model view, readings and table.
   **Keep in project** sends the definition back to the original editor.
   Save the project there to write the changes to disk.
#. Choose **Open study** to enter the **Study Workspace** in the same
   tab. This step does not run the solver.
#. Choose **Start run** when ready. The dashboard fills in place. Select
   a point or row to inspect that sample, or open **Samples** for details.
   **Runs** opens the history panel for progress, pause, resume and comparison.
#. **Edit study** returns to the designer in this tab. The running job
   keeps a separate copy of the inputs. Keep the study tab open during
   execution. Use **Back to 2D editor** or **Back to 3D editor** when
   finished. Only **Apply inputs to model** replaces the editor inputs.

Gallery examples and imported study files open directly in the workspace.
Choose **Edit study** to customize them.

Forward solves and design studies
---------------------------------

Use **Solve** for the current model. Internal nonlinear iterations, time
steps and automatic mesh adaptation can all belong to one forward solve.
Use a study when you want to compare inputs, optimize a design or measure
how a result changes with resolution.

* **Topology optimization** minimizes compliance in a steady, homogeneous
  3D solid or conductor. Choose a material fraction, filter radius in µm
  and step budget. Sample zero uses a uniform distribution at the chosen
  budget. The forward model uses the full material. Compare optimized
  compliance with sample zero for a fair comparison at equal volume.
* **Port optimization** uses the design layer and targets from the
  :doc:`2D Workbench <workbench>`. The initial design uses a projected
  seed. The forward model uses the drawn dielectric layer.
* **Optimize** varies scalar parameters. Use it for questions such as
  finding a voltage that meets a temperature target.

The design studies replay each step budget from the same seed. A budget
of ten gives eleven selectable samples including zero. The optimizer can
stop early, so adjacent samples can coincide. The work increases faster
than the step budget. Start small and inspect the results before raising
it. A stored material field does not convert the original geometry into
a manufactured part. See :doc:`device_physics` for the acceptance checks.

Choose the model view
---------------------

**Solver** holds the settings used by the editor's Solve button.
**Create study** opens the designer for varying inputs and recording
measurements. The model view and the monitored quantity are independent.
For example, display heat flux while tracking peak temperature.

Choose **Add plot** in an empty dashboard position or **Replace plot**
in an occupied one. Each position shows one view. Open **Panel settings**
to change its appearance.

* **Geometry** shows the current inputs without running the solver.
  Zoom a 2D section or rotate a 3D model.
* **Mesh** shows the finite elements and counts for the entire mesh.
  **Preview mesh** is optional.
* **Solved field** uses the first field by default. Choose **Preview fields**
  to see the available quantities before running. Select the field and
  palette. Use **Fixed range** to compare samples on the same color scale.
  In 3D, choose **Surface**, **Slice**, **Clip**, **Isosurface** or
  **Volume**. For a slice or clip, choose the normal and move the plane.
  **Mesh overlay** shows element boundaries in 2D and on 3D cuts.

In **Samples**, select a chart point, grid cell or row. The arrows above
the view step between samples. The parameter sliders select the nearest
computed input combination, using the axis ranges to scale distances.

When you start a run, Studio saves the mesh and fields requested by
visible panels alongside each sample's readings. Panels share the mesh.
The storage estimate is approximate. Browser overhead and adaptive meshes
can change the actual size. If space runs out, Studio warns you and tries
to keep the readings.

Use **Runs** → **Analyze** in the same browser profile at the same Studio
address and port to revisit saved views. Studio loads a sample when you
select it. For older runs or quantities marked **not saved**, use
**Compute missing mesh** or **Compute missing field** to recover that
sample explicitly. Playback stops at missing views.

An exported setup keeps the view settings, including the field, slice,
overlay, camera and zoom. Setup files and exported readings do not contain
the saved meshes or fields. Deleting a run or clearing browser site data
removes its saved views. Interactive 3D views use WebGL.

Preview the run and compare samples
------------------------------------

In the designer, inspect **Run plan** beneath the dashboard. The markers show
the actual inputs, including the seeded draws for Monte Carlo studies.
Select a marker or use **Preview inputs** for an exact sample. A custom
slider position can fall between planned samples. Previewing that value
leaves the run plan unchanged.

**Sample distribution** shows the planned values for each independent
input. Each bar counts samples within an equal-width interval in the
displayed units. Hover over a bar to see its bounds and count. The
heights are scaled separately for each input. A grid can repeat a value
many times as other inputs change. For adaptive sweeps and sequential
optimization, **Initial distribution** shows only the starting points.
Later points depend on the readings collected during the run.

**Estimated work** counts samples, solver calls and workers. A 5 × 5
grid has 25 samples. With two refinement levels per sample, it can use
up to 75 solves. Passing the mesh check early or reusing readings can
reduce that count. Each adjoint design solve includes multiple steps.

Use **Solve one sample** for a time estimate based on a measured
evaluation, including any mesh checks. With two workers, 25 samples
require 13 batches if every pair can run concurrently. At two seconds
per batch the estimate is about 26 seconds. Before a timed sample,
supported meshes can supply a base estimate that excludes refinement.
Worker RAM refers to one process and can reflect earlier solves in
that process. Treat these numbers as planning estimates. A change in
mesh size or solver behavior can substantially change the cost.

For example, open **Voltage and bridge temperature** and choose seven
samples. Select sample 4 to inspect the zero-bias model. Choose
**Start run**. In **Samples**, choose **Lowest** to locate the
coolest sample. **Compare samples** shows each input and monitored
output alongside a reference. The signed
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
   select **Create study**. Name the study *Via width*.
#. Choose **Via 1 · X** for the first parameter. Keep the initial bounds
   and choose five samples. The endpoints are included. Check the unit
   beside each bound before typing a new length.
#. Drag the preview slider to inspect the via at each end of the range.
   Click the parameter name to fold away its settings. The slider
   stays visible and updates the model without starting a solve.
   Drag the model to rotate it and scroll to zoom. **Solve one sample**
   evaluates one combination and lists the available measurements.
#. Choose **Peak temperature (K)** as the monitor. Expand **More
   monitors** to include additional columns. Choose **Open study** and then **Start run**.
#. Open **Samples**. Select a marker or table row to inspect
   that sample's geometry and readings. Choose **Export CSV** for the
   numerical table. For a full
   field plot, apply the selected inputs and solve in the editor.

Choose a method
---------------

* **Sweep** samples one input. Choose **Linear**, **Log** (positive
  bounds) or **Custom**. Enter increasing comma-separated values such
  as ``450 nm, 0.5 µm, 560 nm`` and leave the field to apply them.
  **Adaptive sweep** starts with a linear grid and adds midpoints,
  favoring wide intervals with large changes. Increase the initial
  density if a narrow peak might fall between samples.
* **Design grid** evaluates the Cartesian product of the selected axes.
  Input 1 changes fastest. For two inputs, grid columns follow input 1
  and rows follow input 2. Add further parameters with **Add parameter**.
  The preview projects higher-dimensional plans onto the first two axes.
* **Optimize** ranks feasible designs by minimum, maximum or absolute
  distance from a target. Choose **Grid** for exhaustive sampling.
  **Gradient** uses one-sided finite differences in normalized coordinates
  and projects trial steps into the bounds. **Evolutionary** mixes and
  mutates selected parents. **Bayesian** uses a Gaussian process with a
  fixed radial kernel and scores 64 candidates per step by a lower
  confidence bound, retaining up to 64 leading observations in the fit.
  Sequential searches use a seeded initial design and a budget of at
  most 500 evaluations. They require continuous linear axes.
* **Sensitivity** divides the difference in the selected quantity by the
  input interval. This gives a secant slope over the chosen bounds.
* **Monte Carlo** offers pseudorandom draws, Latin hypercube sampling or
  a digitally shifted Sobol sequence (up to six inputs). Choose uniform,
  symmetric triangular or log-uniform marginals. Use a power of two for
  Sobol draws and record the seed. Stratified and Sobol samples are
  dependent, so independent-sample error formulas need separate justification.
* **Mesh convergence** varies resolution relative to the editor model.
  Compare element counts as well as readings. Rounding can give repeated
  meshes. For domain sensitivity in 2D, vary **Domain width** and
  **Domain height** while controlling mesh spacing separately.

Drag parameter headings to reorder independent axes before defining
**Linked inputs**. For example, vary width as the first axis and set a
linked height to ``p1 / 2``. Expressions can reference earlier values
with compatible units. A link adds no extra samples. Check links after
changing an axis. The first input is ``p1`` and linked inputs follow the
independent axes in order. A fixed plan can contain up to 10,000 points.
Use a smaller trial first to check memory, mesh size and solve time.

Set goals and check results
---------------------------

For a two-objective search, select **Second objective**, its direction
and a positive weight. Studio minimizes the signed weighted sum. Maximized
quantities enter with a negative sign. Target error is absolute. A weight
of 100 K/W makes 10 mW count as 1 K of temperature. Inspect a **Pareto**
plot of the two raw quantities to see non-dominated sampled designs.
Set each plot direction explicitly. Target matching requires plotting
absolute error as a derived quantity if that is the intended objective.

Use **Verification → Add limit** to require an upper bound, a lower bound
or an absolute tolerance about a reference. Solve a sample to discover
available residuals, conservation errors and modal powers. Check limits
in the displayed units. Failed readings stay in the table for inspection.

**Mesh check per sample** reruns the same inputs at resolution factors
1.5, 2.25 and 3.375, up to the selected level count. The check stops
at the first relative change within tolerance. The denominator is the
magnitude of the preceding reading. Zero denominators or a mesh that
does not increase the element count give an unchecked result. The
plotted value remains the original reading. This check assesses local
mesh sensitivity. For port design use the frozen-layout check in
:doc:`workbench` to separate discretization from reoptimization.

Explore and refine a run
------------------------

Open **Voltage and bridge temperature**, choose **Edit study**, set
**Samples** to five, then choose **Open study** and **Start run**.
In **Design space**, drag a rectangle around the three points nearest
zero bias. Choose **Lasso** for irregular groups. Shift adds points to
the selection. Click a point to inspect it, or use the arrow keys while
the workspace has focus. Sample numbers always refer to the original run.

* **Samples** highlights the selected rows. Shift-click a row to add or
  remove it. **Selection only** filters the table. **Detach readings**
  opens a second window linked to the same selection.
* Pin a sample as the reference and open **Compare**. The first column
  stays fixed while you inspect other candidates. Relative changes use
  the magnitude of the reference as denominator and are unavailable for
  a zero reference. Overlay geometry only for matching domain dimensions.
  Select a common saved field for a shared scale. Subtraction requires
  matching units, mesh points and cells. Inspect phase separately.
* **Verify sample** or **Verify selection** runs up to two finer solves
  at the displayed tolerance. Local checks appear in the inspector and
  report for this session. They leave the saved run unchanged. Use
  **Mesh check per sample** in the designer for repeatable checks in a run.
* For a one-input optical section, **Track optical modes** reruns the
  selection in ascending input order. Inspect the overlap and degeneracy
  warnings before interpreting the tracked branch. These results are
  separate from the original solver ordering.

Under **Refine region**, **Uniform** inserts midpoints inside the selected
input bounds. For the three central voltage samples the new inputs are
−1, −0.5, 0, 0.5 and 1 V. The bounding box can include points outside
a lasso. One-dimensional studies can instead refine the steepest change,
a peak or dip, a limit crossing, the cursor neighborhood, the widest gap
or the largest leave-one-out interpolation error. **Review refined study**
opens a new draft. Check the sample count before running it. Compatible
completed results can be reused. Restore previous results from **Runs**.

Interpreting the response
-------------------------

The correlation bars use visible samples. The response analysis below
uses the full recorded data. On a complete Cartesian grid, each distinct
level of each input receives equal probability. The first-order contribution
is the variance of the conditional mean divided by total variance. The
remaining fraction accounts for interactions. These fractions describe the
discrete grid and need not represent manufacturing variability.

The response sliders interpolate between grid points. Only values marked
**Recorded** come directly from samples. The response slice holds other
inputs at the selected sample. Robust ranking compares the worst reading
over an equal number of neighboring samples on either side of each candidate.
Check the reported physical interval, especially for nonuniform spacing.
The estimated yield of filtered Monte Carlo draws is conditional on the filter.

Use **Study commands** or Ctrl/Command + K to save and restore named
dashboard layouts in this browser. Drag the side panel edges to resize
them and double-click to reset. In **Report**, select figures and optionally
limit the HTML or printed table to your selection. JSON preserves every
reading, the sample numbers, reference, local checks and tracked results.

Help and solver activity
------------------------

Hover over a control or focus it with the keyboard to read its hint in
the footer. Move over a solved field to read local values and coordinates.
The footer stays available as you move between study tabs.

* **Console** lists timestamped solver messages for the open study.
* **Queue** shows running and waiting studies in this browser tab.
  Choose **Pause** to stop a job and review it in **Runs**.
* **Diagnostics** shows model issues and counts passed, failed and
  unchecked samples when verification is enabled. Choose **Inspect next
  failed sample** to review its readings. The mesh quality histogram
  and residual history use the selected sample's loaded solver output.
  Full solver diagnostics may be unavailable for saved views.

Drag the panel's top edge to resize it. Press Escape to minimize it
without leaving the study.

Runs and recovery
-----------------

* **Execution** offers one or two parallel solves. Sequential searches
  need the preceding reading and use one worker. Runs queue in the
  current tab. The remaining time estimate uses completed samples.
* In **Runs**, use **Inspect** to review a run's input ranges, latest
  readings and solver versions. Choose **Analyze** on that same run to
  open the dashboard. Use the start time and short ID to distinguish
  several runs of the same study.
* Leave the study to edit another model without interrupting the queue.
  Keep the Studio tab and server open. A reload or closing the tab stops
  calculations. **Runs** lists snapshots stored in IndexedDB for the
  current browser and server address. The gallery can restore a different
  model. In an editor, restore a run of that editor's unchanged model.
* **Pause** retains the completed samples in run order. In **Runs**, use
  **Resume** after a pause or interruption and **Retry** after a failure.
  Both start at the first unfinished sample with the original settings.
  For runs of 200 or more samples, checkpoints
  are written in groups of ten. An abrupt shutdown can lose the current
  group. A normal stop flushes pending readings. An environment change
  can require a new run. If browser storage is unavailable, the run
  stays in the current tab only. Export the readings before leaving.
* From a gallery sweep, select a sample, open **Study commands** and choose
  **Branch from selected sample**. Studio resolves the selected model and opens
  a fresh setup around its values. Review the new default range and monitors.
  The original run stays in **Runs**.
* **Reproduce** copies the selected run's setup into the designer. Save
  your current draft before confirming the replacement. Review the
  original inputs, seed and checks. Choose **Open study** and then **Start run** for a new
  evaluation. The original run and its readings stay unchanged.
* **Reuse matching readings** searches indexed samples in completed runs, newest first,
  with the same source, fixed settings, measurements, checks and runtime versions.
  Reuse requires identical sample inputs and all requested views.
  Studio solves a sample if no match contains every requested view. Leave reuse off for timing measurements.
* Under **Files**, **Export setup** saves the original definition as an
  ``.ofstudy`` file. **Export readings** saves the run and its completed
  samples as JSON. Export important results before clearing site data
  or using **Delete** to remove a checkpoint.

Run a fixed design in the background
------------------------------------

#. Save the setup under **Files** so you can reopen the same inputs.
   Choose **Python → Run in background**. Studio resolves all points
   and requested verification meshes before submission. The job starts
   from the saved submission even if you edit your workspace later.
#. Keep the local server and computer running. You can close the tab.
   In **Runs → Background studies**, review the completed case count,
   pause a job or resume from saved projects. After restarting the server,
   resume interrupted jobs manually. Choose **Download setup** to recover
   the submitted definition as an ``.ofstudy`` file. Studio rechecks saved inputs and
   runtime versions before accepting earlier work.
#. Reopen the same setup. Under **Python**, choose **Import into this study**.
   Studio checks each model and coordinate, then applies the study formulas
   and limits. The imported table contains readings. Use the individual
   project files to inspect fields. Download the JSON before deleting the job.

The background path supports fixed 2D and 3D designs accepted by the Python
exporter. Adaptive searches, presets, topology and port design, and custom
field monitors require **Start run** with the tab open. Background jobs
run independently subject to the server's memory and worker limits. Each
job processes its cases in order. A mesh check can add several cases per point.

The server stores inputs, a project per case and the final table under
``~/.optifem/jobs``. Set ``OPTIFEM_JOB_DIR`` before launch to choose a
private directory with enough free space. Only one server can own a directory.
The default limit is 32 retained jobs (``OPTIFEM_SAVED_JOBS``). Both design
and results JSON are limited to 64 MiB each. Project files can be much larger.
Deleting a job removes its files permanently. Browser history stays separate.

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

**Integral** uses triangle areas in µm² or tetrahedron volumes in µm³.
**Standard deviation** is the spatial population deviation about the
weighted mean. **Line integral** uses a straight path inside the 2D
model. In 3D, **Surface integral** integrates a scalar over an axis-aligned
section. **Flux** projects a single vector field onto the indicated
positive normal and integrates over that section in µm². Multiply
a flux density in W/m² integrated this way by 10⁻¹² to obtain watts.
**Scalar overlap** evaluates the squared normalized inner product of
real display fields. For electromagnetic port power use the modal
readings returned by the solver.

In **Derived measurements**, choose operands in order and enter a formula
such as ``f1 - 293.15`` for a temperature rise in K or ``-10 * log10(f1)``
for insertion loss in dB from a positive power ratio. These operands
refer to scalar measurements. The separate field expression uses the
field list. Provide unit labels and verify dimensional consistency.

Plots, comparisons and reports
------------------------------

The designer shows the dashboard between **Parameters** and **Monitors**.
A new study starts with a model and a metric chart. Choose **Add plot**
in either free position to add a model view, a field, a chart, a sample
table or numerical readings. Optimization studies also offer the best
feasible design and objective history. The objective score uses the same
weights and sign convention as the search, with lower scores ranked first.

Choose **Layout** to switch between the two-by-two grid, a single panel,
a horizontal or vertical pair, or a large panel beside two smaller ones.
Returning to the grid restores hidden panels. Narrow windows stack the
panels. Drag a handle to swap positions, or use the arrows in **Panel
settings**. Use **Duplicate** to copy a panel into a free position.
Each model panel keeps its own camera, field and color scale. Choose
**Fullscreen** to inspect a panel and press Escape to return.

For example, open **Microbridge heating map** and choose **Start run**.
The temperature surface fills in as each group of four adjacent readings
becomes available. Select a point in the power heatmap to inspect the
corresponding geometry and temperature field. Open **Samples** for the detailed table.

To compare two fields, open **Edit study** and choose **Replace plot**
on the heatmap. Choose **Solved field**, preview the available fields
if needed and select **Slice** under **Panel settings**. Choose a field
and section position. Use **Open study** and start a run to save both
fields. In the workspace, open **Panel settings** to **Save PNG** or,
in browsers that support recording, choose **Record playback** and then
**Stop and save**.

Choose from lines, scatter
plots, histograms, box plots, Pareto fronts, successive absolute changes,
parallel coordinates or a rectangular heatmap, contour plot or projected
surface. A complete grid needs one reading at each combination of two
axes. Change the X and Y selections and add a second curve with a common
scale. Select a marker to change the inspected sample. Drag a zoomed plot
to pan. Save a dashboard prepared before the run with the study definition.
Adjusting the layout while viewing a run leaves its original definition intact.
Use **Plot controls** to explore the displayed values. **Edit study** carries
those view changes back when the definition still matches the run. Save the definition to reuse them.
For a display-only conversion, expand **Plot formula**. For a temperature
reading in kelvin, enter ``f1 - 273.15`` with unit ``°C``. The sample table
and exported raw readings retain their original values.

In **Runs**, choose **Inspect** on the run you want to analyze, then
**Compare** on another run with readings. Compatible line
and scatter plots overlay the comparison points in blue. Signed and
relative changes use matching parameter values. To subtract scalar
fields, **Pin field**, open another field on the same coordinates and
cells and select **Subtract**. Playback uses saved fields. Check the mode character near crossings, since a
mode index follows solver order at each sample.

**Report** combines notes, readings, configuration, available runtime
versions and custom figures. HTML works offline. Use the print dialog
to save a PDF, or export individual plots as SVG or PNG. JSON includes
the study inputs and readings. LaTeX exports a summary. Python and notebook
exports replay the base model for each completed sample in order using
the Studio package. They print solver outputs. Use the JSON report for
client-side formulas and verification results.

Editor shortcuts
----------------

For a sweep or optimization, start with **Study type**. To use the
specialized editor workflows, select **New from current model** and
expand **Open in the 2D editor** or **Open in the 3D editor** at the
bottom of Parameters. These actions leave the
builder and use the original editor inputs. Save any changes first.

* **Sweep and inspect fields** opens the editor controls for a tracked optical sweep
  in 2D or a series of field solutions in 3D. Choose **Solver** to return
  to a single solve.
* **Compare design candidates** opens adaptive searches, constraint comparisons and,
  for supported models, sensitivity analysis.

Keep, publish and share
-----------------------

* **Keep in project** stores up to twelve named study snapshots. Save the
  project as an ``.ofem`` file. Open **Create study → Project studies** to
  restore one. Change the name to keep a separate version. Each snapshot
  retains its original model even when the editor geometry changes.
* **Publish to gallery** adds a private copy to **Studies → My studies**
  in this browser on this server address. Choose **Open study** to
  change the setup or **Save a copy** to keep an alternative.
* **Export study** writes an ``.ofstudy`` file. In another Studio session,
  choose **Import study** on the home page and select **Edit study** to save a copy.
  Study files contain inputs and measurement definitions. Export computed
  values separately with **Export CSV**.

Share an editable YAML study
----------------------------

Choose **YAML** beside **Export**. The file contains the same versioned
plan as the JSON-based ``.ofstudy`` file, including the source model, axes,
measurements and dashboard. **Import study** accepts either format. Use
one YAML document under 4 MB with unique keys, standard scalar types and
no aliases. A YAML study contains inputs only. Share results separately.

Start with :download:`Bracket topology optimization <bracket-topology.yaml>`
or export the study from the gallery. Change the title and edit the
following part of the file. Keep the rest of the exported
document, including ``source``, intact.

.. code-block:: yaml

   topology:
     fill: 35
     radius: 1.1
     face: z_max
     flux: 1000000

Here ``fill`` is a percentage and ``radius`` is in µm. The heat flux
and face apply only to thermal designs. Leave the iteration axis starting
at zero and use one more sample than the upper bound. Reimport the file
and check **Edit study** before running. For gallery authoring, an
attached plan inherits its source from the surrounding example.
See :doc:`developers` for the catalog format.

Built-in studies
----------------

Select **Studies** on the home page. Filter by method or physics and
search for a model, input or monitor. Each card shows the method,
sample count and primary monitor. It opens the workspace directly.
Use **Edit study → Solve one sample** to check one model or **Start run** in the top
right to compute the full series. Open **Samples** and select
a chart point, grid cell or table row to inspect its geometry and readings.

In the designer, the left toolbar shows or hides **Parameters** and **Monitors**.
In **Samples**, the model and results share one workspace. Use the expand icon beside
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
   * - Adjoint splitter design
     - 17
     - Optimize each fill cap with the port adjoint and compare worst target miss.
   * - Resolve a defect resonance
     - 33
     - Inspect the adaptive wavelength distribution around the cavity response.
   * - Thermo-optic bias search
     - 21
     - Seek a bias that produces 295 K while tracking the first mode.
   * - Detector throughput
     - 25
     - Count particles crossing the detector as inlet speed increases.
   * - Optical tuning by a ring heater
     - 21
     - Inspect the mode index as the heater load increases.
   * - Push-pull voltage symmetry
     - 33
     - Compare opposite bias voltages on the two domains.
   * - Light-driven expansion
     - 19
     - Compare peak displacement and temperature versus irradiance.
   * - Cooling a buried die
     - 21
     - Follow die temperature under increasing volumetric heating.
   * - Sphere scattering and energy balance
     - 17
     - Inspect the cross section alongside an energy mismatch threshold of 1%.
