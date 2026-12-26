Five engineering workflows
==========================

Use paired Studio and OptiFEM development checkouts. The engine needs
``OptiFEM.engineering`` and wavelength-specific channel targets.
Choose **Device experiments → Flagship studies**.

Compare two settings
--------------------

Choose **Thermally tuned phase shifter**. Set 0.5 V and a 2% target,
click **Run study**, then **Pin comparison**. Change the bias to 0.25 V
and repeat. For constant electrical conductivity, half the bias gives
one quarter of the heating power. Look for a similar change in phase.
Hover over the profile to inspect local values.

The target tests the larger of the last two absolute changes relative
to the newer result. The router uses the larger channel change in percentage points of
routed power. Changing a target reclassifies a fixed refinement sequence.
A small change can coexist with systematic model error.

What each study measures
------------------------

* **Phase shifter** couples conduction, Joule heating, expansion and
  first-order phase over 20 µm. For uniform heating with fixed end
  temperatures the mean rise is :math:`P L/(12 k A)`, with power
  :math:`P`, length :math:`L`, conductivity :math:`k` and cross section
  :math:`A`. The phase model omits photoelasticity.
* **Wavelength splitter** directs 920 nm light to mode 1 and 1100 nm
  light to mode 2. Check both channels as well as mean transmission.
  A separate finite-difference calculation tests the transferred layout.
  Filtering the continuous dielectric does not guarantee manufacturability.
* **Optical fiber taper** integrates excess phase relative to cladding
  over seven sections at 1550 nm. A scalar LP01 dispersion solution
  checks effective indices. The adiabatic approximation omits radiation.
* **Laser-heated nanoparticle** uses dipole absorption at 532 nm and
  compares the temperature rise with :math:`P_{abs}/(4\pi k r)` in
  infinite water. This comparison checks conduction only.
* **Flow cytometer** varies sheath flow while keeping sample flow at
  2 nL/s. Inspect pressure history, flux balance and particle crossings.
  A separate 10 nm control checks the Rayleigh limit. Pressure accuracy
  remains unverified against independent measurements.

The phase and particle reports include a Richardson estimate along one
refinement direction. It excludes material and model uncertainty.

Pause and reproduce
-------------------

For the splitter, watch the objective after accepted steps. Save a
checkpoint as JSON, then use **Restore checkpoint** to continue with a
larger step budget. Keep the checkpoint separate from the complete JSON
report. Use the HTML report for printing and the CSV for refinement data.

.. code-block:: python

   from optifem_studio.flagships import run_flagship

   # Each sheath supplies 1.5 nL/s. Request 1 percent mesh stability.
   report = run_flagship(project={"study": "flow", "value": 1.5, "target": 1})
   print(report["levels"][-1]["value"], "Pa")
   for check in report["checks"]:
       print(check["label"], check["passed"], check["error"], check["unit"])

.. code-block:: console

   $ python -m optifem_studio.flagships all --output build/flagships
   $ python build/flagships/phase.py

Inspect the `archived measurements <https://github.com/MartinPdeS/OptiFEM-Benchmarks/tree/main/results/studio-flagships>`__
for individual limits, repeat timings and model assumptions.
