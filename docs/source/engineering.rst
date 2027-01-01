Verification and design
=======================

Explore a design before solving
-------------------------------

Open **Current bottleneck**, select **Neck** and choose **Create study → Open in the 2D editor → Compare design candidates → Sensitivity**.
Studio returns to Geometry and starts a coarse comparison. Increase its height from 0.25 to 0.30 µm. Compare the original
and current peak temperatures. Changing the width can open a gap at the
contacts. Studio uses a bounding-box check to flag possible contact loss
and skips those tests. Curved shapes can trigger conservative warnings.

Pause during a drag to request a coarse solve. The original design is the
one present when preview starts. After an edit settles, Studio reduces each
free primitive dimension separately by 5% and ranks the absolute changes
in the displayed quantity. The numbers are signed differences in its units.
They include mesh effects. Bound dimensions and custom profiles are omitted
from ranking. Select **Stop design check** and start another check to reset the baseline.

The preview uses at most 24 base intervals in 2D and six per axis in 3D.
Local features can still add cells. It reuses up to 24 exact matching
estimates in the current editor. Changing a shape recomputes the estimate.
Moving to another panel ends the preview. Choose **Solve** for a full result and **Keep as reference**
to retain it across solves. Transient models, wake flow, depth-resolved flow, custom equations,
3D waves, scattering, imported deposition, structural studies and selected
mesh faces require a full solve.

Read a coupled result
---------------------

Solve **Current bottleneck**. In **Results → Plot**, choose a quantity
under **Field**. When more than five fields are available, filter by name
or unit. Press Enter to select a single match. Open **Coupling sequence**
to see where the selected field enters the calculation. **Play solved fields**
steps through potential, Joule heating and temperature in transfer order.
This sequence does not represent elapsed time.

For a photothermal run, inspect absorbed
power density before temperature and any computed displacement or index
shift. A return arrow marks feedback. The diagram shows the solved fields
from the run, without storing every nonlinear iteration.

.. figure:: _static/pillar-path.png
   :width: 287px
   :alt: Five stages of the expanding photonic pillar with temperature selected

   **Expanding photonic pillar** reaches a displayed peak of 311.74 K
   with the default inputs. Select **Index shift** to inspect the field
   fed back to the optical calculation. See :doc:`optical_feedback` for
   the assumptions behind the mechanical model.

The hotspot gives coordinates in µm for one maximum of the displayed
temperature. In 2D it uses a triangle center and in 3D a mesh vertex.
Open **Probes** and select **Probe maximum** to place a probe. Check the nodal peak separately
when smoothing or spatial averaging matters.

Interpret periodic signals
--------------------------

* **Cylinder wake** estimates shedding frequency from rising crossings
  of the mean transverse speed up to four diameters downstream. Strouhal
  uses the cylinder diameter and peak inlet speed. The estimate needs two
  complete cycles, at least five samples per cycle and cycle lengths
  within 20% of their mean. Weak signals below 1% of inlet speed are
  rejected. Repeat with a different recording duration to check aliasing.
* For a 3D wave or scattering study, choose **Create study → Open in the 3D editor → Sweep and inspect fields → Sweep** and
  **wavelength**. Studio looks for a transmission peak or dip, or a
  scattering peak. It estimates apparent Q as the sampled center wavelength
  divided by the interpolated width at half the excursion from the average
  endpoint level. Use an isolated, narrow line and repeat with finer
  wavelength spacing. Overlapping modes, sloping baselines or undersampling
  can bias this estimate. A sweep without a resolved feature gives guidance
  instead of a Q value.

Try **Photonic crystal cavity** with the default mesh. Sweep wavelength
from 0.9 to 1.1 µm and change only **Samples**. These local runs illustrate
how the sampling interval affects the reading.

.. list-table::
   :header-rows: 1

   * - Samples
     - Peak wavelength
     - Width
     - Apparent Q
   * - 17
     - 1000 nm
     - 89.2 nm
     - 11.2
   * - 31
     - 1006.7 nm
     - 89.02 nm
     - 11.3

