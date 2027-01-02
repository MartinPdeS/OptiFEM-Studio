# Changelog

## [Unreleased]

## [0.51.0] - 2027-01-02

- Hide, exclude, restore, remove or replace the fitted aircraft and motorcycle in Geometry. Replacement solids form no-slip walls in the air domain.
- Move, rotate, scale and duplicate fitted objects in airflow and scattering studies. Install the optional CAD extra for Gmsh remeshing. The paired layout starts both objects at 45% scale.
- Mark expanded inspector sections with an outline and orange rail.
- Refresh saved solutions and mesh references for the scaled examples and fix test collection for installed wheels.

## [0.50.0] - 2027-01-02

- Update gallery dimensions, meshes and previews. Identify nominal engineering estimates and document the full-scale aircraft and tower examples.
- Select fields consistently across Results and Wavefield, plot far-field patterns directly and manage streamlines in one place.
- Group model summaries, solver resources and measurements in matching inspector cards. Keep governing equations in Physics.

## [0.49.1] - 2027-01-02

- Switch the NASA aircraft between optical scattering and an enlarged lab replica for airflow, heat transfer, structural loads and vibration modes. Transfer steady air pressure and shear to the airframe for one-way deformation with OptiFEM 0.39.9.
- Show the airframe in Surface, Physics and Deformation views and keep the mesh overlay aligned with the displaced aircraft.

## [0.49.0] - 2027-01-02

- Use a conforming aircraft mesh derived from NASA CRM geometry. Inspect the aircraft separately from the surrounding air and switch between five mesh densities.

- Choose plots from a visual gallery that stays in place above the field selector. Start with settings collapsed and select optical quantities directly in Wavefield.

- Explore linked charts from profiles and study curves. Combine datasets, plot complex responses, inspect uncertainty and export multi-panel SVG, PNG and PDF figures.

- Show one active engineering model in Physics. Browse compatible replacements on demand, inspect loads and constraints directly, and compare the new centrifugal and inlet-swirl rotors with the guide-vane example.

- Rebuild the diffusion relay, busbar heating and three rotating-machine stress averages with editable field stages. Transfer custom section equations directly at mesh nodes.

- Edit the same system as steps, connections or a table. Refine individual stages, couple component gradients, check SI dimensions and return a steady mean to selected model inputs.

- Add coupled steady and transient equations to existing 2D and 3D models. Connect final fields to source, diffusion, reaction and velocity terms in Studio or Python and inspect each stage in Study.

## [0.48.1] - 2027-01-01

- Start projects from a redesigned home page with a triangular mesh illustration, larger launch cards and a layout that fits narrow screens.
- Browse examples with a wider physics sidebar and open gallery links directly at the selected collection.

## [0.48.0] - 2027-01-01

- Navigate directly between Geometry, Materials, Physics, Mesh, Study and Results. See solver warnings before expanding the calculation sequence and resource estimates.
- Review active physics, governing equations and measurement sources for 19 planar engineering models. Create and edit custom equations from a dedicated Physics card.
- See why local refinement stops at a limit, and switch triangle repair on or off before running a mesh check.
- Build parametric STEP features, export meshes and inspect coupled fields with the expanded modeling and analysis tools.

## [0.47.0] - 2027-01-01

- Inspect fitted supports in blue and loads in orange. Reveal hidden faces from the Physics inspector and follow leader lines to the assigned mesh.
- Fit the charging coupler mesh to its support rim and winding. Recompute the saved displacements and mesh comparisons.
- Build motor and turbine studies from a blank volume and explore six new engineering assemblies with equivalent loads and editable studies.
- Preview nonzero static deformation independently of shaft rotation. Keep surrounding hardware optional and inspect solved components by default.
- Consolidate viewport exports and explain drive parameters, units and limits in the inspector.

- Compare up to four linked 3D views, design section graphs and save named views locally.
- Customize material finishes by region, drive opacity and overlay color with expressions, and pin a layer to a time step.
- Inspect sampled principal stress directions, strain rate, divergence and helicity density. Reuse packed coordinates and connectivity for static indexed meshes.

## [0.46.0] - 2027-01-01

- Open 3D temperature results on surfaces and show wave propagation for unguided Maxwell examples, including the split-ring metamaterial.
- Refresh the model gallery with solved phase cycles, time histories and rotating views of steady fields.

- Remove overlapping end faces from nested cylinder previews and pick the exposed material at shared boundaries.

- Reuse optical grids across component changes and accelerate grid lookup with WebAssembly.
- Animate signed wavefields and power-flow markers on the GPU, with full-quality paused contours.
- Inspect saved HDF5 nodal fields in bounded pages with the `?result` viewer.

- Inspect scalar plots with a draggable histogram, percentile and symmetric limits, and adjustable contours on maps, slices and surfaces.
- Open metallic scattering results in scattered wave propagation with a fixed phase-cycle scale and an adjustable saturation limit.
- Refresh the example and study gallery with higher-resolution previews and animated gold nanostructures.

- Choose initial plots by physics in 2D and 3D and restore them with Physics defaults in the Plot panel.

- Hold selected bodies fixed during assembly previews and lock the rotor angle independently of airflow playback.

