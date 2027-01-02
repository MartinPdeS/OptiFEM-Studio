Solve a three-dimensional volume
================================

Choose **New 3D model** on the home screen or go directly to
``http://127.0.0.1:8050/?volume``. The three spatial coordinates are
independent. The separate **Surface** option in the cross-section
editor uses height to display a scalar.

For a fitted hardware example, edit the three **Size** values in
**Geometry**. Each axis accepts 25–400% of its reference dimension.
Stretching transforms the existing nodes and preserves patch membership
and region assignments. Inspect mesh quality after anisotropic scaling.
The available mesh levels and connectivity are predefined. The motorcycle
wind tunnel retains its original dimensions.

**Geometry** shows the original solids and their Boolean operations.
Solids with matching material properties share a base color, even when
their material records are separate. Selecting a solid highlights just
that part. Matching colors do not link material edits. Use **Materials**
to check which solids share an assignment.

In **Comb capacitor**, click the **Drive** bar and then click any
finger to edit it individually. Hover over a face to see which part
you will select. In **Perforated bridge**, click the inside wall of
the circular hole to select **Bore**. Changing the mesh
density leaves these shapes unchanged. Open **Mesh** to inspect the
approximation used by the solver. Use **Floor grid** or **Domain
frame** when you need a spatial reference.

In **Geometry**, choose **Presentation view** beside the camera to hide
handles, axes, outlines and the grid. Orbit the shaded model and export
a PNG. Switch the view off to manipulate solids again. Contact shading
uses screen-space ambient occlusion on compatible WebGL 2 devices.
Lighting effects never change the colors of the solved field.

Choose **Publication** for a white background with edge outlines.
**Explode** separates layers vertically in construction order. **Opacity**
reveals internal layers, and **Cut Z** hides geometry above the selected
height. These controls affect only the preview and its PNG export. Return
to the editing view to measure the original geometry.

In the 3D workspace, press Command-K (Ctrl-K on Windows or Linux), type
part of a command and press Enter to run the first match. Search by
object name, use the arrow keys to select a match or press Escape to
cancel. Use **Solver** for a single model and **Create study** to vary inputs.

For single solves, **Mesh** can show the previous elapsed time at the
same element count. A time estimate appears only between nearby measured
sizes for the same model in this session. Times include queueing and data
transfer. Adaptive and scattering runs are excluded.

**Checks** can suggest **Resolve fine features** for narrow gaps between
axis-aligned boxes. This geometric check also works on rectangles in 2D.
It does not cover arbitrary curved or rotated surfaces. Verify convergence
after changing the mesh.

Numeric fields choose an SI prefix for large or small values. For example,
a heat source of 1e14 W/m³ appears as 100 TW/m³. A bare number
uses the displayed unit. You can also enter 500 GW/m³ directly.
The unit updates when you press Enter or leave the field. Project files
and solver inputs keep their original units.

The top bar shows the dimension and editable project name. Click the
OptiFEM logo to return home. **Open** loads a project and **Save**
downloads an .ofem file. Select a workspace in the navigation rail. On a narrow
screen the navigation moves above the canvas.
**Checks** groups findings by destination. Select a finding to open
the relevant settings. After solving, **Runs** opens saved solutions
and derived fields. **Publish** is available in **Results**.

The desktop sidebar stays fixed across tabs. Draw the model in
**Geometry**. Open **Physics** to choose equations and
boundary conditions. In **Materials**, select a region and open the
:doc:`material library <materials>` to assign properties. **Mesh** controls resolution, **Solver** configures
runs and **Results** displays solved fields.

The bottom bar keeps the same layout on every tab. It shows the current
status, node and element counts, contextual help and the model physics.
A dash means no mesh is available yet. In Results the counts describe
the displayed run. Hover over a control or focus it to read its hint.
The **Parameters**
dialog shows its own hints below the form. Warnings and validation
messages stay visible alongside the model.

Open **Physics → Model** to see the selected fields in **Active physics**.
In 2D, choose **Add or replace** to add a field or switch between DC
conduction and electrostatics. Use the × beside a field to remove it.
The **Coupling map** shows the direction of each transfer. Toggle a
connection to see the source terms change in **Governing equations**
below the map. Required transfers are locked.

In 3D, open **Physics → Model → Change physics** to choose how
electrical current and temperature interact.

* **Joule heating** solves conduction at fixed resistivity and uses
  the resulting electrical losses as a heat source.
* **Electrothermal feedback** repeats the electrical and thermal solves
  as resistivity changes with temperature. Set **Resistivity slope α**
  in 1/K for your material. The initial value is 0.0039 1/K at 293.15 K.

Both choices use the same terminals and heat sink under **Boundaries**.
Switching to **Joule heating** removes the feedback coefficient.
Choose compute options under **Solver → Solver settings**.
Wave models show their excitation and boundary settings together.
For your own scalar fields, open **Custom equations** in either editor.
Use **Edit equations** to revise an existing system.

Choose **Solid–coolant heat exchange** and **Replace draft** to model
distributed thermal exchange on one mesh. The solid generates heat and
one coolant face stays at 300 K. This template models diffusion without
fluid motion. Select an output on the left and a receiving equation on
the right, or click an arrow label to edit an existing coefficient.
Zero removes that direction. The graph shows the active region's linear
terms. Nonlinear expressions appear separately in the equation.

For two fields in K, **Balanced heat exchange** adds a conductance G
in W/m³/K to both reactions and subtracts G from both cross coefficients.
The two exchange sources cancel locally. Repeated additions accumulate.
Check the units of any other terms you supply.

**Direct** solves the assembled system. For steady linear systems with
two to eight fields, **Segregated**, **Anderson acceleration** and
**Newton–Krylov** reuse a
factorization for each individual field. Each field must be solvable with
the others held fixed. Compare with the direct result. Inspect the
iteration count, worst normalized update and full coupled residual.
If iteration stalls, check the reference boundaries and relaxation.

In **Physics**, right-click a visible solid or an empty part of the domain
box. You can also double-click a contact in the model view.
The menu names the target and lists supported conditions. For an
axis-aligned box or a cylinder end cap, check the named face before
selecting a condition. For curved walls and shapes without named planes,
the menu offers the **whole surface**. To select a smaller patch use
**Boundaries** and pick mesh triangles.

Open **Boundaries** to edit conditions while keeping the equations
in view. In 2D, select an edge on the canvas or in the panel. **All**
shows all four edges again. In 3D electrical and thermal models,
each row pairs a surface with its prescribed value. **Terminal bias**
sets the voltage relative to **Ground** (fixed at 0 V). **Heat sink**
holds its surface at the temperature you enter in kelvin. In Joule
heating, the same surface can carry both an electrical condition and
a fixed temperature. For example, assign both **Terminal bias** and
**Heat sink** to the −X face to hold it at 2 V and 300 K by entering
those values in their respective rows.

Select a row, choose a **Region** and use **Apply boundary to** to
change its surface. The value stays with the condition. **Reset surfaces**
keeps the voltage and temperature. Return to **Model** to inspect the geometry without
changing face assignments.

In a 2D coupled model the
electrical solve precedes heat transfer and optical modes. Temperature
feedback iterates the electrical and thermal solves. Optical heating
in 3D runs the scattering solve first. In **Physics → Coupling map**,
enable **Optics → Heat** to set irradiance and wall temperature.
Enable **Heat → Optics** for index feedback, then **Heat → Elasticity**
to include the effect of strain. Turning off an upstream transfer
removes its dependent settings.
See :doc:`optical_feedback` for three comparisons.

The selected tab, Solve button and status bar follow the model physics.
Heat transfer uses peach, DC conduction mint and electrostatics violet.
Wave models use blue and scattering uses cyan. Joule heating uses gold,
electrothermal feedback uses rose and other combinations use periwinkle.
Custom equations use blue-grey. The footer names the model and the
equations in Physics and Results identify the active fields. For example,
enabling Joule heating adds σ|∇V|² to the heat source. Material colors
and field palettes keep their own scales.


#. Choose **3D** in the home gallery. Filter by physics or search for a
   model or field. Open **Buried heat source** and select the heater
   in the viewport or tree. Drag a **Move** arrow to reposition it.
   On an independent, unrotated box, click a highlighted face and drag
   it to change the size while keeping the opposite face fixed. The same
   gesture works on the end caps of cylinders and polygon extrusions.
   When looking straight at the face, drag up to extend it. A bound size
   or centre prevents this edit along the corresponding axis.
   Command-click a solid (Ctrl-click on Windows or Linux) to show **Scale**
   handles. You can also choose **Scale** or **Rotate Z** in the toolbar. Rotation applies to boxes and polygon extrusions. Enter
   lengths in µm, or type an expression such as 850 nm or 1 µm / 2.
   Press Escape to return to selection. Shift-click a second layer in
   the tree to combine it with the first.
#. In **Scale**, double-click a dimension in the viewport. Enter a value
   such as 250 nm and press Enter. Dimensions bound to parameters are
   read-only here. **Snap** uses the centres and bounding faces of
   nearby solids and the domain during translation.
#. Choose **Measure** and pick two points on solid surfaces to read their
   distance. A third point gives the angle at the second point and the area
   of the triangle. With **Snap** enabled, picking near a corner, edge
   midpoint or face centre on an axis-aligned box snaps to it.
#. Select an independent layer and choose **Create array** beside Duplicate.
   Rectangular arrays use signed centre spacing along x and y. Circular
   arrays rotate around a vertical axis through **Axis X** and **Axis Y**.
   Counts include the original. Check the preview and any overlaps before
   adding the copies. Undo removes the entire new set in one step.
#. Select **Domain** for the three sizes and background assignment.
   **Add** inserts a box, sphere, cylinder parallel to z or polygon
   extrusion. Enter extrusion vertices in perimeter order as x,y pairs
   relative to the center, normalized by the full width and height.
   Both coordinates must lie between −0.5 and 0.5. Union, subtraction
   and intersection modify the preceding layer. Later layers override
   earlier ones. Hiding an object only affects the design viewport.
#. Open **Materials → Material library → Project materials** to create, rename or
   duplicate project materials. New materials start unassigned.
   **Used by** lists the regions affected by edits. Duplicate a shared
   material before changing it for one region. An optical model sets
   the real index at the chosen wavelength. Check the remaining
   properties separately.
#. In **Materials**, an empty domain with one material shows its name
   and properties directly. Add another material in **Material library**
   to make assignment choices available. Select a region in the panel
   or on the canvas. **Domain** covers the space outside the solids.
   For a sphere with two materials, choose **Sphere** under **Region**,
   then select its material. Shift-click to assign several regions
   together. The volumetric heat
   source stays with its region. Custom equations use the region
   coefficients defined in **Physics → Edit equations**.
#. In **Physics → Boundaries**, choose the terminal, ground or heat sink.
   Select a **Region** and check the highlighted area in the 3D view.

   * **Entire surface** applies to all sides of a uniquely named solid,
     including interfaces with other materials. For example, choose
     **Sphere** in the dielectric sphere example to set the potential
     on its complete surface.
   * **Flat face** selects one side by axis or by clicking the model.
     A cylinder offers its two end caps. A sphere has no flat faces.
     For a rotated box or extrusion, click the fitted mesh to select
     all triangles in the same plane.
   * **Individual triangles** lets you click one mesh triangle.
     Shift-click to add or remove triangles.

   Domain faces, entire named surfaces, axis-aligned box sides and
   cylinder caps follow mesh changes. Reselect mesh triangles after
   remeshing, including flat faces picked on rotated boxes or extrusions.
   Named contacts follow unique solid renames. Each assigned solid
   carries an identifier in the project file. When opening older models,
   Studio binds each name to a single matching layer. Missing or ambiguous
   matches require a new selection. Copies get separate identities. Deleting
   the original and giving a new solid its name leaves the contact unresolved.

   In **Mesh → Boundary assignments**, inspect the fitted triangle count
   for each named contact. **Mesh only** marks a patch of individual
   triangles. **Unverified** means the mesh has no available count.
   Select a row to open its condition in **Physics → Boundaries**. If it
   says **Reselect**, choose the intended region and surface before solving.
   Check the actual coverage after Boolean operations, since a whole surface
   includes every exposed interface of the resulting region.

   Fixed values apply to
   all vertices of the selection. Shared vertices cannot take conflicting
   values. Full-wave ports remain on the two z planes.
