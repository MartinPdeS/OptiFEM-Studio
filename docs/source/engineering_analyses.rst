Engineering studies
===================

Open **Physics → Active physics** to see the model and its calculations.
Each engineering example opens with one active model. Select **Change
physics → Engineering models** to replace it on the current geometry.
Choose **Standard physics** in a section to combine individual fields,
or **Standard loading** in a solid to return to face traction.

In a new section, open **Engineering models** in the field list.
Use **Add or replace** to reopen the list after selecting a field.
For a new volume, first choose **Solid mechanics** or **3D fluid flow**,
then open **Change physics → Engineering models**. The list depends on
the geometry and physics. Changing models can change the inputs and
outputs. Review **Coupled fields** for connections that need updating.

The motor and impact studies
require the OptiFEM engine modules **machine** and **impact** respectively.

Winding loss under a flux requirement
-------------------------------------

Open **Wound rotor motor** to inspect current, flux, Lorentz force,
heating, temperature and stress. Negative winding multipliers reverse
axial current. Use unique layer names and refresh the assignments after
renaming or reordering layers. Check stator membership before solving.

The model assumes linear permeability at one locked-rotor operating point.
Copper resistivity varies linearly with temperature. The outer box is
cooled. The structural model extrudes the selected stator cells with
uniform elastic properties, bonds them and fixes the rear plane. The stress
map shows maximum von Mises stress through the stack, with zero outside
the mechanical subset. Frequencies use unstressed stiffness. Rotation,
induction, saturation and iron losses are excluded.

In **Studies**, run **Minimum winding loss at 1 T**. The search compares
12 excitations and minimizes copper loss subject to at least 1 T peak flux
density. Check the temperature and stress monitors at the best feasible
sample. Refine both the excitation interval and mesh before drawing
conclusions about the operating point.

Structural dynamics and imported solids
----------------------------------------

* **Structural vibration modes** shows an eigenvector normalized to
  unit peak amplitude. Free mode amplitude is arbitrary.
* **Harmonic response** reports displacement amplitude in nm. Phase
  selects the instantaneous displacement used for the shape.
* **Linear buckling** requires negative reference traction. Multiplying
  its magnitude by the positive load factor gives the critical traction.
  The dense eigenproblem supports up to 2,000 displacement unknowns.
* **Pulse-loaded cantilever** applies a prescribed half-sine traction.
  In **Deformation**, scrub the time bar to inspect the displacement
  history. The integration uses Newmark average acceleration and a
  consistent mass matrix. Use at least four steps during the pulse,
  then double the step count to check convergence. Energy drift measures
  numerical conservation after release. Collision detection, plasticity
  and contact dynamics are excluded.

Generate a checked STEP mesh with at most 12,000 tetrahedra and choose
**Physics on STEP mesh**. Select one solid and a flat clamp on a bounding
plane. For static or harmonic loading choose another flat face for normal
traction. **Export STEP fields** includes the real and imaginary components
and node indices. The other parts exert no loads on the selected solid.

Geometry and coupled fields
----------------------------

In the 3D array dialog enable **Link geometry to original**. The original
drives copy dimensions, position and orientation. Each copy retains its
name, material and selection identity. Open **Feature history** to adjust
pitch, origin or mirror plane. Detach before moving a copy independently
or removing a member.

The equation graph lists feedback groups, including indirect cycles.
In the graph or **Solver → Field coupling**, choose **Segregated**,
**Anderson acceleration** or **Newton–Krylov**
for two or more linear scalar fields. For transient problems all fields
advance together by implicit Euler. In **Iteration settings**, refine an
individual field by one round of longest-edge bisection. Material regions
follow parent cells. Coupling uses interpolation of nodal states. Use a
common mesh for transfers that require exact integral conservation.
Mean values use each field's own mesh. Plots and histories use the base
mesh. Nonlinear reaction expressions use the direct coupled solver.

Other study types
-----------------

**Driven acoustic cavity** sends a 15.3 kHz pressure wave through eight
rigid posts. Play **Instantaneous pressure** and look at the gap in the
middle of the array. Compare it with 16.2 kHz in the attached sweep.
**Pressure amplitude** shows the magnitude of the phasor. The peak is
measured at nodes, while the spatial RMS averages squared amplitude over
the air area. Neither measurement is a time average.

**Acoustic cavity modes** finds a rigid-wall mode near 12.69 kHz.
Move a baffle and solve again. Compare the frequency and nodal lines.
The mode has unit peak magnitude and its overall sign is arbitrary.
Nearby modes may exchange order as the mesh or geometry changes.

In both examples, **Rigid inserts** excludes the drawn regions from the
air mesh. Disable it for a uniform cavity with mesh refinement only.
Playback reconstructs one period of the harmonic solution using
:math:`\mathrm{Re}(p e^{-i\omega t})`. This shows the steady oscillation
without simulating a startup transient. Very large meshes omit playback
when fewer than eight phase intervals fit the history budget.

**Sliding wall** balances spring, inertia, damping and fluid reaction.
**Flexible channel wall** uses two wall modes with an open positive X end.
**Sliding wall with SST** updates turbulence variables before each wall
step. Its wall distance has a half-grid lower bound. Check mesh and time
resolution separately before interpreting closure-dependent results.

Compare a sweep with measurements
----------------------------------

Open **Explore** after a one-axis sweep and expand **Compare with
measurements**. Use the same input and output units as the horizontal
axis and first reading. Paste or import a CSV with a header. These
synthetic readings illustrate the three-column format.

.. code-block:: text

   x,measured,sigma
   0.8,0.014,0.001
   1.0,0.022,0.001
   1.2,0.031,0.002

The optional sigma column gives independent positive standard
uncertainties. Predictions use linear interpolation within the simulated
range. The residual is measured minus predicted. A constant offset is
fitted with inverse variance weights, or equal weights without sigma.
Reduced chi-square uses one fitted parameter. Use **Export residuals**
to retain raw and corrected errors. Assess the correction on separate
data before applying it elsewhere.

Adding an analysis adapter
---------------------------

The packaged **optifem_studio/physics.json** manifest defines the physics
family, adapter, dimensions, controls, units and ordered metric names.
Studio builds the inspector and study axes from this manifest. Register
an external callable under the **optifem_studio.analysis** Python entry
point group and use its entry point name in the manifest. Rebuild with
**make frontend**. Install only trusted adapters.

A section callable receives *kind, options, mesh, project, labels, progress*
and returns fields, ordered scalar readings and a dictionary of physical
checks. Each field is a tuple of name, unit, scalar array, optional planar
cell vectors and a nodal flag. A volume callable receives
*kind, options, mesh, context* and calls **context.display** before
returning its readings. Keep numerical solvers in OptiFEM. Projects select
known analyses by identifier.

Studio checks the registered callable's signature when loading an
external adapter. Section adapters accept six positional arguments
and volume adapters accept four. Each reading must convert to one
finite number. The number of readings must match the manifest's
metric list exactly. Test both a normal case and an invalid model
before distributing an adapter.

For example, a trusted installation can declare this entry point in
its package configuration.

.. code-block:: toml

   [project.entry-points."optifem_studio.analysis"]
   thermal_review = "my_studies.thermal:review"

Use the same adapter name in the packaged manifest. Duplicate entry
points are rejected. A project cannot register or install executable
code. To distribute geometry alone, use the JSON design format in
the volume guide.
