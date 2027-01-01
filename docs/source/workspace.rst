Workspace and project files
===========================

In **Geometry**, select a region in the list or on the canvas to edit its properties.
An eye hides a shape in the viewport while keeping it in the mesh.
Open **Checks** before solving and after meshing. Geometry checks,
missing references and sampling warnings help identify input problems.
The six-interval wavelength and half-wavelength absorber checks are
heuristics. They do not measure numerical error. Resource estimates depend
on the study. A worker peak is a measurement from a completed run.

Hover over a control or focus it with the keyboard to see what it changes
in the bottom bar. Both editors have the same three activity tabs.

* **Console** shows time-stamped solver progress, completions and errors.
* **Queue** takes a snapshot with **Add current model**. Edit the design
  and add another snapshot, then select **Start queue**. Each snapshot
  runs one solve with its own inputs. Review completed solutions in
  **Runs**. Stopping keeps unfinished snapshots available for another run.
* **Diagnostics** shows model issues and numerical evidence from the
  current mesh or solution. Use a review action to reach the relevant
  settings. Open **Results → Solution quality** for verification and refinement studies.

Select the active tab again or press Escape to minimize it. Drag the
upper edge to resize. The panel shares the settings column on desktop
and opens above the footer when space is limited. Saving a project
includes pending snapshots and recent console entries.

If a 2D solve fails, **Diagnostics** opens with the
problem and the next step. For a short wake recording, select **Solver →
Duration** to focus the input. Enter the suggested time with its unit
and solve again. Expand **Numerical details** to inspect the failed limits.

In a decimal input, enter an expression such as ``(2 + 3) / 4`` to calculate
in the displayed unit. You can also combine compatible units. For example,
``1 V + 50 mV`` gives 1.05 V. Press Enter to apply or Escape to cancel.
Studio stores the calculated number unless you use a named dimension.

Drive geometry with parameters
------------------------------

Open **Geometry → Parameters** in either editor. Select the domain or a
part in the preview or the target list. In 3D, switch between XY, XZ
and YZ to see the relevant dimensions. The preview shows individual
primitives before Boolean operations. It does not show the fitted mesh.

Enter one definition per line under **Named values**. For example::

   width = 500 nm
   gap = 150 nm
   pitch = width + gap

Use a name or expression such as ``pitch / 2`` in a dimension field.
Sliders vary literal lengths, and the preview updates before you apply
the edit. Derived values follow the formulas. You can also enter a
named expression when you double-click an unbound dimension in the
viewport. In 3D, choose **Scale** to see those dimensions.

Try a mirrored pair
^^^^^^^^^^^^^^^^^^^

#. Open **Thermal vias**. Select **Via 1**, open **Parameters** and
   choose **XZ**. Under **Link to another part**, choose **Via 3**.
#. Choose **Mirror center** and **X**, then **Add constraint**.
   Move the new center slider to see the outer vias move in opposite
   directions. The middle via stays at the origin.
#. Choose **Apply parameters** to save the complete change as one
   undo step. Escape discards the preview.

**Equal size** shares a length along the chosen axis. **Align centers**
shares a coordinate. **Mirror center** negates that coordinate about
the domain origin. **Gap** sets the separation of the two bounding
intervals on the chosen axis for unrotated layers. The selected part
stays on its original side of the reference. This is an axial spacing,
not the shortest distance between arbitrary surfaces.

Constraints create formulas with shared named inputs. Change those
inputs to keep the parts linked. Replacing a formula on one part does
not rewrite other formulas. Clear a dimension expression to release
it. Extruding a 2D project carries its named values and in-plane
expressions into 3D.

Runs and archives
-----------------

During a single solve you can switch workspace tabs or keep editing.
Studio solves the original inputs and leaves the new view in place.
Open **Runs** to inspect the result. **Earlier inputs** marks a run that
differs from your current model. Keep the browser tab open until the run
finishes. **Stop** cancels the calculation.

For solved fields, **Solution quality** flags heat imbalance above 1%, scattering
energy mismatch above 3% and reflected plus transmitted port power over
100.1% of the incident power when those measurements are available.
A green check means no issue was detected by these tests. Refine the
mesh and compare the quantity you care about before drawing conclusions.

**Save** downloads a compressed ``.ofem`` file for the active project.
Reopen it from the home screen. Section and volume archives include
the model, solved datasets with their original inputs, mesh connectivity,
field samples, probes, selected plot settings and runtime versions.
Section archives also capture pending jobs and sweep samples. Volume
archives capture configurations and the displayed camera. Guided studies
store the inputs and current plot output. Editing a solved model can
make the displayed data stale. Check the original inputs before comparing.

