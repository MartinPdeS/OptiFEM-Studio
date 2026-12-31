Coupled waveguide studies
=========================

Open **Heated strip**. In **Materials**, select **Strip** and set extinction
κ to 0.00001. In **Physics**, enable **Modes → Heat**, **Heat → Mechanics**
and **Mechanics → Modes** in order. Keep **Heat → Modes** enabled for the
thermo-optic response. Inspect the mechanical properties of the background
and strip before interpreting displacements. The default values are illustrative.

In **Mesh → Advanced**, enable **Refine heat mesh**, choose **Conservative** power
transfer and **Move nodes**. In **Solver**, retain one mode and run the
study. Inspect absorbed and transferred W/m, peak temperature, displacement
and mode overlap. This example includes electrical heating. To isolate
the optical contribution, compare with a second run at zero extinction
and the same electrical boundary conditions.

The solver normalizes the forward mode to launched watts. It evaluates
the local dielectric loss at cell centres on the displaced section and
integrates the converted fraction over the current area. Heat and mechanics
use the original section. Each optical update starts from that reference
plus the latest displacement. Field overlays use the reference grid.

Choose **Coupled transient** to specify the duration in ns. Heat and each
auxiliary equation advance with their own backward Euler substeps. Each
trial starts from the last accepted interval and holds the iterated endpoint
loads throughout the interval. Optics, mechanics and DC current are
quasi-static. Playback covers temperature. Other field maps show final values.

Capability register, revision 1
-------------------------------

This register covers the straight, scalar-material, single-mode cross-section
in the development builds of both Studio and OptiFEM. General 3D composition,
arbitrary PDE syntax and unrelated external meshes remain outside this scope.

.. list-table::
   :header-rows: 1
   :widths: 28 72

   * - Capability
     - Implemented scope and checks
   * - Built-in fields
     - Guided modes, diffusion of heat, plane strain and optional DC Joule heat.
   * - Custom equations
     - Up to four insulated scalar fields in K with capacity, diffusion, reaction, source and linear driving by temperature rise.
   * - Feedback
     - Set each field's return gain to heating or refractive index. Adjust thermal index, resistivity and displacement links.
   * - Domains
     - Set material properties per region. Restrict auxiliary forcing and return gains by layer. Diffusion and mechanics span the full section.
   * - Independent grids
     - Heat, solid and each auxiliary field can independently bisect the common triangular mesh once.
   * - Transfer
     - Interpolate fields. Choose interpolation or integral conservation for optical and electrical loads. Compare converted and deposited optical power.
   * - Geometry
     - Move nodes or rebuild the displaced optical mesh by bisection. Inverted cells stop the solve.
   * - Convergence
     - Anderson, segregated or Newton–Krylov iteration with normalized field defects. Every final defect must be at most one.
   * - Multiple time scales
     - Common coupling intervals with independent thermal and auxiliary substeps. Check sensitivity to both time increments.
   * - Units
     - Typed ports and fixed coefficient units. A non-K auxiliary field fails validation.
   * - Diagnostics and recovery
     - Per-field history, overlap guard and optional damped segregated retry after convergence failure.
   * - Studio
     - Standard Physics, Materials, Mesh and Solver controls. See browser test test_guided_composition.
   * - Python and storage
     - OptiFEM.guided_feedback.solve_guided_feedback and Studio .ofem round trip in tests/test_composition.py.
   * - Benchmarks
     - Engine tests/test_guided_feedback.py checks mean stress, time integration, power balance, zero absorption and displacement. These checks do not establish mesh independence for a new design.
