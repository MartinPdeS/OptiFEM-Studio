Draw a project from scratch
===========================

Select **New 2D drawing** on the workspace home screen or bookmark
``http://127.0.0.1:8050/?editor`` to open a blank 4 µm by 3 µm domain. The optical model
is enabled and the first solve waits for **Solve**. For a first
calculation, select **Rectangle**, click the canvas to place it, then choose **Solve**.

**Geometry** draws the shapes and cuts from your project. The grid and
region labels start hidden. Use **Toggle grid** and **Toggle region
labels** on the canvas to show them. Snapping works with the grid hidden.
Shapes with matching material properties share a fill color. Each shape
remains independently editable. Changing a region's heat source leaves
its material color unchanged.

#. In **Domain**, set the dimensions and background index. The origin
   is at the center with positive y upwards.
#. Choose **Rectangle**, **Circle** or **Ellipse** and drag on the canvas.
   Click once for a default size. For **Polygon**, click 3–16 vertices
   in perimeter order and click the first again to close. Polygons must
   be convex. With **Snap** on, an amber ring marks the next vertex.
   Hover over an edge to reveal its endpoints and midpoint. Curves show
   their center and four axis points. Dashed amber guides align vertices
   horizontally or vertically. The first point turns green when clicking
   will close the polygon. Hold Alt for free placement, press Backspace
   to remove the last vertex or Escape to cancel.
#. Select an object on the canvas or in the tree.
   Drag inside a shape to move it. Hold Shift after starting the drag to
   constrain movement to one axis. Drag a midpoint handle to resize the
   selection while keeping the opposite edge fixed. A circle keeps its
   aspect ratio. Zoom in if the selection is too small to show handles.
   Hold Command on macOS or Ctrl on Windows or Linux and drag a corner
   to resize. On touchscreens, drag the corner directly.
   Center, reflect or rotate the selection with the buttons below its
   name. Arrow keys move the selected shape by 1 nm, or 10 nm with Shift.
   Press F to fit the view. The desktop sidebar stays fixed across tabs.
   Drag the inner edge to resize it or double-click the edge to reset its width.
   Use the bottom arrow or Shift+F to minimize or restore the inspector.
   Mesh remembers its own open state. Click the active measurement tab to
   collapse its drawer independently.
   **Duplicate** creates a copy and Ctrl/Cmd+Z undoes an edit.
#. Each new layer replaces earlier materials where they overlap.
   To cut a hole, draw a circle after the layer and choose **Subtract**
   under **Combine**. **Union** and **Intersect** also modify the
   preceding layer and use its material. Operations apply in order.
#. Select the equations in **Physics**. Open **Materials → Material library → My templates** to
   save a named template in this browser. In **Materials**, select the
   background or a layer and choose **Assign a copy**. Shift-click
   multiple layers to assign the same template to each one. Changes
   to a template leave existing copies unchanged.
   In **Physics → Boundaries**, set the conditions on the four outer sides.
#. Choose **Mesh** to inspect fitted triangles. Refine the resolution
   until curved interfaces and gaps are resolved. **Solver** sets the
   optical wavelength, number of modes, target index and field order.
#. Choose **Solve**. Switch quantities in **Results** and click a
   triangle to inspect its cell value. **Pin profile** retains a comparison
   curve while you edit and solve again. Its dashed line is visible when
   the field, direction and axis length match. **CSV** writes
   centroid coordinates in µm and field samples for each triangle.

**Save** downloads an .ofem project with solved results. **Open** restores
the drawing and datasets. **New** starts an empty project. Drop an
archive on the home screen to open it.

**Keep locally** saves an editable drawing in this browser on this host
and port. Click the OptiFEM logo to access saved models. Click **Keep locally**
again after editing to update the same copy. Clearing site data removes
these copies. Save an archive for a portable backup.

Tune a design
^^^^^^^^^^^^^

#. Select a region. Use **Make a parameter** to bind a dimension.
   Studio creates a named length in µm. Keep expressions for dependent
   dimensions in the parameter editor.
#. Solve a baseline. Open **Results → Simulation inputs** to inspect the
   saved values. Choose **Keep as reference** to compare a later solution.
#. Edit the model and solve again for a single change. To explore a range,
   use **Create study**, select a parameter and set its bounds and sample count.
   Check the model if an edit fails validation. Use **Queue → Add current model**
   to keep a copy. In 3D, you can also name the study under **Runs → Configurations** and
   press **+**.