#. In **Mesh**, use a preset or enter a target spacing. Edit X, Y and Z
   directly under **Axis intervals**. In steady scalar studies with
   named boundaries, **Adaptive** starts from the current grid. It tries
   geometric refinement first and keeps the base grid if that exceeds the
   budget. Press **Solve** to refine using the computed fields.
   The sidebar reports the latest change in the monitored quantity.
   Choosing a fixed preset clears the adaptive history. For example, 16
   intervals across 4 µm give a base spacing of 0.25 µm. Under
   **Local refinement**, select a part by name or click its surface in
   **Elements**. In **Comb capacitor**, each finger can be highlighted
   separately from its bar. Click **+** twice beside a solid to reduce
   its target from 0.25 to 0.20 and then 0.16 µm. Each click divides
   the spacing by 1.25 when the full step fits. Studio keeps the current
   mesh visible while checking a new size. If a 20% reduction exceeds
   the budget, Studio tries 15%, 10% and 5% on that solid alone. When
   no smaller step fits, the mesh and spacing stay unchanged. Coarsen
   the base grid or another region to make room for more refinement.
   **−** multiplies the spacing by 1.25 up to the base
   spacing. Use the reset arrow to restore automatic sizing.
   When a finer global grid exceeds the budget, Studio tries smaller
   steps toward the requested intervals. Review the applied grid in
   **Axis intervals**. This adjustment limits cost. It does not estimate
   discretization error.
   Presets and target spacing changes
   scale explicit local sizes by the cube root of the ratio of old to
   new base cell counts. Advanced per-axis edits keep explicit sizes
   fixed. Tetrahedral diagonals can be longer
   than the target spacing. If a model opens above the solver limit, click
   **Fit mesh to budget**. Studio tests coarser settings and applies the
   first mesh that fits. The TEM fixture keeps the z intervals and PML depth.
   Review the intervals and local spacing before solving. Undo restores
   the previous settings. A mesh that fits still needs a convergence check.
#. In **Mesh**, **Full mesh** shows the triangulated domain boundary
   and fitted solid surfaces. Choose **Solids** to hide the background
   or **Section** to move a plane through the interior tetrahedra.
   **Quality** and **Cell size** color exposed faces by their owning
   tetrahedra. **Poor** in the mesh summary counts tetrahedra with a
   mean ratio below 0.1 across the entire mesh. Box faces
   and extrusion caps align with mesh planes. The mesher splits shared
   edges at curved and polygonal sides, which are piecewise planar.
   Small features and sharp corners can be missed. Refine and compare
   the integrated material volume and the quantity of interest.
   For heat, current, electrostatics and Joule heating, compatible engines
   preserve end planes and wall layers during mesh optimization. Near
   circular walls the mesher can move vertices radially and split long
   chords on isolated cylinders. Check volume convergence separately
   because a better element shape does not guarantee a closer fit.
   In **Twin bead capacitor**, open **Mesh → Sphere volumes** to check
   the two electrodes. **Mesh** sums the volumes of all physical
   tetrahedra with the indicated region label, even when viewing a
   section. **Exact** uses the design radius in µm and the formula
   ``4πr³/3``. The signed difference is
   ``Δ (%) = 100 × (Mesh − Exact) / Exact``. A negative value means
   the fitted region has too little volume. Compare **Coarse** with
   **Medium**, then change **Local refinement** for one electrode.
   Check the field separately because volume agreement alone cannot
   establish local surface accuracy or solution convergence.

   The comparison requires an isolated, spherical material layer
   strictly inside the domain. Boolean groups, clipping, contact and
   possible overlap suppress the comparison for that region. Studio
   checks sphere pairs by center distance and conservatively uses
   enclosing boxes for other shapes. A nearby shape can therefore
   produce **Separation unconfirmed** even when a small gap exists.

   **Mesh quality** bins the physical tetrahedra by mean ratio, from
   zero (degenerate) to one (regular). In both editors the first and fifth
   percentiles use linear interpolation between sorted element qualities
   at zero-based ranks ``0.01 × (N − 1)`` and ``0.05 × (N − 1)``, where
   ``N`` is the number of elements. The mean weights every
   element equally. Compare these values with the minimum to distinguish
   isolated defects from a larger population of distorted cells.
   The aspect ratio is the longest
   edge divided by the shortest altitude, scaled to one for a regular
   tetrahedron. In **Elements → Full mesh**, red marks tetrahedra
   below 0.1, including those inside solids. **Refine highlighted**
   targets up to 1,500 of the worst highlighted cells per pass. Use
   **Section** to target only the cells intersected by the plane, or
   **Solids** to exclude the background. Matching edges can split neighbours.
   Check the minimum after refinement. **Undo** restores the previous mesh.
   Wave and scattering studies use region sizing. Replace mesh-bound
   triangle contacts with named boundaries before splitting cells.
   **Solids** shows the design radii of isolated spheres and cylinders.
   Intersecting solids and Boolean groups retain their meshed boundaries.
#. Select **Solve**. Rotate the scene by dragging. **Slice** samples
   a coordinate plane. **Clip** keeps the portion below the plane.
   **Isosurface** selects a field level. **Volume** renders a range of
   values. For **Streamlines**, choose a vector quantity and rotate
   the model to inspect paths throughout its volume.
#. In **Results → Plot**, choose the field, sampling and overlays. Drag the colorbar handles
   to adjust contrast, click a limit to type it, or double-click the bar
   to reset. For **Slice** and **Clip**, drag the double arrow at the left
   of the view to move the cutting plane. On a slice, enable **Isolines**
   and **Label isolines** to read contour values in the displayed field unit.
   Open **Measure** for **Probes** and **Integrals**. Charts open below
   the model. Use **Compare** for reference runs and **Export** for files.
#. For derived fields such as current density, open **Plot**
   and select **Sampling** in **Slice**, **Clip** or **Surface**. **By material** averages incident
   cell samples by volume separately for each region at a vertex.
   **Raw elements** uses the owning tetrahedron's sample without
   smoothing. Both use fitted faces in Surface. **Smooth across all**
   uses a single nodal average across interfaces. The displayed limits,
   probes and profiles follow this choice. At an interface a point
   probe can fall on either side. Move slightly into the material to
   sample a specific side. **Subtract** compares nodal averages.
#. **Save** downloads an **.ofem** project. **Open** restores it.
   **Export fields** writes JSON with inputs, nodes in µm, zero-based
   tetrahedra, material labels, volumes in µm³, quality, fields and metrics. For derived fields
   use ``cellValues`` for centroid samples. Exported ``values`` are volume-weighted
   averages over incident tetrahedra and can smooth discontinuities. Streamlines
   follow interpolated vectors in both directions. The renderer needs
   WebGL 2.

Use **Runs → Configurations** to keep named input snapshots for this project.
**Create study → Open in the 3D editor → Sweep and inspect fields** supports a parameter sweep, a two-point sensitivity slope
and a Maxwell output PML sweep. Sweep inputs must satisfy the mesh and material limits.

For example, open **Perforated bridge**, choose **Fine** in **Mesh**,
then **Compare three grids**. The three levels
use 60%, 80% and 100% of the current intervals, rounded to integers,
with scaled local spacing. With a TEM output PML the z grid stays fixed
to preserve absorber thickness. In **Results**, compare Joule power
and peak current density using the **Mesh convergence** selector.
The chart groups distinct meshes with matching model inputs, including
manual runs, by physical tetrahedron count. Peaks use maximum absolute
cell samples or nodal values for primary fields, independent of display
smoothing. Change is the absolute difference divided by the magnitude
of the preceding value, expressed as a percentage. A zero denominator
gives an absolute difference instead. The changes measure sensitivity
to the mesh and do not bound the error. Inspect peaks and integral
quantities separately.

The domain mean uses tetrahedron volumes and solved cell samples or
linear nodal averages. The electrostatic energy integrates half the dot
product of the electric field and displacement. For a DC solve with
nonzero bias and power, resistance is the squared terminal voltage
divided by dissipated power. The temperature rise uses the prescribed
sink temperature. Transmission and reflection in the port model cover
the TEM mode only. Missing power can include other modes.

Choose **Keep as reference** in **Results** before editing or solving
again to retain one baseline. Otherwise the next solve replaces the
previous result. A multi-run study keeps its samples together.
Save an archive to reopen the current study and its reference. **Restore** copies a snapshot's
inputs back to the editor. Choose **Compare with** for side-by-side
plots of matching quantities on equal domains. With **Swipe**, drag the
divider to compare the same view at a shared scale. Choose **Difference**
and select **Subtract** for
the difference on the selected solution's nodes. The reference field
is interpolated onto those nodes. The percentage uses the peak absolute
reference value as the denominator and requires a nonzero peak.
For matching run metrics, Δ shows the current value minus the reference
in physical units. Hover over the change to see the reference value.
**Export fields** writes the original
selected solution.

In **Clip**, enable **Clipping box** in the field sidebar. Adjust the two
ends of X, Y and Z to expose the six faces of a smaller volume. The
readouts show positions in µm. **Reset bounds** restores the whole domain.
Paired results share the box. Cropping changes the view only. Field extrema
and region integrals still cover their original domains. **Export → Still image**
exports a 3600 × 2700 PNG of the result, including the scale and run labels.

In **Slice**, open **Integrals** to measure the full plane. The mean and
integral use the displayed linear triangles. For a vector field such as
current density, **Signed flux** integrates the cell vectors along the
positive axis or oblique normal. For example, reversing the normal through
a uniform current changes the sign of the measured amperes. At a mesh
interface this samples the cells on the retained side. Choose a single
plane to enable this measurement.

Under **Probes**, enter coordinates in µm and press **+**, or
choose **Place probe** and click the 3D field. Drag instead to place both
endpoints of a line profile. Drag a numbered pin to reposition a probe on
the visible field. Each pick ends placement.
Escape cancels it. Numbers on the plot match the readings in the
drawer. The last two probes define a line profile. Hover over **Profile**
to locate samples in the volume. Select another field
to update the readings at the same positions. In **Streamlines**, selecting a
scalar field colors the paths by that field. The caption identifies the
vector that sets their direction. For example, choose **Temperature**
to see temperature along heat flux lines. The volume
integral uses cell samples when available. Surface integrals use nodal
values over the region's entire fitted boundary.

Use **Formula** in the measurement panel or derived field editor to
insert an expression. Check component order against the field list.
Enable dimension checks to convert compatible units before evaluation.
With checks disabled the input numbers retain their displayed units.

* ``hypot(f1,f2)`` and ``phase(f1,f2)`` use real and imaginary parts.
  Phase is in radians and is undefined at zero magnitude.
* ``norm(f1,f2,f3)`` uses Cartesian components. ``dot`` takes two
  consecutive triples. ``mises`` takes normal stresses xx, yy, zz
  followed by shear stresses xy, yz, zx.
* For 3D nodal fields, ``dx(f1)``, ``dy(f1)``, ``dz(f1)`` and
  ``grad(f1)`` give directional derivatives and gradient magnitude
  per metre. ``div(f1,f2,f3)`` gives divergence. Use ``curlx``,
  ``curly`` or ``curlz`` with the same arguments for curl components.

Spatial operators differentiate the linear interpolant of nodal samples
inside each tetrahedron and average the resulting quantity at shared
vertices by cell volume. This smooths jumps across interfaces. Use the
solver's original cell fluxes for conservation checks. The expression
engine also supports 3D study measurements and plot expressions.

In a single **Slice** view, select **Measure slice region** and drag
between opposite corners on the 3D field. The rectangle follows the
slice axes. Studio clips the displayed triangles to the rectangle, then
integrates their linear interpolants to calculate the area, mean and
integral. The integral uses square micrometres times the displayed field
unit. This measures a planar section, distinct from the integral over the
fitted 3D boundary. Moving the plane clears the rectangle.

To reuse a drawing, choose **Extrude in 3D** in the 2D command palette
or open a section archive in 3D Studio. The transfer copies the current
geometry and scalar properties. Ellipses become 32-sided polygons.
Recheck the study, boundaries, thicknesses and resolution after transfer.
Parameter bindings, tensors, mode settings and coupled optical responses
do not carry over. Optical drawings become finite scatterers occupying
half of the z extent. Wide devices can excite modes beyond the TEM model.

Compose a 3D result
^^^^^^^^^^^^^^^^^^^

Solve **Thermal vias** and expand **Results → Plot → Visualization studio**.
Open **Geometry and materials** to see the primary quantity. In **Body materials**,
choose **Copper** for the heater and leave the vias on **Field**. Select
**Hidden** to expose an interface. The renderer uses the solved mesh
boundaries for these overrides. A shared triangle has one owner, with
field colors taking priority over a finish. Changing a finish leaves the
material properties and solver inputs unchanged.

Use **Field layers → Expression layer** to add a slice of ``f1-min(f1)`` when f1 is
temperature. The result is the rise in kelvin above the minimum nodal
temperature in that frame. Check the displayed field order before reusing a
formula. On a surface layer, choose **Layer region** to restrict it to one
body. Hide that body in the primary surface to prevent overlapping colors.
Use **Opacity expression** with ``f1`` to fade cooler regions. The minimum
maps to zero opacity and the maximum to full opacity before the layer opacity
is applied. A constant or invalid frame uses uniform opacity. For comparisons
across time, remember that the opacity range is recalculated at each frame.