- Compose independent scalar layers and vector textures, inspect swirl and vorticity, and animate particles, smoke and ribbons.
- Add camera keyframes, tiled PNG export up to 16K and 4K recording on supported encoders.

- Show gas-driven turbines in a cutaway test cell with animated inlet and exhaust paths.

- Accelerate mesh probes and deformation playback, stream field updates and edit volume opacity against a histogram.

- Run fixed designs on the local server, resume interrupted jobs and import checked results after closing the tab.
- Index saved samples across compatible runs and preload neighboring fields during playback.
- Inspect browser timings and Monte Carlo sample spread. Compare large scalar fields in a worker.
- Reuse compatible steady transport systems in Python designs and optionally start an interactive worker at launch.

## [0.45.3] - 2026-12-31

- Follow heat from the combustor and turbine into 28 blade cooling passages and the shaft in the cutaway turbofan. Edit fluid temperatures and film coefficients, inspect heat balance and animate thermal expansion.
- Explain illustrative deformation playback in hover help and keep recorded displacement labels for time histories.

## [0.45.2] - 2026-12-31

- Explore ten new engineering examples with CAD sources and fitted meshes.
- Follow mesh convergence in Verification and inspect numerical checks alongside the model.
- Choose up to eight structural eigenmodes in Solver and switch between their shapes and frequencies in Results.
- Show mesh overlays by default, simplify inspector navigation and correct false shadows on imported surfaces.
- Size planar port solves against available RAM and use sparse CPU factorization for large meshes with OptiFEM 0.39.6.

## [0.45.1] - 2026-12-31

- Reload saved study fields with a bounded mesh cache and search up to four compatible runs for reusable samples.
- Inspect solver, packing and decoding costs in Queue. Reproduce storage timings with `make benchmark-study` and follow the study architecture diagram in the developer guide.

## [0.45.0] - 2026-12-31

- Select samples across plots and tables, compare fields against a reference, inspect sensitivity and refine a region in a new study. Export selections, verification evidence and annotated reports.
- Organize results into Plot, Measure, Compare and Export tabs and inspect convergence and individual numerical checks.
- Couple optical modes, heating and mechanical deformation in waveguide studies. Follow the new guide to inspect power transfer, displacement and mode overlap.

## [0.44.2] - 2026-12-31

- Require OptiFEM 0.39.4 or later in the 0.39 series for the new device, flow and optical solvers.

- Inspect memory budgets, residuals and load attempts in Solver, export solver reports and select Newton–Krylov for coupled scalar fields.
- Resize fitted hardware along each axis while retaining its mesh patches. Use fixed-step SST for transient rectangular flow volumes.
- Compare pulse spectra with higher-order dispersion or study pump depletion in a single-mode second-harmonic calculation.

- Compare reference geometry and fitted heat conduction models for a DDR5 heatsink, a Raspberry Pi 5 cooler reconstruction and a miniature stellarator blanket. Each includes three meshes and a five-point heating study. Pick a fitted region in Materials to edit its conductivity or assign a library material.

- Add a Real-world engineering collection with an Open Bionics hand, Webb printable mirror assembly, Stradivari plate study and JPL rover copper route. Each includes three fitted meshes, an animated result and a four-point study.

- Explore the OpenFOAM motorcycle and rider in a 3D wind tunnel. Switch between the original design and the simplified flow boundary, inspect pressure and streamlines, and compare three meshes and four inlet speeds.

- Explore flow through the Eiffel Tower arch and around a tucked motorcycle rider and a bush plane with fixed landing gear. Twelve wind tunnel examples now show monochrome sections in the design and results views.

- Add 18 engineering studies to the gallery, including a cooled induction drive, a parallel battery module and a voltage-driven ultrasound array. Compare 16 parameter sweeps with 11 samples each.
- Add semiconductor transport, electrostatic plasma screening, Darcy flow, radiation, thermoelectric cooling, nozzle shocks, tank modes, phase-field fracture, piezoelectricity, plasticity and fatigue. These analyses require the matching OptiFEM engine modules.

- Show part outlines in planar designs and use magnetic assignments to distinguish stators, rotors, gaps and windings. Toggle outlines beside the region labels.
- Adjust opacity, phase fronts and layers in the 3D viewport. Refine display grids in a worker with optional WebGPU interpolation. Measure line profiles and rectangular flux, hold reference traces and combine plots with 3D snapshots for export.

- Explore acoustic pressure cycles in a scattering array and a baffled cavity. Inspect the driven residual and energy balance, edit rigid inserts and compare peak and spatial RMS amplitudes in the frequency sweep.

- Explore optical fields with GPU phase playback, intensity and energy maps, polarization, section probes, power flow and 3D differential scattering. Export labeled figures and harmonic cycles.

- Show author, server, solver, viewport and plotting details in About. Compare requested compute settings with the backend reported by a 3D result.

- Add 70 engineering examples across seven collections, with editable models, eight-sample studies, three mesh levels and downloadable source-checkout projects.
- Add ten wind tunnel flagship models with three mesh resolutions, eight-speed studies, solved Studio projects and VTU exports.
- Add a Formula car wind tunnel with animated tracers, obstacle drag and lift measurements and an eight-speed study.

## [0.44.1] - 2026-12-30

- Run the photonic crystal integration test with the frontend dependencies in development and wheel checks so Python source builds can run without Node.js.

