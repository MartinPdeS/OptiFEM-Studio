Material library
================

Edit a region
-------------

Select a region in **Materials** and edit its active properties directly.
Press Enter to apply an edit or Escape to cancel. In 2D each region has its
own copy. In 3D a shared material updates all regions using it. To change
just one, duplicate the material in **Project materials** and assign the copy.

For a wavelength-dependent index, **Use constant values** replaces the
model with the current values. Subsequent wavelength changes will leave
those values fixed. Undo restores the original model.

Try a gold sphere
-----------------

#. Open **Mie sphere**, select **Materials** and click **Sphere**.
#. Open **Material library**. Search for **Au**. Move the pointer across
   the graph to read refractive index *n* and extinction κ. Moving off
   the plot restores the study wavelength.
#. Choose **Assign to Sphere**. For 1 µm, the interpolated values
   are approximately 0.22769 and 6.47308. Changing the wavelength
   samples the table again. Keep the scattering background lossless.
#. Solve and check the scattering and absorption results. Refine the
   mesh near the sphere and check how the answers change. A metal can
   require much finer resolution than the original dielectric.

.. note::

   At 1 µm, the default mesh in a local test gave a 3.51% energy mismatch
   after the change to gold. This exceeds the 3% warning threshold.
   Compare against the Mie reference and repeat with finer meshes before
   using the cross sections quantitatively.

.. figure:: _static/material-library.png
   :alt: Optical data for gold at one micrometre with the sphere selected.

   The blue curve shows refractive index and the orange curve shows
   extinction. The dashed line marks the sampled wavelength.

Choosing data
-------------

**For this study** lists entries with data for all active fields at the
current wavelength. **All** and search also expose incompatible entries
and explain why assignment is unavailable. Use the star to keep frequently
used entries at the top in this browser. The catalog works offline.
Expand **Sources** to follow external reference links.

Select several regions with Shift-click to apply the same reference.
Studio changes only the property groups used by the selected physics.

* **Optics** replaces any tensor, scalar or table with the selected scalar
  model. Sellmeier fits give a real index with zero extinction. For metals,
  Studio interpolates both *n* and κ linearly between measured wavelengths.
  Check the full wavelength sweep against the tabulated range.
* **Heat** assigns thermal conductivity and volumetric heat capacity
  (density times specific heat) and resets any custom conductivity slope.
  The regional heat source stays in place. Fluid entries model conduction
  without flow.
* **DC** assigns electrical conductivity and the linear resistivity slope
  at 293.15 K. The slope takes effect with electrothermal feedback.
* **Electrostatics** assigns relative permittivity. Some values are
  representative approximations for a particular grade or frequency.

Revisit Materials after changing physics. For example, **Copper · Heat**
retains the previous electrical properties. Reapply copper for Joule heating.
Check thermo-optic and Pockels coefficients separately. The catalog leaves
these coupling coefficients unchanged. Custom equations use coefficients
in **Physics**.

Custom data
-----------

In 2D, **My templates** starts from the selection. Save a named template
in this browser, then choose **Assign a copy** in Materials. Changes to a
template leave previously assigned copies unchanged. In 3D, **Project
materials** edits shared definitions. Check **Used by** and duplicate
a definition before editing it for a single region. Both editors support
:doc:`optical CSV import <engineering>` for scalar constant-index materials.

Data sources and limits
-----------------------

Use the catalog as a starting point. Thin films, doping, processing,
crystal orientation and temperature can change the values appreciably.
Check the material grade and the reference conditions before relying on
a result. The ordinary-ray entries are scalar approximations.

* Optical tables and dispersion coefficients come from the
  `CC0 refractiveindex.info database <https://github.com/polyanskiy/refractiveindex.info-database>`__.
  The eight metal spectra use Johnson and Christy's measurements of
  `noble metals <https://doi.org/10.1103/PhysRevB.6.4370>`__ and
  `transition metals <https://doi.org/10.1103/PhysRevB.9.5056>`__.
* Bulk metal properties use the Matmake tables of
  `thermal conductivity <https://matmake.com/properties/thermal-conductivity-of-metals.html>`__,
  `density <https://matmake.com/properties/density-of-metals.html>`__ and
  `specific heat <https://matmake.com/properties/specific-heat-capacity-of-metals.html>`__,
  and the `20 °C electrical table <https://en.wikipedia.org/wiki/Electrical_resistivity_and_conductivity>`__.
* Semiconductor data use the
  `Ioffe NSM archive <https://www.ioffe.ru/SVA/NSM/Semicond/>`__.
  Dielectrics include `Crystran fused silica <https://www.crystran.com/optical-materials/fused-silica-sio2/>`__
  and nominal `relative permittivities <https://en.wikipedia.org/wiki/Relative_permittivity>`__.