For **Transient microheater**, pin a temperature overlay to a saved frame
and move the primary time slider. In **Open field dashboard**, compare two
to four views of the same solve. Orbit one to rotate all views. The section
normal and position are shared. Each viewport can select a field, plot and
available time step. **Match field scales** shares limits between panels
showing the same quantity and unit. **Design graph** samples 257 positions
along the section centerline. Only matching units enter the figure editor.
This is a linear interpolation of nodal results, even for higher-order solves.

**View templates** stores named scene settings or dashboard layouts in the
current browser. These contain no solved arrays. Apply scene templates on
the same view with compatible fields, region names and time steps. Dashboard
templates match field names and units. Each library holds up to 24 entries.

For solved three-component velocities, add **Strain rate**, **Divergence**
or **Helicity density** to inspect shear, local expansion or alignment of
velocity and curl. Strain rate is the square root of twice the squared
Frobenius norm of the symmetric velocity gradient. Each diagnostic uses the
linear tetrahedral gradient and volume-weighted nodal projection. Helicity
density uses the nodal velocity dotted with each incident cell's curl.

For solids with symmetric stress tensors, switch from **Deformation** to
**Surface** and choose **Principal stress axes**. Up to 512 cells are
sampled in mesh order. The glyphs show undeformed cell centers, including
those behind the surface. Orange denotes tension and blue compression.
Lengths share the largest sampled absolute stress as a reference. Repeated
eigenvalues have no unique axis and are omitted, along with components
below 0.2% of that reference. Use the full stress field for extrema.

Explore a linked section
^^^^^^^^^^^^^^^^^^^^^^^^

Three-dimensional temperature results open in **Surface**. Use **Slice**
for internal gradients or **Deformation** to inspect thermal expansion
when the solve includes displacements.

Open **Thermal vias**, solve and select **Slice**. Under **Plot**
enable **Linked section** and **Isolines**. The second view draws the same
cut triangles face-on. Shift-drag vertically to move both cuts. Option-drag (Alt-drag on Windows or Linux) to rotate the cut, or use
**Oblique plane** to enter a normal. **Mesh overlay** outlines the
intersections of the actual tetrahedra on both views. Choose **Probes → Place probe**
and click the flat map to read a value at the corresponding 3D position.
Moving the section leaves that probe fixed. Temperature surfaces show the
colorbar without a peak label by default. Enable **Domain maximum** under
**Plot** (or **Panel settings** in a study) to mark the hottest
point. This point can lie outside the current slice.

**Heat flux lines** adds paths to the temperature slice. Select
**Streamlines** to see magnitude-colored tubes. **Whole domain** starts
paths throughout the volume, prioritizing gaps between existing paths.
Adjust **Line density** for coverage. **Fade distant lines** helps separate
overlapping paths when you rotate the view.

In the **Streamlines** card, change **Seed from** to **Plane** and move
the position slider, or select **Boundary face** for an outer box face.
For specific locations, place probes on a slice and select **Probes**.
**Minimum magnitude** stops tracing when the interpolated vector falls
below the chosen percentage of the peak cell vector magnitude.

**Animate direction** moves
markers along the paths to indicate orientation. The marker speeds are
illustrative. Interpolation can smooth abrupt changes at interfaces.

For **Empty TEM guide**, solve and select **E → y → Real** in **Slice**.
Press **Play phase** or drag the angle in the field panel. The scale stays
symmetric through the cycle. Select **H** for magnetic components or
**S → z** for signed longitudinal power flow. **Energy** uses the
lossless, nondispersive material model. The CSV button exports centroid
samples. Mesh interpolation can change displayed extrema.

In **Results → Plot → Wavefield**, use **Optical quantity** to switch
directly between propagation, intensity, phase and the signed field.
Additional quantities appear when the solution supplies the required data.
Expand **Volume & scale** to adjust the amplitude mask, range and cycle speed.
Use **Layers**, **Opacity**, **Inspect** and **Profile** to customize the view.

**Split-ring metamaterial** and other unguided Maxwell examples open in
**Wavefield → Optical quantity → Wave propagation**. Drag the phase slider
or play a cycle to follow the signed electric field. The amplitude scale
stays fixed throughout the cycle.

**Signed field** starts with the electric
component of greatest nodal amplitude. Try **Ez** at **90°** and raise
**Level** to isolate the stronger lobes. The play button shows the real
part of the complex component times exp(−iωt). The two surfaces use
equal and opposite thresholds relative to the peak component amplitude
over the entire cycle. At **1%**, the red (+1%) and blue (−1%) surfaces
can nearly coincide where the field changes sign rapidly. Increase **Level**
to separate them. A surface disappears when no element crosses its threshold.

Choose **Optical quantity → Total |E|²** for a volume of the squared electric field
magnitude in V²/m². Adjust **Cutoff** to isolate stronger regions.
Both displays offer **Power flow** to overlay the time-averaged Poynting
vector. Arrowheads indicate direction.

For a TEM wave in a stack of full-width rectangular layers, such as
**Photonic crystal cavity**, **Scattering** keeps the 3D view. The lines
show only the axial change in power flow. Transverse flow vanishes by
symmetry in this geometry, so Studio excludes transverse mesh errors
from the tracing direction. The colors still show the solved axial change.

For a TEM excitation with lateral features, select **Scattering** to see
how the geometry redistributes power. The default **Lines** view traces the difference between
the time-averaged Poynting vector of the total field and the uniform incident
flux along +z. This difference includes interference. Its curves show
changes in flow, so a loop alone does not establish circulating net power.
Use **Power flow** in **Signed field** to inspect the total flow.

The curve colors show the change in longitudinal power density as a
percentage of incident power density. Blue means a decrease and orange
an increase. At −50%, half the incident density still flows forward.
At −100% the longitudinal flow is zero. Below −100% it reverses.
The color range is symmetric about zero and follows the sampled curves.
To reduce clutter, tracing stops below 6% of the peak change in vector
magnitude and omits paths shorter than four samples. Adjust **Density** to seed more lines
or **Width** to make individual paths easier to follow. Choose **Field**
to isolate the scattered field or **Both** to overlay the lines on it. The **Measurements** card reports the TEM
reflection and transmission.

Inside the box the volume shows the squared magnitude of the scattered
electric field. Studio subtracts the analytic incident field at each cell
centroid before computing the squared norm and averaging onto nodes.
The incident field is y-polarized with amplitude 1 V/m, zero phase at
the input and propagation constant 2π times the background index divided
by the vacuum wavelength. Values below 23% of the displayed peak are hidden.
Numerical phase errors can leave a residual even in an empty fixture.
If the mesh has no optical contrast, Studio reports the peak residual
and hides both the volume and curves. Refine the mesh before interpreting
weak features.

**Export → Still image** saves the current
3D view as a PNG without controls. Select **Slice** to return to the
standard field and measurement controls.

These displays use nodal projections and can smooth material interfaces.
Check the mesh and compare cell values before interpreting peak fields.

The gold bowtie, nanostar and nanorod dimer open in **Wavefield** with
**Field source → Scattered** and **Optical quantity → Wave propagation**.
This is also the physics default for scattering with a material whose
extinction coefficient exceeds its refractive index (negative real relative
permittivity). Illuminated heating still opens on temperature.

Use **Cycle angle** or **Play cycle** to inspect the real part of the scattered
electric field projected along the incident polarization, with phase factor
:math:`e^{-i\theta}`. The cycle reconstructs one period from the harmonic
solution. It does not simulate a pulse moving through the structure.

**Amplitude range** sets symmetric color limits from the complex amplitude
on the visualization grid. The metal default uses the 99th percentile so a
small hot spot does not obscure weaker waves. The legend reports saturation
and peak amplitude. The limits stay fixed throughout the cycle. Select
**Full peak** to inspect the strongest values. Changing the display range
leaves the solved field and numerical exports unchanged.

For **Mie sphere**, select **Total** in the source row, then **E → Pol →
Real** for the instantaneous projection on the input polarization axis.
Switch between **Scattered**, **Total** and **Incident** without solving
again. New scattering runs retain the three complex electric components.
Re-solve an older scattering project to populate those components. The
scattering result does not provide magnetic phasors, so magnetic field,
power flow and electromagnetic energy density controls are omitted.

Measure an arbitrary triangle
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Place three noncollinear probes, using coordinates or clicks on different
cuts. Open **Integrals**. The last three probes bound the highlighted
triangle. Studio clips the tetrahedral section to those edges and integrates
the displayed linear trace. For a vector quantity, the order of the pins
sets the positive normal by the right-hand rule. Reverse the order to
reverse signed flux. Use **Profile** for the last two points.

Trace charges and view motion
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

* **Twin bead capacitor**. Solve, choose **Electric field**, then
  **Plot → Streamlines → Trace positive charges**. Enter a mobility
  in m²/(V s). Each tracer follows the interpolated electric field with
  speed equal to mobility times field strength. All seeds share the same
  playback clock. The drift window shows the longest sampled time.
  The paths stop at the domain boundary, a stagnation point, an unresolved
  reversal or the integration step limit. This steady drift model omits
  diffusion, inertia, space charge and collisions with material surfaces.
* **Thermal vias**. Enable **Thermal expansion** in **Physics** and solve.
  Select **Deformation**. Play the load cycle or toggle the magnification
  to see the actual displacement. Color values retain physical units.
  The cycle interpolates between the original and solved shape. It does
  not predict vibration frequencies. Stop playback to export the full
  displacement with the scale factor in the PNG caption.
* **Transient microheater**. With temperature selected, choose **Export**
  and **Animated GIF** to download a loop of the temperature history.
  Use the time slider in Studio to inspect the physical time of each frame.

Inspect a dielectric sphere
^^^^^^^^^^^^^^^^^^^^^^^^^^^

Choose **Dielectric sphere** and click **Solve**. **Surface** shows the
interpolated voltage on the sphere and electric field lines through
the surrounding volume. Choose **Probes → Place probe** and click a field point to inspect its coordinates
and value. Switch from potential to electric field to examine the poles.
For potential, probes and slices interpolate nodal values inside the containing tetrahedron.
**Isosurface** finds the selected value along the edges of each tetrahedron.
It draws triangles through these crossings. Shading helps reveal the shape.
Every point on the surface represents the same field level.

Open **Plot** to change the palette and scale across field views.
**Auto** picks a palette for each field. An explicit palette stays selected
when you change fields. Manual color limits carry over between components
with the same units and reset when the units change.
Use **Asinh** to see small variations alongside large peaks, including
signed data. **Log** requires positive values. In **Slice**, enable
**Three planes** to compare perpendicular sections. In **Isosurface**,
enable **Three levels** to compare field thresholds.

**Volume** samples the linear nodal field on a regular display grid with at
least 28 intervals along each axis. Three.js combines samples along the
viewing ray. Opacity depends on distance through the model and normalized
field magnitude. It is a display transfer function, not a measured absorption
coefficient. The threshold hides lower values. In **Plot**, enable
**Oblique plane**. Set a normal or Alt-drag to rotate it, then Shift-drag
to move the cut. The same plane applies to a paired reference. Hover over
a stream tube for its local value and, for charged tracers, transit time.
In **Plot → Volume detail**, enable **Custom opacity curve**. The horizontal
axis spans the threshold to the field maximum. Bar heights show the logarithm
of one plus the sample count. Drag handles up to reveal a range or down to
hide it. Double-click empty space to add a handle or an interior handle to
remove it. Editing **Low**, **Middle** or **High** restores three weights.
Set **Gradient shading** to zero when comparing field colors. Shading changes
the displayed brightness without changing field values.

In **Slice**, **Isosurface** and **Streamlines**, lower **Shell opacity** to
leave the geometry outline visible with almost no fill. Disable **Transparent
solids** to hide the shell and its edges. With **Probes → Place probe** active,
clicking the volume selects the first visible sample along that ray.
The probe evaluates the solution at that position on the original mesh.
Small features can disappear between display samples, and nodal averaging
can smooth discontinuities at material boundaries. Use **Slice** with
**Raw elements** to inspect discontinuous cell data.

The inspector stays docked. Drag its inner edge to resize it or double-click
the edge to reset its width. Use the bottom arrow or Shift+F to minimize or
restore the inspector. Mesh starts with the
presets on the canvas. In **Elements**, select a solid to adjust its
spacing directly. Use the sidebar for axis intervals, quality
and convergence controls. The active measurement tab collapses its
drawer independently.

The 3D views share a camera. Drag to orbit, use the wheel to zoom, and
right-drag to pan. Moving a slice or changing a threshold preserves the
view. The camera animates to the selected axis unless reduced motion
is enabled on your device.

**Plot → Surface range** fits the colors to the sampled boundary of an isolated
curved solid. Turn it off to compare with the full domain. The inspector
always shows domain extrema. **Slice** overlays the circular intersection
of the design sphere and the selected plane. **Mesh** shows the actual
element boundaries used by the solver.

