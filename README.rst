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

OptiFEM Studio is a local, open-source simulation workspace for optics,
heat transfer, fluid flow and electromagnetics. Its goal is to offer an open-source
equivalent of COMSOL Multiphysics for these problems. Build a model in
the browser and solve it locally with the
`OptiFEM engine <https://github.com/MartinPdeS/OptiFEM>`__.

`Illustrated examples <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html>`__ · `First study <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/getting_started.html>`__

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