## [0.44.0] - 2026-12-30

- Analyze and compare profile curves in the figure editor, plot derived nodal fields, measure 3D angles and export probe coordinates.

## [0.43.0] - 2026-12-30

- Keep one 3D view by default and add an optional comparison camera, layer controls and interactive profile and time plots.

- Inspect STEP contacts, gaps and sizing limits before meshing and apply assembly fitting settings.
- Check transient temperature bounds, heat balance and electrical work. Add lumped heat capacity and update the SiC inverter example.
- Connect scalar fields graphically and solve steady linear systems with segregated or Anderson iteration.
- Record simulation environment fingerprints, compare saved runs and check compatibility before resuming.

## [0.42.2] - 2026-12-29

- Install the locked frontend dependencies in test and coverage jobs so the photonic crystal tests can run on clean runners.

## [0.42.1] - 2026-12-29

- Keep batch solves from failing on Windows when redirected output cannot display units such as Ω.
- Read catalog files as UTF-8, include PyYAML in the testing extra and stabilize mesh checks on runners with limited available memory.

## [0.42.0] - 2026-12-29

- Choose linear or quadratic displacement elements, adaptive load stepping and arc-length continuation for finite-strain solids. Inspect the load–displacement curve, Newton residuals, damping and retry history.
- Refine solid meshes using traction jumps, smooth the fitted mesh and monitor tangent stiffness for signs of instability. Install the results extra for SciPy support for stability monitoring and Schwarz GMRES.
- Explore 20 new examples and three new studies in the gallery, with updated guides and engineering showcases.
- Require OptiFEM 0.39.2 or later in the 0.39 series.

## [0.41.0] - 2026-12-29

- Open a six-switch traction inverter, a pin-fin cold plate or a multilayer chip capacitor from the featured gallery. Inspect the solved fields and sweep one operating condition in each system.
- Improve the framing and colour contrast of six engineering previews.

- Explore a four-port crossing, microwave shield, gradient generator, reactive filter, guarded capacitor and buried hot spot. Each example includes an animated preview and a seven-point study.

- Explore nine animated mechanical examples and eight studies, including a MEMS gripper, an accelerometer, a bimetal actuator and a comparison of conventional and auxetic honeycombs.
- Solve freestanding elastic parts with face traction, distributed drive force or base acceleration. Measure jaw closure and travel gain or assign separate thermal expansion coefficients to bonded layers.
- Keep the Surface and 3D paths toolbars compact on narrow and wide plots.

## [0.40.0] - 2026-12-29

- Save PNG images from the Export menu in 2D and 3D, including Surface and 3D paths in planar projects. Export animations as looping GIFs or videos with independent frame rates from 5 to 30 fps. Video export uses MP4 or WebM depending on browser support.
- Watch opposing diagonal ribs twist a coupling and paired diamond cells widen under compression. Switch between magnified and true-scale displacement.
- Review solution quality in Results, follow live mesh changes in Verification, compare the original and refined meshes and export the numerical checks.
- Replace three uniform beam examples with a MEMS pressure switch, a reinforced trim tab and an actuator pushrod. Sweep contact clearance, reinforcement stiffness and compressive thrust.

## [0.39.0] - 2026-12-29

- Explore 141 examples and 55 studies across photonics, thermal design, fluid flow and structural mechanics.
- Open ten photonic crystal and metamaterial examples in the same 3D scattering view shown in the gallery. Adjust line width and density or overlay the scattered electric field.
- Inspect signed electromagnetic fields through a phase cycle, view field strength in 3D and follow power flow around material boundaries.
- Keep the selected plot and palette when switching fields. Color streamlines by a scalar such as temperature while tracing the associated vector field.
- Get more specific model diagnostics with suggested settings to change.
- Compare woodpile thickness, channel insertion loss, membrane etch depth and optical defect contrast in four photonic crystal studies with animated wavefield previews.

## [0.38.0] - 2026-12-29

- Explore 124 examples and 43 studies, including hydrodynamic focusing, thermal via sizing, capacitive sensing and bonded inserts.
- Set independent sample and sheath flow rates, track particles in 3D and measure the focused band at a downstream detector.
- Preview time-dependent results, electric field streamlines and temperature surfaces in the gallery. Pause previews or use reduced motion.
- Inspect physics couplings, control streamline seeds and review mesh convergence evidence across study samples.
- Export studies as Python scripts or Jupyter notebooks and generate native OptiFEM scripts for supported planar models.
- Transfer solver arrays in binary frames and return compact study measurements.

## [0.37.3] - 2026-12-29

- Keep saved solver inputs intact when opening projects. The archive reader no longer creates optimization studies from individual solver requests.
- Document the OptiFEM 0.39.1 requirements for binary study storage, mode expansion and open ports.

## [0.37.2] - 2026-12-29

- Share the four plot settings sections, camera history, saved views, annotations and viewport exports with MomentRT Studio.
- Keep region measurements when a drag ends just outside the slice.
- Add guided studies for broadband ports, demultiplexer ports, bracket topology and heat sink topology.
- Expand study exchange and replay checks with versioned project and study fixtures.

## [0.37.1] - 2026-12-29

- Share 3D field controls, compact plot switches, orientation axes and the threshold slider with MomentRT Studio.
- Explore signed fields with asinh scaling and the expanded palette library.

