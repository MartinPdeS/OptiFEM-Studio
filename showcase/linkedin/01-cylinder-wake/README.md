# OptiFEM Studio series · 01

Upload cylinder-wake.mp4 with post.txt. Use cylinder-wake.png as a cover or standalone figure. The GIF is a lower-resolution alternative.

## Alt text

Flow moves from left to right past a white cylinder. Blue and orange vortices rotate in opposite directions and detach from alternating sides. At a fixed probe downstream, the transverse velocity oscillates about three times in 210 milliseconds of simulated time.

## Reproduction

From the Studio v0.35.0 checkout with OptiFEM v0.39.0 and Studio's built gallery, run solve.py and then render.py --movie with Python. Rendering uses NumPy, SciPy, Pillow, Aptos fonts under /Library/Fonts, rsvg-convert and FFmpeg. The included wake.npz contains the plotted arrays so rendering can also run without a fresh solve.

[Gallery input](https://github.com/MartinPdeS/OptiFEM-Examples/blob/v0.35.0/cylinder-wake/example.yml) · [Solver](https://github.com/MartinPdeS/OptiFEM/blob/v0.39.0/OptiFEM/wake.py) · [Probe method](https://github.com/MartinPdeS/OptiFEM-Studio/blob/v0.35.0/tests/test_channel.py)

The 32 × 10 mm channel has a 2 mm cylinder and a steady parabolic inlet with peak speed 150 mm/s. Density is 1000 kg/m³ and dynamic viscosity is 1 mPa s. The planar wake solver uses a lattice model. The probe samples the triangle centroid nearest the channel center, approximately 8.5 mm downstream of the cylinder center.

For each grid, interpolate upward zero crossings of the transverse velocity from 25 samples. Average the two complete periods between three crossings. The resolution settings 96 and 120 yielded 71.78 and 68.61 ms respectively. The short record and two grids support an illustrative estimate. They do not establish mesh convergence or experimental agreement.

The figure uses resolution 120. It crops the channel around the wake and linearly interpolates cell-center vorticity in space and time, saturating at ±250 per second. The white disk represents the nominal cylinder. The probe trace uses the original samples with linear interpolation. Zero time follows the solver warm-up. This is a custom plot of Studio outputs.