**Runs** marks earlier inputs. In 2D, selecting a run loads
the saved inputs and result. In 3D, selecting a run displays a snapshot
until you restore its inputs. Returning to identical inputs can reuse a
saved result in the current project. **Solve** explicitly recomputes.
After an edit the previous compatible solution can appear beside the
new one automatically. In 3D the percentage view divides the signed
nodal difference by the peak absolute reference value. A zero reference
peak has no percentage view.

Inspect the mesh and field
^^^^^^^^^^^^^^^^^^^^^^^^^^

Open **Mesh** and choose **Coarse**, **Medium**, **Fine** or **Extra Fine** under
the model. Click a triangle to refine its region with **+** and **−**.
Use the sidebar for resolution, quality and convergence controls.
Studio updates the mesh automatically. Steady 2D heat and electrical presets request 24, 64, 128 or 256 intervals
on the longer side. In **Current bottleneck** this gives 20,480 triangles
on Fine and 81,920 on Extra Fine. The fitted geometry determines the actual
count. Flow and optical presets use smaller grids. If the requested density
exceeds the preview budget, Studio shows the reduced resolution before solving.

.. rubric:: Adaptive 2D meshes

For an optical guide choose **Mesh → Adaptive**, set the percentage
target and solve. Each tracked real effective index must change by
at most that percentage of its finer value on two consecutive steps.
Open **Verification → Mesh convergence → Breakdown** to see
which mode limits the study. Selecting **Mode splitting** checks the
gap itself. Mesh stability alone cannot rule out a boundary effect.

For separated circular or elliptical inclusions, **Adaptive** can fit
triangles directly to sampled outlines and grade the spacing away from
them. Optical studies also use the wavelength in each material and its
absorption length scale. Inspect both sides of narrow gaps before solving.
Overlapping outlines and unsupported shapes retain the fitted grid path.

Open **Particle flow cell**, select **Mesh → Adaptive**, choose **Standard**
and press **Solve**. Open **Verification → Mesh convergence** to compare the
element count, pressure drop and particle sensitivity. To return to a
fixed grid, select Coarse, Medium, Fine or Extra Fine.

Studio tries up to four meshes by default. **Maximum meshes** accepts 3–10. Preview (5%), Standard (1%), High (0.1%)
and Research (0.01%) set the allowed change over two successive refinements.
Enter another percentage in **Change target** as needed. A smaller target
can exhaust the mesh budget. These percentages measure sensitivity to
discretization. They do not bound the error against a physical reference.

* Steady electrical and thermal models use flux jumps to refine regions.
* Optical models follow modes by field overlap and monitor all tracked
  real indices by default. A loss of tracking confidence stops the study.
* Channels use velocity, shear, pressure and available transport fields.
  The change includes mean and peak speed, even when pressure is prescribed.
  Deterministic path differences are normalized by domain dimensions and
  detector times by duration. A changed set of crossings counts as 100%.
  Brownian paths require separate ensemble checks. For extruded channels
  the depth discretization stays fixed.
* Custom equations use changes in the first field's mean by default.
  Other available observables can be selected in **Checks**.
* Transient heat uses final peak temperature. For heat and startup flow,
  Studio also tests smaller time steps on the last accepted mesh. The
  original playback is preserved. If the time check fails, increase the
  step count in **Solver** and solve again.

For optics, flow, transient heat and custom equations, Studio alternates
local strip bisection and global refinement when the engine supports
strip selection. Earlier engines use global refinement. The **Refinement
indicator** shows relative field variation on the final mesh where
available. Its maximum of 100% marks a refinement priority.

The gallery uses offline reference solves. Its planar field images
interpolate area-weighted cell samples within each material, keeping
interfaces separate. Select **Mesh** for the actual grid of the open model.

In 3D, select a layer name under
**Local refinement** to highlight it in **Elements**. The reset arrow
appears beside regions with a manual spacing.

**Mesh quality** shows the element and node counts, the distribution
of mean ratios and how many elements fall below 0.1. Hover over a
histogram bin to read its count in the status bar.

On supported engines, Studio first moves free interior vertices and swaps
triangle diagonals inside a single material. These automatic passes keep
the fitted interface edges and triangle count unchanged.

Red outlines mark triangles below 0.1. **Refine highlighted** bisects
their longest edges and splits neighbours that share those edges. This
keeps the mesh conforming without extending grid strips across the domain.
Studio repairs the children and discards a split if the minimum drops
or the number of triangles below 0.1 increases. If the mesh stays the
same, try a different base density or refine the nearby region.
Selecting a density preset resets these passes.