The sampled maximum shifted by 6.7 nm even though Q changed by less
than 1%. Repeat with a finer mesh and check the endpoints before using
the value in a design. This comparison tests wavelength sampling only.

Check a result before using it
------------------------------

After solving, read **Results → Solution quality**. **Verify solution**
starts a mesh study for the displayed quantity and target. To choose another
quantity or target first, open **Verification** in the sidebar. If the run
needs review, inspect the flagged checks before spending time on refinement.

**Mesh unchecked** means there is no refinement history. **Target not met**
means the study did not demonstrate convergence. **Incomplete evidence**
identifies missing tests. **Needs review** flags a failed check or model
warning. **Selected checks passed** applies only to the reported checks.
Solve again after changing the inputs to assess the edited model.

For scalar heat and electrical solves, Studio divides the maximum
absolute free-node residual by the sum of absolute fixed-node reactions
when available. Solver relative residuals use the solver's own scaling.
The screening thresholds are 1e-6 for these ratios, 1% for available
balance defects and 1e-8 K or V for prescribed-node errors.
Studio checks the last two mesh changes and any final time comparison
against the saved target. Missing checks are listed separately. After a
successful study, **Run again** proposes half the previous tolerance with
a minimum target of 0.001%. Check the monitored quantity before repeating.

A two-port or guided-mode run adds reciprocity and coherent power
checks. Studio compares the scattering matrix with its transpose and
checks the squared singular values against one, with tolerance 0.001.
For absorbing devices and incomplete TEM projections the power check
only flags excess power. A deficit can include unobserved modes.
**Export verification** includes the matrix and checks. A small
reciprocity defect alone does not establish accuracy.

Mesh sensitivity applies to the selected quantity. It does not bound
error in all fields or quantify uncertainty in the physical model.
Studio does not assign an uncertainty percentage without a validated
estimator.

#. Open **Perforated bridge** in 3D and solve. Open **Verification** and
   select **Joule power (W)** under **Mesh convergence**. Leave the change
   target at 1% and click **Start verification**.
#. Follow the changes as each mesh completes. The chart shows the target
   and the table gives the measured values. Cancelling leaves the original
   solution intact. A completed study adds a run to **Runs**.
#. Open **Inspect mesh comparison** to compare the original and accepted
   meshes while both runs are available. **Show refinement indicator**,
   when available, highlights regions to inspect on the solved model.
#. Review any remaining warnings independently. Use **Export verification**
   for a JSON record. Repeat with peak temperature selected if that is the
   quantity that matters for your design.

.. figure:: _static/solution-quality.png
   :alt: Perforated bridge verification with successive changes in Joule power

   In this run the last two changes in Joule power met the 1% target.

For a new 3D study, select **Mesh → Adaptive** before pressing
**Solve**. Single steady runs monitor peak rise above the sink for heat,
stored energy for electrostatics and Joule power for DC or Joule heating.
In 2D, **Mesh → Adaptive** also supports modes, channels, transient
heat and custom equations. See :doc:`drawing` for the quantities checked.
Use **Solution quality** after a solve to choose another available observable.
Replace triangle-specific contacts with named surfaces first. Sweeps retain their own meshes.
For 3D transient heat and Joule studies, Studio refines globally and
compares the peak excursion from the initial temperature. It checks
the time step on the accepted mesh separately. Custom 3D equations
use global refinement, a field mean and the equation residual.

Studio tries up to four meshes. On an interior face it squares the jump
in normal flux, multiplies by face measure and characteristic length,
then splits the contribution equally between the adjacent elements.
The flux is heat flux, electric displacement or current density depending
on the observable. The **Flux jump indicator** in Results displays the
square root of each element's contribution as a percentage of the largest
on that mesh. A value of 100 locates the strongest mismatch. It says
nothing about the percentage error of the solution. A uniform flux
produces a zero map.

