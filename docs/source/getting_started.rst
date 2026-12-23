Run Studio locally
==================

Studio uses OptiFEM 0.15.x for feedback, device models, feature
spacing and cell absorption. Use Python 3.12, 3.13 or 3.14. Pip installs the matching engine.

.. code-block:: console

   python -m pip install OptiFEM-Studio
   OptiFEM-Studio

If port 8050 is busy, run ``OptiFEM-Studio --port 8051`` and use the new port
in the browser. The module command ``python -m optifem_studio`` also works.

Open ``http://127.0.0.1:8050`` on the same machine. The server runs
locally until you stop it with Ctrl+C. Leave the loopback binding in
place. The app is designed for a single researcher.

Your first solve
----------------

#. Search for **Self-heating microbridge** on the home screen.
#. In **Physics → Model**, follow the arrows between DC conduction and heat
   transfer. In **Boundaries**, check the 3 V bias and 293.15 K heat sink.
#. Open **Mesh**. Select the neck in **Local refinement** to locate the
   narrow part of the conductor. Inspect the cells before changing the spacing.
#. Click **Solve**. Select **Temperature**, then **Surface**. Find the
   maximum in the field panel. Click **Save** to download an ``.ofem`` archive.

.. figure:: _static/bridge.png
   :alt: Microbridge temperature and the result inspector

   The hottest part of the bridge lies between the wide pads.

Read :doc:`examples` for the comparison with fixed resistivity, or start
your own :doc:`2D drawing <drawing>` or :doc:`3D volume <volume>`.
