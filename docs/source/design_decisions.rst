From geometry to a design decision
==================================

Reuse a model across studies
----------------------------

Open **Model tree** from the navigation bar. Search for a part, equation,
load, study or run. The tree stays beside the viewport while you edit.

* **Selection rules** matches parts by name, shape, group or operation.
  Save a rule and select it again after editing geometry to refresh the
  matches. For drawn volumes, isolate the matches or set their mesh size.
  For transport studies, a material assignment applies to matching layers.
  Editing a part later does not automatically reapply the material.
* In **Physics → Boundaries → Named surfaces**, select the condition,
  assign its face, then save the surface. Choose a different condition and
  click the saved name to reuse it. Named solid faces follow remeshing.
  Triangle selections need the original mesh.
* **Study setups** saves the active physics, boundary data, mesh controls
  and solver settings. Restore a setup to apply them to the current
  geometry. Region materials remain shared. Check the assignments and
  solve. Use **Studies** for parameter sweeps and saved design plans.
* In **Results**, set the field, color scale and layers. Save a name in
  **Plot groups**. Select the name on another compatible run to restore
  the display without solving again. Volume groups include camera pose,
  clipping and visualization layers. Playback stays stopped.

Save the project as an **.ofem** archive to keep these entries with the model.

Set the spacing of two rails
----------------------------

Open **Directional coupler**, press Ctrl/Cmd+K, choose **Model tree** and open **Geometry →
Parametric selection**. Name the selection *Rails*, check both rails and
choose **Center x**. Enter ``700 nm * ($i - 0.5)``. The preview should show
−0.35 µm and +0.35 µm. Choose **Apply selection** to commit both changes in
one undo step.

In the model tree, open **Parameters → Trace dependencies** and select a
parameter. Each row shows another level of affected parameters. Select a
parameter to follow it, or select an affected part to inspect its geometry.

For a sweep, first define ``pitch = 700 nm`` in **Parameters → Edit expressions**.
Use ``pitch * ($i - 0.5)`` for the center. Studio fixes each zero-based index
in model order at apply time. Changing the pitch updates both centers.
Reordering the parts keeps the original bindings with their parts.

A part belongs to one named selection. Applying a selection moves the checked
parts into that group. Choosing a dimension replaces its previous binding.
Choose **Group only** to keep dimensions unchanged. Save a project archive
to retain the selection. These groups identify parts. Remeshing can still
invalidate a boundary selected by individual triangle indices.

Inspect and measure the field
-----------------------------

Solve the model. In **Results → Plot**, enable **Mesh** for a planar field. Try 25% opacity, a pale edge color and a line width of
0.5 px. In 3D, open **Plot → Mesh overlay** on a slice, clip, surface
or deformed solid to adjust opacity and color. The linked section shares the
overlay style. **Reset mesh style** restores the renderer defaults.

Open **Measure → Evaluate**. Expand **Field references** to identify
the field numbers. For a nonzero intensity in ``f1``, enter ``f1 / max(f1)``
and set **Output unit** to ``1``. Studio takes the maximum over all samples
before restricting integration to a region. By default **Output unit** labels the result without conversion.
Enable **Check dimensions** to convert compatible units or leave the output
blank for inferred units. For example, a potential in V can be displayed
in mV. A temperature plus a voltage fails the dimensional check. A ratio
of two temperatures has unit 1. Supported inputs include SI electrical,
thermal, mechanical and length units, products, quotients and integer powers.
Use manual labels for arbitrary optical units. The checker treats literal
numbers as dimensionless and requires dimensionless arguments to logarithms
and trigonometric functions. It does not convert offset scales such as °C.

Use **Measurement library** to name and save a formula, unit mode, region,
probe coordinates and interval count. Studio stores these definitions in
this browser for matching dimensions, ordered field names, units and part
names. Confirm that labels still identify the intended region after geometry
changes. Loading a definition clears the previous output. Choose **Evaluate
expression** again for the current result.

* **Integrate** reports the measure, weighted mean, integral and integral
  along the perimeter or over the surface. Shared internal edges and faces
  cancel. Selecting one region includes its interfaces with neighbors.
* **Point** accepts comma-separated coordinates in µm.
* **Line** samples the segment at equal distances and applies the trapezoidal
  rule. Increase the interval count until the integral stabilizes. A narrow
  gap can fall between samples. A sample outside the mesh stops evaluation.

Planar quantities use cell values. In 3D, Studio evaluates the expression at
nodes and interpolates those values linearly. This can smooth jumps at
material boundaries. For example, integrating temperature over a volume
returns K·µm³. Multiply by a suitable volumetric heat capacity and use a
temperature difference to calculate stored heat. **Export measurements**
saves the summary or the individual probe samples as CSV.

Compare optical modes
---------------------

Open **Mode analysis** for a solved waveguide. Select a reference mode, a
comparison mode and a region. Studio integrates the reference intensity
over that region and reports its share of the total. The centroid uses the
whole cross-section. The reported overlap uses the complex electric vectors
of both modes on the same triangles.