## [0.37.0] - 2026-12-28

- Switch 3D views between orthographic and perspective projection and play through static slices.
- Share the editor footer, Results toolbar, field histogram and playback controls with MomentRT Studio.
- Expand material selection, equation support and solver resource controls. Add optional binary study storage and job automation.
- Document the scientific audit and include a reproducible cylinder wake showcase.

- Keep inspector visibility independent of window width and place its toggle at the lower edge.

- Share the viewport toolbar and field view selector across both Studios.

- Keep editor navigation on the left at every window size.

- Preview and download Python from the editor beside Publish, even before solving.

- Show a single optional floor grid beneath 3D models. Keep orientation axes in the corner.
- Apply the shared Graphite & Copper theme to the 3D geometry viewport.
- Carry the active theme between editors and study windows and share dashboard navigation with MomentRT.

- Use shared Studio controls in both editors, the gallery and Studies. Add keyboard navigation.

## [0.36.0] - 2026-12-28

- Customize solution mesh edges, evaluate expressions at points and along lines, and integrate fields over regions and boundaries.
- Review field coverage, mesh quality, modal residuals and refinement evidence together in Checks.
- Bind a named selection to one dimension expression in 2D and 3D. Set individual linear coupling coefficients by material in scalar equation systems.
- Compare complex optical modes and rank recorded designs by normalized objectives, constraints and Pareto membership.
- Keep file actions clear of undo and redo at narrow phone widths.

## [0.35.1] - 2026-12-28

- Show mesh edges over solved fields in 50 gallery thumbnails and their initial editor views. Set `mesh` and `mesh_opacity` on an example's default plot to customize the overlay.
- Toggle mesh edges on 3D surfaces and deformed solids in Plot settings.

## [0.35.0] - 2026-12-28

- Frame 3D examples individually and show the same camera and field overlays on first solve.
- Define gallery views, validation and study plans in YAML v2. Capture native editor views and completed study dashboards.
- Save personal examples with an embedded project archive and reopen them from the gallery.

- Solve on imported STEP meshes with planar wave ports or a selected fluid volume.
- Add mixer, thermal cloak and absorbing film design studies with quantitative objectives.
- Navigate 2D and 3D models in a tree, organize named selections, retain model edit history in project archives and open saved studies directly.
- Compare fields with synchronized views and reuse plot definitions in study panels.
- Add heated cavity flow, adaptive time steps, prestressed vibration and buckling, and guided apertures on named solid footprints.
- Optimize thermal and elastic compliance at fixed fill and check port adjoints on two meshes. Add six example models.

- Select up to six full-face guided ports in Studio. Inspect power by aperture and the complex scattering matrix.
- Model tetrahedral incompressible flow, transient eddy viscosity, finite-strain solids and frictionless contact with a rigid plane. These features require the matching OptiFEM development engine.
- Add five editable examples, three parameter studies and a searchable card or list gallery with favorites.

- Hide the maximum marker by default on 3D temperature surfaces. Enable **Domain maximum** to show it in the editor or a study.
- Choose geometry, mesh or a solved field per study panel. Replay saved samples from browser storage, compare fields on a fixed scale and export images or playback recordings.

## [0.34.0] - 2026-12-28

- Solve AC Joule heating in steady 3D models and combine thermal expansion with face pressure. Sweep frequency or pressure and inspect active power, reactive power and clamp reaction.
- Add a theory guide covering the Maxwell waveguide formulation and simplify documentation navigation.

## [0.33.0] - 2026-12-28

- Start with six guided examples or draw a first region or solid directly in a blank project.
- Group desktop navigation by task, preview material properties in search results, track the mesh budget and filter solved fields by name or unit.

- Design steady or transient scalar systems with field connections, material overrides and exchange boundaries in both editors.
- Add WALE for 3D channel startup and wall heat transfer in developed turbulent channels.
- Model latent heat and conductivity relaxation in 3D transient heat and Joule studies. Add five editable examples and new study parameters.

- Refine opposing STEP surfaces by clearance and apply constrained mesh quality passes. Save both settings with the STEP study.

- Explore up to three linked measurements, select intervals and export figures and data. Adjust dashboard panel sizes and link 3D cameras.
- Inspect weighted field percentiles and threshold coverage in 2D and 3D Results.
- Run fixed Studio designs from Python with per-sample checkpoints. Import numeric results, export CSV and NumPy tables, and read fields as arrays or VTK XML.

## [0.32.0] - 2026-12-28

- Group editor and study controls in collapsible sections. Inspect the selected run’s inputs in Results and vary parameters in Studies.
- Require OptiFEM 0.36 for the new solver and material design tools.
- Share model snapshots, reusable studies and replayable results across editor, worker and batch execution.
- Add a two-level Schwarz option for 3D steady transport and regulated heater feedback for material design.

- Reopen STEP studies across machines when CAD measurements differ by rounding. Reject ambiguous solid assignments.

- Compare fitted and analytic volumes for isolated spherical material layers in the Mesh inspector.

- Keep 3D contacts tied to the original solid across remeshing and warn when another solid reuses its name. Inspect fitted triangle counts from Mesh.
- Show the mean and lower percentiles of element quality in both editors.