Select a triangle in **Mesh** for its area, quality and node numbers.
In 3D, choose **Quality** and move a **Section** through the mesh to
check the shape of interior tetrahedra. Mesh warnings are preliminary
and cannot establish convergence.

In both editors, **Results** lists the available fields and their units.
The minimum and maximum describe the selected field across the domain.
To sample either location, open **Probes** and choose **Probe minimum**
or **Probe maximum**. The values in Fields stay unchanged when you
adjust the plot's color limits. Scroll
past the measurements to review solution metrics and equations.

In both editors, drag either handle on the colorbar to adjust contrast.
Click a number to enter an exact limit in the displayed unit. Double-click
the bar or choose **Auto range** to reset it. The histogram shows sample
counts on a square-root scale. Hover over the field to see its value
in the footer and a marker on the scale. In 2D the reading comes from
the solved cell, even when smoothing is on. The default palette uses
Inferno for temperature, Magma for intensity and Balance for signed fields.

Open **Twin heaters** and solve. In **Plot**, switch off
**Smooth within materials** to see individual cells. Turn on **Streamlines**
to follow the heat flux. **Whole domain** places starting points in gaps
between existing paths. Color shows vector magnitude and moving arrowheads
indicate direction at an illustrative speed. Turn **Arrows** back on to
compare individual vectors.

In the **Streamlines** card, choose **Line**, **Boundary edge** or **Probe**
to trace from a particular location. Adjust **Line density** for coverage.
**Minimum magnitude** stops paths below a percentage of the peak cell
vector magnitude. Paths follow the field in both directions from each
starting point and stop when they leave the mesh or reach stagnant flow.
For a numerical measurement, open
**Integrals** and select a region. The mean is weighted by triangle area.

**Cell contours** outlines ten color bands of the raw triangle data.
**Smooth within materials** recovers nodal values with area weights
and interpolates them inside each triangle using WebGL 2. Each material
has its own values at a shared vertex. Choose **Isolines** to follow
constant values on that map. **Label isolines** adds spaced readings. Smoothing changes the displayed peaks.
Probes, profiles and the **Publish** vector figure retain cell values.

Choose **Publish** for an SVG, PNG or printable figure. Select
**Mesh and field** to show the triangulation alongside the result.
SVG and PNG support transparent backgrounds. Use **Print / PDF** to
save a PDF through the browser.

Open **Measure → Profile**. Move across the graph to locate the
sample on the field. Hover over the field to track the nearest position
along the cut. Choose **Probes → Place probe** and click once to move a straight cut.
For transient studies, **Time history** plots the probe across frames.
Click the trace to jump to a frame. The peak slope is the largest change
in maximum cell temperature between saved frames divided by the time step.
Press Escape to cancel placement. For a bent cut, choose
**Draw path** and click at least two points. Each additional click extends
the path. The graph and CSV use distance from the first point in µm.
Each segment retains its cell value. A path on an interface can sample
either side. **Restart** clears the vertices. Click **Draw path** again
to return to straight cuts. Save an **.ofem** archive to keep the path (up to 256 vertices),
contours and color limits. Changing the domain size clears the path.

Compare two runs
^^^^^^^^^^^^^^^^

Editing the model or solving again replaces the temporary result.
Choose **Keep as reference** first to retain one baseline. Samples
from a sweep or queue stay together for the current study.

#. Open **Directional coupler**, run the study and choose **Keep as reference**. In **Geometry**, set **Rail 1** center x to −0.55 µm.
#. Run again. Both maps share a color range, zoom and probe. Choose
   **Probes → Place probe** and click either map or enter x and y to compare values at the same physical position.
   Each mesh supplies its own cell value. At a shared edge, either adjacent
   cell may be selected. The **Probes** drawer shows current minus reference.
   Choose **Swipe** to drag a divider between aligned maps. **Δ field**
   subtracts at current cell centers. **Δ / peak (%)** divides the difference
   by the largest absolute reference sample and requires a nonzero peak.
#. Click the line profile to move the probe along the cut. Switch between
   horizontal and vertical cuts. The profile download includes the start
   and end of each cell segment in µm and the sampled value for each run.
   **PNG** exports the current canvas or both maps together.

The comparison requires equal domain dimensions and a field with the same
name and units. For optical fields, verify mode identity before interpreting
differences. The solver ranks modes independently and normalizes each
mode to its own peak. **Log** uses a floor of one millionth of the maximum
for nonnegative fields. The probe and CSV retain the original values.
Reference runs remain in memory until cleared or the project closes.

