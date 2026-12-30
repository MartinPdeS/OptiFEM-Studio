Study analysis and Python automation
====================================

Inspect the same sample across measurements
-------------------------------------------

Open **Voltage and bridge temperature** in the Studies gallery. Start the
run and choose **Explore** when a sample arrives. Use **Left voltage** on
the horizontal axis and choose **Peak temperature (K)**. Add **Joule power
(W/m)** with **+ Reading**. The two traces should fall toward zero bias
and rise again as the magnitude of the bias increases. A Pearson
coefficient near zero over this symmetric sweep can hide that dependence.

* Hover over a curve to inspect its readings. Click to select that sample
  in the dashboard. The arrow buttons follow the visible horizontal order.
* Select a reference, then choose **Δ from** to subtract its readings from
  all tracks. The reference stays fixed when you select another sample.
* Drag across a range to zoom. **Reset range** restores all coordinates.
  If a study has acceptance limits, choose **Passing** or **Failing** to
  restrict the view. A limit is a study condition, not a discretization
  error estimate.
* Compare up to three readings with separate vertical scales. Repeated
  input coordinates and multidimensional designs use scatter points
  on parameter axes. Sample order is available for sequential runs.
* Use **Linear fit** for an ordinary least-squares line. Slope is in
  reading units per horizontal unit. Statistics cover the visible samples.
  P05, median and P95 interpolate between sorted observations at fractional
  indices from zero to N − 1. SD uses N − 1 degrees of freedom. Undefined
  statistics show a dash.

Choose **Paper**, **Midnight** or **Monochrome**. Save SVG for a vector
figure or PNG for a 2760-pixel-wide raster. Cursor marks are excluded.
**Save visible CSV** preserves original sample numbers and full-precision
selected readings, including any active baseline subtraction. Use
**Samples → Export CSV** for the complete run.

Design and compare panels
-------------------------

In **Edit study**, use panel settings to put a chart on a **Full row**
or make it **Tall**. In a 3D study, put a geometry view and a solved
field side by side. Enable **Link 3D camera** in both panels. Rotating
one rotates the other without changing the displayed field or slice.
Save the study or export the definition as an ``.ofstudy`` file.
A study definition contains no computed sample table.

In either editor, open **Distribution** after solving. Use the histogram
to estimate how much of a device exceeds a temperature limit. Type the
limit in the displayed field unit or click a bin to use its lower edge.
Clear the threshold for P95. The calculation weights whole cells by area
or volume, using cell values or the average of tetrahedron vertex values.
A percentile is the first value reaching the requested cumulative measure.
Ties at P95 can give more than 5% coverage. This is a cell approximation,
not an integration over the exact isosurface. The CSV includes bin edges,
fractions and the corresponding area in µm² or volume in µm³.

Run a Studio design outside the browser
----------------------------------------

Open **Via width and peak temperature**. Use **Edit study** to choose
five samples and **Open study** to return to its workspace. Use **Python**
and download ``design.json``. In the download directory, with Studio installed,
run the following command.

.. code-block:: console

   python -m optifem_studio.automation design.json run --resume

The command solves cases serially and saves each completed project as
``run/sample-00001.ofem``, ``run/sample-00002.ofem`` and so on. After an
interruption, repeat the command. Reuse requires matching model inputs,
operation and Python, Studio and engine versions. Completed summary files
are never overwritten. Choose a new directory for changed inputs.

Return to **Python** in the same study and choose ``run/results.json``.
Studio compares every model and coordinate in order, recalculates
derived readings and evaluates the current limits before storing the
table as a separate run. Only import trusted files. Matching inputs
cannot authenticate a numerical result. Imported runs are excluded
from automatic solver reuse. Open a sample archive for its original
fields. A dashboard requesting a historical field can solve it again.

The interchange design captures resolved models so Python does not need
to reproduce the editor's unit parsing, parameter links or sampling
algorithm. It accepts fixed sample sets from 2D and 3D editors, including
seeded Monte Carlo. Use Studio for adaptive proposals, preset devices,
port design and field expression monitors. With mesh checks enabled, Python
solves all requested resolutions in order for each sample. Additional cases
carry a ``$mesh`` multiplier. Import the complete table into the unchanged
study to apply the selected convergence rule and evaluate derived readings.
The case limit includes all extra meshes.
Default limits are 10,000 samples, 128 KiB per model and 64 MiB per interchange
JSON file. Set ``OPTIFEM_MAX_CASES`` to adjust the Python case limit.
Use smaller studies for detailed models. Existing project,
report and study files remain readable in their original workflows.

