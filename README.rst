OptiFEM-Studio
==============

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/images/logo-light.svg#gh-light-mode-only
   :alt: OptiFEM-Studio logo
   :width: 360px

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/images/logo-dark.svg#gh-dark-mode-only
   :alt: OptiFEM-Studio logo
   :width: 360px

|mps-pypi| |mps-downloads| |mps-pypi-release|

|mps-conda| |mps-conda-downloads| |mps-conda-release|

Draw a waveguide, split light between two modes, or follow a particle
through a flow cell. OptiFEM Studio includes 97 examples for optics,
electromagnetics, heat transfer and fluid flow. Edit geometry and
materials in the browser, solve locally and save a complete study
with its fields. The numerical work runs in the open-source
`OptiFEM engine <https://github.com/MartinPdeS/OptiFEM>`__.

`Five Studio studies <https://github.com/MartinPdeS/OptiFEM-Benchmarks/tree/main/results/studio-flagships>`__ · `Validation checklist <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/STATUS.md>`__ · `Optical benchmarks <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md>`__ · `CPU, Metal and MPI <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/scaling-development.md>`__ · `Solver performance <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md#maxwell-performance>`__ · `Illustrated examples <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html>`__ · `First study <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/getting_started.html>`__

|mps-docs| |mps-python|

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/examples-gallery.png

   Eight engineering examples, each illustrated with a computed 2D or 3D field.


Documentation
-------------

Use the `OptiFEM-Studio documentation <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/>`__ to work through
examples and look up the inputs and return values of individual functions.

Installation
------------

Use a Python 3.12–3.14 environment. The wheel includes the browser interface.

.. code-block:: console

   python -m pip install OptiFEM-Studio
   OptiFEM-Studio

Open `localhost:8050 <http://127.0.0.1:8050/>`__. Use
``OptiFEM-Studio --port 8051`` if that port is busy. Press Ctrl+C to stop.

Run five engineering studies
----------------------------

Open `Flagship studies <http://127.0.0.1:8050/?experiment=flagships>`__
in Studio with the paired development checkout of OptiFEM.
Tune a heated phase shifter, route two wavelengths into different modes,
taper an optical fiber, heat a nanoparticle or focus a sample stream.

Try **Flow cytometer**. Run with 1.5 nL/s per sheath and a 5% target.
Choose **Pin comparison**, tighten the target to 1% and run again.
The pressure drop stays near 1.146 Pa. The last two grid changes reach
2.61%, so the stricter check fails. Inspect the other checks separately.

.. code-block:: bash

   python -m optifem_studio.flagships flow --target 1 --output build/strict
   python -m optifem_studio.flagships router --value 10 --output build/router
   python -m optifem_studio.flagships all --output build/flagships

Open the HTML reports locally or use the CSV, JSON and Python files.
The `five study reports and performance measurements <https://github.com/MartinPdeS/OptiFEM-Benchmarks/tree/main/results/studio-flagships>`__
list every check, its limit and the assumptions behind the model.
The development APIs may be absent from released wheels.

Design a 70/30 mode splitter
----------------------------

With Studio running from this checkout, open the
`splitter experiment <http://127.0.0.1:8050/?experiment=splitter>`__
or choose **Device experiments → Inverse-designed
splitter**. Select **Target a 70/30 split**. At a wavelength of
1 µm, the initial design sends 90.00% of input power into mode 1
and 9.27% into mode 2. After ten optimization steps, the two modes
carry **69.40% and 29.56%**. The remaining 1.03% is reflected.

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/splitter-study.png
   :alt: Electric field and measured power in each output mode beside its target

   The white markers show the targets. Switch to **Fill fraction**
   to see where the optimizer placed dielectric material.

Expand **Seed gradient** to compare the adjoint with six centered
differences. Pin the field, increase **Filter radius** and compare
the two designs. This is a fixed-mesh model of two modes in one
channel. A fabricated device would need a separate validation study.