Use X, Y or Z in the lower-right viewport controls to view along an axis. The orbit button restores the
isometric view. **Export → Still image** exports a PNG with the current
view, quantity and units. Toggle the model panel or use the expand button to focus on the scene.

Static volume studies
^^^^^^^^^^^^^^^^^^^^^

**Dielectric sphere** solves electrostatics. **Conducting via** solves
DC conduction. The selected negative-axis face is biased relative to
the grounded opposite face. Other faces are insulated. **Perforated
bridge** transfers Joule heat into a steady thermal solve on the same
mesh. The sink face has prescribed temperature and other faces are
adiabatic. The background fills the bore, so check its conductivity.
Studio accepts up to 24 solids. For steady heat, DC, electrostatics and
linear Joule heating, **Resolve fine features** requests three intervals
between planar cuts, including thin extrusion caps. It also refines
narrow sphere gaps with the updated engine and sets a curved surface chord target of 4% of the smallest
base spacing. Two mesh optimization passes improve element quality.
**Wall layers** adds 1–12 layers at a domain face, growing inward by
a factor of 1.4. This disables smoothing to preserve the wall spacing.

For steady scalar CPU studies, the presets request 16 × 12 × 10,
24 × 18 × 16, 40 × 32 × 26 or 64 × 52 × 48 base intervals. The largest
request starts at 958,464 tetrahedra before fitting. Studio checks **Available RAM share**
before meshing and during fitting. The default is 40% of currently
available memory. Increasing it raises the allowance while preserving
the current mesh. Change the spacing or density to add elements.
The panel identifies any server or solver cap that takes precedence.
CPU solves use matrix-free products above
200,000 elements. Select **Adaptive** to prioritize geometry and flux jumps.

With automatic feature sizing, separated vertical cylinders in heat,
electrostatics, current and Joule studies can share a triangulated
cross-section. Studio sweeps it through the cylinder ends, preserving the
interfaces. Changing only axial dimensions or materials can reuse the
section. Wall layers and more complex solids use the standard volume
mesher. During scalar refinement, differences in normal flux across faces
guide the direction of edge splits. Check convergence of the quantity
you need even when mesh quality looks good.
Metal and CUDA use the host RAM budget. GPU memory can still limit a
solve. Direct scalar plans also check the fitted node count for sparse fill.
The mesh panel compares assembly work with the Medium grid using
the tetrahedron count before the solve. This ratio excludes factorization
and iteration costs. The scalar working memory estimate includes a
32-byte allowance per retained temperature per node for transient runs. It reserves 128 MiB plus 4 KiB per iterative element or 8 KiB
otherwise. Thermal expansion adds 2 KiB per element. This planning heuristic excludes retained runs and cannot
predict sparse fill. Set **Available RAM share** in Mesh. See
:doc:`resources` for direct custom equations and deployment controls.

Free-space scattering
^^^^^^^^^^^^^^^^^^^^^

Open **Gallery → Broadside cylinder** and choose **Solve**. The incident
wave travels along +x across a finite z-directed cylinder. The first
plot shows the scattered electric amplitude on the central xy plane.
The white curve marks the design boundary. **Scattering post** uses a
guided wave along +z and has different boundary conditions.

In **Physics**, set the vacuum wavelength in µm and the three angles in
degrees. Azimuth rotates from +x toward +y. Elevation tilts toward +z.
At zero polarization angle, E lies in the xy plane perpendicular to the
azimuth direction. Positive rotation follows the right-hand rule about
propagation. Ellipticity χ ranges from −45° to +45°. Zero gives
linear polarization and the endpoints give circular polarization.
The incident phasor is cos(χ) e + i sin(χ) (d × e), where d is the
propagation direction and e is the reference polarization.
The orange and cyan arrows show propagation and polarization.
Choose a real background index and leave background on all sides of
each body. Materials use the complex index n + iκ with κ ≥ 0.

The time convention is exp(−iωt). The solver drives the scattered
electric field with the permittivity contrast times the incident
plane wave (1 V/m). A quadratic Cartesian PML stretches all six sides
of the box and terminates at a perfect electric conductor. Only the
physical volume appears in field plots. Switch between incident,
scattered and total amplitudes, or select the real component projected
onto the incident polarization to see wavefronts. The incident amplitude
is spatially constant.

Choose **Results → Plot → Far field** when the solution contains angular
scattering samples. Rotate the pattern in the viewport and hover to read
the nearest projected sample. Cyan marks the incident direction.
**Radius mapping** switches between the differential scattering cross
section and its square root. The colors always show the differential
cross section. The two polar caps use interpolation for display only.

The inspector shows linear radial cuts in the incident E and H planes. For elliptical polarization the cuts follow the reference
polarization and its perpendicular. Zero scattering angle is forward.
With **Far field** active, open **Export** to save the pattern as a PNG or
the angular samples as a CSV. The CSV contains the three Cartesian components of the observation
unit vector, differential area in µm²/sr and quadrature weight in sr.
Sum the products of the last two columns to recover scattering in µm².
The near-to-far calculation integrates the induced polarization currents
over the scatterer. Absorption comes from the dissipated power integral
and extinction from the forward optical theorem. Energy mismatch compares
extinction with scattering plus absorption relative to the larger magnitude.

For **Mie sphere**, the radius is 0.2 µm, wavelength 1 µm and index
1.2 + 0.01i in vacuum. The independent spherical partial-wave series
in the `OptiFEM scattering tests <https://github.com/MartinPdeS/OptiFEM/blob/v0.12.0/tests/test_scattering.py>`_ gives scattering 0.00882163 µm²,
absorption 0.00456512 µm² and extinction 0.01338674 µm². See also
`Mie efficiencies <https://miepython.readthedocs.io/en/latest/02_efficiencies.html>`_.
Compare the three areas as you refine. Small energy mismatch alone
cannot establish accuracy. Increase the background clearance and PML
layers separately to check reflections. Each layer has the base spacing
of its axis, so changing the grid also changes absorber thickness.

Choose **Mesh → Fine** for eight base intervals per host wavelength.
The other first-order presets use five and 6.5. The grid follows changes
to wavelength, host index and domain size. **Target spacing** or
per-axis edits switch to manual intervals. For curved objects use automatic
local sizing to apply both curvature and material wavelength limits.
Explicit local targets override automatic local sizing.

Choose **Mesh → Compare three grids**. Studio checks
both successive changes in scattering, absorption and extinction on
the three finest distinct meshes and the final energy mismatch.
The 3% threshold is a screening criterion. A passing result says
nothing about local field convergence or sensitivity to boundary
placement. For the broadside cylinder the Fine preset targets a
0.12 µm base spacing and 0.06 µm local spacing.

**Quadratic · by material** reconstructs scattered and total electric
magnitudes on slices. For lowest-order elements, weighted affine
fits to centroid phasors on each vertex patch provide vertex and
edge-midpoint estimates. For enriched elements the solver evaluates
the basis at the ten sites and averages traces within each material.
The quadratic interpolation also applies to slice probes. **Raw elements**
shows the original centroid magnitudes. Reconstruction only affects
visualization. Cross sections use quadrature on the solved field.

**Solver → Solver settings → Linear solver** chooses sparse LU, restarted GMRES or flexible GMRES.
Flexible GMRES stores a second search basis and needs additional memory.
With OptiFEM 0.35, automatic selection uses flexible GMRES
for first-order meshes with 4,096 to 15,999 free unknowns. Otherwise
it selects LU below 10,000 and GMRES above or at that threshold.
The iterative methods use overlapping vertex patches. A small imaginary shift stabilizes each
patch inverse. The residual uses the original system, and an unconverged
solve raises an error. Automatic mode can retry with LU below 16,000
unknowns. Both 3D
Maxwell solvers assemble local matrices with up to four CPU threads
in Studio. In Python set the workers argument explicitly for parallel
assembly.

For scattering, **Mesh** shows the fitted tetrahedron count including PML.
**Solver** summarizes the free degrees of freedom, projected worker memory
and approximate time per solve. The footer counts the displayed physical
mesh only. Time estimates use CPU measurements on sphere meshes and
depend on the machine, material contrast, solver and convergence.
Results show elapsed computation time and, where available, worker
peak memory. Browser memory and retained results are separate.

Under **Resource limits**, set the share of available RAM per job
(40% by default, adjustable from 5% to 80%). The optional time budget
rejects estimates above the chosen number of minutes. Zero disables
the time check. Both settings are saved with the project. Studio
samples available RAM again for every job. Studio uses psutil.
Without it, the standalone builder assumes 2 GiB before applying the
selected share. Allow extra headroom for concurrent jobs.

The mesher checks a lower bound before allocation, then limits refinement
based on available memory. After fitting, Studio estimates assembly,
Krylov storage or LU fill using the actual free unknown count.
These are planning estimates, not hard operating-system limits.
**Fit mesh to budget** tries coarser meshes against the same settings.
It does not launch a solve. Check resolution again before interpreting
a fitted result.

**Local second order** enriches the edges and faces of contrast cells
with shared tangential functions. Its presets use three, four
and five base intervals per host wavelength. Large sparse factorizations can be slow. The Python
API also supports global second order with ``order=2``. Use meters for
mesh coordinates, wavelength and shell depths. The mesh includes the
absorber. Increase ``angular_order`` to check far-field integration.

.. code-block:: python

   import numpy as np
   from OptiFEM import box_mesh, solve_scattering_3d

   mesh = box_mesh(size=[2e-6] * 3, shape=[9] * 3)
   centers = mesh.points[mesh.cells].mean(axis=1)
   cube = np.max(abs(centers - 1e-6), axis=1) < 0.25e-6
   result = solve_scattering_3d(
       mesh=mesh,
       wavelength=1.5e-6,
       permittivity=np.where(cube, 1.1**2, 1.0),
       pml_depth=0.5e-6,
       direction=[1, 1, 1],
       polarization=[1, -1, 0],
       order=2,
       local_order=True,
   )
   print("Scattering (µm²)", result.scattering * 1e12)
   print("Extinction (µm²)", result.extinction * 1e12)

Driven Maxwell studies
^^^^^^^^^^^^^^^^^^^^^^

Select **Empty TEM guide**, **Dielectric slab** or **Scattering post**.
The frequency-domain solver uses lowest-order
`first-kind Nédélec elements <https://defelement.org/elements/nedelec1.html>`_
on linear tetrahedra. It solves for electric edge integrals and recovers
the magnetic field from the curl. Studio uses µm for the vacuum
wavelength in this workspace. The Python solver takes meters.

Choose the port model in **Physics → Ports**.

* **TEM** uses one forward launch. The output may be matched or absorbing.
* **TEM · two-port matrix** solves each matched end independently.
  Results show the forward field and both directions' powers and phases.
  Check reciprocity with the complex amplitudes, including their phase.
* **TE/TM · conducting walls** changes the sidewalls to perfect electric
  conductors and solves numerical modes on the two end planes. This
  requires straight, simply connected, isotropic lossless leads.
  With the loaded-port engine, multiple dielectrics may reach the end
  plane. Keep their transverse pattern constant along each lead.
  The resulting modes may contain both longitudinal field components.
  It uses a direct solve and supports up to 1,200 interior edges per
  end plane. The operating wavelength determines how many modes propagate.

Open **Two-mode interference** for a 1.2 × 0.4 × 2.4 µm empty guide at
a vacuum wavelength of 1 µm. In **Physics**, vary **Relative phase**
from 90° to 0°. Compare the electric field on a Y slice. The two
propagation constants differ, so changing the input phase shifts the
interference pattern. The input has 1 W total. Set the amplitude ratio
to zero to isolate the first channel. **Outgoing modes** gives complex
amplitudes as magnitude in √W and phase in degrees. Sum squared magnitudes
to recover outgoing power in watts. A lossless empty guide should transmit
nearly 1 W. Compare successively finer meshes before interpreting a small
reflection. Modes are sorted by decreasing propagation constant at each
end. Near degeneracies the numerical basis can rotate. The refinement
study checks total powers and stops if the channel count changes.
Export the result JSON for the complete complex matrix, outgoing rows
and incoming columns, lower end first, encoded as real and imaginary pairs.

If a guide is below cutoff, open **Diagnostics** and use
**Physics → Vacuum wavelength** to focus the setting. The shortcut leaves
the value unchanged. Shorten the wavelength or widen the guide. For the
empty **Two-mode interference** guide, the second mode needs a vacuum
wavelength below approximately 1.2 µm. Try 1.08 µm and solve again.
Studio estimates a trial wavelength only for the first two modes of
an empty rectangular guide with full end ports. For custom apertures
and dielectric structures, check every port cross-section.
**Numerical details** retains the original solver message.

Open **Results → Scattering matrix** to inspect magnitudes and phases.
Click an entry to select an input column and output row. A guided
lower-end input can become the sole excitation for the next solve.
Enable **Track modes across wavelengths** in Physics for a guided sweep.
Choose a stop wavelength above the excitation. Each sample solves the
whole network on the same mesh with fixed material indices. Overlap
matching preserves ordering and sign, stopping at channel-count changes
or uncertain matches. Plot power, group velocity or β₂ in sample order. The slider
updates the matrix, group velocity and β₂ for the selected input.
The spatial field stays at the excitation wavelength. Check derivative
convergence by increasing samples, especially at the endpoints.

