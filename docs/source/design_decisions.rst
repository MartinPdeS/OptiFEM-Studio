From geometry to a design decision
==================================

Set the spacing of two rails
----------------------------

Open **Directional coupler**, press Ctrl/Cmd+K, choose **Model tree** and open **Geometry →
Parametric selection**. Name the selection *Rails*, check both rails and
choose **Center x**. Enter ``700 nm * ($i - 0.5)``. The preview should show
−0.35 µm and +0.35 µm. Choose **Apply selection** to commit both changes in
one undo step.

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

Solve the model. Enable **Mesh** in the planar results toolbar, then open
**Plot settings**. Try 25% opacity, a pale edge color and a line width of
0.5 px. In 3D, open **Plot settings → Mesh overlay** on a slice, clip, surface
or deformed solid to adjust opacity and color. The linked section shares the
overlay style. **Reset mesh style** restores the renderer defaults.

Open **Evaluate** below the plot. Expand **Field references** to identify
the field numbers. For a nonzero intensity in ``f1``, enter ``f1 / max(f1)``
and set **Output unit** to ``1``. Studio takes the maximum over all samples
before restricting integration to a region. Enter units consistent with the
formula. The output unit is a label and performs no conversion.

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

Verify the result
-----------------

Open **Checks**. Expand **Field coverage** to review sample counts and
finiteness. Inspect low-quality elements, available residuals, conservation
checks and boundary errors. A missing diagnostic stays unreported.
**Improve accuracy** runs refinements for a supported observable. Inspect
the last two changes and any time-step check against the requested target.
A small change in one quantity cannot establish accuracy for every field.
**Export verification** includes the inputs, available findings and checks.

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
