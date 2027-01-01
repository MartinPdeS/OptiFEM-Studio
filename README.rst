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

**Licensing.** New Studio changes are proprietary. Earlier MIT grants remain valid.
See ``LICENSING.md`` and ``LICENSE`` in this checkout.

**Design and test 2D and 3D devices in your browser.** Draw a waveguide,
mesh a mechanical part or follow heat through a current-carrying bridge.
OptiFEM Studio connects geometry, materials and boundary conditions to
the fields and measurements behind each design decision.

Start with **314 examples and 194 studies** across photonics,
electromagnetics, heat transfer, mechanics and fluid flow.
The `OptiFEM engine <https://github.com/MartinPdeS/OptiFEM>`__ solves
locally. You can take a design from the browser into Python and bring
the results back into the same study.

`Documentation <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/>`__ · `Example gallery <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html>`__ · `Capabilities and limits <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/capabilities.html>`__ · `Architecture <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/architecture.html>`__ · `Study builder <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/create_study.html>`__ · `Validation checklist <https://github.com/MartinPdeS/OptiFEM-Benchmarks/blob/main/STATUS.md>`__ · `Benchmarks <https://github.com/MartinPdeS/OptiFEM-Benchmarks>`__

|mps-docs| |mps-python|

.. figure:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/jet-turbine.gif

   **What makes the turbine spin?** The stationary vanes turn the incoming
   gas (orange) before it reaches the 24 rotor blades. The blade colors
   show displacement. Cyan traces illustrate the exhaust.

   The default model reaches **9,223 rpm**. The
   `Jet turbine rotor walkthrough <https://github.com/MartinPdeS/OptiFEM-Studio/blob/master/docs/source/volume.rst#jet-turbine-rotor>`__
   shows why straightening the vanes stops the rotor while thrust stays at **280 N**.

Installation
------------

Requires Python ``>=3.12``.

**PyPI**

.. code-block:: bash

   python -m pip install OptiFEM-Studio

**Conda · martinpdes channel**

.. code-block:: bash

   conda install -c martinpdes optifem-studio

Start Studio locally
--------------------

For the last published package, use Python 3.12–3.14. The wheel
includes the browser interface. Features described here follow the
current source and may be newer than the published package.

.. code-block:: bash

   python -m pip install OptiFEM-Studio
   OptiFEM-Studio

Once the server starts, `open Studio locally <http://127.0.0.1:8050/>`__
and search the gallery by name. Choose **Solve** for a model or
**Start run** for a study. If you changed the port, use the address
printed in your terminal. Press Ctrl+C to stop the server.

Test a design intuition in 25 solves
------------------------------------

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/images/microbridge-study.png
   :target: https://martinpdes.github.io/OptiFEM-Studio/docs/latest/create_study.html#plots-comparisons-and-reports
   :alt: Microbridge study comparing 25 designs with the temperature field at 0.7 µm and 3 V

The `Microbridge heating map <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/create_study.html#plots-comparisons-and-reports>`__
sweeps five neck widths from 0.3 to
0.7 µm and five voltages from 1 to 3 V. Select the two ends of the
**3 V** row and compare the readings from the default model.

.. list-table::
   :header-rows: 1

   * - Neck width
     - Electrical power
     - Peak temperature
   * - 0.3 µm
     - 152.30 µW
     - 311.60 K
   * - 0.7 µm
     - 254.87 µW
     - 314.71 K

**The wider bridge runs 3.11 K hotter.** At fixed voltage, reducing
resistance increases electrical power. The wider neck also changes
how heat escapes. Compare the hot spots at both widths, then refine
the mesh in **Verification** and check how much the difference changes.

Follow the `microbridge walkthrough <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/getting_started.html>`__
to inspect the geometry, material choices and boundary conditions.

Pick a question to investigate
------------------------------

Browse the guides, animations and saved results without installing Studio.
To change the inputs or run a new calculation, open the example in your
local gallery.

.. list-table::
   :header-rows: 1
   :widths: 23 32 32 13

   * - Example guide
     - Design question
     - What to compare
     - Preview
   * - `EV traction motor <https://github.com/MartinPdeS/OptiFEM-Studio/blob/master/docs/source/volume.rst#reading-the-example-results>`__
     - What does extra torque cost at fixed speed?
     - Shaft torque and winding losses as phase current rises.
     - `Animation <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/tractioncore/time.webp>`__ · `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/tractioncore-sweep.webp>`__
   * - `Scale wind turbine <https://github.com/MartinPdeS/OptiFEM-Studio/blob/master/docs/source/volume.rst#reading-the-example-results>`__
     - How quickly do loads grow with wind speed?
     - Captured power and axial thrust at fixed tip speed ratio.
     - `Animation <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/windwheel/time.webp>`__ · `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/windwheel-sweep.webp>`__
   * - `MEMS laser scanner <https://github.com/MartinPdeS/OptiFEM-Studio/blob/master/docs/source/volume.rst#reading-the-example-results>`__
     - How far does the reflected beam turn?
     - Beam angle and plate displacement as voltage rises.
     - `Animation <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/torsionmirror/time.webp>`__ · `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/torsionmirror-sweep.webp>`__
   * - `EME cavity <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/presets.html#explore-a-cavity>`__
     - How does cavity length change transmission?
     - Transmitted and reflected power at 1550 nm.
     - `Chart <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/eme-cavity/thumbnail.webp>`__
   * - `Wavelength demultiplexer <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/device_physics.html#design-under-a-material-budget>`__
     - How well does the design separate wavelengths?
     - Output port powers as the optimization budget grows.
     - `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/demultiplexer-ports.webp>`__
   * - `Current bottleneck <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/design_decisions.html#rank-existing-samples>`__
     - What changes when you reverse the bias?
     - Joule power and temperature on either side of zero.
     - `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/current-bottleneck.webp>`__
   * - `MEMS microgripper <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/device_physics.html#how-far-do-the-jaws-move>`__
     - How thin should the hinges be for a 20 mN pull?
     - Jaw closure, drive travel and peak stress.
     - `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/jaw-gain.webp>`__
   * - `Lightweight bracket <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/device_physics.html#design-under-a-material-budget>`__
     - Where can you remove material?
     - The initial shape and successive topology designs.
     - `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/bracket-topology.webp>`__
   * - `Two-stream mixer <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/device_physics.html#single-parameter-design-studies>`__
     - Which baffle mixes dye best below a 1.7 Pa pressure drop?
     - Outlet concentration spread and pressure loss.
     - `Results <https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/examples/studies/mixer-design.webp>`__

