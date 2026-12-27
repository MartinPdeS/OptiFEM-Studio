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

Create a study from your own model
----------------------------------

Open `Thermal vias <http://127.0.0.1:8050/?volume&example=Thermal%20vias>`__
and select **Studies**. Vary **Via 1 · X**, drag the preview
slider and inspect the 3D model. Choose five samples and
monitor **Peak temperature (K)**. Click a result to inspect the
corresponding geometry. Switch to **Mesh** to inspect the elements
or **Field** to display the solution. For a cut through the vias,
select **Temperature**, **Slice** and the **Y** normal. Use **Iso**
to reset the camera. The study saves your view settings.

**Solver** configures a single model. Use **Studies** for sweeps and
optimization. **Back to 3D editor** returns to the same tab.
**Keep in project** saves a named setup with your next project save.
**Publish to gallery** keeps a local copy in **My studies**. Exchange
setups with **Export study** and **Import study**. See the
`study builder guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/create_study.html>`__
for design grids, constraints, field probes and reproducible random draws.

Start with a ready-to-run study
-------------------------------

Open the local `Studies gallery <http://127.0.0.1:8050/?gallery=studies>`__
or choose a model below. Each opens with editable parameter bounds,
a model preview and a measurement. Select **Run study** to compute the
samples, then select a point on the plot to inspect its model.

* `Bragg reflection peak <http://127.0.0.1:8050/?study=bragg-stopband>`__
  finds the strongest reflection among 31 wavelengths. Narrow the
  wavelength bounds around the best sample to refine the search.
* `Pumping past a cylinder <http://127.0.0.1:8050/?study=cylinder-pressure>`__
  maps the pressure drop at five inlet speeds and five viscosities.
* `Reversing the optical bias <http://127.0.0.1:8050/?study=pockels-bias>`__
  compares the effective index of a Pockels strip at 21 voltages.
* `Laser heating of an absorbing bead <http://127.0.0.1:8050/?study=bead-heating>`__
  tracks absorbed power and peak temperature at 20 irradiances.
* `50:50 optical splitter <http://127.0.0.1:8050/?study=coupler-balance>`__
  searches 41 wavelengths for the closest match to half the ideal
  power transfer over 50 µm. Select **Best feasible sample** to inspect it.
* `Microbridge heating map <http://127.0.0.1:8050/?study=bridge-map>`__
  compares five neck widths at five voltages. Choose a cell to inspect
  the 3D geometry, peak temperature and Joule power.
* `Cavity transmission peaks <http://127.0.0.1:8050/?study=cavity-spectrum>`__
  compares transmission and reflection at 25 wavelengths.
* `Fabrication tolerances <http://127.0.0.1:8050/?study=strip-tolerance>`__
  draws 48 silicon strip geometries. Compare the mean mode index and
  sample standard deviation after tightening the thickness tolerance.
* `Shape and polarization splitting <http://127.0.0.1:8050/?study=core-map>`__
  maps two-mode splitting over 49 elliptical core and wavelength combinations.
* `Fiber mode dispersion <http://127.0.0.1:8050/?study=fiber-dispersion>`__
  tracks the first mode’s effective index from 1260 to 1620 nm in 10 nm steps.
* `Thermal vias <http://127.0.0.1:8050/?study=thermal-vias>`__
  varies the width of one via from 0.45 to 0.55 µm in 21 samples.
* `Current bottleneck <http://127.0.0.1:8050/?study=current-bottleneck>`__
  compares Joule power and peak temperature at 33 voltages from −2 to 2 V.
* `Electrode gap <http://127.0.0.1:8050/?study=electrode-gap>`__
  grows the anode through 17 diameters. Refine the mesh near the gap
  before interpreting changes in the peak electric field.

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

Explore flow from a microchannel to a turbulent duct
----------------------------------------------------

Search **Examples** for **Particle flow cell** and click **Solve**.
Choose **Solver → Duration** for a longer observation. The integrator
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