To repeat the gradient check outside the browser, run the following
from the repository root in an environment with OptiFEM 0.34.

.. code-block:: console

   python -m pip install -e .
   python tools/splitter_design.py

The script checks three perturbation directions at two step sizes
before optimizing. Its bounded L-BFGS run reaches **69.83% and
29.53%**. Studio uses projected descent so you can also cap the
average fill. Both runs stop at the ten-step budget.

Optimize a material or fit a measurement
----------------------------------------

Open the local `inverse design workspace <http://127.0.0.1:8050/?experiment=inverse>`__
with matching development builds of Studio and OptiFEM. The engine
must provide ``material_response``.

* **Heat spreader.** Set material to 40%, fix one column at each end
  and choose **Optimize material**. Compare the temperature rise under
  a 1 W load with the uniform starting plate.
* **Cantilever.** Choose the same budget and a 3% mesh target.
  Inspect the refined displacement before accepting the design.
* **Duct flow restrictor.** Compare volume flow at 1 Pa/m on four
  grids. Open **Mesh history** for the estimated correction when
  the observed order stabilizes.
* **Conductor.** Select **Fit measurements** and replace the synthetic
  current and voltage rows with your CSV. Reserve at least one test
  row. Compare its prediction with the measurement and save the JSON.

How accurate is the result?
---------------------------

Choose **Mesh → Adaptive** and set a percentage target. Open
**Solution quality → Adaptive refinement → Breakdown** after solving.
Look for two successive changes below your target. Repeat with a
larger domain to check sensitivity to the outer boundary.

* **Guided modes.** Each tracked real index must meet the target.
  The largest absolute difference from SuPyMode on the finer grid
  was 2.79 × 10⁻⁵ across ten step-index fiber sections.
* **Sphere scattering.** Studio checks scattering, absorption,
  extinction, energy balance and linear residual. On the finer
  meshes, scattering differed from PyMieSim by 0.82% to 3.63%.
  See the `measurements and reproduction steps <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md>`__.
* **Solve time.** On the largest measured Maxwell grid, flexible
  GMRES reduced total time from 4.09 s to 0.69 s and peak process
  memory from 422 to 146 MiB. Compare
  `all six solver runs <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/results/optics-0.34.0/README.md#maxwell-performance>`__ before choosing a solver.

These comparisons cover the stated meshes and materials. A small
mesh change alone cannot establish absolute accuracy.

Try a five-minute experiment
----------------------------

Start with **Examples** or **Device experiments**. With the local
server running, go straight to the
`wake <http://127.0.0.1:8050/?experiment=wake>`__,
`flow cytometer <http://127.0.0.1:8050/?experiment=sheath>`__ or
`microring <http://127.0.0.1:8050/?experiment=ring>`__.
Change one input and keep the original run as a reference.

.. list-table::
   :header-rows: 1
   :widths: 30 32 38

   * - Open
     - Change
     - Compare
   * - Directional coupler
     - Reduce the gap
     - Mode splitting and transfer length
   * - Biaxial guide
     - Change the xy tensor entry
     - Polarization of the first two modes
   * - Bragg reflector
     - Refine the mesh
     - Transmission and reflection
   * - Mie sphere
     - Change the wavelength
     - Scattering area and energy mismatch
   * - Thermo-optic microring
     - Switch off the heater
     - Residual optical heating
   * - Heated Mach–Zehnder
     - Double the bias
     - Power at each output
   * - Insulated microheater
     - Change the heat load
     - Peak temperature above the sink
   * - Cylinder wake
     - Reduce Reynolds number
     - Vorticity and drag

See the `illustrated catalog <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html>`__
and the `digital laboratory <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/laboratory.html>`__.

Can two side streams focus a sample?
------------------------------------

