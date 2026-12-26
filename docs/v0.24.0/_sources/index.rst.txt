OptiFEM Studio
==============

Where does a wire heat up when you narrow its cross section? How much does
that heating change the current? The :doc:`microbridge example <examples>`
lets you switch between fixed and temperature-dependent resistivity and
compare both solutions on the same grid.

Choose a starting point
-----------------------

* **First time here?** :doc:`Install Studio and solve a model <getting_started>`.
* **Looking for a worked problem?** :doc:`Explore eight engineering studies <flagships>`.
* **Want to experiment?** :doc:`Run the digital laboratory <laboratory>`.
* **Following particles?** :ref:`Study a turbulent channel <turbulent-flow-study>` or :doc:`explore 3D focusing <laboratory>`.
* **Modeling optical heating?** :doc:`Compare three feedback studies <optical_feedback>`.
* **Designing a waveguide?** :doc:`Draw a cross section <drawing>` and :doc:`compare designs <studies>`.
* **Working with electrodes or heat sinks?** :doc:`Assign surfaces in 3D <volume>`.
* **Sharing a simulation?** :doc:`Save a project or export results <workspace>`.

Studio aims to provide an open-source equivalent of COMSOL Multiphysics
for optics and coupled physics. The browser handles editing and visualization.
The `OptiFEM engine <https://martinpdes.github.io/OptiFEM/docs/latest/>`__
solves the equations on your machine. Studio uses its own project format
and cannot open COMSOL files.

.. toctree::
   :hidden:
   :maxdepth: 2

   Start <getting_started>
   Flagship studies <flagships>
   Digital laboratory <laboratory>
   Examples <examples>
   Workspace <workspace>
   Material library <materials>
   2D models <drawing>
   Heated microring <microring>
   3D models <volume>
   Optical feedback <optical_feedback>
   Studies <studies>
   Verification and design <engineering>
   Capability matrix <capabilities>
   Optical presets <presets>