Use **Import Touchstone** to inspect external S data within the dialog.
Studio reads Touchstone 1.0 RI, MA and DB with an explicit positive
reference impedance, 1–24 ports, and increasing positive frequencies.
Export writes Hz and real/imaginary pairs. Complex values are conjugated
between the file and solver time conventions. For simulated unit-power
waves the file uses a nominal 50 Ω reference. This does not model an
electrical impedance transformer.

For a narrow band with a flat background choose **Extract circuit &
resonance Q**. Fit one to eight shared simple poles using at least two
samples per pole plus two. Use many more points to resolve each linewidth.
The JSON model contains the direct matrix, poles and residues in Hz,
and the fitted band. Check passivity and independent samples before
circuit use. Relative error is measured on the fitting samples. The
loaded Q alone cannot distinguish coupling and intrinsic losses.
Supply independent intrinsic Q for each pole to infer external Q from
the sum of inverse quality factors.

For the TEM choices, the rectangular fixture has electric walls at the y limits and magnetic
walls at the x limits. The incident TEM wave travels along +z with a
peak y-directed electric field of 1 V/m and time convention exp(−iωt).
Use isotropic nonmagnetic media and a real background index. The input
uses a local TEM impedance condition. Choose a matched output or a
z-stretched output PML terminated by a conducting wall. Studio appends
the PML beyond the physical domain and excludes it from field plots.
Allow uniform material at both ports and increase the lead lengths
until near fields no longer affect the projections.

Reported reflection and transmission are the squared magnitudes of
the TEM amplitudes at the physical end planes. Complex S11 and S21
are exported as real and imaginary pairs. Above cutoff, these quantities
exclude higher-order modes. A wider guide or shorter wavelength can
allow other field patterns to carry power. The reported sum can then
fall below one even without absorption. Hover over the input wave or
focus it with Tab to inspect the wall conditions. Check power balance and convergence with
mesh density, lead length and PML thickness. A small algebraic residual
alone cannot establish accuracy. A coarse PML can cause the apparent
transmission to exceed unity. **Automatic** shares its solver plan with the engine.
Narrow layered guides with 8,000–40,000 tetrahedra, at least 32
equally populated z planes of up to 100 vertices and no skipped layers
use auxiliary GMRES with SciPy or direct LU without it. Other guides
above 16,000 fitted tetrahedra use matrix-free GMRES. Explicit direct plans
budget 128 KiB per tetrahedron including the absorber, with a higher
allowance for sparse fill above 16,000 elements.
Automatic, matrix-free and auxiliary plans check the configured share of available RAM
with a 128 MiB reserve and 32 KiB per tetrahedron. This estimate cannot
guarantee convergence or prevent an allocation failure.
Auxiliary GMRES uses first-order edges and the optional SciPy extra. The TEM fixture does not implement arbitrary optical mode ports.

For a reproducible empty-guide check, run the following with the GUI
or SciPy extra installed.

.. code-block:: python

   from OptiFEM import box_mesh, solve_maxwell_3d

   wavelength = 1e-6  # m
   mesh = box_mesh(size=(0.3e-6, 0.25e-6, 1e-6), shape=(5, 5, 17))
   wave = solve_maxwell_3d(mesh=mesh, wavelength=wavelength)
   print(wave.s11, wave.s21)
   print(abs(wave.s11)**2 + abs(wave.s21)**2)

The exact coefficients for this one-wavelength path are zero reflection
and unit complex transmission. For 2 × 2 × 8, 4 × 4 × 16 and 6 × 6 × 24
grid cells the absolute complex transmission errors were approximately
0.0602, 0.0144 and 0.00634. The dielectric slab test also compares both
complex amplitudes with the two-interface analytical solution.

.. _photonic-design:

Design with photonic crystals
-----------------------------

Choose **3D → Photonic crystals** on the home screen. Open a model
to edit individual solids or open its study and choose **Start run**.
Each of the four studies below solves three geometries at five
wavelengths. Read across a row to compare wavelengths at fixed geometry.
Read down a column to compare fabrication choices at one wavelength.

The models use a single TEM excitation, symmetry walls, air and a
lossless dielectric with a constant refractive index of 3.45. Reflection
and transmission are fractions of incident TEM power. These finite
fixtures measure port response. Establishing an infinite-crystal band
gap or confinement to the missing row requires additional analysis.
Choose **Wavefield → Signed field → Ey** and **Play cycle** to inspect the signed field.
The animation follows the phase of a harmonic solution.

Can a thinner woodpile reflect more light?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

In **Woodpile reflector thickness**, the four crossed layers stay in
contact as **layer** changes. Parallel layers are offset by half the
120 nm pitch. Require at least 60% reflection at each sampled wavelength
between 1.45 and 1.65 µm. For layer heights of 120, 160 and 200 nm, the
weakest reflections are 24.21%, 61.12% and 43.79%. Only the 640 nm total
stack passes this screen. The **Unreturned power** panel measures the
numerical power imbalance in this lossless model.

.. figure:: _static/woodpile.png
   :alt: Reflection, transmission and power imbalance across three woodpile heights and five wavelengths.

   The middle row meets the reflection target across all five columns.
   A single best sample cannot establish performance across the band.

How wide can the channel be?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^

In **Channel clearance and insertion loss**, the two inner rows of
posts move symmetrically. The ten outer posts stay fixed. At 1.55 µm,
the 60 and 140 nm clearances both meet a 0.1 dB insertion loss budget.
The 220 nm opening transmits only 83.40% there, yet passes 99.86% at
1.60 µm. Extend the sweep beyond that endpoint to locate the peak.
Insertion loss is :math:`-10\log_{10}(T)` for transmitted power fraction
:math:`T`. Reflected power contributes to insertion loss even in a
lossless material.

Should the etch go all the way through?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

In **Membrane etch endpoint**, fourteen square holes share one etch
depth. The centre site stays solid. Increasing **residual** leaves a
thicker floor while keeping the top openings fixed. At 1.55 µm,
through-holes transmit 85.91%. A 30 nm floor transmits 97.62% and a
60 nm floor transmits 93.97%. For a 95% target choose a 250 nm etch
in the 280 nm membrane. Repeat at 1.65 µm before specifying a band.

Which wavelength reveals a damaged cell?
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

In **Optical inspection of a damaged cell**, the upper centre site of
a two-layer lattice contains a 40, 100 or 160 nm tall block. The intact
reference is the 160 nm cube. Compare the absolute difference in
reflection between the intact and 40 nm rows. The strongest sampled
contrast occurs at 1.30 µm, where reflection changes from 24.89% to
22.70%. The largest reflection alone occurs at a different wavelength.
Remove **Inspection site** to simulate a completely empty vacancy.

Check the mesh before choosing a specification
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Change the base grid in **Mesh** and repeat the same geometry and
wavelength. The following comparisons use Auxiliary GMRES.

.. list-table::
   :header-rows: 1

   * - Measurement
     - Base grid → finer grid
     - Base
     - Finer
   * - Woodpile reflection, 160 nm layers at 1.55 µm
     - 8 × 8 × 16 → 12 × 12 × 24
     - 62.84%
     - 65.98%
   * - Channel transmission, 140 nm opening at 1.55 µm
     - 12 × 4 × 24 → 18 × 6 × 36
     - 99.58%
     - 99.00%
   * - Slab transmission, 30 nm floor at 1.55 µm
     - 10 × 6 × 12 → 15 × 9 × 18
     - 97.62%
     - 97.25%
   * - Inspection contrast at 1.30 µm, percentage points
     - 9 × 9 × 14 → 14 × 14 × 21
     - 2.19
     - 2.06

For inspection, the absolute reflected powers shift by more than the
defect signal on refinement. Compare matched meshes and reference
samples before setting an absolute detector threshold. Two meshes give
a sensitivity check. Refine both wavelength and mesh resolution before
drawing conclusions about a continuous band.

For the fifth model, follow **Photonic crystal cavity** in :doc:`flagships`.

Other volume experiments
------------------------

* Compare the **Dielectric pillar grating** and **Absorbing window**.
  Check how much incident power returns through the two TEM ports.
* Compare heat spreading in **Pin-fin heat sink** with heating around
  the unpowered center of **Annular microheater**.
* Find the field minimum in **Quadrupole electrodes** and inspect the
  radial field in **Concentric capacitor**.
* Compare current sharing in **Via array** with the temperature rise
  over the first 50 ns in **Fuse link**.

Measure distributions and spectra
----------------------------------

In **Results**, open **Distribution** and select a bar. The percentage
counts the area or volume of cells at or above the lower bin edge.
The RMS and peak location use one sample per cell, from raw cell values
or the average of linear nodal values. A peak cell center is an approximate
location. The CSV stores bin edges and fractions.

For a driven TEM guide, open **Polarization**. Studio uses the complex
x and y components of the electric field in the tetrahedron containing
the latest probe, or the origin. The dot marks phase zero. Positive
ellipticity rotates x toward y under exp(−iωt). The longitudinal field
is excluded. The exported ellipse samples one cycle in V/m.

For a transient run choose **Spectrum** at a probe. The latest 3D probe
defaults to the origin. At least four uniformly spaced samples are needed.
Studio removes the mean and applies a periodic Hann window. The bars show
one-sided amplitudes in the field unit. The export uses Hz. A thermal
step can produce a large low-frequency bin without any resonance.

Edit a solid on the canvas
--------------------------

Select a box and hold **Command** on macOS or **Ctrl** on Windows or Linux
while dragging a face to resize it. On an axis-aligned box,
hold **Shift** and drag a rectangle on a face to add a raised pad.
On an unrotated standalone box, hold **Shift** and **Ctrl** (or **Command**)
and drag outward to extrude the entire face into a separate touching
part. Hover a box edge or vertex for its length or coordinates and click
to highlight it. Moving a Boolean tool updates the parent solid preview.
History restores a selected part when its name and shape kind identify
a unique match.
Use the same resize shortcut on the outer face of the pad to set the height. To copy a
solid, hold **Alt** while dragging its translation handle.

In **Results**, open **Probes** and choose **Probe minimum** or
**Probe maximum**. For a constant cell value the probe sits at the tetrahedron
centroid. For discontinuous corner values the probe sits just inside
the chosen element so the adjacent material does not supply the reading.


Sketch and extend a solid
-------------------------

Select a box and open **Shape vertical edges**. Choose a corner size
below half the shorter side. **Chamfer** cuts straight corners. **Round**
uses five straight segments per quarter circle. Both actions convert
the box to a polygon extrusion. Undo returns to the original box.

Drag a vertex in the XY footprint. Double-click an edge to insert its
midpoint and right-click a vertex to remove it. **Snap** uses tenths of
each dimension. The square represents normalized coordinates, so the
3D view shows the physical aspect ratio. The editor accepts simple
polygons of 3 to 32 vertices.

For a box, cylinder or extrusion with unbound Z position and depth,
open **Extend end face** and enter a distance. **Extend +Z** or
**Extend −Z** changes one end while keeping the other fixed.

Sketch and inspect an assembly
------------------------------

Choose **Geometry → Add → Extrusion**. In **XY sketch**, use **Redraw**
and click the points of your outline in order. **Close profile** accepts
a simple polygon and makes one undoable edit. Select a vertex to type
its X and Y offsets from the center. **Keep axes** preserves connected
horizontal and vertical edges while moving that vertex. The dimensions
above the sketch control its scale and extrusion depth.

**Assembly** shows the volumes of the Boolean groups and positive-volume
intersections between groups. Touching faces do not count as overlap.
An intended overlap can represent material precedence. **Export STEP**
preserves the separate parts, including such overlaps, in millimetres.
It excludes the background and physics. The optional OptiFEM CAD extra
provides these operations in an isolated local process.

**Model history** lists recent changes to solids held in the undo stack.
Restoring an entry also restores the physics and materials at that edit.
Undo returns to the previous model. Save projects for permanent copies.

Build an editable STEP design
-----------------------------

Open **Geometry → Assembly → Parametric design**. The starter plate
has four circular holes. Select the cylinder, change **Instances** to
three and choose **Build & inspect**. Check the solid count, assign
copper and generate tetrahedra. To solve through the plate, enable
steady heat conduction along Z and set the two end temperatures.

**Save design** downloads editable JSON. Reopen it with **Open design**.
Save before closing the dialog. **Download STEP** exports the resulting
solids. Save the materials and study separately with **Save STEP study**.
Editing a generated design clears its previous mesh and results.

