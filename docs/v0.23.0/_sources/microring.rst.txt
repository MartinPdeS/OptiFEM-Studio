Tune a heated microring
=======================

Open **Device experiments** on the home page and select **Heated microring**.
The experiment appears when the installed OptiFEM engine provides
``Microring``. Keep the initial 5 µm radius, 450 nm width and 200 nm gap.
Select **Solve spectrum**.

.. image:: _static/microring.png
   :alt: Annular heater with a temperature section, optical notches and optimized bus gap

Read the result
---------------

* The section runs from the bottom heat sink on the left to the silicon
  core on the right. Toggle **Mesh** to inspect the triangles. Hover
  over one for its mean temperature rise.
* With 0.2 mW deposited in the core, the mean rise is about 20.23 K.
  Thermal expansion and the index increase shift the resonance about
  1.43 nm toward longer wavelengths. The teal curve is cold and the
  amber curve is heated.
* Drag the probe to compare through powers at one wavelength. Choose
  **Zoom to resonance** to resolve the heated notch. A narrow notch
  makes transmission particularly sensitive to temperature.

Test a fabrication tolerance
----------------------------

Set **Gap tolerance** to 10 nm. The optimization chooses a nominal
gap near 225.6 nm to minimize the larger resonant leakage at the two
tolerance limits. Choose **Apply optimized gap** and solve again.
The nominal transmission minimum and worst-case leakage are different
quantities. Set tolerance to zero to target critical coupling directly.

**Export report** saves SI inputs, sampled spectra, the mesh section,
the thermal balance and the gap estimate in JSON.

Model assumptions
-----------------

The 3D heat solve includes the core and the oxide directly beneath it.
The bottom stays at fixed temperature and side walls are insulated.
The bus appears in the single-mode optical model only. The model
assumes free thermal expansion, fixed loss, effective index 2.45 and
group index 4.2 at 1550 nm. Changing width changes the thermal problem
while keeping those optical coefficients fixed. Coupling decays
exponentially with the gap. Calibrate these inputs for a real device
before using the predicted optimum.