.. math::

   O = \frac{\left|\int_A \mathbf E_a^* \cdot \mathbf E_b\,dA\right|^2}
            {\int_A |\mathbf E_a|^2\,dA\int_A |\mathbf E_b|^2\,dA}.

Compare a mode with itself to check for 100% overlap. A global phase change
leaves this number unchanged. Excitation, magnetic fields and losses also
matter when calculating transferred power. The beat length is the vacuum
wavelength divided by the absolute difference in real effective indices.
Equal indices have no finite beat length. Export the mode pair and readings
as JSON before changing geometry.

Inspect a coupled model
-----------------------

Open **Current bottleneck** and choose **Physics → Coupling map**. Follow
the arrow from the current solution to the heat equation. Disconnect Joule
heating and solve again to isolate the material heat sources. Reconnect it
and enable the return arrow to iterate with temperature-dependent resistivity.
Review the coefficient and check the final temperature defect. Turning off
a transfer also clears feedback that depends on it.

The available arrows follow the active model. Optical modes can receive
temperature and electric fields when corresponding coefficients are present.
A 3D steady thermal model can drive elastic expansion. A scattering model
can transfer absorbed power to heat, then return an index change with
optional expansion. Required arrows belong to the selected physics.
Change the physics to remove a required transfer. A connected arrow alone
cannot establish a nonzero response when a material coefficient is zero.

Verify the result
-----------------

Open **Checks**. Expand **Field coverage** to review sample counts and
finiteness. Inspect low-quality elements, available residuals, conservation
checks and boundary errors. A missing diagnostic stays unreported.
**Verification → Start verification** runs refinements for a supported observable. Inspect
the last two changes and any time-step check against the requested target.
A small change in one quantity cannot establish accuracy for every field.
**Export verification** includes the inputs, available findings and checks.

**Numerical evidence** lists measured values and limits from the same
verification API as Python. When no evidence exists the panel says so.
For a homogeneous rectangular 3D conductor with opposing full-face electrodes,
Studio compares Joule power against :math:`\sigma A V^2/L`. For electrostatics
the corresponding stored energy is :math:`\epsilon A V^2/(2L)`. These checks
use a relative tolerance of one part per million because the exact potential
is linear. They require a nonzero bias and exclude custom contacts, feedback,
transient models and AC excitation.

**Compare with a reference** accepts a scalar in the observable's displayed
units and an absolute tolerance. **Save reference check** records the error,
threshold and comparison alongside the available numerical checks. Keep
the source of your reference with this file. A single scalar comparison
cannot validate the full solution.

In the study editor, **Verification → Require numerical checks** adds a
limit of at least 1. The value 1 means all reported checks passed, 0 means
a failure and −1 means no evidence. This limit excludes failed and
unavailable samples from design ranking. **Mesh check per sample** is
independent. Select one change for screening or require two consecutive
changes within tolerance. Both use the primary observable and retain the
original reading. A zero denominator or a mesh that does not grow leaves
the comparison unchecked. Use the editor's adaptive verification for
additional physics-specific checks.

Vary a coupling by material
---------------------------

In **Physics**, open **Custom equations** or **Edit equations**. For a
practice model, choose **Two-field exchange** and **Replace draft**. Open
**Linear coupling matrix**. Each row represents a receiving equation, each
column an input field. Select the input from *v* to *u*. Under **Material**
choose a layer. Change the coefficient from −1000 to −450 and switch back
to **All regions** to inspect the unchanged default.

Editing a local connection copies that equation's input row for the chosen
material. **Inherit default connections** removes that local row while
retaining its diffusion, source and reaction overrides. The diagonal is
the reaction coefficient. In a conservative exchange model, update the
opposite coupling and the two diagonal losses consistently. Changing a
single coefficient generally changes the total balance. The scalar editor
supports up to eight fields on the same linear mesh. Review material
assignments after adding, reordering or removing layers.

Rank existing samples
---------------------

Open the **Current bottleneck** voltage study and run it. After the run
stops, expand **Optimize recorded samples**. Choose peak temperature as
the primary reading and Joule power as the trade-off. Try minimizing
temperature while maximizing power. Set a temperature bound, then change
the primary weight. Select a sample number to inspect its fields.

Studio removes samples with missing objective readings, failed checks,
failed requested mesh verification or a violated active constraint.
For a target, the loss is the absolute target error. For maximization,
the loss is the negative reading. Each loss is scaled from zero to one
over the feasible samples. A constant objective contributes zero.
The ranking combines scaled losses by the selected weight. A Pareto
design has no feasible competitor that matches or improves both losses
and strictly improves at least one.

The table displays up to 20 designs. **Export all feasible designs** saves
the complete ranking, inputs, readings and scoring settings. This comparison
uses existing samples only. To evaluate new candidates, edit the study and
choose **Optimize**. Its two-objective search uses the weight in primary
units per secondary unit.