Open **Device experiments → 3D sheath focusing**. Keep the sample at
2 nL/s and select **Double both sheath flows**. The simulated stream
narrows from 20.42 to 13.22 µm at the detector. The pressure drop
rises from 1.18 to 1.80 Pa. Rotate the channel, replay the 27 paths
and export the crossing times.

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/sheath-focusing.png
   :alt: Three-dimensional sheath focusing with a detector plane and signal trace

   Follow the particles to the detector and check the pressure cost of tighter focusing.

Explore flow from a microchannel to a turbulent duct
----------------------------------------------------

Search **Examples** for **Particle flow cell** and click **Solve**.
Choose **Study → Duration** for a longer observation. The integrator
takes extra steps automatically while keeping playback compact.

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/particle-flow-cell.png
   :alt: Particle tracks passing through a constriction in the velocity field

   Change the inlet speed and compare detector arrival times.

Open **Cylinder wake**, choose **Solve** and press **Play** in Results.
Watch vortices peel away from alternating sides of the cylinder.

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/cylinder-wake.gif
   :alt: Red and blue vortices alternate behind a cylinder as particles pass a dashed detector line.

   The loop shows 210 ms of simulated flow in slow motion. Red marks
   counterclockwise rotation and blue marks clockwise rotation.

Open **Turbulent channel** for a fully developed mean-flow study.
Explore wall shear, pressure loss and eddy viscosity between smooth
parallel walls. The model omits instantaneous turbulent fluctuations.
See the `illustrated flow studies <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html#turbulent-channel>`__.

How does laser heating change a particle’s refractive index?
------------------------------------------------------------

Open **Thermo-optic pair**, choose **Solve** and display **Index shift**.
Reverse the sign of **dn/dT** and compare the scattering cross sections.
The host keeps its original index.

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/thermo-optic-pair.png
   :alt: Index shift and fitted tetrahedra in two unequal absorbing beads

   The larger bead has a stronger index shift in this example.

See the `three optical heating experiments <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/optical_feedback.html>`__
for one-way heating, index feedback and strain feedback.

Where does a current-carrying bridge get hottest?
-------------------------------------------------

Open **Self-heating microbridge**, choose **Solve**, then select
**Temperature → Surface**. The narrow neck carries current between
the wide pads. As it heats up, its resistivity changes.

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/bridge.png
   :alt: Surface temperature of a microbridge with a hot central neck

   The 3 V microbridge reaches about 314 K on this mesh with a 293.15 K heat sink.

From geometry to a field map
----------------------------

In **Twin bead capacitor**, two 1 µm electrodes face each other across
a 360 nm gap. Inspect the tetrahedra in **Mesh**, then solve and choose
**Electric field → Slice**. Refine both beads and compare the field
at the gap center with a point probe.

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/capacitor-mesh.png
   :alt: Fitted tetrahedral mesh around two spherical electrodes

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/capacitor.png
   :alt: Electric field concentrated between two spherical electrodes

Explore and share
-----------------

* Compare a 2D directional coupler, a 3D insulated heater or the scattering pattern of a dielectric sphere.
* Inspect governing equations in **Physics**. Assign voltages, temperatures and surfaces under **Boundaries**.
* Run a parameter sweep or convergence study. Check the mesh and boundary assumptions before interpreting a peak.
* Save inputs and solved fields together in an **.ofem** archive. **Publish** exports figures, data and Python scripts.

Studio has its own file format and does not import COMSOL projects.
See the `developer guide <https://github.com/MartinPdeS/OptiFEM-Studio/blob/master/CONTRIBUTING.md>`__
for source builds and screenshot generation.

Contributing
------------

|mps-ci| |mps-coverage|

For development setup, tests, and pull requests, see the `contributing guide <https://github.com/MartinPdeS/OptiFEM-Studio/blob/HEAD/CONTRIBUTING.md>`__.

Contact
-------

For questions, contact Martin Poinsinet de Sivry-Houle.

License
-------

OptiFEM-Studio is licensed under `MIT <https://github.com/MartinPdeS/OptiFEM-Studio/blob/HEAD/LICENSE>`__.