For steady 3D heat with a peak temperature or rise target, Studio solves
a second problem with a load at the current hottest nodes. The local
variation of that adjoint weights the flux jumps, retaining at least 5%
of each contribution. This prioritizes cells influencing the current
peak. The hottest location can change under refinement. Check the
observed change in the peak across meshes. If the adjoint fails to
converge, Studio uses the unweighted jumps.

With **Adaptive** selected in 3D, Studio ranks individual tetrahedra
and marks enough to cover half the total indicator, up to 1,500 per
local pass. Each marked cell splits along its longest edge. Neighboring
cells sharing that edge split too. Global passes mark every tetrahedron.
Studio stores the parent mesh identity and split list for replay. Select
**Coarsen one level** to undo a pass. Changing the geometry or base grid
starts a new sequence. The indicator estimates spatial variation in flux,
so check displacement and peak stress separately.

For regional verification from **Solution quality** without element refinement,
Studio ranks regions by summed contributions and targets enough regions
to cover half of the total, including near ties. It uses global refinement
between local steps and when the background dominates. If the proposed
mesh exceeds the budget, Studio tries smaller changes where possible.

The relative change is the absolute difference divided by the magnitude
of the newer value. Zero gives an undefined change. Two consecutive changes
within the target establish sensitivity for this sequence only. A resolution
or resource limit can stop the run earlier. The last successful mesh
remains available. For a second example, open **Current bottleneck**
in 2D and monitor Joule power per unit depth. Compare the indicator at
the contacts with the global change in power. Check conservation, physical inputs and an independent
reference before drawing conclusions.

Analytical benchmarks
---------------------

Run ``python tools/benchmark.py > benchmark.csv`` from the checkout.
The script measures six solves at three resolutions. The time column
is shared by all quantities from a single solve.

The test block is 4 × 3 × 2 µm with 2 V across the 4 µm length.
The four lateral faces are electrically insulated. In the conductor,
conductivity is 2 S/m and thermal conductivity is 1 W/(m K).
The bottom is held at 300 K and the remaining faces are thermally
insulated. The uniform field of 500 kV/m gives 12 µW of Joule power
and a resistance of 333.333 kΩ. Integrating the heat equation through
the thickness gives a 1 K peak rise. The same geometry filled with
vacuum stores 2.65626 × 10⁻¹⁷ J. The script checks power, resistance
and stored energy to a relative tolerance of 10⁻⁷ and requires peak
rise error to decrease to below 0.6%.

To test the automatic mesh sequence separately, run
``python -m pytest tests/test_volume.py -k refine_temperature`` from the
checkout. The uniform conductor has a predicted peak rise of 1 K.
The test requires improvement with refinement, a final error below
0.02 K and closure of the current and heat balances.

Compare feasible designs
------------------------

In **Create study → Open in the 2D editor → Compare design candidates → Design grid**, choose an objective
and an optional upper or lower bound on another output. The Pareto
markers identify feasible samples where improving one objective would
worsen the other among the sampled points. Use **Monte Carlo** to sample
the two ranges independently with uniform probability. Keep the seed,
ranges and sample count together to reproduce the study. A feasible
fraction describes those samples under those assumptions.

Track optical branches
----------------------

Open **Directional coupler → Create study → Open in the 2D editor → Sweep and inspect fields**, select **Wavelength**
and run five samples. Select **Mode 1 Re(neff)** to see the smallest
overlap and the dispersion estimate at an interior wavelength.
**Export dispersion** saves the interior wavelengths, group indices and
dispersion in ps/(nm km). **Export sweep** includes each mode's overlap.

The first sample sets the branch order. Studio compares complex electric
fields with area weighting, matches branches one to one and aligns their
phases. When meshes change, the engine compares samples on their common
physical domain. A step below 60% overlap stops the sweep. Reduce the
step or request additional modes. Overlaps below 80% or a pair within
10⁻⁸ in complex effective index withhold dispersion for the affected
branch. At a degeneracy the overlap measures agreement between subspaces.
Individual modes in that subspace need not be unique.

