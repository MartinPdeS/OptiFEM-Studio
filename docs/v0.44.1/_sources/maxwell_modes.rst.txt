Maxwell waveguide modes
=======================

How long should a directional coupler be to transfer light from one guide
to the other? The answer depends on a small difference between two
effective indices. A solver can resolve both indices to three decimal
places and still give a poor estimate of that difference.

Use this chapter with :doc:`studies`. It covers straight, longitudinally
invariant waveguides on a triangular cross section in OptiFEM 0.37.0.
The derivation assumes real isotropic dielectrics, unit relative
permeability and a perfectly conducting outer wall. A driven 3D scattering
problem requires a different formulation.

From Maxwell's equations to a mode
----------------------------------

Take fields proportional to :math:`\exp(i\beta z-i\omega t)`. Set
:math:`k_0=2\pi/\lambda_0` using the vacuum wavelength and write
:math:`n=\beta/k_0` for the modal effective index. The material index
enters through the relative permittivity :math:`\epsilon_r`.

.. math::

   \nabla_\beta\times(\nabla_\beta\times\mathbf E)
   = k_0^2\epsilon_r\mathbf E,\qquad
   \nabla_\beta=(\partial_x,\partial_y,i\beta).

Let :math:`\mathbf u=(E_x,E_y)` and write :math:`E_z=i n p` for a
propagating mode. With :math:`D=\nabla_t/k_0` and
:math:`C\mathbf u=D_x u_y-D_y u_x`, the normalized curl is

.. math::

   k_0^{-1}\nabla_\beta\times\mathbf E =
   \begin{pmatrix}
   -i n(u_y-D_y p)\\
    i n(u_x-D_x p)\\
    C\mathbf u
   \end{pmatrix}.

On a conducting wall the tangential electric field vanishes. Constrain
the component of :math:`\mathbf u` along the perimeter and set
:math:`p=0` there. The normal electric field can remain nonzero.
For an open dielectric guide, move the outer wall farther into the
cladding and repeat the solve. A change in the index splitting indicates
that the finite domain may be affecting the coupling estimate.

Weak form and element assembly
------------------------------

Test with a transverse field :math:`\mathbf v` and a longitudinal
component :math:`i n q` satisfying the same wall conditions. Integrating
the curl by parts removes the boundary term. For real :math:`n` and real
basis functions, collect the terms independent of :math:`n` on the left.

.. math::

   \begin{aligned}
   a &= \int_\Omega \left(
   \epsilon_r\mathbf u\cdot\mathbf v -
   C\mathbf u\,C\mathbf v\right)\,dA,\\
   b &= \int_\Omega \left[
   (\mathbf u-Dp)\cdot(\mathbf v-Dq)-
   \epsilon_r p q\right]\,dA,\\
   a &= n^2 b .
   \end{aligned}

The native assembly includes a common factor :math:`k_0^2` in both
forms. It cancels in the generalized eigenproblem.

* **Transverse field.** Nédélec edge elements share the tangential
  trace across triangles. At first order an oriented edge joining
  vertices :math:`i,j` contributes a basis function proportional to
  :math:`L_i D L_j-L_j D L_i`, where the :math:`L_i` are barycentric
  coordinates. Reversing the edge reverses its sign.
* **Longitudinal field.** Continuous nodal functions represent
  :math:`p`. Each contributes its negative scaled gradient to the
  mixed term in :math:`b`. A first-order triangle therefore has three
  edge and three scalar coefficients before boundary constraints.

The engine supports orders one through three. Inspect the
`basis evaluation <https://github.com/MartinPdeS/OptiFEM/blob/930e38b08138401ab4c57b95217cad073e635cb7/cpp/maxwell.cpp#L260>`_,
`matrix assembly <https://github.com/MartinPdeS/OptiFEM/blob/930e38b08138401ab4c57b95217cad073e635cb7/cpp/maxwell.cpp#L399>`_ and
`field reconstruction <https://github.com/MartinPdeS/OptiFEM/blob/930e38b08138401ab4c57b95217cad073e635cb7/cpp/maxwell.cpp#L521>`_.
In particular, the scalar coefficients represent :math:`p`. Multiply
by :math:`i n` to recover the longitudinal electric field.

Finding a mode near a target
----------------------------

For :math:`A x=\eta B x` with :math:`\eta=n^2`, the solver sets
:math:`\sigma=n_\mathrm{target}^2` and applies
:math:`(A-\sigma B)^{-1}B`. Eigenvalues near the shift become large
in magnitude because the transformed eigenvalue is
:math:`1/(\eta-\sigma)`. If factorization fails at a resonance, try a
nearby target and check the returned field pattern.

