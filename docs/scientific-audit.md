# Numerical audit of refinement, units and modal power

This review covers Studio based on `ca41c9b` and OptiFEM based on
`0a79fdd2`, with the accompanying local changes. Tests used Python 3.13
on macOS and Pint 0.25. Studio checks ran in a separate copy of the
baseline with the backend patch, leaving concurrent GUI edits out.

## Convergence decisions

Two controlled tests use real models and replace one solver diagnostic
to check how Studio handles insufficient evidence. The injected residuals
do not describe the accuracy of the original solves.

| Case | Previously observed | Required behavior |
|---|---|---|
| Slab with a stable mean and a 1.0001% residual at a 1% target | The planar run passed. Its displayed residual rounds to 1%. | Use the full-precision diagnostic. Both planar and volume runs fail the target. |
| Two-port guide with a 6% reverse residual on the second of three meshes at a 5% target | The run passed despite the inaccurate reverse solve. | Check both directions on each of the last two solves. Keep the port change and solver residual separate. |

Run `tests/test_equations.py::test_residual_blocks_convergence` and
`tests/test_volume.py::test_wave_residual` in Studio. The ordinary slab
and waveguide tests check that resolved cases still pass.

Mesh stability and algebraic residuals measure different effects.
A passing study establishes the selected checks on this sequence.
It gives no general bound on the error in a field or derived quantity.

## Dimensional and modal checks

- OptiFEM accepts optional Pint quantities at the documented mesh and
  vector-mode interfaces. An equivalent SI and mixed nm/µm guide gave
  matching effective indices within relative tolerance 1e-9.
- A 1 × 2 × 3 µm box with a uniform source of 1 mW/µm³ integrates to
  6 mW. A surface flux of 1 mW/µm² integrates to 22 mW. Integrating
  that flux over the volume produces a different dimension.
- A coupled response of 250 mW produces 0.25 in a field declared in W.
  Amperes are rejected. Numeric callbacks still own the dimensional
  correctness of their internal arithmetic.
- The modal projection uses the symmetric electric and magnetic power
  product on physical quadrature points. For a normalized forward basis
  with real overlap 1/√2, coefficients +1 and −1 give 2 − √2 W.
  Adding the squared magnitudes alone would give 2 W. The tests also
  exercise phase, reordered modes, excluded absorbing cells, singular
  bases, nonfinite power and a second-order vector solve.

Run OptiFEM's `tests/test_quantity_inputs.py` with Pint installed and
`tests/test_modal_decomposition.py`. See `docs/source/vector.rst` in
OptiFEM for the Python example. Interpretation as a power partition
requires a common forward subspace with positive power. Lossy
biorthogonal analysis and reflected fields remain separate problems.

## Reference cases

OptiFEM's `validation/reference_cases.py` passed all ten parameter
settings in each family. Values below are dimensionless relative errors
rounded for display. A zero denotes a floating-point match on this run.

| Family | Maximum observed | Existing tolerance |
|---|---:|---:|
| Annular heat | 2.839e-3 | 3e-3 |
| Bloch dispersion | 3.025e-3 | 6e-3 |
| Couette speed | 8.882e-16 | 1e-7 |
| Critical coupling | 5.107e-15 | 1e-8 |
| DC power per depth | 2.220e-16 | 1e-10 |
| Heat capacity ramp | 4.177e-11 | 1e-6 |
| Neo-Hookean bar | 9.240e-10 | 1e-7 |
| PEC resonance | 1.053e-2 | 1.2e-2 |
| Parallel plate field | 0 | 1e-10 |
| Slab flux | 0 | 1e-9 |

### Refining the two cases closest to their limits

Keep the reference script's inputs fixed except for the indicated
resolution. Evaluate the ring at radius 3.1 µm and heating power 100 µW.
For the PEC cavity use relative permittivity 1.2 + 0.01i and dimensions
1 × 0.8 × 0.6 m. Check each component of the complex frequency against
the corresponding component of the script's analytical target.

| Quantity | Resolutions | Relative errors in percent |
|---|---|---|
| Ring temperature rise | 48, 96, 192 sectors | 0.28386, 0.06915, 0.01557 |
| Cavity frequency, real part | 4³, 5³, 6³ grid subdivisions | 1.05348, 0.68233, 0.45916 |
| Cavity frequency, imaginary part | Same grids | 1.05348, 0.68233, 0.45916 |

Both errors decreased on these meshes. These checks cover selected
solver paths and analytical references. Experimental agreement, all
native kernels, GUI expressions and arbitrary material laws remain
outside this audit.