The calculation uses centered differences of the real effective index
at three uniformly spaced wavelengths. Group index is n − λ dn/dλ
and dispersion is −(λ/c) d²n/dλ². Check the field shapes and refine
both mesh and wavelength spacing. A high overlap alone cannot establish
the accuracy of a second derivative.

Bring in a layout and optical data
----------------------------------

Use **Open** for a flat GDSII boundary layout or an ASCII DXF with
explicit units, circles and closed straight lightweight polylines.
Use convex polygons of 3–16 vertices and at most 24 profiles. Flatten
hierarchy first. Check scale, layer assignments and extrusion depth
after opening. These formats carry geometry only.

In the material library, import an optical CSV for an isotropic
material. The last column is extinction. For example, this illustrative
table gives an index of 1.49 and extinction of 0.0005 at 1550 nm.

.. code-block:: text

   wavelength_nm,n,k
   1500,1.50,0.001
   1600,1.48,0

Use 2–256 increasing positive wavelengths. Studio interpolates linearly
within the table. Include the whole sweep range in the file.

Share a run
-----------

Use **Publish** to export a standalone HTML report, print to PDF or
download a LaTeX summary for LuaLaTeX. The mesh history travels with
the verified result. VTK exports an unstructured grid in meters with
region labels and fields. In ParaView check whether a quantity is
attached to cells or points before comparing values across interfaces.

Optimize a design
-----------------

Open **Create study → Open in the 3D editor → Compare design candidates**. Choose one or two
independent inputs and a half range around each nominal value. Use
**Maximize**, **Minimize** or **Target**. A target ranks designs by
absolute deviation from the requested value. An optional limit rejects
candidates that violate a second observable. If no design meets the limit,
the nearest violation remains visible but cannot be applied.

Try **Dielectric sphere**. Select voltage and sphere diameter, use 10%
half ranges, a design budget of three, 1% input tolerance and a target
peak electric field of 1 MV/m. Each candidate evaluates its nominal
response and four corners. Fifteen solves produce three rows in the
viewer. Export the CSV for individual cases. Case zero is nominal.
The other rows contain the perturbed inputs. Element counts refer to
the nominal solve and times to the complete candidate.

Input tolerance uses the original input magnitudes, or one input unit
at zero. The offsets can extend outside the nominal search range.
Choose a range where the geometry and physics stay valid. Ranking uses
the worst sampled objective and constraint independently. For a single
input, the two endpoints replace the four corners. Sampling does not
bound intermediate responses.

Studio uses a derivative-free local coordinate search with fresh solves.
It starts at the center and halves the step after testing the neighbors
of the best feasible candidate. Check the chosen inputs on a finer mesh.
For problems with gradients, the Python engine also provides
``optimize_design`` and ``adjoint_gradient``.

Thermal expansion
-----------------

Open **Self-heating microbridge → Physics → Model**. Enable **Thermal
expansion** and choose the clamped domain face. The default illustrative
solid has Young modulus 70 GPa, Poisson ratio 0.33 and linear expansion
coefficient 23 µm/(m·K). The entire domain, including the background,
is one continuous elastic material. The ordinary material assignments
still determine the temperature and current fields. Use this model
only where the background represents solid support.

The steady temperature relative to the sink drives isotropic thermal
strain. The engine solves small-strain equilibrium with one fixed face
and all other faces traction-free. Results include displacement in nm
and von Mises stress in MPa. Peak stress uses raw element values. The
visible surface range can differ after interpolation. There is no
feedback from displacement to the heat or electrical solve. Studio uses a direct
solve through 5,000 nodes and matrix-free block Jacobi CG above that
size. Thermal expansion is limited to 120,000 tetrahedra and remains
subject to the mesh and memory limits for the thermal solve.

Reopen a Python study
---------------------