Dimensions and placement use millimetres. Plate and polygon extrusions
start in the XY plane. The chamfer offset trims both sides of each
plate corner equally. The loft connects two coaxial circles. The
rectangle revolves about Z from its inner radius. The swept disk follows
a circular arc about Z, so the bend radius must exceed the disk radius.
Angles are degrees. A positive orbit radius repeats a feature around
its local Z axis. For linear patterns set the orbit radius to zero and
enter the X pitch. Choose only one repetition method.

Features run in list order. **New part** adds separate solids. **Union**,
**Subtract** and **Intersect** act on the accumulated solids with all
instances of the current tool. Overlapping parts can prevent inspection.
Use a union when the parts should form a single domain. Studio accepts
up to 24 features and 64 instances including tools, with up to 32
instances per feature. Meshing accepts at most 24 resulting solids.

To generate a design from another program, write a version 1 JSON file.
This example creates a 20 mm by 12 mm plate with two through holes.

.. code-block:: json

   {
     "version": 1,
     "features": [
       {"profile":"plate", "operation":"part", "width":20, "depth":12,
        "radius":1, "height":2, "x":0, "y":0, "z":0,
        "count":1, "pitch":0, "orbit":0},
       {"profile":"cylinder", "operation":"cut", "radius":1, "height":4,
        "x":-5, "y":0, "z":-1, "count":2, "pitch":10, "orbit":0}
     ]
   }

The shared file **optifem_studio/features.json** lists required dimensions
for each profile. Supply all placement fields and one operation from
``part``, ``add``, ``cut`` or ``intersect``. The local Studio endpoint
``POST /api/section/design`` accepts the same JSON and returns STEP bytes.
Design files contain numeric parameters only. The isolated CAD process
uses OpenCASCADE through Gmsh.

Fit and verify an imported STEP assembly
-------------------------------------------

In **Geometry → Assembly**, choose a trusted STEP file and assign one
material to each inspected solid. Under **Mesh STEP solids** enter every
intended bonded face pair. Leave the bond list empty for separated
parts. This workflow leaves your editable project unchanged.

For up to 24 solids the inspection lists shared face areas, zero-distance
pairs without a shared face, and positive gaps below the reported cutoff.
The cutoff is the cube root of total solid volume divided by six.
**Use detected bonds** replaces the bond list. Review every pair first,
especially sliding interfaces. Overlapping solids are rejected during
import. If a distance or contact query fails, review the pairs manually.

**Use assembly settings** enables three fit attempts, at least two quality
passes and intersection checks. It retains strict verification if selected.
Measured gaps guide the interval count, capped at three and limited by the
minimum permitted local size. A zero count disables gap sizing. These
settings can increase runtime. The global spacing floor accounts for
volume, face area and edge length. The generated mesh must still fit
the cell budget.

Open **Local sizing and verification**. Set a local field to zero to
disable it. Each field can reduce the requested spacing in its region.

* **Profile intervals** resolves the generating curve on a cone or
  surface of revolution. Higher values request smaller elements.
* **Gap intervals** requests local sizes on opposing solids, using positive
  clearance divided by the interval count. It does not fill air gaps or
  create bonds. Studio rejects targets below 1/32 of the global spacing
  to limit refinement. Set zero to disable this option. Local gap sizing
  requires an engine with the ``local_gaps`` option.
* **Quality passes** requests up to five passes of constrained interior
  smoothing and flips before the mesh checks. Zero skips this stage.
* **Trim intervals** resolves planar faces with curved trim edges using
  the square root of the face area divided by the interval count.
* **Rim ratio** grades spacing near the contours of planar faces with
  at least six edges. The local size uses this ratio times twice the
  area divided by the perimeter. Smaller positive ratios refine more.

**Maximum fit passes** defaults to one. Allow two or three to let
OptiFEM retry a missed geometry tolerance. Each pass opens the original
STEP data again and matches the inspected solid and face signatures.
Ambiguous assignments stop the fit. For a missed cone or revolution
face area without manual profile sizing, the engine can refine the
profile and trim and reduce the requested spacing. Other misses can
change curvature resolution or bulk spacing. The fit history shows
each pass and its worst area or volume error. Check both this history
and the final deviation before accepting a result.

For example, try a 1 mm tall truncated cone with radii of 1 mm and
0.75 mm. Use a spacing of 800 µm, eight segments per circle, 2% volume
and face area tolerance, and three fit passes. A second fit can use a
spacing of 192 µm with 21 segments per circle. Compare with two manual
profile intervals and review the element counts.

**Sampled distances** checks edge midpoints and centroids against their
supporting CAD surfaces. **Sampled + intersections** adds global checks
for overlapping tetrahedra and nonconforming contacts. **Strict +
intersections** also requires a conservative distance bound from every
point on each linear triangle to its own trimmed CAD face. The limit
is a quarter of the requested spacing for that heat level, held fixed
across its geometry retries. The one-sided bound does not establish
coverage from CAD back to the mesh or solution accuracy.

Strict mode requires a positive **CAD error allowance** in nanometres.
Justify it from the CAD representation, trim classification, evaluation,
and conversion to metres. It must remain below the limit for each heat
level. A failed bound can mean the verification work budget was
insufficient. Global checks can be expensive. The isolated worker has
default timeouts of 60 seconds for meshing or 120 seconds for the entire thermal study, and
the mesh limit is 75,000 linear tetrahedra per attempt.

**Advanced mesh export** writes Gmsh 2.2 volume elements in metres
with one material group per solid. The STEP solver and preview continue
to use the original linear tetrahedra. Turn off steady heat conduction
to access these separate exports.

* **Curved Tet10** elevates one checked linear mesh. Use one fit pass
  and zero quality passes. The engine checks the determinant throughout
  each quadratic element and measures surface and volume errors.
  Intersection checks apply to the linear precursor.
* **Swept Hex8** supports axis-aligned boxes that fill their rectangular
  bounding block. Declare all direct contacts. The Z spacing ratio
  multiplies the XY target spacing. Set a positive number of lower Z
  wall rows to specify the first thickness and geometric growth up to
  1.5. Reduce thickness or row count if the layers collide. The export
  uses the box metric and ignores tetrahedral fit settings.

**Sew a STEP copy** tries to join coincident faces at a tolerance in
nanometres. It requires an inspectable assembly. The engine rejects
ambiguous topology and tolerances that reach an existing edge length.
Open the downloaded copy separately to check the geometry. The original
study keeps its original solids.

**Edge resolution** estimates the number of global spacing intervals
across the shortest positive CAD edge. The suggested spacing aims for
three intervals within the mesh budget. A tiny trim edge may have
little physical significance. Check the actual surface approximation
and convergence of the quantity of interest.

Expand **Verification** to distinguish mesh checks from resistance
stabilization. Local fields can remain sensitive to refinement even
when resistance has stabilized. **Export field figure** saves a
2400 × 1320 PNG with the current orientation, visible solid, caption,
and the full field scale.

For structural solutions, **Play deformation** uses the displacement
components from the solve. Harmonic motion includes the imaginary
component. A static solution shows an illustrative cycle only. Visual
scale controls peak motion relative to the shorter projected span.
It leaves the reported magnitudes unchanged. Choose **Undeformed** to
inspect the original geometry.

**Save STEP study** includes the original file and all fitting controls.
Use **Choose STEP file** to reopen a saved study. Studio accepts small
rounding differences across machines. The solid order, names, face counts,
volumes, centres and editable boxes must still match uniquely. If they
do not, inspect the original file and check material assignments again.

Version 1 studies
default to a single sampled fit. Version 2 preserves fit controls.
Version 3 also stores device settings, including selected port centres
and areas. Generate tetrahedra again after reopening. Each port must
match one distinct planar patch. If the match fails, select ports again.
Older readers reject unsupported versions. The convergence CSV includes
the accepted spacing,
angular resolution, fit pass count, intersection status and, when strict
verification was enabled, the trimmed face bound in nanometres.

Editing and verifying a model
-----------------------------

Select a body and choose **Create array** then **Mirror**. Set the plane
and offset, inspect the preview and add the copy. In a profile, select
an edge to edit its length or align it horizontally or vertically.

Choose **Adaptive** in **Mesh** to set a change target. For a guided
sweep, refinement tracks the largest complex change in reflection or
transmission relative to unit excitation. Inspect the stopping reason.
A stable port reading alone cannot establish local field accuracy.

After solving, open **Checks** and choose **Export verification** to save
a JSON record of the inputs, mesh and available diagnostics. For an
imported heating project, check the deposited watts in **Solver details**.
The source is interpolated over the domain and normalized to preserve
its integral on remeshing. In **Results**, choose **Isosurface**, open
**Plot** and enable **Three levels**. Statistics refer to the
middle threshold.

Optimization and verification
-------------------------------

Open **Comb capacitor**, choose **Create study → Open in the 3D editor → Sweep and inspect fields → Optimize**, voltage and
maximum stored energy. Sample five settings from 0.9 to 1.1 V. Enable
**Include adjacent samples** to score each interior voltage by the worst
of three neighboring values. The maximum moves from 1.1 to 1.05 V because
the endpoints serve as tolerance samples. Select a row in Results to
inspect that field. The star identifies the best sampled setting.

For scattering, **Adaptive** preserves physical absorber depth by increasing
the grid and layer count together. Studio divides each cross-section change
by the larger magnitude of that same area on the two meshes. An area
that stays zero contributes zero. An entirely dark result cannot pass. It checks energy mismatch and residual before accepting
the result. The six-layer cap can stop a study early. The engine's
``verify_scattering`` also checks independent domain and absorber changes.

For planar results with a vector field, choose **Plot** then
**Flow style** and **Texture**. Line integral convolution follows the
local vector orientation. Use arrows to distinguish opposite directions.

Select **Publish** then **Jupyter notebook** to rerun a resolved model,
compare measurements and write a new project. Run the notebook with
OptiFEM and Studio installed. Each execution chooses an unused filename.
The export records runtime versions and the selected inputs. It does
not repeat the optimization or adaptive search.


Revisit a design
----------------

In **Geometry**, open **Edit history** after an edit. Selecting a state
restores the whole model. Later states stay available until you make
another change. These snapshots belong to the editing session.

Open **Comb capacitor**, choose **Create study → Open in the 3D editor → Sweep and inspect fields → Optimize**, and set
**Second parameter** to the first drive finger's x dimension. Run the
study. Each cell in **Results** opens one solved pair. The star marks
the best sampled pair. The search accepts up to 32 pairs and cannot
rule out a better value between samples.

Scattering controls
-------------------

* With an adaptive target, choose **Adaptive h/p** in the Nédélec control.
  A large energy mismatch triggers local second order before further
  mesh refinement. Only successive grids at the same order establish
  convergence.
* For separate particles, select **Forces by particle**. Leave a layer
  of background mesh between the bodies and around them. Multiply the
  reported components by irradiance in W/m² to obtain pN.
* With expansion feedback, choose **Move optical mesh** to recompute the
  electromagnetic response on displaced interior vertices. The geometry
  editor, thermal mesh and absorber boundary stay in their reference
  positions. This approximation is intended for small deformations.


Benchmark the scalar presets
----------------------------

From the Studio checkout, run ``python tools/mesh_benchmark.py`` to
compare 2D and 3D heat transfer. Add ``--extra-fine-3d`` for the largest
request. The memory check can skip cases. The slab is 2 µm thick,
heated uniformly at 3 TW/m³ with conductivity 2 W/(m K). Only the lower
face is held at 300 K. The exact mean temperature rise is 2 K.
The benchmark checks a 1% tolerance, reports the cold solve and the
median and range of three warm solves per grid. Each fresh process
includes meshing, solving and building the result arrays. Peak RSS on
macOS and Linux includes imports and excludes the browser. Timings
exclude network transfer, startup and rendering.


To track a change, capture a baseline and repeat the same presets on
the same idle machine. Use distinct files so the shell preserves the baseline.

.. code-block:: console

   python tools/mesh_benchmark.py > before.jsonl
   python tools/mesh_benchmark.py --baseline before.jsonl --max-increase 0.25 > after.jsonl

The comparison exits unsuccessfully if the warm median or available
peak RSS grows by more than 25% on any grid. It rejects skipped solves,
changed element counts and mismatched environment records. Repeat an
unexpected slowdown to distinguish it from background system activity.


Assembly contacts
-----------------

The assembly report lists shared face areas in µm² when the CAD engine
supports contact inspection. A positive overlap is reported separately.
Point and edge contacts have no shared area.

Open **Thermal vias → Geometry → Assembly → Simulate interfaces**.
Choose Z for end loading. Studio suggests an axis from the contacting
parts. Check it against the actual planar supports before solving.
This separate test needs OptiFEM with its CAD and SciPy extras.
It uses only the solid groups, excluding background and body sources.
Closing Assembly discards test settings. The main Solve keeps its own
boundary conditions.

* For heat or current, assign each component a positive conductivity.
  Set the resistance times area on each pair in m² K/W or Ω m².
  Zero joins the nodal values. The high end is held at the specified
  difference relative to zero on the low end. Other faces are insulated.
  The reaction is heat flow in W or current in A. Signed interface flux
  is positive from the first named component to the second.
