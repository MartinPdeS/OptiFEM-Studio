OptiFEM Studio
==============

.. toctree::
   :hidden:
   :maxdepth: 2

   Getting Started <getting_started>
   User Guide <guide>
   Coupled waveguide studies <guided_feedback>
   Theory <theory>
   Examples <examples>
   Architecture <architecture>
   Reference <developers>

**Why does the rotor stop when the guide vanes straighten?**
:ref:`Run the jet turbine example <jet-turbine-rotor>` to compare shaft speed,
torque and thrust at two vane angles.

Choose a starting point
-----------------------

.. raw:: html

   <nav class="study-paths" aria-label="Featured simulations">
     <a href="biaxial.html"><img src="_static/biaxial-field.png" alt="Signed electric field and polarization arrows in a crystal guide"><span>2D · Photonics</span><strong>Rotate a guided mode</strong>Change the crystal tensor and compare polarization in two modes.</a>
     <a href="optical_feedback.html"><img src="_static/laser-heated-bead.png" alt="Heated bead and a section of its tetrahedral mesh"><span>3D · Optical heating</span><strong>Heat a nanoparticle</strong>Halve the light intensity and predict the temperature rise.</a>
     <a href="investigations.html"><img src="_static/investigation-capacitor.webp" alt="Electric field between spherical electrodes"><span>3D · Electrostatics</span><strong>Move two electrodes closer</strong>Compare the electric field at the center of the gap.</a>
   </nav>

For a quick numerical check, :ref:`run the optical cavity <cavity-check>`
and compare the transmitted power on two meshes. See :doc:`capabilities`
to find which calculations run in Studio and which need Python.

Build your own study
--------------------

#. **Choose the model.** :doc:`Draw a cross section <drawing>` for a guided
   mode or :doc:`build a volume <volume>` when the end faces matter.
#. **Set the physical inputs.** :doc:`Assign materials <materials>`,
   select the physics and inspect the boundary conditions before solving.
#. **Compare solutions.** Use **Keep as reference**, change one input and
   solve again. :doc:`Check mesh sensitivity <studies>` before interpreting
   the difference.
#. **Share the evidence.** :doc:`Save the project and export the field
   <workspace>` with units, mesh settings and the measured quantity.

Studio provides a local workspace
for optics and coupled physics. The browser handles editing and visualization.
The `OptiFEM engine <https://martinpdes.github.io/OptiFEM/docs/latest/>`__
solves locally. Studio uses its own project format and cannot open COMSOL files.