The archive is gzip-compressed UTF-8 JSON with schema ``ofem/2``.
The browser and batch solver reject earlier archives. Keep the originating
version to read those files. Section and volume models use dimensions 2 and 3
respectively. The browser also supports guided studies. Batch JSON files
contain resolved model inputs only.
Studio limits expanded archives to 256 MiB and model inputs to 128 KiB.
Open only trusted projects. Old JSON project files are unsupported.
Raw field JSON is a data export. Browser recovery and local drawing
copies cover inputs only. **Resume 3D draft** uses this tab's model first.
In a fresh tab, it restores the last edited volume saved in this browser
at the same server address. The browser keeps one such backup across tabs.
Clearing site data removes it. Save an archive to keep results.
Large series consume memory. Remove unneeded runs in **Runs**.

Build a coupled study
---------------------

Start a blank cross section or a blank volume. Open **Physics →
Custom equations**. Each row describes a steady or transient scalar field on the shared
linear mesh. For field :math:`u_i` and scalar test function :math:`t`,
Studio assembles the steady terms below.

.. math::

   \int_\Omega D_i \nabla t \cdot \nabla u_i +
   t \left( b_i \cdot \nabla u_i + a_i u_i +
   \sum_{j\ne i} c_{ij} u_j \right)\,d\Omega
   = \int_\Omega t f_i\,d\Omega + \int_{\Gamma_N} t g_i\,d\Gamma .

For **Transient**, Studio adds the storage term
:math:`\int_\Omega t s_i \partial_t u_i\,d\Omega` on the left.
Set a shared duration in seconds and a positive storage coefficient per field.
Adaptive checks double the time steps on the last mesh and compare the final
fields. For **Exchange** boundaries, choose ambient value and positive
transfer coefficient h. This sets :math:`g_i=h(u_\mathrm{ambient}-u_i)`.
See :doc:`examples` for the two-field exchange and tracer cases.

Use SI coefficients even though geometry dimensions are shown in µm.
For a dimensionless concentration, D is in m²/s, drift b in m/s,
reaction a and coupling c in 1/s, source f in 1/s and g in m/s.
The flux input is :math:`g_i=D_i\nabla u_i\cdot n` with outward
normal :math:`n`. The diffusive flux in Fick's law has the opposite sign.

#. Leave **u** at its defaults. The −X and +X values are 0 and 1.
   The remaining faces have zero flux. Choose **Apply equations**
   and **Solve**. The exact solution varies linearly from
   left to right with a domain mean of 0.5.
#. Reopen **Equations** and choose **+ Field**. For **v** set the
   reaction to 1, source to 2 and both X boundaries to **Flux** with
   value 0. Its exact solution is the constant 2.
#. Select **u**, set the coefficient of **v** to 3 and the source
   to 6. The coupling balances the source. Solve and verify both means
   and the relative residual in **Solution quality**.
#. Change a material's diffusion, reaction or source to introduce a
   regional override. Region numbers follow material layers in drawing
   order, starting with background 0. Review overrides after reordering
   or deleting geometry. **Studies** can sweep a default coefficient.
   Overrides stay fixed during a sweep.
#. Choose **Use built-in physics** in the equation editor to return to
   the built-in problem. Custom equations replace the built-in solve.
   They do not add fields to a Maxwell or thermal study.

Use one to eight real fields. The :doc:`RAM budget <resources>` accounts
for nodal unknowns before constraints and coupling between fields. The assembler uses continuous linear elements and a direct
sparse solve. Avoid unstabilized drift in advection-dominated regimes.
A small projected residual checks the algebraic system. Repeat on a
finer mesh and verify physical balance.

Choose a starting plot
----------------------

On the first solve, Studio selects a field, view and color scale for the
active physics. A gallery example can specify its own starting plot.
On a repeat solve with the same physics, Studio keeps a compatible field
selection. Opening a saved workspace restores its saved view.

In **Results → Plot**, choose **Physics defaults** to apply the recommended
setup. In 3D this keeps your additional layers and camera keys, with
sequence playback off. The solution and model inputs stay unchanged.

* **Heat and Joule heating** show temperature. Thermal expansion can
  show temperature on the displaced shape.
* **Electrostatics and conduction** show electric field strength and
  current density respectively. Magnetic studies show flux density.
