# Engineering gallery CAD

Run the following commands from the Studio checkout with Gmsh 4.15, NumPy,
SciPy and OptiFEM available in the shared environment.

```sh
PYTHON="$HOME/Desktop/GitRepositories/git-repo_venv/bin/python"
"$PYTHON" tools/engineering_cad.py reflector ventrotor c3x waterblock birdsx ignition --cad build/gallery-cad
"$PYTHON" tools/mesh_engineering.py reflector ventrotor c3x waterblock birdsx ignition
```

All CAD lengths are in millimetres. Check the generated sizes, face names,
cell counts and surface layers in build/*-mesh.json before updating
optifem_studio/hardware.json and frontend/src/engineeringHardware.json.
The gallery values are numerical baselines for the packaged meshes.

## Sources

The BIRDS-X frame uses the four rails and three frames from
[Assembly dragonfly step.zip](https://github.com/BIRDSOpenSource/BIRDSX-CAD).
The original STEP SHA-256 is
`9e03b73b3b7e241db6de9295c5a3027f57217c5692823c7e7615f0b295e46176`.
The reduced STEP retains the structure placements. The generator expands
rail cross sections by 1.5% about their individual centres for bonding,
then fuses the assembly. It omits fasteners, payloads and circuit boards.
See optifem_studio/assets/BIRDS-X-LICENSE.txt for the MIT notice.

The C3X profile uses 78 stations from Table II of
[NASA CR-174827, page 12](https://ntrs.nasa.gov/citations/19860012075).
The station file uses the original centimetres. The circular channels in
passages.csv are an idealized layout. A heated outer layer and fixed
passage temperatures simplify the heat transfer problem. These assumptions
do not reproduce the experimental gas flow or film cooling.

## Original parametric designs

- reflector.step models axial loading of a 600 mm dish with a 240 mm focal
  length, feed support and rear flange. It has no electromagnetic excitation.
- ventrotor.step contains two friction rings, 32 inclined vanes, an offset
  bell and five bolt holes. The mounting face is the heat sink.
- waterblock.step contains the copper volume with an open, finned cavity
  and two ports. A volumetric source under the fins represents the GPU.
  Wetted surfaces have prescribed temperature. Fluid flow is omitted.
- ignition.step represents the air around two electrodes. The electrode
  surfaces bound the air volume. The outer wall is insulating. The potential
  solution assumes a linear dielectric and excludes plasma formation.