For electrostatics, stored energy per depth integrates half the product
of the electric field and displacement over the section. For two imposed
voltages without an additional current source, Studio divides the squared
voltage difference by Joule power per depth to obtain resistance times
depth in Ω m. Divide by the physical depth in meters to obtain ohms.
A nodal temperature peak can exceed the highest cell average.

Explore the example library
^^^^^^^^^^^^^^^^^^^^^^^^^^^

Search the home gallery by name, physics or field.
Use **2D** or **3D** to narrow the results. A card opens an editable
model, except for **EME cavity**, which opens the guided studio.
Choose **Mesh** to see how the geometry is discretized, then
run the model. Use the comparisons below to explore the results.
In the 2D editor, Ctrl/Cmd+K opens a searchable list of tools,
including **Parameters** and **Export Python**. Search by object name to
select a shape. With editable regions selected, search for a compatible
material to apply it to the selection. Hover over an assignment in
**Materials** to locate matching regions on the canvas.

Double-click a shape or dimension in **Geometry** to edit a measurement
in place. For example, enter 250 nm for a width displayed in µm and
press Enter to store 0.25 µm. Escape cancels the edit. Right-click a
shape for material assignment, local refinement and geometry actions.

After an adaptive solve, open **Convergence** in **Results** to compare
the measured changes between meshes with the chosen target. Small
changes alone cannot establish the absolute error of the solution.

