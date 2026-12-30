2D Workbench
============

Open a 2D drawing, choose **Search model commands** in the toolbar
and search for **Workbench**. You can also open command search with
:kbd:`Ctrl+K` or :kbd:`Command+K`.

Each section has one active Workbench configuration. **Apply settings**
updates the drawing without solving. **Solve and measure** previews a
single result. Choose **Open in Results** to bring it back to the drawing.
Parameter searches and port optimizations open in the study designer.
Use **Keep in project** and then **Save project** to keep an ``.ofem`` file.
Closing the dialog discards unapplied changes. Use separate files to
retain alternatives. Earlier drawings without Workbench settings still
open. Use this checkout to read projects containing the new settings.

Run a constrained search
------------------------

1. Open **Current bottleneck**. Select **Workbench → Parameter search**.
2. Keep **DC conduction**, **Joule heating** and **Heat transfer** active.
   The thermal solution uses the current boundary conditions and source
   densities in the drawing. Optical projects can also pass temperature
   or electric field into an optical solve through the material coefficients.
3. Vary **Left voltage** from 0 to 0.5 V with five samples. Match
   **Peak temperature (K)** to 295 K. To impose a heat budget, select
   **Joule power (W/m)** as the upper bound and enter 150.
4. Choose **Open study**. Review the objective in the designer, then
   **Open study → Start run**. Inspect the best feasible sample and use
   **Apply inputs to model** to transfer its settings. Export CSV to compare.
   Only feasible samples can win. Narrow the interval and sample again
   to resolve the optimum more closely.

The input list depends on physics and geometry. You can search dimensions,
named parameters, bias, wavelength or individual material coefficients.
A search evaluates uniformly spaced values of one input. Standard **Solve**
evaluates the current drawing. Reopen the saved study to repeat the series.

Measure a field
---------------

Select **Measure**. The field key identifies ``f1``, ``f2`` and subsequent
cell fields for the current result. The ordering can change after changing
physics. Recheck the key before applying a saved expression. Use
**Measure current result** to inspect data already on screen.

For example, set **Readout** to **Line integral**, enter ``abs(f1)``,
and place both endpoints inside the section. Values are constant within
each displayed triangle. Area means use triangle areas as weights. A
probe on a shared edge reads one adjacent cell. Integrals multiply by
µm or µm². Enter units for compound expressions yourself. Expressions
and searches run in the browser. The exported Python script reproduces
the underlying solve at the selected point.

Design a two-mode device
------------------------

Draw a design layer in **Geometry**.
Give each layer
a distinct name and choose the design layer in **Workbench → Port design**.

The two x faces are full-height ports. The other walls are perfect
conductors. Use lossless constant scalar refractive indices and leave a
fixed strip of triangles at each port. The design interpolates permittivity
between the background and the selected layer. Other layers stay fixed.
Mode numbers start at one on each face. Output B receives the complement
of A's target. For a band, the target interpolates linearly over equally
spaced vacuum wavelengths. Keep the left mode count constant over the band.

**Solve** evaluates the drawn materials at the selected wavelength.
For optimization, choose **Open study** in the Workbench. Set **Design
steps** and choose **Open study → Start run**. The port study uses
the engine's reciprocal adjoint, a spatial density
filter and an area-weighted fill cap. The seed is 37% before projection.
A nonzero offset adds positive and negative material scenarios. The filter
does not ensure printable minimum dimensions. The dense solve supports
up to 1,400 nodes and 1,800 design triangles.

Read three separate checks in percentage points.

* **Design targets** takes the largest deviation from target over both
  channels, all wavelengths and all selected offsets.
* **Frozen mesh** compares nominal powers after subdividing triangles
  and copying parent permittivities. It reports unchecked when the refined
  mesh would exceed 1,800 nodes.
* **Refined targets** compares nominal refined powers with the targets.

One refinement tests sensitivity. It cannot certify convergence.
A small change can coexist with a missed target. If either check fails,
inspect the power distribution and try a finer starting mesh or a different
design layer. The archived experiments use a different mesh and cannot
serve as acceptance results for an edited drawing.