## [0.31.0] - 2026-12-27

- Open Study Designer in a new tab from either editor. Open the dashboard in the same tab, start a run in place and use the Runs panel to revisit results.
- Open gallery studies and imported files directly in the workspace. Add optional linked sample tables to dashboards.

- Share editor hover help, solver status, console, queue and diagnostics in the study designer and workspace.
- Edit a study while its independent snapshots run in the background. Preview sampling and cost, inspect checkpoints and compare results.
- Keep numeric grid labels on one line on narrow screens.

- Arrange model views, fields, charts and data together in the Study Designer. Save a 2 × 2 grid or choose one of four other layouts. All panels follow the selected sample.
- Move the shortcuts for field sweeps and design comparisons to the bottom of Parameters and identify the destination editor.

- Add nine editable studies, including a two-mode adjoint splitter, an adaptive cavity sweep and a Bayesian bias search.
- Support custom values, linked parameters, multidimensional grids, Latin hypercube and Sobol sampling, and bounded sequential optimization.
- Queue runs in the current tab, checkpoint readings in browser storage, restore interrupted runs and compare fields on identical meshes.
- Add measurement formulas, verification limits, per-sample mesh checks, configurable plots and report exports.

## [0.30.0] - 2026-12-27

- Keep editor navigation labels visible. Use Solver for one model and Studies for sweeps and optimization, with a labeled return to the originating editor.

- Filter studies by method, preview exact sample inputs, resume interrupted runs and compare monitored values against a reference. Sorting samples preserves the original CSV order.

- Keep nearly constant study readings in proportion, distinguish close axis labels and offer a plot of changes from the first sample.

- Fold each parameter's settings independently while keeping its slider and live model preview visible. Choose **Solve one sample** to check measurements before running the full study.

- Inspect geometry, meshes and fields in the study workspace, save the camera and field settings, and step through computed samples without clearing the series.

- Add thirteen editable gallery studies with 17 to 49 samples each, including Bragg reflection, cylinder flow, electro-optic bias and laser heating. Expand the model or results in place and press Escape to restore the combined view. Share the editor logo, navigation layout and run controls across study workspaces.

- Create reusable studies from 2D and 3D models. Inspect the model at each sample, compare measurements and save studies in projects, the local gallery or portable .ofstudy files.

- Open built-in and saved studies in the same full-page editor. The specialized demo gallery and guided lessons remain available in the isolated browser test build.

- Add a planar Workbench for coupling, expression measurements, constrained parameter searches and port optimization over a drawn layer. Save the settings and chosen design with the project.
- Check transmission on a refined mesh with the optimized permittivity held fixed. Report target error and mesh change separately.

## [0.29.0] - 2026-12-26

- Add five engineering workflows with verification targets, pinned comparisons, router checkpoints and HTML, CSV, Python and JSON exports. Studio now requires OptiFEM 0.35.
- Update branding and canvas tools in both Studio editors.
- Check tracked optical modes and scattering observables against a user-selected target. Add global mesh checks for transient 3D heat and custom equations.
- Compare initial and optimized splitter powers and audit directional gradients.
- Add material allocation with a fixed budget, filtered design region, bias scenarios and mesh history for heat, conduction, duct flow and elasticity. These studies require an engine with `material_response`.
- Import CSV observations, fit a material coefficient and offset, inspect held-out residuals and reopen saved inverse study inputs.
- Link the dedicated validation checklist and performance tables from the README.

## [0.28.0] - 2026-12-26

- Organize 97 examples as editable YAML models with local thumbnails and a validated catalog compiler. Add three guided investigations.
- Require OptiFEM 0.34 and use its optical tracker for sweeps and mesh refinement. Report measured overlap only after a comparison.
- Show changes in modal indices and polarization splitting over the last two refinements.

## [0.27.0] - 2026-12-26

- Require the 0.33 engine series. Remove older engine branches.
- **Breaking change** — Studio reads and writes only `ofem/2` archives. Keep the originating Studio version to open older files.
- Preserve unreadable drawing collections and verify cancellation and worker recycling.
- Add synchronized cross-sections, camera paths and editable figure legends.
- Share TEM solver selection and convergence diagnostics with the engine.

## [0.26.0] - 2026-12-26

- Keep camera controls in a fixed position across tabs, including surface, phase and particle views.
- Use OptiFEM 0.32 for fitted inclusions and reuse compatible sections when sweeping cylindrical meshes.

- Float 2D and 3D inspectors over the canvas. Remember their position, width and visibility while keeping the camera stable.
- Access mesh presets and local refinement on the canvas. Open Mesh settings for advanced controls and quality checks.

## [0.25.0] - 2026-12-26

- Simplify Study in 2D and 3D with contextual solve modes, solver settings and resource estimates where available.
- Move mesh convergence to Mesh, solution checks and parameter sliders to Results, saved 3D configurations to Runs and the app builder to Publish.
- Use OptiFEM 0.31 for automatic planar mesh repair and protected end planes in compatible 3D scalar studies. Reject local triangle refinement that worsens minimum quality or increases the poor element count.

## [0.24.0] - 2026-12-26