Save a resolved 2D section or 3D volume as an ``.ofem`` project. Run
several fixed-mesh studies without a browser in a fresh output directory.

.. code-block:: bash

   python -m optifem_studio.batch bridge.ofem capacitor.ofem --output results

Open the resulting archives from Studio's home page. To monitor a mesh
quantity, add ``--quantity "Joule power (W)"`` for compatible models.
The batch runner takes each saved model as input and creates a fresh
history containing one calculation. Existing output files are preserved.

.. code-block:: python

   from pathlib import Path
   from optifem_studio.batch import read_project, solve_archive

   model = read_project(path=Path("bridge.ofem"))
   model["voltage"] = 1.5  # V
   result = solve_archive(project=model, output=Path("bridge-1.5V.ofem"))
   print(dict(result["metrics"]))

For a reader without Studio, export an **HTML report**. The report
includes the original figure and an offline slice viewer for the chosen
3D field. Select X, Y or Z and move the slice. The colors average the
interpolated nodal samples at each polygon's vertices, which can smooth
jumps at material boundaries. The exported file contains coordinates,
connectivity and field values.

Model, study and result
-----------------------

A **model** freezes the resolved geometry and physical inputs. A **study**
specifies what to compute. A **result** retains the original inputs, the
mesh settings actually used and the numerical output. The same study can
run on another compatible model without carrying over the previous result.

The interactive solver, tracked optical samples and batch runner use the
same execution code. Existing editor archives still use ``ofem/2``. Their
view state and field arrays stay together. For scripts, ``studio-run/1``
records are ordinary JSON with an operation, the runtime versions, elapsed
seconds and unformatted observables. The engine receives a fresh copy of the
inputs for each run. Replaying a record uses the installed engine and
ignores saved numerical outputs.

.. code-block:: python

   import json
   from pathlib import Path
   from optifem_studio.batch import read_project
   from optifem_studio.execution import Model, Study, Result

   bridge = Model(project=read_project(path=Path("bridge.ofem")))
   study = Study("refine", quantity="Joule power (W)", tolerance=1.0)
   run = study.run(bridge)
   print(run.observables, run.data["refinement"]["reason"])
   path = Path("bridge-run.json")
   path.write_text(json.dumps(run.record(), allow_nan=False))
   repeated = Result.replay(json.loads(path.read_text()))
   print(repeated.seconds, repeated.observables)

For the local HTTP API, POST a JSON object with ``model`` and ``study``
to ``/api/section/study``. Use the resolved model and the dictionary from
``study.definition()``. Operations are ``mesh``, ``solve``, ``refine`` and
``inverse``. Sweep scheduling, dashboard layout and sample storage stay
in the browser. STEP inspection and guided demonstrations have separate
file formats. The percentage check measures sensitivity to mesh changes.

Two-level Schwarz CG
--------------------

For 3D steady heat transfer, current, electrostatics or Joule heating,
choose **Solver → Compute → CPU · Two-level Schwarz CG**. Inspect the
backend under **Results → Solver details**. The preconditioner solves
overlapping local problems and applies a coarse correction across regions.
Reuse the prepared system when only loads change. This option uses a
real, assembled positive definite system in double precision. Use the
ordinary CPU option for transient studies and temperature feedback.

In Python, pass ``backend="cpu", preconditioner="schwarz"`` to a steady
transport solve. The engine bisects the longest coordinate range at
the median until regions have at most 512 nodes. To specify your own
regions on a real positive definite matrix, construct
``OptiFEM.SchwarzSolver(matrix=A, partitions=labels, coarse=True)``.
The solve returns the solution and measured relative residual history.
A small residual alone cannot guarantee an accurate physical observable.

Run ``python validation/schwarz_scaling.py`` from the engine repository to
compare one and two levels. Each process assembles the same scalar
stiffness plus mass matrix and uses a manufactured nodal solution on the
unit square. The script reports setup time separately from the median of
three solves and checks both the residual and the solution error. Peak
memory includes the process and setup. The global matrix and coarse
factorization remain resident on each rank.

