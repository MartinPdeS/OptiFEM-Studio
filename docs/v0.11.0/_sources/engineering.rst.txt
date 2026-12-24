Verification and design
=======================

Check a result before using it
------------------------------

#. Open **Perforated bridge** in 3D and solve. In **Checks**, select
   **Joule power (W)** under **Adaptive refinement**. Leave the change
   target at 1% and click **Refine and verify**.
#. Reopen **Checks** on the resulting run. Read the value and element
   count at each step. A representative run with OptiFEM 0.17.0 gave
   the following results.

   =============== ========== ========== =======
   Mesh            Tetrahedra Power (µW) Change
   =============== ========== ========== =======
   Baseline            24,644    22.5061       —
   Local · Bridge      33,202    22.4656  0.181%
   Global              60,570    22.3701  0.427%
   =============== ========== ========== =======

#. Inspect the other warnings independently. This run still has elements
   with quality below 0.1. Repeat with peak temperature selected if that
   is the quantity that matters for your design.

For a new 3D study, enable **Adaptive mesh** in **Mesh** before pressing
**Solve**. Single steady runs monitor peak rise above the sink for heat,
stored energy for electrostatics and Joule power for DC or Joule heating.
Use **Checks** after a solve to choose another observable or to refine
a 2D section. Replace triangle-specific contacts with named surfaces
first. Sweeps and transient, wave and optical studies keep their own meshes.

Studio tries up to four meshes. On an interior face it squares the jump
in normal flux, multiplies by face measure and characteristic length,
then splits the contribution equally between the adjacent elements.
The flux is heat flux, electric displacement or current density depending
on the observable. The **Flux jump indicator** in Results displays the
square root of each element's contribution as a percentage of the largest
on that mesh. A value of 100 locates the strongest mismatch. It says
nothing about the percentage error of the solution. A uniform flux
produces a zero map.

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

In **Study → Design & convergence → Design grid**, choose an objective
and an optional upper or lower bound on another output. The Pareto
markers identify feasible samples where improving one objective would
worsen the other among the sampled points. Use **Monte Carlo** to sample
the two ranges independently with uniform probability. Keep the seed,
ranges and sample count together to reproduce the study. A feasible
fraction describes those samples under those assumptions.

Track optical branches
----------------------

Open **Directional coupler → Study → Sweep**, select **Wavelength**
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
