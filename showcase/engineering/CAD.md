# Engineering CAD

Open Studio with `?gallery=cad` and select Geometry, Mesh or Solution. Each example includes five fitted tetrahedral meshes. The gallery starts with the geometry. Select a model and press Solve to compute its fields.

These designs are simplified engineering demonstrations. Dimensions in the source files are in millimetres. Studio uses micrometres in the editor and metres in the solver. The fitted mesh is centred on its bounding box. Keep the original frame when rebuilding the physical patches.

| Source | Study | Boundary assumptions |
| --- | --- | --- |
| reflector.step | Parabolic reflector and feed | Fixed flange and axial traction on the dish |
| ventrotor.step | Ventilated racing brake rotor | Heated friction tracks and cooled mounting face |
| c3x.step | C3X cooled turbine vane | NASA profile, idealized heating and ten isothermal passages |
| waterblock.step | GPU copper water block | Heated footprint and fixed coolant wall temperature |
| birdsx.step | BIRDS-X CubeSat frame | Bonded rails, lower restraints and upper bulkhead load |
| ignition.step | Spark plug electrodes | Dielectric air between a biased pin and a grounded strap |
| regen.step | Regeneratively cooled rocket nozzle | Internal heating near the throat, 24 isothermal passages |
| fanjet.step | Cutaway turbofan engine | Three compressor rows, combustor liner, two turbine rows with 28 coolant passages, cooled and fixed shaft bore |
| vblock.step | Formula V6 engine block | Heated cylinder banks and cooled mounting flange |
| lattice.stl | Gyroid heat exchanger core | Conduction in the periodic wall between heated and cooled ends |
| blisk.step | Swept turbine blisk | Axial tip traction and fixed bore on a stationary disk |
| hbm.step | AI accelerator with stacked HBM | Die power density, four material groups, cooled underside |
| manipulator.step | Industrial robot under payload | Loaded fingers, locked joints and fixed base |
| runner.step | Francis turbine runner | Prescribed axial loading of vane midspans with a fixed bore |
| feedhorn.step | Corrugated feed horn thermal drift | Uniform heating and a restrained, cooled flange |
| divertor.step | Tokamak divertor cassette | Homogeneous cassette with heated caps and three cooled bores |

The [geometry notes](../../tools/cad/README.md) identify the NASA profile and BIRDS-X assembly. The [BIRDS-X MIT notice](BIRDS-X-LICENSE.txt) accompanies the adapted frame.

Loads, material values and the degree of geometric simplification are illustrative. Prescribed thermal sources and mechanical loads replace detailed fluid, rotational and electromagnetic calculations. The structural animations show magnified static displacement. The reference metrics check numerical reproducibility and have no experimental calibration.

## Rebuilding the geometry

From a Studio checkout with OptiFEM, Gmsh 4.15, NumPy, SciPy and PyVista, run these commands for a single design. The second command writes the packaged mesh and surface assets.

```sh
python tools/engineering_cad.py --cad showcase/engineering blisk
python tools/mesh_engineering.py blisk
```

Omit the key to rebuild the family. The gyroid uses an implicit surface, stored as a triangulated STL. Geometry generation removes isolated slivers from the volume mesh. Curved surfaces are faceted once, then refined conformingly with inherited load patches. Refinement studies therefore measure sensitivity to discretization of the fixed faceted domain.

After changing geometry, compare the generated counts and dimensions in `build/<key>-mesh.json` with `frontend/src/engineeringHardware.json`, `optifem_studio/hardware.json` and the matching example definition. Recheck the loads, rerun the model and refresh its native previews.