Regulated heat spreader
-----------------------

Open the `inverse design workspace <http://127.0.0.1:8050/?design=material>`_
with OptiFEM 0.39.x. Choose **Heat spreader**, four
Schwarz regions, projection sharpness 2 and feedback 50 %/K. Select
**Optimize material**. Compare the sensor temperature rise, power, mesh
history and material fraction. The design has 12 by 6 sites. The display
reports the nominal design. The loss chart includes the selected biases.

The thermal model uses a fixed spatial load profile. A controller reduces
the power according to `P = 1/(1 + g ΔT)` W, where `g` is the feedback
in inverse kelvin and ΔT is the load-weighted temperature rise in K.
At zero feedback the power is 1 W. This is a lumped controller. For local
temperature-dependent resistivity use the electrothermal feedback model.

.. code-block:: python

   from optifem_studio.execution import Model, Study

   plate = Model(project={"kind": "thermal"}, specimen=True)
   design = Study("inverse", controls=dict(
       fill=40, margin=1, radius=1, iterations=8, target=3,
       bias=10, sharpness=2, feedback=50, partitions=4,
   ))
   run = design.run(plate)
   print(run.observables, run.data["controller"])
   print(run.data["checks"], run.data["meshChanges"])

The design checks directional derivatives at two step sizes before
optimization. A passing derivative check does not imply a converged mesh.
Inspect both indicators. With the engine API, use
``OptiFEM.topology.DensityFilter`` for arbitrary design sites and positive
cell volumes. Its ``minimize`` method accepts a callback returning the
loss and its density gradient and increases projection sharpness in stages.
The weighted material budget is preserved at every stage. Intermediate
densities are allowed, so validate a thresholded geometry separately.

For user-defined steady couplings, register typed ``PhysicsBlock`` responses
with ``OptiFEM.workflows.connect_physics``. After solving, pass the state
and a pullback per block to ``coupled_adjoint``. Each pullback returns local
port derivatives and a vector of explicit parameter derivatives contracted
with the output dual. The engine transposes the nodal transfers, including
the mass weights for conservative links. This path supports real steady
feedback. It excludes time histories and complex fields. See
``tests/test_integrated.py`` in OptiFEM for the cross-mesh example.

Inspect physical bounds and conservation
-----------------------------------------

Open **Checks** after solving. For 2D and 3D transient heat with fixed or
insulated boundaries, Studio checks every nodal temperature before reducing
the output to visible samples. Nonnegative heating cannot lower the
temperature below the initial and prescribed minimum. With nonpositive
sources and no electrical heating the corresponding upper bound applies.
A violation above 10⁻⁶ K triggers review. Inspect the reported step and
position. In 2D, applied flux or film conditions disable these checks.

**Heat balance** shows the step with the largest relative imbalance.
The storage rate uses the capacity matrix applied to the temperature
increment divided by the time step. Compare it with the applied source
and the signed reactions at fixed nodes. Positive reactions heat the
domain. The units are W/m in 2D and W in 3D. A discrepancy above 1%
triggers review. The calculation uses the discrete effective capacity
for transition models. It does not independently validate a material law.

Try the **SiC traction inverter module**. Under **Heat capacity**, compare
**Lumped** with **Consistent** in the 3D solver settings. In 2D the same
choice is under **Physics → Initial temperature**. Lumping places the
row sums of the linear element capacity matrix on the diagonal. It can
reduce nonphysical excursions without clipping temperatures. Compare the
peak on refined meshes and repeat with smaller time steps.

For DC conduction and electrostatics with prescribed potentials and
no imposed electrical flux, Studio compares terminal reaction work
with the field integral. In electrostatics these quantities equal twice
the stored energy. It also checks the nodal potential against the
electrode range. Review outliers near interfaces and contacts. These
tests complement mesh convergence and independent measurements.
