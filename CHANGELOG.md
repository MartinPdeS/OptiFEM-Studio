# Changelog

## 0.3.0 - 2026-12-22

- Require OptiFEM 0.15.x for coupled DC heating, temperature-dependent resistivity and cell-resolved optical heating.
- Explore ten reduced device experiments, a 3D photothermal study and a bent fiber with absorbing boundaries.
- Compare two-parameter design grids and refine meshes using an observable and a tolerance.
- Drag dimensions, retain named box contacts through remeshing and inspect field arrows, residuals and heat balance.
- Export paired mesh and field figures and animated SVG phasors.

## 0.2.0 - 2026-12-22

**Breaking change** — Studio 0.2.0 requires OptiFEM 0.14.x and opens only compressed `.ofem` projects. Keep Studio 0.1.0 available if you need to open older JSON projects.

- Browse 50 searchable 2D and 3D examples, inspect their meshes and try guided experiments.
- Explore tracer drift, coupled diffusion, a dielectric bowtie, a Bragg reflector and thermal vias.

- Save models and solved datasets together in a single project archive.
- Add a shared model tree, coupled scalar equations, preflight checks, derived fields and study playback.
- Link 3D comparison cameras, support oblique sections and export figures, data, reports and Python scripts.
- Offer flexible GMRES for Maxwell studies. Move SciPy to the independent reference tests.

## 0.1.0 - 2026-12-22

- Handle saved projects and Python exports in Studio with the standalone OptiFEM solver.
- Select CPU, Metal or CUDA for supported 3D studies with OptiFEM 0.13.

- Extract the browser workspace and local server from OptiFEM v0.12.0.
- Add an independent launcher, application wheel and end-to-end checks.
