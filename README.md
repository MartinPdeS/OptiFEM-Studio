# OptiFEM Studio

**Our goal is to make OptiFEM Studio an open-source equivalent of COMSOL Multiphysics for optics and coupled physics.**

Studio runs locally in your browser. You can draw a 2D cross section or build a 3D model, assign materials, inspect the mesh and compare solved fields. [OptiFEM](https://github.com/MartinPdeS/OptiFEM) is the open-source finite element engine behind those calculations.

## Explore a design

- **Device experiments** gives you ten interactive reduced models, from a Mach–Zehnder interferometer to a MEMS actuator. Move the sliders, inspect a response map and download the samples.
- **Nanoparticle heating → Open 3D FEM heating example** connects Maxwell absorption to steady heat transfer.
- **Study → Design & convergence** runs finite element studies on your own model. Refine until an observable stabilizes, or vary two parameters, compare the response map and apply the best sampled inputs.
- **Physics** lets you switch coupling paths on and off and iterate DC heating with temperature-dependent resistivity. **Model tree → Publish** can export a mesh and field side by side.

## Build a study

1. Open a cross section or 3D volume. Try **Buried heat source** for conduction or **Mie sphere** for scattering.
2. Open **Model tree** to inspect geometry, materials, physics, the mesh and studies. Use **Equations** to define up to four coupled steady scalar fields.
3. Review **Checks**, solve, and compare datasets. Drag either 3D view to rotate both. In **Plot settings**, enter a plane normal to cut a volume at an angle.
4. Use **Publish** for an HTML report, CSV, Python, SVG or PNG. Save an **.ofem** archive to reopen inputs and solved fields.

Studio 0.3 requires OptiFEM 0.15.x. The application opens only the new compressed `.ofem` format. Old JSON project files and COMSOL model files are unsupported. Browser recovery covers inputs only. Save solved projects explicitly before closing a tab.

## Run locally

Use Python 3.12 or newer in a virtual environment. The built frontend is included.

~~~sh
git clone https://github.com/MartinPdeS/OptiFEM-Studio.git
cd OptiFEM-Studio
python -m pip install .
OptiFEM-Studio
~~~

Open [127.0.0.1:8050](http://127.0.0.1:8050). For another port, use `python -m optifem_studio --port 8051`. Keep the server on loopback for single-user use. Press Ctrl+C to stop it.

See the [Studio guide](docs/index.rst) for model setup, field plots and numerical limitations.

## Development

~~~sh
python -m pip install -e ".[test,docs]"
python -m pytest
python -m sphinx -W -b html docs build/docs
cd frontend
npm ci
npm test
npm run build
~~~

Commit the generated files in `optifem_studio/assets` alongside frontend changes so Python users can run Studio without Node.js.

For an end-to-end check, leave port 8052 free and run `python -m playwright install chromium` followed by `python tests/browser_smoke.py` from the repository root. This launches a temporary local server, loads the Mie sphere example and waits for a successful solve.

## License

Extracted from [OptiFEM v0.12.0](https://github.com/MartinPdeS/OptiFEM/tree/v0.12.0) under the [MIT license](LICENSE).
