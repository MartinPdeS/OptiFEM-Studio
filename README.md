# OptiFEM Studio

Build a cross-section or 3D model, inspect its mesh, run a study and compare fields in a local browser workspace. Start with an example such as **Mie sphere** or **Buried heat source**.

Studio includes the React interface, local Python server and simulation worker. [OptiFEM](https://github.com/MartinPdeS/OptiFEM) provides the numerical solvers. Studio supports OptiFEM 0.12.x and 0.13.x. Selectable compute backends require OptiFEM 0.13.x.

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