- Edit material properties directly in 2D and 3D, identify shared materials and convert dispersive data to constants. Move the optional design sensitivity check below geometry controls.
- Add contact studies, guided port analysis, research examples and benchmark links.
- Inspect complex electric and magnetic components, phase playback, polarization and power flow in Results. Export the selected field at cell centers.
- Plan 2D optical meshes using available memory, mode count and field order. Adjust the RAM share and inspect estimates under Mesh.
- Edit the six independent crystal permittivity components directly in Materials.

## [0.23.0] - 2026-12-26

- Edit constrained profiles, revolutions and edge treatments and compose scientific figures.
- Build and package simulation apps, compare inputs and resume batch jobs.
- Add nonlinear equation sources, detector signals and two-way suspension experiments.

## [0.22.2] - 2026-12-26

- Separate planar and volume workspace panels and share solve, cancellation and probe controls.
- Use common client and server budgets and separate the solver and mesh refinement stages.
- Add independent browser scenarios and benchmark comparisons for warm solve times and memory.
- Support OptiFEM 0.28 alongside 0.27 and bundle Scientific-Studio 0.3.

## [0.22.1] - 2026-12-25

- Keep slider tracks steady as level, section, time and CAD parameter readings change width.
- Update isosurface volume statistics with the rendered surface to keep dragging responsive.

## [0.22.0] - 2026-12-25

- Highlight low-quality triangles and tetrahedra, refine selected areas and compare minimum quality before and after each pass.
- Preview geometry changes with coarse solves and inspect coupling paths, hotspots, wake frequencies and wavelength sweeps.
- Keep a comparison baseline only when you choose Keep as reference. Move point placement and field extrema to Probes.
- Group viewport exports in one menu and document the verification scope of each workflow.

## [0.21.0] - 2026-12-25

- Explore the cylinder wake with animated vorticity, particle paths and synchronized playback in comparison views.
- Highlight snap points and edges while drawing polygons and simplify project navigation.
- Keep hover help available during solver failures. Open Diagnostics to inspect wake limits and jump to the relevant setting.
- Require OptiFEM 0.27 for the wake solver and structured diagnostics.

## [0.20.0] - 2026-12-25

- Add guided mode studies, memory-aware solver selection and stable workspace navigation.

## [0.19.0] - 2026-12-25

- Recheck saved mesh and time evidence, suggest tighter accuracy targets and align trajectory readings with field samples.

## [0.18.0] - 2026-12-25

- Add searchable workspace actions, direct dimension edits, material previews, narrow gap suggestions and a convergence drawer.

- Extend 2D adaptive meshing to optical modes, channels, transient heat and custom equations with editable change targets and separate time checks.

- Minimize the 2D and 3D model panels with the same edge control and keep the measurement and activity drawers independent.

- Add a featured engineering gallery, synchronized wake playback, scientific figure export, oblique volume cuts and automatic solution checks.

## [0.17.0] - 2026-12-25

- Substep particle tracking independently of playback. Add a straight turbulent channel example with wall shear, pressure and eddy viscosity.

- Raise scalar mesh densities with memory-aware preview limits, add adaptive planar solves and interpolate gallery fields within material boundaries.

- Add a 3D sheath focusing experiment with playback, crossing exports and rate search. Solve editable channels with finite depth, drag and diffusion.

- Add 2D fluid flow, six channel studies, particle playback and trajectory CSV export with a matching OptiFEM engine.

- Add two-parameter objective maps, session edit history, adaptive scattering order, particle forces and optical mesh motion with a matching engine.

- Add sampled optimization, scattering convergence checks, flow textures, cap selection after edits, Mueller spectra and reproducible notebook exports.
- Add mirrored copies, profile edge editing, accuracy presets, verification exports, imported heating, nested isosurfaces and a ring-assisted interferometer study.

- Add a temperature-dependent ring filter with through and drop spectra, CSV export and Maxwell port diagnostics.

## [0.16.2] - 2026-12-24

- Inspect and export complex port responses in the laboratory. With the updated engine, explore coherent conversion, heater feedback, chip cooling and splitter tolerances.

## [0.16.1] - 2026-12-24

- Fix the assembly guide heading and wait for compatible OptiFEM wheels before testing and building documentation.

## [0.16.0] - 2026-12-24

- Use pinned Scientific-Renderer and Scientific-Studio sources. Separate result snapshots, far-field plots, phase playback and panel resizing from the workspace.

- Add target and tolerance optimization, dimensioned extrusion sketches, assembly inspection, model history and STEP export.

- Explore periodic photonic bands, inspect probe spectra and field distributions, and run larger iterative TEM guides.

## [0.15.0] - 2026-12-24

- Add twelve 3D examples with geometry and field previews. Find the woodpile, slab, channel, vacancy and mirror cavity under Photonic crystals.

- Give planar and volume projects distinct colors and illustrations, and move project actions above the full-width example gallery.

- Explore eight digital laboratory studies in Device experiments with live controls, field probes and JSON export.

- Add Adaptive to steady 3D mesh presets, improve cylinder and thin cap sizing and show relative assembly work and memory estimates.
- Add a deformation view, charge drift, phase playback for scattering and surface integrals between three probes.
- Record labeled 1080p transient plots and include time or displacement scale in figure exports.

## [0.14.0] - 2026-12-24