**Try an optical check.** In the EME cavity, choose **Solve**. At 3 µm,
the default single-mode model gives about **90.14% transmission**
and **9.86% reflection**. Pin the profile, increase **Resolution**
from 12 to 24 and solve again. Power balance checks conservation.
Comparing the two curves shows how sensitive the answer is to resolution.

**Follow a transient.** In `Cylinder wake <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html#cylinder-wake>`__,
alternating vortices pass the detector over 210 ms of simulated flow.
To replay the simulation locally, choose **Solve**, then **Play** in Results.

.. image:: https://raw.githubusercontent.com/MartinPdeS/OptiFEM-Studio/HEAD/docs/source/_static/cylinder-wake.gif
   :target: https://martinpdes.github.io/OptiFEM-Studio/docs/latest/examples.html#cylinder-wake
   :alt: Alternating red and blue vortices trail a cylinder as particles cross a dashed detector line

Build a study around your own device
------------------------------------

#. **Define the model.** Draw in 2D or build a 3D assembly. Name the
   regions and boundaries you want to measure. For STEP solids, install
   the engine's CAD extra, inspect the imported geometry and assign
   materials and boundary conditions in Studio.
#. **Choose the measurements.** Link dimensions or loads to parameters.
   Add monitors, formulas and limits. Sweep a single input, map a grid
   or sample tolerances with Monte Carlo.
#. **Compare candidates.** Use a Pareto plot to find trade-offs between
   competing objectives. Select a sample, compare fields on a shared
   color scale and inspect the difference. Check mesh convergence
   before choosing between closely matched designs.
#. **Explore a promising region.** Press Ctrl/Cmd+K and choose
   **Branch from selected sample**. Narrow the bounds around that
   design. Enable reuse to look for compatible saved samples with all
   requested views. Leave reuse off when timing a fresh solve.

See the `study builder <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/create_study.html>`__
and `design comparison guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/design_decisions.html>`__
for worked examples.

Run longer studies and resume in Python
---------------------------------------

**In the browser**, use **Start run** for adaptive searches, topology
and port optimization, presets and custom field monitors. Keep the tab
open. Use **Queue** to inspect solver and data transfer timings.

**On the local server**, save a supported fixed design and select
**Python → Run in background**. You can close the tab while the computer
and server stay on. Reopen **Runs → Background studies** to check progress
or resume after a restart. Choose **Python → Import into this study**
to bring the readings back. Each case has a project file for its fields.

**From the terminal**, download ``design.json`` from **Python** and run
the same fixed design in the download directory.

.. code-block:: bash

   python -m optifem_studio.automation design.json run --resume

Repeat the command after an interruption to reuse matching checkpoints.
Import ``run/results.json`` into the original study to recalculate
formulas and limits. See the `automation guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/automation.html>`__
for the Python API and `architecture guide <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/architecture.html>`__
for worker execution, storage and field playback.

Share a reproducible result
---------------------------

* Save a **project** (``.ofem``) for geometry, settings and included fields.
* Export a **study** (``.ofstudy`` or YAML) for parameters, bounds and monitors.
* Export **CSV** for measured values in sample order. Record the Studio
  and engine versions, mesh settings and convergence checks alongside it.

Current readers require ``ofem/2``. Keep a backup and the original
environment for older projects. Consult the `capabilities and limits <https://martinpdes.github.io/OptiFEM-Studio/docs/latest/capabilities.html>`__
before applying an example to a new device.

License
-------

New first-party Studio changes are **proprietary**. See ``LICENSE`` and
``LICENSING.md`` for the scope of the reservation and the MIT baseline.
Check the terms shipped with the specific version you use.

Contributing
------------

|mps-ci| |mps-coverage|

For an editable source installation:

.. code-block:: bash

   git clone https://github.com/MartinPdeS/OptiFEM-Studio.git
   cd OptiFEM-Studio
   python -m pip install -e .

For development setup, tests, and pull requests, see the `contributing guide <https://github.com/MartinPdeS/OptiFEM-Studio/blob/HEAD/CONTRIBUTING.md>`__.

Contact
-------

For questions, contact Martin Poinsinet de Sivry-Houle.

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
