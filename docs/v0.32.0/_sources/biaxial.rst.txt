Polarization in a biaxial guide
===============================

How does a crystal couple the x and y components of a guided mode?
Change one entry in the relative permittivity tensor and compare two
solutions at the same wavelength.

Record the original mode
------------------------

#. Search for **Biaxial guide** on the home page and choose **Solve**.
#. In **Results**, select **Mode 1 → E → x → Real**. Set the angle to
   zero. Read the effective index and polarization tilt at peak ``|E|``.
#. Select **Mode 2** and record the same quantities. Choose **Keep as
   reference** before editing the model.

.. figure:: _static/biaxial-field.png
   :alt: Real Ex map for mode 1 with transverse arrows, polarization tilt and the field controls

   In this run the principal direction at peak field is about 25.7°
   from x. The 79.6% x share integrates over the whole cross section.
   The two readings sample different aspects of the field.

Change the coupling
-------------------

Open **Materials → Crystal**. Change εxy from 0.26 to 0.12 and press
Enter. The entries are dimensionless. Studio updates εyx to keep the
tensor symmetric. Leave the diagonal entries, wavelength and geometry
unchanged. Solve again.

Compare the polarization ellipse, the relative sizes of Ex and Ey and
the separation between the two effective indices. Reducing the coupling
tends to align the crystal axes more closely with x and y. The guide
geometry also influences the mode, so its tilt can differ from the
principal axis of the material.

Interpret the comparison
-------------------------

* **Field sign.** A mode can acquire an arbitrary overall phase. If the
  colors reverse, check the magnitude and relative phase between components
  before interpreting the change as a rotation.
* **Phase playback.** In **Real**, pause at 90° and compare with
  **Imaginary**. They should agree under Studio's phase convention.
* **Mesh sensitivity.** Repeat both tensor settings on a finer grid.
  Compare the change in index separation with the original design effect.
  If they are comparable, refine again before drawing a conclusion.

Use the download control beside the field name to save cell-center samples.
Record the mode, angle and wavelength with the CSV. See :doc:`drawing` for
normalization, energy density and the meaning of the polarization indicators.