- Render whole-body boundary conditions directly on CAD solids to keep curved electrodes smooth and selectable.
- Add a heated microring experiment with a thermal mesh section, cold and heated transmission spectra, gap optimization and JSON export when the engine supports Microring.

## [0.13.0] - 2026-12-24

- Choose one-way optical heating, index feedback or expansion feedback in free-space scattering. Add three solved gallery studies with field and mesh figures.
- Add automatic feature sizing, wall layers and peak-temperature adjoint weighting for scalar volume workflows.
- Extend CPU and thermal expansion budgets with matrix-free solves and reuse linear electrical fields across voltage changes.

## [0.12.0] - 2026-12-24

- Support local tetrahedron refinement, replay and coarsening in scalar volume studies.
- Add thermal expansion, constrained design searches and profile editing.
- Run saved projects in batch mode and export richer engineering reports.

## [0.11.0] - 2026-12-24

- Add guided experiments with reference plots to all eight flagship models.
- Reuse solver workers and compatible heat systems, resume independent sweeps and update compatible field buffers in place. Add larger steady iterative meshes with RAM estimates.

- Refine multiple regions using normal flux jumps, inspect the indicator in Results and retry smaller mesh changes near resource limits.
- Add a 3D clipping box, signed slice flux, run metric differences and higher resolution PNG figures.

## [0.10.0] - 2026-12-24

- Feature eight engineering studies with computed thumbnails, paired mesh figures and numerical references in Checks. Add a photonic crystal cavity, gold nanorod dimer, transient microheater and four-core chip.

- Assign sourced material data from a shared offline catalog in Materials. Inspect dispersion, filter by study and keep custom definitions in the library.

- Solve 3D time-dependent heat and Joule studies with temperature-dependent thermal conductivity and electrothermal feedback.
- Play and record temperature histories, export probe traces and measure the volume above a fixed isosurface threshold.
- Track optical modes by field overlap during section sweeps and withhold dispersion for ambiguous branches.

## [0.9.1] - 2026-12-24

- Choose from four illustrated mesh resolutions in 2D and 3D, with a Custom indicator for manual spacing.

## [0.9.0] - 2026-12-24

- Extract the Three.js camera, GPU layers and viewport into a standalone renderer. Add direct typed-array support for indexed surfaces and line segments.

## [0.8.0] - 2026-12-24

- Fit curved sections and improve tetrahedral quality on locally sized steady models with OptiFEM 0.17.
- Link domain dimensions and centers, preserve expressions during extrusion and sweep independent parameters.

- Monitor mesh sensitivity, refine selected regions and inspect electrical balance checks.
- Publish verification history, printable reports, LaTeX summaries and VTK datasets.
- Import flat GDSII and DXF profiles, optical CSV data and per-material feedback coefficients.
- Compare constrained designs, sample tolerances and estimate modal dispersion. Cache volume surface connectivity.

## [0.7.0] - 2026-12-24

- Show the original shapes in Geometry and keep Boolean solids intact during selection and editing. Grid and label overlays are optional.
- Select individual parts in the mesh or the local refinement list. Edit all three axis intervals directly.
- Inspect fields with a shared interactive colorbar, live readings, linked profiles and a collapsible measurement drawer.
- Compare aligned runs with Swipe, trace animated 2D streamlines and label 3D slice contours.
- Report weighted means, electrostatic energy, resistance and temperature rise where the model supports them.

## [0.6.0] - 2026-12-23

- Toggle heat flux and electric field arrows without redrawing the full 2D mesh.
- Browse the example gallery across the full width of the window.

- Explore six new solved examples covering thermal transients, fringing fields, tracer transport, optical confinement, Joule heating and cavity resonance.

- Keep editing during a single solve. Review the completed snapshot in Runs and resume the last edited 3D draft after closing the tab.
- Enter arithmetic with compatible units and bind dimensions directly to named parameters. Show geometry tools for the current selection.
- Reuse recent mesh previews and slice geometry, try smaller global refinement steps within budget and flag energy balance issues in Checks.

- Edit dimensions in the viewport, snap to nearby solids, measure geometry and create rectangular or circular arrays.
- Assign supported boundary conditions with a right-click in Physics. Drag probes and profiles and integrate rectangular slice regions.
- Inspect exploded, transparent and clipped geometry, export on white and search 3D commands.

- Share one Three.js canvas across the 3D workspace and keep the camera steady while changing slices and field thresholds.
- Extract isosurfaces from tetrahedra and render volumes with GPU ray marching.
- Draw guided field maps and profiles with Canvas and SVG. The guided endpoint now returns numerical samples and curves. Older guided archives with embedded chart definitions require a new solve from their inputs.

- Inspect linked 3D sections, rotate cuts, trace animated streamlines and play full-wave component phase.
- Adjust field contrast with histograms, draw material-aware isolines and step or loop through heat histories.
- Export paired views, transparent figures and printable results.

## [0.5.0] - 2026-12-23