* **Steady 3D flow** starts with speed streamlines. Transient flow uses
  a slice to keep the recorded time controls available. Channel studies
  can start with dye fraction, temperature or wake vorticity.
* **Mechanics** shows deformation, mode shape, plastic strain or fatigue
  damage according to the analysis.
* **Optical studies** start with mode intensity, a wavefield or the
  scattered electric field. Illuminated heating starts with temperature.
* **Acoustics** uses a diverging color scale for signed pressure.
  **Custom equations** start with the first declared field.

When a reduced result lacks the recommended field, Studio uses the first
available scalar with automatic colors. A missing velocity vector or
displacement field limits the available representations.

Adjust contrast and contours
----------------------------

Open **Results → Plot → Color distribution** on a scalar map or 3D result.
Drag across the histogram in either direction to set the color limits.
The horizontal axis spans the full sample range. Hover to read a bin count.
Bar height uses the square root of the count so small populations stay visible.
The histogram counts each supplied sample once, including reference samples
when both runs share a scale. It does not weight samples by area or volume.

Use **2–98%** to bring out structure around isolated peaks. Check the count
outside the limits and return to **Auto** to inspect the extrema. **Center zero**
makes a signed range symmetric. These settings affect colors only.

Enable **Isolines** or **Cell contours** on a planar map and choose
**Contour intervals**. A 3D slice and its linked map share the same spacing.
For **Surface** and **Clip**, choose **Surface contours** to trace equal values
on the displayed triangles. Select **Off** to remove them. Intervals follow
the selected color mapping, so logarithmic spacing represents equal ratios.

Compare and publish
-------------------

* **Runs** lists runs in reverse order. Drag the timeline or use
  **Play runs** to move through a sweep. A section restore also restores
  its drawing. The volume editor retains the current draft. Compare two
  volume solutions side by side and rotate either view to link cameras.
* When both results have a time history, **Play**, **Pause** and the
  time slider control both views. The current run sets the clock. Studio
  interpolates the reference at the same elapsed time and holds its last
  frame if it ends earlier. A stationary reference stays fixed.
* For **Slice** or **Clip**, open **Plot → Oblique plane**.
  Enter a nonzero normal such as (1, 1, 1). The position slider sets the
  signed distance from the center. Choose X, Y or Z to reset.
* With a solved dataset, enter a derived expression such as
  ``sqrt(f1^2 + f2^2)`` for two orthogonal components in the same units.
  The list maps identifiers to fields. Section expressions use cell
  samples and volume expressions use nodal values. The user supplies
  the output unit. Studio rejects non-finite results.
* **Publish** exports a self-contained HTML report with the current
  figure, metrics, definitions and resolved inputs. CSV contains samples
  in µm coordinates. Python reproduces the underlying solve, excluding
  derived expressions. Use a matching Studio and engine environment.
  Section SVGs contain vector polygons. Volume SVGs embed the current
  rasterized WebGL plot. Image width and title size are configurable.

Inspect a solver plan
---------------------

Open **Solver** to request a mesh preview. The plan shows the available
cost estimates and a memory gauge when the model provides a budget.
These numbers apply to the current mesh. Refinement can change both
the method and the cost. The worker peak includes process overhead.
Open the check below the gauge to inspect input warnings.

After solving, return to **Solver** to inspect the recorded residuals.
Select a load attempt for nonlinear mechanics. Rejected increments remain
visible when the engine returns their history. Switch off **Log scale**
to see absolute differences. Use **Export solver report** to save model
inputs, available estimates and diagnostics as JSON. A preview report
contains no solved fields. Use Results to export complete field data.

For optical studies, **Nonlinear propagation** is an independent,
single-mode calculation. Supply coefficients for the mode of interest.
The panel does not infer them from the FEM result. Export before leaving
the tab to retain the inputs and samples.

* **Gaussian pulse** uses peak power in W, the intensity half-width at
  1/e in ps, dispersion derivatives in ps²/km through ps⁴/km and the Kerr
  coefficient in 1/(W km). The periodic window spans 32 half-widths at
  512 samples. Compare input and output in time and switch to **Spectrum**
  for energy density versus detuning. Check the edges of both plots.
  Local error control by step doubling only checks longitudinal integration.
* **Continuous wave · SHG** uses a lossless pair of power-normalized modes
  starting with zero harmonic power. Phase mismatch is the harmonic
  propagation constant minus twice the pump propagation constant.
  Inspect conversion and total power drift along the guide. Both
  calculations omit radiation into other modes.