* For mechanics, enter each Young’s modulus and Poisson ratio. The low
  face is clamped and the high face moves by the specified compression
  and transverse slide. Bonded joints share displacement. Frictionless
  joints develop compressive normal pressure, allow tangential slip and
  open under tension. The displayed pressure is averaged over the
  initial shared area. Each independently sliding group needs support.

**Run interface test** builds a conforming linear tetrahedral mesh.
Compare results with **Refine contacting parts** off and on. Refinement
reduces spacing near all surfaces of touching parts. This direct solve
accepts up to 12,000 nodes. The mechanical formulation uses a normal
penalty with fixed initial normals. Restrict it to small strains and
small slip on initially touching surfaces. It cannot find new contacts
or follow large rotations. Check pressure sensitivity to mesh spacing.

As a quantitative check, place two 1 µm cubes end to end on X with
conductivities of 1 and 2 W/(m K). A 1 K difference gives 0.667 µW
through the perfect joint. Adding 10⁻⁶ m² K/W reduces this to 0.400 µW.

Edit a solid and compare results
--------------------------------

Choose a profile in Geometry. Set **Edge length** in µm and lock
it to hold that dimension as vertices move. **Keep axes** maintains
horizontal and vertical relationships. Switch **Profile operation**
between **Extrude** and **Revolve**. In the latter the left edge is
the axis and the sketch describes radius and height about local Z.
Choose any subset of the four upright box edges for fillets and chamfers. Rounded corners
use five straight segments per quarter turn. In a sketch, select a vertex
and choose **Shape selected corner** to replace it with a chamfer or a
five-segment fillet. Release locked edge lengths before changing the vertex
count. The operation edits the sketch and can be undone.

Edit the original body in the ordered solid list to update the preview.
Check named surfaces after a cut or a change of operation. A retained
body keeps its material, but a removed or split face may need a new
boundary selection. Inspect the mesh before solving thin features.

In Results, adjust low, middle and high opacity in the volume plot
settings to reveal interior values. Use **Integrals** to restrict
measurements to a region boundary, domain face or available contact.
Keep the same field scale when comparing views. In **Publish**, open
**Figure panels**, capture up to six views, edit captions, choose one
to three columns and export a PNG. Captures preserve the displayed
view at the time of capture.

Inspect and present a 3D assembly
---------------------------------

Select a body in **Geometry**. **Show dimensions** keeps measurements
visible with the move tool. Double-click an unbound value to edit it.
The bright silhouette follows the selected solid and ignores mouse clicks.

Choose **Presentation view** in the camera controls and open **Assembly
appearance**. Adjust **Explode** and choose a direction, or isolate a
selected component. The offsets and opacity affect the display only.
Contact shadows use ambient occlusion on compatible GPUs for opaque
assemblies. The results renderer preserves the quantitative color scale.

For three simultaneous cuts, solve and choose **Slice**. Enable **Three
planes** in **Plot**. Select X, Y or Z and move the slider.
Each plane retains its own position. Linked comparisons share these settings.
The plane slider moves the slice manually in µm from the domain center.

For a transient result, choose **Play time** below the color scale.
Playback restarts from the beginning when the last frame is selected.
Pause or drag the time slider to inspect a frame at the current slice.
Studio records temperature for transient heat and Joule heating, speed for
transient flow, and each field for time-dependent custom equations.
When a field only has a final state, use the shortcut beside **Final state**
to return to a recorded field. Static results have no time bar.

Use **Perspective projection** in the camera toolbar to switch between
perspective and orthographic views without changing the solved field.
**Plot → Deformation** shows a static solution at its solved displacement
or at the selected magnification. Recorded histories follow the timeline.
Mode shapes show a normalized oscillation at a slowed display rate.

For a rotating assembly, :ref:`try the jet turbine <jet-turbine-rotor>`
to see how the calculated shaft speed controls playback.

Use **Results → Export** to save the current view.

* **Still image (PNG)** saves a single image. For deformation, stop
  playback first if you want the full displacement.
* **Animated GIF** appears for modal and rotor playback, time histories, moving
  streamline markers and fields with phase playback, including signed
  wavefields. Choose the view and magnification before exporting.
  The selector beside **Animated GIF** sets the frame rate from 5 to 30 fps.
  The default is 10 fps. Rotor clips last three seconds. A modal
  cycle takes three seconds at 1× and six seconds at 0.5×. Higher frame rates add
  frames and can increase file size. Time histories use the nearest solved
  samples, including the first and last. Playback speed is illustrative.
* **Video** records the same views and captions at 1440 × 960 pixels.
  Studio offers MP4 when the browser supports it, or WebM when available.
  Choose 5 to 30 fps beside **Video**, independently of the GIF setting.
  The default is 10 fps. Browsers using real-time recording can drop
  frames if the plot takes longer to render than the frame interval.

Keep the view open during export. Click **Cancel** to discard the animation.

.. _machine-examples:

Motor, wind rotor and laser scanner
-----------------------------------

Change the physics on a fitted solid
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Open **Jet turbine rotor** or insert the **Swept turbine blisk** in a
blank volume. You can reuse the same mesh for a different calculation.

#. Choose **Physics → Change physics → Joule heating**. Studio sets the
   drive aside and lists DC conduction and heat transfer as active fields.
#. Open **Boundaries**. Set the terminal voltage and choose **Blade tips**
   as the terminal. The shaft bore becomes ground. Choose the sink surface
   independently and set its temperature.
#. In **Model → Coupling map**, enable **Heat → Elasticity** to compute
   thermal expansion. Choose the fixed face in **Boundaries**.
   Check the expansion coefficient and elastic properties. In **Materials**,
   set the electrical and thermal conductivity for your part. The initial
   values illustrate the workflow and do not characterize a turbine alloy.
#. Use **Review** to check assignments, then **Solve**. Compare potential,
   temperature and displacement in **Results**. This calculation includes
   thermal strain only. It excludes the gas load and centrifugal forces.
#. Choose **Change physics → Solid mechanics** to restore the drive.
   In the **Coupling map**, turn off **Stator → Rotor** to supply inlet
   swirl directly. Turn it on to solve the guide vane passage.

For a heat-only study, set **Heat generation** in W/m³. With zero power
and one fixed sink temperature, the steady temperature is uniform.
Electrical studies need two separate surfaces. The wind rotor has shared
nodes at its support and load patches, so it offers mechanics and heat
transfer only.

Solve a heated rotor under load
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

Start with **Blank volume → Fitted solid → Swept turbine blisk**. In
**Physics → Coupling map**, enable **Heat → Elasticity**. Under **Thermal
load**, try a heat generation rate of 10,000 W/m³, conductivity of
15 W/(m·K), a reference temperature of 300 K and an expansion coefficient
of 12 µm/(m·K). These illustrative inputs describe a homogeneous solid.

The support is the thermal anchor. The other surfaces are insulated.
Studio solves steady conduction and passes the temperature rise to the
elasticity calculation. Thermal strain, centrifugal forces and any gas
loads act in the same linear solve. There is no temperature feedback to
the fluid. Check the small-strain assumption before interpreting stress.

Turn off **Gas → Rotor** to study prescribed rotation alone with the
thermal load. Turning gas back on starts with inlet swirl. Turn on
**Stator → Rotor** to restore the guide vanes. After solving, select
**Temperature**, **Displacement** or **Von Mises stress** in Results.
To isolate the mechanical contribution, set expansion to zero and solve
again with the same speed and gas settings.

Compare rotor loads
~~~~~~~~~~~~~~~~~~~

Three examples share the same blade geometry and elastic material.
**Centrifugal rotor** uses a fixed shaft speed with no gas flow.
**Swirl-driven turbine** uses a specified inlet swirl and a shaft balance.
**Jet turbine rotor** computes inlet swirl from the stator passage.
To isolate the effect of gas loading, prescribe the same speed in both
gas models as in the centrifugal example. Use **Coupling map** to
disconnect individual transfers in a working project.

Build a drive from a blank volume
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~

#. Open **Blank volume**. In **Geometry → Solids → Fitted solid**, choose
   **EV traction motor**, **Offshore wind turbine · scale rotor**, or
   **Swept turbine blisk**. This inserts a fitted mesh with support and
   load patches. The blisk starts with the guide vane load model.
#. In **Physics**, open **Loads & constraints** to inspect the support
   and applied forces. Select a row to go to its setting.
   **Active physics** identifies the calculation behind each component.
   Open **Coupling map** to see how torque, force and heat pass between
   components. Required transfers follow the selected load model.
   Check the modulus and Poisson ratio in **Materials** and set the
   mesh density in **Mesh**. Select **Solve**.
#. In **Results → Measure**, read the method beneath each measurement.
   Structural FEM gives the displacement, stress and reaction. The shaft
   balance gives equilibrium speed unless you prescribe it directly.
   The stator FEM solves one passage and repeats it by rotational symmetry.

To define a rotating load on your own volume, choose **Physics → Change
physics → Solid mechanics**. Under **Change physics → Engineering models**, choose **Rotating
machinery · guide vanes** to solve the stator passage or **Rotating
machinery · inlet swirl** to prescribe the swirl. Guide vanes require
equal X and Y domain lengths. Choose a **Loaded face** separate from the
**Clamp**. Check **Gas mass flow**, **Rotor density** and the material
stiffness against the scale of your part. The load acts on your selected
face. It does not generate blades or change the geometry.

You can also draw a solid, select **Solid mechanics** and apply a motor,
wind, magnetic gear or generator load. Choose separate support and load
faces. The rotation axis is Z through the origin. The model distributes
torque as a couple on the selected face and applies centrifugal loads
throughout the solid. For wind, the swept radius is half the X extent.
Use geometry and coefficients appropriate to these assumptions.
An equivalent surface load does not resolve a magnetic field or a wake.

Inspect fitted boundaries
~~~~~~~~~~~~~~~~~~~~~~~~~

In **Physics**, blue marks a fixed support and orange marks a surface
load on a fitted solid. Hover a label to reveal its triangles through
the solid. Click the label to focus the related input. Hovering a shaft
speed or rotor density highlights the solid affected by centrifugal loading.

For the wireless charging coupler, **Primary current** drives the circuit.
The **Mean axial force** label identifies the underside of the receiver
plate where the mechanical load acts. Hover **Coil gap** or **Primary
current** to inspect the same ring. The blue outer rim stays fixed.

Reading the example results
~~~~~~~~~~~~~~~~~~~~~~~~~~~

Open one of these models from the gallery and choose **Solve**. Use
**Results → Plot → Deformation** to inspect the result. Select **True**
for physical displacements or choose the magnification beside it. **Measure** reports the unscaled values.
Each linked study samples 11 settings. Choose **Start run** to draw
the curves.

* **EV traction motor.** The mesh covers the slotted rotor. The motor model assumes synchronous operation
  with zero direct-axis current. Double the phase current in the
  `traction study <http://127.0.0.1:8050/?study=tractioncore-sweep>`__.
  Torque doubles and copper loss quadruples. The temperature estimate
  uses a single thermal resistance to coolant. Efficiency includes
  copper loss alone. The model
  does not solve the magnetic field.
* **Offshore wind turbine · scale rotor.** The three twisted blades
  span an estimated 240 m, following the diameter of the
  `IEA reference rotor <https://www.nrel.gov/docs/fy24osti/89709.pdf#page=27>`_. The `wind study <http://127.0.0.1:8050/?study=windwheel-sweep>`__
  holds the tip speed ratio and force coefficients fixed. Power grows
  with the cube of wind speed and thrust with its square. Feathering
  changes the load coefficients while the mesh keeps its original
  twist. The solver uses aerodynamic coefficients without a wake field.
* **MEMS laser scanner.** Electrostatic pressure on half the plate
  twists two silicon bars. The `scanner study <http://127.0.0.1:8050/?study=torsionmirror-sweep>`__
  uses a fixed gap. Beam deflection is twice the fitted mirror tilt.
  Read the beam angle in **Measure**. Display magnification only changes the plotted deformation.
  Frequency is estimated from torsional stiffness and polar inertia.

The viewport displays the meshed parts and their solved fields.

Shaft playback starts from rest. The model integrates the torque balance
with inertia from the mesh and a linear resisting torque. The motor stalls
when the resisting torque reaches the electromagnetic torque. Set **Phase
current** to zero to verify standstill. The wind rotor uses a constant
aerodynamic torque at the design tip ratio and generator drag proportional
to wind speed. Zero wind gives zero torque. In both cases displacement
and stress represent equilibrium throughout playback. Geometry editing
does not generate motion.