- Use the Tetra logo in the Studio header, browser tab, README and documentation.
- Match Studio accents to the active physics in light and dark themes. Material colors and result palettes retain their original meaning.
- Align the 2D and 3D project bars. Keep the project name and Solve visible on small screens and use the OptiFEM logo to return home.
- Keep status, node and element counts, help and model type in consistent positions across all six tabs in both workspaces.
- Simplify the 3D Mesh toolbar to Elements, Quality and Cell size. The quality summary still counts poor tetrahedra.
- Show Move handles when selecting a solid. Use Command or Ctrl to resize. Select Place probe before picking a point in Results.
- Scale numeric fields and material properties with SI prefixes. Enter a number in the displayed unit or type a compatible unit explicitly.
- Show units inside numeric fields and reserve space for hover and keyboard help. Explain which wave patterns contribute to reported port powers.
- Simplify the six workspace tabs, keep the 3D viewport clear of redundant toolbars and run 2D sweeps from the main solve button.
- Show a single material summary for empty domains and keep the selected region visible without repeating its name in the inspector.
- Refine a selected region, resize solids from their faces and sketch rectangular pads. Probe extremes, compare 2D fields, inspect probe histories and export playback.
- Run time-dependent 2D heat studies with the transient OptiFEM engine. Play the Heat pulses example, inspect temperature and heat flux at each step, and save the time history with the project.

## [0.4.0] - 2026-12-23

- Solve a self-heating microbridge, twin bead capacitor and insulated microheater with computed previews and illustrated walkthroughs.
- Inspect equations, set values beside boundary surfaces and select electrothermal feedback directly. Keep named solid surfaces and cylinder caps across remeshing.
- Explore the redesigned geometry, materials, mesh and results panels. Keep the last working mesh when refinement exceeds the budget.
- Build the generated README, Sphinx guide, browser screenshots and Conda package from the repository.

## [0.3.0] - 2026-12-22

- Require OptiFEM 0.15.x for coupled DC heating, temperature-dependent resistivity and cell-resolved optical heating.
- Explore ten reduced device experiments, a 3D photothermal study and a bent fiber with absorbing boundaries.
- Compare two-parameter design grids and refine meshes using an observable and a tolerance.
- Drag dimensions, retain named box contacts through remeshing and inspect field arrows, residuals and heat balance.
- Export paired mesh and field figures and animated SVG phasors.

## [0.2.0] - 2026-12-22

**Breaking change** — Studio 0.2.0 requires OptiFEM 0.14.x and opens only compressed `.ofem` projects. Keep Studio 0.1.0 available if you need to open older JSON projects.

- Browse 50 searchable 2D and 3D examples, inspect their meshes and try guided experiments.
- Explore tracer drift, coupled diffusion, a dielectric bowtie, a Bragg reflector and thermal vias.

- Save models and solved datasets together in a single project archive.
- Add a shared model tree, coupled scalar equations, preflight checks, derived fields and study playback.
- Link 3D comparison cameras, support oblique sections and export figures, data, reports and Python scripts.
- Offer flexible GMRES for Maxwell studies. Move SciPy to the independent reference tests.

## [0.1.0] - 2026-12-22

- Handle saved projects and Python exports in Studio with the standalone OptiFEM solver.
- Select CPU, Metal or CUDA for supported 3D studies with OptiFEM 0.13.

- Extract the browser workspace and local server from OptiFEM v0.12.0.
- Add an independent launcher, application wheel and end-to-end checks.

[Unreleased]: https://github.com/MartinPdeS/OptiFEM-Studio/compare/v0.51.0...HEAD
[0.51.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.51.0
[0.50.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.50.0
[0.49.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.49.1
[0.49.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.49.0
[0.48.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.48.1
[0.48.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.48.0
[0.47.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.47.0
[0.46.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.46.0
[0.45.3]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.45.3
[0.45.2]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.45.2
[0.45.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.45.1
[0.45.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.45.0
[0.44.2]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.44.2
[0.44.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.44.1
[0.44.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.44.0
[0.43.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.43.0
[0.42.2]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.42.2
[0.42.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.42.1
[0.42.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.42.0
[0.41.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.41.0
[0.40.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.40.0
[0.39.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.39.0
[0.38.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.38.0
[0.37.3]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.37.3
[0.37.2]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.37.2
[0.37.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.37.1
[0.37.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.37.0
[0.36.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.36.0
[0.35.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.35.1
[0.35.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.35.0
[0.34.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.34.0
[0.33.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.33.0
[0.32.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.32.0
[0.31.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.31.0
[0.30.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.30.0
[0.29.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.29.0
[0.28.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.28.0
[0.27.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.27.0
[0.26.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.26.0
[0.25.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.25.0
[0.24.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.24.0
[0.23.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.23.0
[0.22.2]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.22.2
[0.22.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.22.1
[0.22.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.22.0
[0.21.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.21.0
[0.20.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.20.0
[0.19.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.19.0
[0.18.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.18.0
[0.17.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.17.0
[0.16.2]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.16.2
[0.16.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.16.1
[0.16.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.16.0
[0.15.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.15.0
[0.14.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.14.0
[0.13.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.13.0
[0.12.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.12.0
[0.11.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.11.0
[0.10.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.10.0
[0.9.1]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.9.1
[0.9.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.9.0
[0.8.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.8.0
[0.7.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.7.0
[0.6.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.6.0
[0.5.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.5.0
[0.4.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.4.0
[0.3.0]: https://github.com/MartinPdeS/OptiFEM-Studio/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/MartinPdeS/OptiFEM-Studio/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/MartinPdeS/OptiFEM-Studio/releases/tag/v0.1.0