The `full tensor formulation <https://github.com/MartinPdeS/OptiFEM/blob/930e38b08138401ab4c57b95217cad073e635cb7/cpp/maxwell.cpp#L443>`_
uses a larger system with unknowns :math:`(\mathbf u,E_z,n\mathbf u)`.
Its eigenvalue is :math:`n` and its shift is the target index itself.
See the `shift selection <https://github.com/MartinPdeS/OptiFEM/blob/930e38b08138401ab4c57b95217cad073e635cb7/OptiFEM/maxwell.py#L230>`_.

Both subspace iteration and Arnoldi check the
`relative residual <https://github.com/MartinPdeS/OptiFEM/blob/930e38b08138401ab4c57b95217cad073e635cb7/OptiFEM/maxwell.py#L301>`_ in the original system,

.. math::

   r=\frac{\lVert Ax-\eta Bx\rVert_2}
   {\lVert Ax\rVert_2+\lVert\eta Bx\rVert_2}.

A small residual checks the discrete equations on the current mesh.
Check the physical observable separately as the mesh changes.

Check against a conducting guide
---------------------------------

For an empty rectangular guide of width :math:`a=2` µm and height
1 µm, the fundamental TE10 mode has one half-wave across the width.
At :math:`\lambda_0=1.55` µm the analytical reference is

.. math::

   n_\mathrm{TE10}=\sqrt{1-(\lambda_0/2a)^2}=0.92186970\ldots

Run the `vector waveguide example <https://martinpdes.github.io/OptiFEM/docs/latest/vector.html>`_
with a target of 0.92. Repeat with mesh shapes ``(16, 8)``, ``(32, 16)``
and ``(64, 32)``. Record the absolute index error and residual separately.
Check that the transverse field has a single maximum across the width.
This test isolates the wall condition and modal dispersion. It does
not test radiation loss.

.. _fiber-loss-check:

When a well-confined mode gives an uncertain loss
-------------------------------------------------

With the phasor convention above, a positive imaginary effective index
causes the field amplitude to decay. For vacuum wavelength in metres,
the power attenuation in dB/km is

.. math::

   \alpha = 1000\,\frac{40\pi}{\lambda_0\ln 10}
             \operatorname{Im}(n_\mathrm{eff}).

At 2 µm, a change of only :math:`10^{-12}` in the imaginary index
changes the loss by about 0.027 dB/km. Compare the loss itself across
meshes even when the real index and mode shape appear stable.

One development run of the OptiFEM Python example
``examples/nested_fiber_precision.py`` illustrates the problem.
It uses a 55 µm air core, six 44 µm tubes with 22 µm nested tubes,
0.6 µm glass walls, a real glass index of 1.44 and a wavelength of
2 µm. The model uses a quarter cross section and a 6 µm absorbing layer.
This example requires the engine's ``cad`` extra and runs outside Studio.

.. list-table::
   :header-rows: 1

   * - Mesh
     - Triangles
     - Computed loss (dB/km)
   * - Coarse
     - 11,047
     - 115.90
   * - Medium
     - 11,792
     - 91.09
   * - Fine
     - 31,311
     - 11.56

**The loss failed the 10% stability check.** The coarse mode had over
99% of its electric intensity in the core. On the fine mesh, reducing
the absorbing layer width to 4.5 µm changed the loss by about 1.24%.
Neither observation resolves the large drift across meshes. Keep the
loss marked as unqualified and refine the walls and element order before
using it to compare designs. These values illustrate a failed numerical
check and carry no experimental validation.

Return to the directional coupler
---------------------------------

For identical lossless guides with equal excitation of the even and odd
supermodes, the first complete transfer occurs at a phase difference
of :math:`\pi`. With :math:`\Delta n=|n_\mathrm{even}-n_\mathrm{odd}|`,

.. math::

   L_\mathrm{transfer}=\frac{\lambda_0}{2\Delta n},\qquad
   \frac{P_\mathrm{cross}(L)}{P_\mathrm{in}}=
   \sin^2\left(\frac{\pi L\Delta n}{\lambda_0}\right).

For example, at 1.55 µm a hypothetical splitting of 0.010 gives
77.5 µm for complete transfer and 38.75 µm for the first equal split.
If refinement changes the splitting to 0.009, the transfer length
increases to 86.1 µm. The small absolute change in index matters.

#. In :doc:`studies`, select **Ideal transfer at 50 µm**. Inspect the
   field parity and polarization of the two modes at the chosen gap.
#. Keep the geometry fixed and refine the mesh in the gap. Track the
   same mode pair and compare the splitting and transfer length.
#. Enlarge the cladding independently. Report the changes from both
   checks alongside the mesh, wavelength and mode identities.

If the guides are detuned, lossy or coupled to additional modes,
the two-mode estimate alone cannot establish the output power.