Open **Results → Motion** for rotor playback, vibration modes or a
recorded displacement history. For a nonzero static displacement, choose
**Play deformation** in **Plot → Deformation** or **Motion**. This shape
preview pauses rotation and cycles between the undeformed geometry and
the full displayed displacement at the selected scale. Drag the slider
to inspect a fraction or choose **Reset deformation** to restore 100%.
The percentage describes the displayed shape only. It has no physical
time axis, and field values and probe readings stay at the solved state.
Starting rotor playback restores the full displayed displacement.

For a torque-driven rotor, the curve shows speed against physical time.
**Play rotor startup** begins at rest. Pause to read the current speed
or drag **Inspect angle** to examine an orientation. The angle changes
only the view. **Reset motion** rewinds playback. For the jet stage,
**Hold rotor still** lets airflow continue at a fixed rotor angle.
The lock also applies to animation exports.

Six CAD studies with equivalent loads
-------------------------------------

Open **Engineering** in the gallery and choose a model. Each flask link
runs a 13-point sweep. In **Results → Plot → Deformation**, enable
**Show surrounding assembly** to see the mechanism. In **Geometry**,
use **Presentation view**. Only the colored solid carries finite-element
results. The additional hardware provides context and starts hidden.
Use **Measure** for physical values. Three saved mesh results show how
a selected structural quantity changes with resolution. These comparisons test mesh sensitivity
and carry no experimental calibration.

* **Electromagnetic loudspeaker.** Sweep drive frequency across the
  cone resonance. The force factor converts peak current to axial force.
  The fitted cone supplies the stiffness for one moving mass and a
  viscous damper. The pressure at one metre assumes a compact baffled
  piston with effective radius 40% of the diameter. Use this estimate
  only when the wavelength greatly exceeds the radiator size.
* **Taipei-inspired tuned mass tower.** The nominal 480 m tower uses
  two coupled masses under harmonic base acceleration. The elastic roof
  compliance sets the primary stiffness. Compare roof motion with the
  bare tower at the same frequency. Set **Damper mass ratio** to zero
  to remove the absorber. The modeled primary damping ratio stays at 2%.
* **Coaxial magnetic gear.** Sweep electrical load angle to vary torque
  under synchronous operation. A fixed modulator and four input and
  sixteen output pole pairs give counter-rotation at a 4 to 1 speed
  ratio. The ideal coupling law omits magnetic saturation and slip.
* **Regenerative brake dynamometer.** The drive supplies constant torque.
  Bearing drag and generator damping set the final speed. Compare recovered
  electrical power and waste heat. The thermal resistance gives steady
  generator temperature rise. This operating point does not predict
  vehicle stopping distance.
* **Wireless charging coupler.** Vary the gap between coaxial coils and
  compare delivered power with winding loss. The receiver circuit uses
  an approximate gap-dependent mutual inductance. Set residual reactance
  to zero to cancel mean axial force while power transfer continues.
* **Adaptive telescope mirror.** A linear stack drives the central pad
  against the elastic stiffness of the mirror. At normal incidence the
  reflected wavefront range equals twice the axial displacement range
  on the polished face. Change the probe wavelength to express the same
  optical path change in waves.

For the cone and tower, **Motion → Play response** shows one slowed
harmonic cycle. Peak field colors remain fixed. The gear and brake
start from rest under drive torque. The charging plate and mirror are
static. Their moving gallery previews orbit the camera.

Compose a visualization
-----------------------

Open **Results → Plot → Visualization studio** on a solved 3D field.
Start with **Scientific** for the original display. **Cinematic** adds
lighting and flow styling where solved paths are available.
**Flow** emphasizes particles, **X-ray** fades the primary field and
**Performance** reduces the particle count. **Save look** and **Recall**
keep a snapshot while the panel is mounted. These display changes do not
alter the model, solver or numeric export.

For example, solve **Turning microchannel** and select **Surface**.

#. Open **Field layers** and reduce **Primary opacity** to 20%. Choose **Add field layer**.
   Select **Pressure** and **Slice**. Move **Layer position** through
   the channel. The layer has its own palette, range and opacity.
#. Add **Vorticity magnitude** as an **Isosurface**. Adjust its threshold
   and try **Depth peeling** to separate translucent surfaces. The renderer
   resolves at most four fragments per pixel up to four megapixels per
   render target. Larger targets fall back to conventional blending.
#. In **Vectors and clipping**, enable **Vector glyphs** or **Flow texture (LIC)**. The texture follows
   directions projected onto the selected plane. Black and white streaks
   have no arrow of time. **WebGPU texture** enables GPU convolution with
   a CPU fallback. **Surface streaks** show the adjacent cell vector
   projected onto each exterior face. They do not measure wall shear.
#. Switch to **Streamlines** and choose **Particles**, **Smoke**,
   **Ribbons** or **Arrows** under **Flow display**. With plane seeds,
   hold Shift and drag vertically in the plot to move the source. When
   velocities in m/s are available, transit times come from distance divided
   by local speed on the steady paths. Other untimed traces show direction.
   Smoke spread is illustrative. Ribbon orientation follows the path frame.

You can add four additional scalar layers with at most one volume.
Overlays use reference coordinates. Probe values and integral tools follow
the primary field. Choose a stored field such as temperature or stress to
combine it with another quantity at the same solved state. For complex
vector fields, **Polarization ellipses** shows normalized local phasor
orbits. Ellipse size does not represent absolute field strength.

For velocity components on a tetrahedral mesh, Studio differentiates the
linear interpolant of the three SI velocities and converts distances from
micrometers to meters. **Q criterion** is half the difference between
the squared Frobenius norms of the antisymmetric and symmetric velocity
gradients. Vorticity magnitude is the norm of the curl. Studio volume-weights
the cell diagnostics onto vertices for contouring. **Vortex cores** shows
magenta candidate segments where velocity is parallel to the real eigenvector
of a gradient with a complex pair. The segments remain visible through
the surface. Check sensitivity to the mesh before interpreting them.

On 3D field plots, frame the camera and set the opacity and clip
extent. Capture two or three keys at 0, 1.5 and 3 seconds. Choose **Animate
scene** and play or scrub the motion. The camera, opacity and extent use
the same clock as the displacement or rotor. On recorded fields the keys span
the recorded time range. On static fields choose **Play scene**. Keep the
clipping shape fixed. Each added layer can use independent clipping and
a fade or pulse envelope. **Create 360° orbit** replaces the current keys
with a full turn around the camera's up axis.

Under **Export**, the scene PNG controls capture the main 3D viewport
without HTML scales or labels. For 16K, pause motion and leave the camera
still. Studio encodes the image in 256-row strips. Each dimension is
limited to 16384 pixels. Use **Still image** to include the field scale.
Supported video encoders offer **Video size → 4K** at 3840 × 2160.

.. _jet-turbine-rotor:

Jet turbine rotor
-----------------

The gas enters along the shaft. How does it make the rotor spin?
The 18 stationary guide vanes turn the flow before it reaches the
24 moving blades. The rotor extracts torque as the gas loses angular
momentum.

The blade colors show displacement magnitude. Animation speed and
displacement magnification affect the display only.

#. With Studio running, open `Jet turbine rotor <http://127.0.0.1:8050/?volume&example=Jet%20turbine%20rotor>`__
   or find it in the gallery. Choose **Solve**.
#. In **Results → Plot**, select **Deformation** and **Stage**.
   Enable **Stator streamlines**, clear **Mesh overlay**,
   then choose **Motion → Play rotor startup**.
#. Select **Stator** to isolate the fixed vanes. Follow the orange
   traces as they turn. The rotor field and deformation controls stay in
   place and become inactive while the rotor is hidden. Select **Rotor**
   to inspect the blade tips, where displacement is greatest. Switch back
   to **Stage** to restore the previous streamline setting.
   **Results → Measure** lists the passage mesh size, total flow, inlet
   swirl, speed, torque and axial thrust.
#. In **Physics**, keep **Rotation** set to **Gas driven**. Change
   **Vane exit angle** from 54° to 0° and solve again. Leave the mass
   flow and axial speed drop unchanged.

.. list-table:: Results on the default mesh
   :header-rows: 1

   * - Vane exit angle
     - Rotor speed
     - Gas torque
     - Axial thrust
     - Peak displacement
   * - 54°
     - 9,223 rpm
     - 135.2 N·m
     - 280 N
     - 592.5 µm
   * - 0°
     - 0 rpm
     - 0 N·m
     - 280 N
     - 3.69 µm

**Why is there still thrust?** With straight vanes the inlet has no
swirl, so the gas supplies no starting torque. The prescribed axial
speed still falls from 180 to 145 m/s. At 8 kg/s, that change gives
8 × 35 = 280 N of thrust. The stationary blades still deflect under
this load.

**What the animation represents.** Studio solves steady potential flow
in one stator passage and repeats it around the shaft. A momentum balance
and shaft drag determine the equilibrium speed. The elastic solve includes
gas and centrifugal loads. Streamlines stop at the stator outlet. The model
leaves the rotor passage and exhaust flow unresolved.

AC heating under pressure
-------------------------

Open **Perforated bridge** in the 3D gallery. In **Physics** enable
**AC heating**, leave the default frequency at 1 MHz and set a loss tangent of
0.02. In **Materials** review the relative permittivity and electrical
conductivity of both the bridge and its surroundings. In **Boundaries**
choose opposite electrode planes and enter the **peak** terminal voltage
in volts. Use 1.4142 V peak to approximate a 1 V RMS drive.

Enable **Thermal expansion**, fix the lower Z face, then enable **Face
pressure**. Apply 1 MPa on the upper Z face. Positive pressure compresses
the body. Set the expansion coefficient to zero to isolate the pressure
response. Select **Solve** and look in Results for potential phase,
cycle-averaged heating, displacement and von Mises stress. The clamp
reaction reports the magnitude of the net support force in newtons.
Use **Create study** to vary frequency in Hz or pressure in MPa.

The electric solution uses peak phasors with positive time convention
:math:`e^{i\omega t}` and the complex admittivity
:math:`Y=\sigma+\omega\epsilon\tan\delta+i\omega\epsilon`.
The steady heat source is :math:`\operatorname{Re}(Y)|E|^2/2`.
A homogeneous lossless dielectric draws reactive current without heating.
Capacitive reactive power is negative. Phase at zero amplitude is undefined
and should be ignored. Test the real power against the volume integral of
the source before interpreting local maxima.

This model uses a common loss tangent and spatially varying isotropic
conductivity and permittivity. It assumes negligible induction and
propagation effects, steady heating and no resistivity feedback. The AC
solver uses direct factorization with a 120,000 tetrahedron limit in Studio.
The structural model assumes small strains and a uniform elastic material
throughout the meshed domain, including the background. The pressure acts
on a domain plane. This example demonstrates loading of the entire block.
It does not represent a free-standing bridge with a mechanical void.
Switching to transient or feedback physics removes the AC settings.

Fluid shear on a heated solid
-----------------------------

Run ``python tools/heated_wall.py`` with OptiFEM 0.38
to export ``heated-wall.vtu`` in the current directory. Moving water
loads the lower face of a conducting solid. AC losses heat the solid,
which expands against a clamp. The upper face is held at 300 K.
The flow and electrical problems are independent. Pressure, shear and
thermal strain act together in the structural solve. There is no moving
mesh feedback or heat exchange with the fluid in this example.

The transfer requires matching planar interface nodes. Supply the external
pressure in the same gauge as the fluid pressure. For a closed flow the
solver pins the pressure at one node. A separate pressure reference is
necessary to interpret absolute wall loads. The fluid solver also accepts
nonnegative ``porous_drag`` in Pa s/m² per cell for stationary porous
regions, equal to dynamic viscosity divided by permeability.

.. literalinclude:: ../../tools/heated_wall.py
   :language: python

Reference checks for field transfer
-----------------------------------

The paired engine tests in ``tests/test_field_loads.py`` compare nodal RMS
errors at fixed physical inputs. The bar is a unit cube with conductivity
1 W/(m K), uniform heating 2 W/m³ and a sink at 300 K on the left.
Its exact temperature rise is :math:`x(2-x)` K for x in metres. The
porous channel uses unit viscosity, resistance 9 Pa s/m² and driving
force density 9 N/m³. The exact axial velocity is
:math:`1-\cosh(3(y-0.5))/\cosh(1.5)` m/s on the unit square.

.. list-table:: Local development results
   :header-rows: 1

   * - Observable
     - Coarse
     - Medium
     - Fine
     - Fine limit
   * - Temperature error (K), 3, 5 and 9 nodes per axis
     - 0.03188
     - 0.007756
     - 0.001751
     - 0.004
   * - Axial velocity error (m/s), 5, 9 and 17 nodes per axis
     - 0.01512
     - 0.005172
     - 0.001539
     - 0.002

The fine limits bound absolute RMS errors to 0.4% of the 1 K temperature
rise and 0.2% of the 1 m/s velocity scale. They are numerical regression
criteria for these two problems only. Separate tests check the complex
current of two dielectric layers in series, pressure moments, energy
balance, support reactions and axial extension under a body force.