Export executable code
----------------------

The study **Python** panel also offers ``study.py`` and ``study.ipynb``.
Both embed resolved inputs, resume matching checkpoints in ``run/`` under
the working directory and write JSON, CSV and NumPy tables. Use an empty
working directory for a new design. The browser applies formulas and
acceptance criteria on import.

For a solved **Current bottleneck** model, choose **Publish → Native OptiFEM
Python** to download an editable NumPy and OptiFEM script. It builds the
geometry, assigns material properties, applies the four edge conditions
and solves the steady electrical and thermal fields. Compare the printed
power in W/m and peak temperature in K with Studio. Native export covers
standard planar electrostatics, conduction and heat with optional one-way
Joule heating. Use **Python** or **Jupyter notebook** for Studio replay of
other models, including adaptive meshes, feedback and optical studies.

Analyze a saved table
---------------------

The JSON preserves numerical readings and coordinates. CSV and NPZ
use the same row order. Columns start with ``point.`` or ``metrics.``.
Missing values are blank in CSV and NaN in NPZ.

.. code-block:: python

   import numpy as np
   from optifem_studio.automation import read_table, write_table

   # Results of the via-width sweep. Temperature is in kelvin.
   table = read_table("run/results.json")
   best = min(table["rows"], key=lambda row: row["metrics"]["Peak temperature (K)"])
   print(best["point"], best["metrics"]["Peak temperature (K)"])

   with np.load("run/results.npz", allow_pickle=False) as archive:
       print(archive["columns"], archive["values"].shape)

   # A JSON file from Runs → Export readings or Report → JSON also works.
   write_table(table, "via-readings.csv")

Define a grid in Python
-----------------------

Use a resolved thermal model. A dot-separated path selects an existing
numeric property. Array indices start at zero. The last axis varies
fastest. Supply model units directly and avoid changing a property
controlled by a parameter expression.

.. code-block:: python

   from pathlib import Path
   from optifem_studio.batch import read_project
   from optifem_studio.execution import Model
   from optifem_studio.automation import grid, run_design, write_table

   model = Model(project=read_project(path=Path("run/sample-00001.ofem")))
   # Sink temperature in K and number of base grid intervals along x.
   design = grid(model, {"temperature": [295, 300, 305], "grid.0": [12, 16]})
   sweep = run_design(design, "sink-grid", resume=True)
   write_table(sweep, "sink-grid/temperatures.csv")
   for row in sweep["rows"]:
       print(row["point"], row["metrics"]["Peak temperature (K)"])

For logging or cancellation, pass a callback as ``progress=`` to
``run_design``. It receives a one-based sample number, total count and
a copy of the readings after each checkpoint. Raising an exception
stops between samples. Python-created grids use property paths as
coordinates. To round-trip a specific Studio study use its exported
design, which includes the original coordinate names.

Inspect fields in NumPy or ParaView
-----------------------------------

.. code-block:: python

   from optifem_studio.automation import mesh_arrays, read_solution, write_vtu

   # Mesh coordinates in µm. Temperature samples are nodal in this 3D solve.
   result = read_solution("run/sample-00001.ofem")
   mesh = mesh_arrays(result)
   temperature = mesh["point_data"]["Temperature [K]"]
   print(temperature.max(), mesh["points"][temperature.argmax()])
   write_vtu(result, "via.vtu")

Use ``run=number`` to select a run from a multi-run project.
``read_solution`` also accepts **Results → Export → Export fields** JSON
and a saved ``studio-run/1`` record. ``mesh_arrays`` returns zero-based
triangle or tetrahedron connectivity under ``cells``. Section scalar
fields are cell data. For volumes, projected nodal readings and original
cell values are separate. The VTK XML file contains a linear grid,
region labels and displayed scalar and vector arrays, with 2D coordinates
and vectors padded with zero z components. Keep the original archive
for time histories, higher-order coefficients and solver metadata.