Five experiments to try
"""""""""""""""""""""""

* **Drifting plume** — Solve the tracer equation. In **Physics →
  Edit equations**, change **Drift bx** from 0.008 m/s to zero and apply.
  Solve again to see the plume move closer to the injector.
* **Diffusion relay** — Compare **Pump** and **Signal**. The second
  field spreads farther from each source. Set the coupling in the
  Signal equation to zero to switch off the signal.
* **Dielectric bowtie** — Inspect the mesh between the tips. Move the
  right triangle's center from 0.81 to 1.17 µm along x. Compare the
  electric field in the gap. Sharp-tip peaks depend on mesh resolution.
* **Bragg reflector** — Three layers of index 2 are each 0.125 µm
  thick, with 0.25 µm gaps of index 1. At a vacuum wavelength of
  1 µm each has a quarter wavelength of optical thickness. Change
  the wavelength to 1.4 µm. On the supplied grid, reflected power
  drops from about 93% to 58% of incident power.
* **Thermal vias** — Reduce each pillar's conductivity from 80 to
  1.4 W/(m·K), matching the background. With the base held at
  293.15 K, the peak rises from about 299 K to 315 K on this mesh.

More models by topic
""""""""""""""""""""

* **Photonics** — Compare the silicon strip with a 100 nm slot or
  switch between the two modes of the directional coupler.
* **Fibers** — Move the cores in the twin-core fiber and compare
  the two effective indices. Inspect the radial confinement of the
  ring-core and step-index examples.
* **Coupled** — Change the voltage on the heated or Pockels strip.
  Compare temperature, electric field and mode index as applicable.
* **Thermal** — Change the volume heat source in the buried heater
  or one of the twin heaters and probe the temperature.
* **Electrical** — Change the relative permittivity of the dielectric
  inclusion and inspect the electric field at the interface.
* **Propagation** — Inspect the port powers of an EME cavity as its
  length changes.

The library images are cropped previews of the default solutions.
Each field uses its own linear color range. Use the result color bar
and probe for quantitative comparisons. The guided workspace at ``/examples`` provides six studies using the same
archive format.

Experiments to try
^^^^^^^^^^^^^^^^^^

Search the home gallery for the models below.
The models use illustrative coefficients and a mesh chosen for quick
exploration. Refine the mesh and increase the domain before drawing
quantitative conclusions, especially for small mode splittings.

* **Three-guide array** — Run the three modes and look for the one
  with a dim center rail. In **Parameters**, increase the gap from
  160 to 300 nm. Compare the spread of the three effective indices.
* **Rib waveguide** — Change the slab thickness while keeping the
  total ridge height constant. Compare confinement with **Trapezoidal
  strip** to explore the effect of sidewall shape.
* **Lossy overlay** — Record the imaginary effective index, then
  set the film extinction coefficient to zero. In **Biaxial guide**,
  vary the xy entry and inspect the transverse electric vectors.
  **Nitride at 780 nm** uses dispersive core and cladding indices.
* **Air-hole fiber** — Adjust all six holes through the diameter
  parameter. The center is doped. The finite outer wall limits
  interpretation of cladding modes and leakage.
* **Seven-core fiber** — Compare the four returned modes across the
  hexagonal cluster. **Elliptical fiber**, **Graded-index fiber** and
  **Trench-assisted fiber** explore the effects of core shape, six
  stepped index shells and a depressed annulus.
* **Thermal crosstalk** — Set the heated rail's volume source to zero
  for a baseline. Compare the two modes before and after heating.
  **Ring-heated guide** places the heater around the core instead.
* **Push-pull modulator** — The two rails have opposite Pockels
  coefficients. Change the left boundary from +8 V to −8 V and compare
  the field distribution on each rail. This is a cross section.
  A device transmission prediction would also require propagation.
* **Current bottleneck** and **Resistive plug** — Switch between
  potential, Joule heating and temperature. Compare a narrow conducting
  neck with a lower-conductivity segment of constant width.
* **Heat spreader** and **Thermal barrier** — Change the conductivity
  of the intermediate layer and probe the temperature drop.
  **Annular heater** uses four cooled edges. **Convection cooling**
  exposes the top film coefficient.
* **Layered capacitor** — Make a horizontal cut through the stack.
  Compare electric field magnitudes with the inverse permittivities.
  **Dielectric dimer**, **Dielectric shell** and **Tilted inclusion**
  show how a gap, a cavity and sharp corners redistribute the field.
  Check mesh sensitivity near the corners.

Working with projects
^^^^^^^^^^^^^^^^^^^^^

Open projects side by side in separate tabs. Edit the active drawing's
name in its tab. The keyboard button
lists shortcuts. Save each project before refreshing the page.
Studio serves the compiled React application and plots locally. Node.js
is only needed to rebuild the frontend.

Choose **Create study → Open in the 2D editor → Sweep and inspect fields**. Set a variable, start, stop and sample count, then
click **Run sweep** in the top bar. Each sample solves a copy of the drawing. During an optical sweep, Studio
:doc:`tracks modal branches by field overlap <engineering>`. Check the
field shapes when two effective indices approach one another.
Use **Stop** to interrupt an editor calculation. Completed sweep samples
remain available for CSV export until the next edit or sweep.

Edit a parameterized coupler
^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Open **Directional coupler** and select **Parameters**. Define the
following quantities. Definitions can appear in any order. Studio flags
circular dependencies before applying changes.

.. code-block:: text

   width = 500 nm
   gap = 160 nm
   pitch = width + gap

Bind both rail widths to ``width``. Set the **Center x** expressions to
``-pitch / 2`` and ``pitch / 2``, then choose **Apply parameters**.
The centers should now be at −0.33 and +0.33 µm. Change just the gap
to 320 nm and check that each rail moves outwards by 80 nm. Clear an
expression to edit its dimension directly. These constraints link
dimensions by arithmetic expressions. Length units include nm, µm,
mm and m.

You can also bind the domain width to ``10 * pitch``. Extruding preserves
the expressions for width, height and both center coordinates. Set the
third center coordinate in 3D using a length expression. In **Studies**,
select **Parameter · gap** for a sweep. Each step recalculates pitch,
rail positions and domain width. Only independent literal lengths appear
as sweep inputs.

* Shift-click regions or drag a selection box. Use **Group** to select
  them together and repeat the action to ungroup. Copy, paste or create
  a rectangular or circular array. Circular copies retain their orientation.
* Drag the rotation handle to turn a region. Free rotation converts a
  rectangle to a polygon and approximates an ellipse with 16 vertices.
  Check the resulting mesh before interpreting interface fields.
* Set a guide intersection in µm with **+ Guides**. Use the ruler to
  measure a separation. Select a region to show layer operations above the canvas.
  The eye and lock controls affect drawing only. Hidden shapes still
  contribute to the solve.
* Select **Boundaries** and click an outer edge to inspect its conditions.
  Optical mirror choices are available on the left and bottom edges.

Choose materials
^^^^^^^^^^^^^^^^

In **Materials**, select one rail and Shift-click the other.
Open the :doc:`material library <materials>`, search for silicon, inspect
its wavelength range and choose **Assign to 2 regions**. Change the study wavelength
to update the real refractive index. The library links to sources including
the `silicon fit by Salzberg and Villa <https://refractiveindex.info/?shelf=main&book=Si&page=Salzberg>`_
and `fused silica fit by Malitson <https://refractiveindex.info/?shelf=main&book=SiO2&page=Malitson>`_.
Review the separate extinction coefficient and all thermal and electrical
properties for your sample. Favorites and custom materials are local
to the browser.

For isotropic loss, enter the extinction coefficient κ in the complex
index n + iκ. For anisotropy, enter a real symmetric positive definite
relative permittivity tensor in the simulation axes. Its six independent
entries are dimensionless.

Queue and reproduce studies
^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Press Ctrl/Cmd+K for **Commands**. Choose **Queue configuration** to
capture the current inputs. Edit the gap and queue another configuration.
**Start queue** runs them in sequence. In **Runs**, select a row to
inspect a completed calculation. **Diagnostics** reports mesh quality,
system size and available residuals. A single residual gives only the
final value. Iteration histories are available for the subspace solver.

Use **Swap panels** and **Shortcut settings** in the command palette to
customize the editor. Studio keeps recovery copies of unsaved drawings in
browser storage. Run history, queued studies and computed fields live
in the open tab. Save an archive for later editing.

**Export Python** downloads a script that calls ``optifem_studio.builder.calculate``
with the resolved geometry and material properties. Run it with the same
Studio and OptiFEM versions to print metrics and write ``optifem-fields.csv`` in the
working directory. If you change parameters or wavelength, re-export
from Studio to refresh the resolved dimensions and dispersive indices.

Inspect and export fields
^^^^^^^^^^^^^^^^^^^^^^^^^

Open **Biaxial guide**, solve and choose **Results → E → x → Real**.
Choose **Mode 2** to inspect the other solution. The field selector keeps
the same quantity and component across modes. Selecting a field or changing
the phase uses stored complex samples without launching a solve.

* **E** and **H** show electric and magnetic fields. **Norm** gives the
  vector norm. Select x, y or z for magnitude, signed real or imaginary
  part, or phase in radians. **Phase** wraps at ±π. The display uses zero
  for a zero phasor where the phase is undefined.
* **Real** starts at zero degrees. Press **Play phase** or drag the angle
  to display the real part of the phasor multiplied by exp(−iθ). At 90°
  this is the imaginary part. The color range stays fixed through the cycle.
* **S** is the time-averaged Poynting vector ½ Re(E × H*), in W/m².
  **Intensity** is ``|E|²`` in V²/m². **Energy** is the cycle-averaged
  electromagnetic energy density in J/m³ for supported lossless,
  nondispersive models. It includes both electric and magnetic terms.
* The polarization ellipse shows transverse E at the last probe cell or
  the cell of peak ``|E|``. TE and TM report the x and y shares of integrated
  transverse electric intensity. These are polarization indicators for
  hybrid modes. Confinement gives the fraction of integrated ``|E|²`` in all
  non-background regions.
* The download icon beside the field name exports the displayed component
  and angle at each cell centroid. Coordinates are in µm. Use **Probes**,
  **Profile** and **Integrals** for local measurements.

The eigenmode solver chooses the overall complex phase and normalization.
Absolute amplitudes, power flow and energy density use this normalization.
Check phase alignment and mode identity before subtracting independent
solutions. In particular, a sign flip can represent the same mode.

Select a field in **Results**. The first buttons above the viewport
switch views in place. Press Escape to return to **Map**.

* On **Map**, select **Probes → Place probe** to sample one point. Toggle **Arrows**,
  **Streamlines** or **Mesh** to overlay the available layers. Use the
  sliders icon for color and contour settings. For a line cut, open
  **Profile → Draw path** and pick two or more points.
* **Surface** plots a scalar as height over the cross section using WebGL 2.
  Rotate it by dragging. The surface samples triangles on a grid with 224
  points along the longer axis. **Interpolate** uses area-weighted nodal
  averages and can blur jumps at interfaces.
* For optical modes, **Vectors** shows transverse E or H arrows. Play the
  phase or adjust it manually. Arrow lengths are scaled for display and
  the overall phase is arbitrary.
* With two compatible fields in comparison, **Δ field** subtracts the
  reference. **Δ / peak (%)** normalizes by its peak absolute value.
  **Δ / local (%)** uses the local absolute reference on a common grid,
  masking samples at or below one billionth of the peak.
* Find particle paths and detector crossings in **Publish**.
* In **Surface** and **3D paths**, rotate the plot first. Choose **Export**
  beside the camera controls to save the current angle as a PNG.
* For maps and surfaces with time or phase playback, **3D paths** and
  optical **Vectors**, choose **Animated GIF** or **Video**. Each has
  its own frame rate selector from 5 to 30 fps, initially set to 10 fps.
  The animation covers one cycle or time history in three seconds.
  The menu shows MP4 or WebM depending on browser support.
* In **Surface**, **Vectors** or **Δ / local (%)**, open **Export** to save
  the viewport as **SVG**. Raster maps and WebGL surfaces can appear as
  embedded images. **Vectors** also offers **Animated SVG**.
  **Print / PDF** opens the browser print dialog.
  Choose landscape and enable background graphics for a dark theme.

Time-dependent heat transfer
^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Open **Heat pulses** from the home screen. In **Results**, press **Play**
or drag the time slider. Step one frame at a time, reverse the playback
order or loop the playback. Video export records one forward pass. The initially hotter spot on the left cools
faster. Both temperature and heat flux use a fixed colour range across
time for each field. Domain limits and probes follow the current frame.
Saving an .ofem archive keeps the time history and selected frame.

To use another 2D heat model, enable heat transfer alone and choose
**Solver → Transient**. Set the duration in ns and adjust the number
of equal steps. In **Physics**, set the initial temperature in K.
**Two pulses** adds Gaussian peaks of 100 K and 60 K to that baseline.
The spots scale with the domain. In the 6 × 3 µm example their centres
are at x = ±1.4 µm on the midline, with respective 1/e radii of 0.32
and 0.70 µm.

Insulated edges are allowed on all four sides. Prescribed temperatures
apply from the initial frame. Check each region's volumetric heat capacity
in **Materials**. The default is 2 × 10⁶ J/(m³ K). Use **Material library → My templates**
to define a different value. Sources and material properties stay constant.
The solver uses Crank–Nicolson for the insulated two-pulse profile and
backward Euler otherwise. Refine both the mesh and the time steps to
check convergence. Storage is limited to 200 steps and 1.5 million
triangle samples per field across all frames. These studies require
an OptiFEM installation with ``ThermalSolver.transient_problem``.

Coupling and limits
^^^^^^^^^^^^^^^^^^^

Electrostatics and DC conduction are alternative steady models. Choose
DC current and heat transfer for Joule heating. Conductivity must be
positive in every conducting-model region. Volume heating in W/m³ adds
to the DC source. Insulated faces have zero flux. A prescribed flux is
positive inward. Convection uses the specified ambient temperature.
Each static field needs a fixed value or a positive convection term.
Adjacent fixed faces must agree at shared corners.

Optical modes use the same mesh with thermal shifts relative to 293.15 K
and an optional lab-frame r₁₁ in pm/V. All other Pockels components are
zero. Left and bottom optical walls can be electric or magnetic. The
right and top walls are electric. The optical modes receive the steady fields without feeding back.
The editor supports up to 24 shapes. Non-optical studies allow 4–2,048
long-axis subdivisions. The :doc:`resource budget <resources>` limits
triangles by available memory and physics. Curved interfaces use straight segments.

Edit a crystal
^^^^^^^^^^^^^^

Open **Biaxial guide → Materials → Crystal**. Under **Optical properties**
the left column gives the diagonal entries of the relative permittivity
tensor. The right column gives the three independent off-diagonal entries.
These quantities are dimensionless. Change εxy from 0.26 to 0.12 and press
Enter. Studio updates εyx to match and rejects changes that would make the
tensor non-positive-definite. Solve again and compare the two effective
indices and field components. This edits the assigned region only. To
keep a starting result, choose **Keep as reference** before editing.

Plan a 2D optical solve
^^^^^^^^^^^^^^^^^^^^^^^

Open **Mesh → Resource limits**. The preview reports estimated peak memory,
the available per-job budget, a rough single-thread solve time and the
triangle count that fits. Studio uses 40% of currently available RAM by
default. Set **Available RAM share** from 5 to 80% to override this for the
project. If RAM cannot be queried, Studio assumes 2 GiB available. Leave
room for other applications and simultaneous solves.

The optical resolution input accepts 4–2,048 long-axis intervals. The
actual triangle limit depends on free RAM, field order and the number
of requested modes. A density request above budget is reduced in the
preview. Raising the budget allows a subsequent higher resolution request.
A solve checks memory again and can decline a mesh if less RAM is available.
No mesh is silently coarsened at solve time.

To reproduce the reference workload, run
``python tools/optical_benchmark.py`` from the checkout. This solves for
one linear mode at 1,550 nm on a 500 × 220 nm silicon strip in a 4 × 4 µm
domain. Each target uses a fresh process. Times exclude meshing and
browser transfer. Peak resident memory is sampled every 50 ms.

On one arm64 Mac with OptiFEM 0.29.0, single runs at 50,880 and 100,800
triangles took 10.4 and 32.5 seconds and peaked at 863 and 1,576 MiB.
The memory watchdog stopped the 250,000 and 500,000 targets. These
measurements provide planning estimates only. Geometry, matrix fill,
convergence and hardware can substantially change the cost. Check mesh
convergence separately before relying on a result.

Refine and compare a region
^^^^^^^^^^^^^^^^^^^^^^^^^^^

Open **Current bottleneck**, solve, choose **Keep as reference**, select **Neck** in **Geometry** and switch to **Mesh**.
Use **+** to double the subdivisions across the neck. The structured
grid extends these lines across the domain, so nearby regions also gain
triangles. Overlapping refinements use the largest factor. If a change
exceeds the preview budget, the previous mesh stays visible.

Solve again and compare the same quantity in both runs. **Δ field**
subtracts the reference value sampled at each current triangle's centroid.
The percentage view divides the difference by the largest absolute
reference value across the entire field. It is undefined for an all-zero
reference. Differences between meshes include sampling effects.

In **Heat pulses**, open **Probes** and click **Probe maximum** to probe the hottest cell in
the displayed frame. Play the study to track that fixed location through
time. Video export requires a browser with canvas recording support.


Formula car wind tunnel
^^^^^^^^^^^^^^^^^^^^^^^

Open **Formula car wind tunnel** and solve to follow air around a miniature
open-wheel car. Play the tracers to see the velocity distribution in the
steady solution. In **Studies**, open **Formula car drag and lift** to
compare eight peak inlet speeds from 20 to 90 mm/s.

In **Physics**, **Measure drag and lift** enables the symmetric viscous
stress formulation and sums the fluid forces on all internal obstacle
boundaries. Keep every obstacle clear of the tunnel walls. Positive drag
acts downstream and positive lift acts upward. The forces are in µN per
metre of out-of-plane span. The section drag coefficient divides drag per
span by half the air density times peak inlet speed squared times the
overall projected height.

This confined 2D experiment uses a parabolic inlet, stationary wheels and
fixed walls. Its coefficient does not predict full-scale racing drag.
Use **Checks** to compare meshes, especially before interpreting lift
or changing the gap below the car.

Channel viscosity
^^^^^^^^^^^^^^^^^

For finite-element channels, open **Materials → Viscosity model**.
**Carreau** uses the zero-shear viscosity, relaxation time and flow
index with a zero high-shear limit. **Mixing length** adds an algebraic
eddy viscosity using a constant length. For **LES · Smagorinsky**,
choose **Finite depth** in Physics and **Startup** in Solver first.
Changing back to steady or planar flow resets LES to constant viscosity.
The wake and turbulent mean solvers have their own closures.
Check time and grid resolution before interpreting turbulent structures.
Studio tracers remain one-way. Two-way particle feedback is available
through the engine API.

Edit vertices and exchange layouts
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Select a polygon and drag a circular vertex handle or a straight edge.
The other vertices stay fixed. Studio keeps the last convex outline
inside the domain. Release bound dimensions before editing the perimeter.
With snapping enabled, new polygon segments can target centers, straight
edge intersections, circle–circle and line–ellipse intersections and tangent points from
the previous vertex to a circle or ellipse. Hold Alt to bypass snapping.

Use **Ctrl+K** or **Command+K** and select **Export GDSII**. Export
writes a single cell of visible independent rectangles and convex
polygons on a 1 nm grid. Use up to 24 boundaries of 3–16 vertices.
Imported names of the form **Layer 42 · 1** retain layer 42. Other
profiles receive sequential layer numbers. Datatype is zero. Boolean
groups and curves require conversion before export. Reopen the file
with **Open** to check dimensions. Import recenters the layout and
creates a fresh model without material or boundary assignments.

Optical precision and figure panels
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Select two modes in **Solver** to see the absolute difference in their real
effective indices and the beat length for resolved pairs. Select **Mode
splitting** in the accuracy check to refine both fields together. The
percentage describes a change between meshes. For nearly equal indices
check the absolute gap in the engine before interpreting relative changes.

With a compatible engine, **Cubic** increases the vector field degree.
Memory and timing estimates extrapolate from lower orders. Adaptive
quadratic and cubic optical studies on separated ellipses and circles can
also use curved interfaces. Check for **Optical interfaces** in the
metrics. Coupled temperature and bias fields retain the original geometry.
The display still uses straight triangles for selection.

In **Publish**, capture two to six figure panels. Give each a title and
an optional legend before choosing the column count and exporting the PNG.
The legend can describe the sample, wavelength or operating condition.
