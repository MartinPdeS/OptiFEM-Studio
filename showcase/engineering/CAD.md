# Engineering CAD

Open Studio with `?gallery=cad` and select Geometry, Mesh or Solution. Each example includes five fitted tetrahedral meshes. The gallery starts with the geometry. Select a model and press Solve to compute its fields.

These designs are simplified engineering demonstrations. Dimensions in the source files are in millimetres. Studio uses micrometres in the editor and metres in the solver. The fitted mesh is centred on its bounding box. Keep the original frame when rebuilding the physical patches.

| Source | Study | Boundary assumptions |
| --- | --- | --- |
| voicecoil.step | Electromagnetic loudspeaker | Clamped cone rim and sinusoidal force at the coil seat |
| fluxgear.step | Coaxial magnetic gear | Output rotor fixed at the bore in its rotating frame, magnetic torque at the rim |
| recuperator.step | Regenerative brake dynamometer | Hub drive and electromagnetic braking torque on the outer track |
| chargepad.step | Wireless charging coupler | Clamped receiver plate and mean axial force under the coil |
| tunedtower.step | Taipei-inspired tuned mass tower | Fixed foundation in relative coordinates, harmonic base acceleration and a roof absorber |
| facemirror.step | Adaptive telescope mirror | Clamped perimeter and a central piezo stack acting on the pocketed plate |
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

Loads, material values and the degree of geometric simplification are illustrative. Prescribed thermal sources and mechanical loads replace detailed fluid, rotational and electromagnetic calculations. The colored part is the solved solid. Fixtures, magnets and windings provide visual context. The tower and cone show harmonic motion. Gear and brake playback integrates shaft torque while the elastic fields show equilibrium. The reference metrics check numerical reproducibility and have no experimental calibration.

## Rebuilding the geometry

Run `python tools/assembly_cad.py` to regenerate the first six original designs, their STEP solids, medium surfaces and fitted meshes. Gmsh meshes the first three levels independently. The final two levels refine the fine mesh with inherited boundary patches. Each STEP contains the load-bearing solid. Studio draws the surrounding hardware separately.

From a Studio checkout with OptiFEM, Gmsh 4.15, NumPy, SciPy and PyVista, run these commands for a single design. The second command writes the packaged mesh and surface assets.

```sh
python tools/engineering_cad.py --cad showcase/engineering blisk
python tools/mesh_engineering.py blisk
```

Omit the key to rebuild the family. The gyroid uses an implicit surface, stored as a triangulated STL. Geometry generation removes isolated slivers from the volume mesh. Curved surfaces are faceted once, then refined conformingly with inherited load patches. Refinement studies therefore measure sensitivity to discretization of the fixed faceted domain.

After changing geometry, compare the generated counts and dimensions in `build/<key>-mesh.json` with `frontend/src/engineeringHardware.json`, `optifem_studio/hardware.json` and the matching example definition. Recheck the loads, rerun the model and refresh its native previews.