.. |mps-python| image:: https://img.shields.io/pypi/pyversions/optifem-studio.svg?style=flat&labelColor=282D35&logoColor=white&label=Python&logo=python&color=505E70
   :height: 22px
   :alt: Supported Python versions
   :target: https://pypi.org/project/optifem-studio/

.. |mps-pypi| image:: https://img.shields.io/pypi/v/optifem-studio.svg?style=flat&labelColor=282D35&logoColor=white&label=PyPI&logo=pypi&color=23679C
   :width: 110px
   :height: 22px
   :alt: PyPI version
   :target: https://pypi.org/project/optifem-studio/

.. |mps-downloads| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fpepy.tech%2Fbadge%2Foptifem-studio&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Total+downloads&logo=simpleanalytics&color=23679C
   :width: 165px
   :height: 22px
   :alt: Total PyPI downloads
   :target: https://pepy.tech/projects/optifem-studio

.. |mps-pypi-release| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fpypi.org%2Frss%2Fproject%2Foptifem-studio%2Freleases.xml&query=substring%28%2Frss%2Fchannel%2Fitem%5B1%5D%2FpubDate%2C+6%2C+11%29&style=flat&labelColor=282D35&logoColor=white&label=Released&logo=pypi&color=23679C
   :width: 167px
   :height: 22px
   :alt: Latest PyPI release date
   :target: https://pypi.org/project/optifem-studio/#history

.. |mps-docs| image:: https://img.shields.io/github/actions/workflow/status/MartinPdeS/OptiFEM-Studio/deploy_documentation.yml?style=flat&labelColor=282D35&logoColor=white&label=Docs&logo=readthedocs
   :height: 22px
   :alt: Documentation
   :target: https://martinpdes.github.io/OptiFEM-Studio/docs/latest/

.. |mps-ci| image:: https://img.shields.io/github/actions/workflow/status/MartinPdeS/OptiFEM-Studio/tests.yml?style=flat&labelColor=282D35&logoColor=white&label=Tests&logo=githubactions
   :height: 22px
   :alt: Tests
   :target: https://github.com/MartinPdeS/OptiFEM-Studio/actions/workflows/tests.yml

.. |mps-coverage| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fraw.githubusercontent.com%2FMartinPdeS%2FOptiFEM-Studio%2Fpython-coverage-comment-action-data%2Fbadge.svg&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Coverage&logo=codecov&color=505E70
   :height: 22px
   :alt: Test coverage
   :target: https://htmlpreview.github.io/?https://github.com/MartinPdeS/OptiFEM-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html

.. |mps-conda| image:: https://img.shields.io/conda/vn/martinpdes/optifem-studio?style=flat&labelColor=282D35&logoColor=white&label=Conda&logo=anaconda&color=286A50
   :width: 110px
   :height: 22px
   :alt: Conda version
   :target: https://anaconda.org/martinpdes/optifem-studio

.. |mps-conda-downloads| image:: https://img.shields.io/conda/dn/martinpdes/optifem-studio?style=flat&labelColor=282D35&logoColor=white&label=Total+downloads&logo=simpleanalytics&color=286A50
   :width: 165px
   :height: 22px
   :alt: Total Conda downloads
   :target: https://anaconda.org/martinpdes/optifem-studio

.. |mps-conda-release| image:: https://img.shields.io/badge/dynamic/xml?url=https%3A%2F%2Fanaconda.org%2Fmartinpdes%2Foptifem-studio%2Fbadges%2Flatest_release_date.svg&query=%28%2F%2F%2A%5Blocal-name%28%29%3D%27text%27%5D%29%5Blast%28%29%5D%2Ftext%28%29&style=flat&labelColor=282D35&logoColor=white&label=Released&logo=anaconda&color=286A50
   :width: 167px
   :height: 22px
   :alt: Latest Conda release date
   :target: https://anaconda.org/martinpdes/optifem-studio
