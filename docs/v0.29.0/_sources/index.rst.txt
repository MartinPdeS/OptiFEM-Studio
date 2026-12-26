OptiFEM Studio
==============

.. toctree::
   :hidden:
   :maxdepth: 2

   Start <getting_started>
   User guide <guide>
   Examples <examples>
   Developers <developers>

Choose a starting point
-----------------------

.. raw:: html

   <nav class="study-paths" aria-label="Featured simulations">
     <a href="biaxial.html"><img src="_static/biaxial-field.png" alt="Signed electric field and polarization arrows in a crystal guide"><span>2D · Photonics</span><strong>Rotate a guided mode</strong>Change the crystal tensor and compare polarization in two modes.</a>
     <a href="optical_feedback.html"><img src="_static/laser-heated-bead.png" alt="Heated bead and a section of its tetrahedral mesh"><span>3D · Optical heating</span><strong>Heat a nanoparticle</strong>Halve the light intensity and predict the temperature rise.</a>
     <a href="laboratory.html"><img src="_static/wake-laboratory.png" alt="Alternating vorticity in the wake of a cylinder"><span>Laboratory · Fluidics</span><strong>Follow a cylinder wake</strong>Compare velocity fields and check drag across three resolutions.</a>
   </nav>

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

Studio aims to provide an open-source alternative to COMSOL Multiphysics
for optics and coupled physics. The browser handles editing and visualization.
The `OptiFEM engine <https://martinpdes.github.io/OptiFEM/docs/latest/>`__
solves locally. Studio uses its own project format and cannot open COMSOL files.
