"""Rebuild the motorcycle air meshes from the bundled OpenFOAM OBJ.

Run with an unused output directory. Developed with PyVista 0.47.0, SciPy
and Gmsh 4.15.2. The application loads the results without these tools.
The distributed source and derived data retain the OpenFOAM GPL notice.
"""

import argparse
import gzip
from pathlib import Path

import gmsh
import numpy as np
import pyvista as pv
from scipy import ndimage

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, required=True)
out = parser.parse_args().output
out.mkdir(parents=True, exist_ok=False)
source = Path(__file__).resolve().parents[1] / "optifem_studio/assets/motorBike.obj.gz"
vertices = []
faces = []
with gzip.open(source, "rt", encoding="ascii") as stream:
    for row in stream:
        if row.startswith("v "):
            vertices.append(list(map(float, row.split()[1:])))
        elif row.startswith("f "):
            faces.append(list(map(int, row.split()[1:])))
vertices = np.asarray(vertices)
triangles = np.asarray(faces) - 1

# Sample each facet on a barycentric lattice. Batch faces with similar edge
# lengths so the longest step is at most half a voxel, even on thin shells.
step = 0.012
offset = vertices.min(0) - 0.12
points = (vertices - offset) / step
a, b, c = points[triangles].transpose(1, 0, 2)
longest = np.maximum.reduce([np.linalg.norm(x - y, axis=1) for x, y in [(a, b), (b, c), (a, c)]])
solid = np.zeros(np.ceil(points.max(0) + 10).astype(int), bool)
for power in range(int(np.ceil(np.log2(2 * longest.max()))) + 1):
    divisions = 2**power
    selected = np.flatnonzero((longest * 2 <= divisions) & (longest * 2 > (divisions // 2)))
    if not len(selected):
        continue
    i, j = np.triu_indices(divisions + 1)
    u = (i / divisions)[:, None]
    w = ((divisions - j) / divisions)[:, None]
    for k in np.array_split(selected, len(selected) * len(u) // 1_000_000 + 1):
        xyz = a[k, None, :] * (1 - u - w) + b[k, None, :] * u + c[k, None, :] * w
        solid[tuple(np.rint(xyz.reshape(-1, 3)).astype(int).T)] = True

# Seal gaps between components and exclude trapped air. All surface
# resolutions start from this same field, with lengths in reference metres.
volume = ndimage.binary_closing(solid, iterations=5, structure=np.ones((3, 3, 3)))
labels, _ = ndimage.label(ndimage.binary_fill_holes(volume))
volume = labels == np.bincount(labels.ravel())[1:].argmax() + 1
if not volume[solid].all():
    raise ValueError("The sealed envelope lost a disconnected component.")
image = pv.ImageData(dimensions=volume.shape, spacing=(step,) * 3, origin=offset)
image["body"] = ndimage.gaussian_filter(volume.astype(float), 1.6).ravel(order="F")
surface = image.contour([0.48]).extract_largest().extract_surface(algorithm="dataset_surface").triangulate().clean()
gmsh.initialize()
gmsh.option.setNumber("General.NumThreads", 1)
gmsh.option.setNumber("General.Verbosity", 2)
for count, spacing in [(1200, 0.34), (2400, 0.25), (4400, 0.19), (6600, 0.175), (9200, 0.155)]:
    skin = (
        surface.decimate(1 - count / surface.n_cells, volume_preservation=True)
        .clean()
        .smooth(n_iter=12, relaxation_factor=0.08)
    )
    if skin.n_open_edges or skin.n_cells != count:
        raise ValueError("The simplified body must have a closed surface.")
    skin.save(out / f"skin{count}.stl")
    # Use the discrete STL as the inner boundary of the air volume.
    gmsh.clear()
    gmsh.merge(str(out / f"skin{count}.stl"))
    geo = gmsh.model.geo
    surf = gmsh.model.getEntities(2)[0][1]
    inner = geo.addSurfaceLoop([surf])
    xyz = np.array([[x, y, z] for z in [-0.12, 1.88] for y in [-1, 1] for x in [-1.5, 3.5]])
    p = [geo.addPoint(*pt, spacing) for pt in xyz]
    edges = {}
    sides = []
    for face in [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [1, 3, 7, 5], [2, 6, 7, 3], [0, 4, 6, 2]]:
        lines = []
        for a, b in zip(face, face[1:] + face[:1]):
            if (a, b) not in edges:
                edges[a, b] = geo.addLine(p[a], p[b])
                edges[b, a] = -edges[a, b]
            lines.append(edges[a, b])
        sides.append(geo.addPlaneSurface([geo.addCurveLoop(lines)]))
    geo.addVolume([geo.addSurfaceLoop(sides), inner])
    geo.synchronize()
    gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)
    gmsh.option.setNumber("Mesh.MeshSizeMax", spacing)
    gmsh.model.mesh.generate(3)
    ids, pts, _ = gmsh.model.mesh.getNodes()
    remap = np.zeros(ids.max() + 1, dtype=int)
    remap[ids] = np.arange(len(ids))
    cells = remap[gmsh.model.mesh.getElementsByType(4)[1]].reshape(-1, 4)
    nodes, idx = np.unique(cells.ravel(), return_inverse=True)
    points = pts.reshape(-1, 3)[nodes] - [1, 0, 0.88]
    cells = idx.reshape(-1, 4)
    print(count, len(points), len(cells), flush=True)
    np.savez_compressed(out / f"motorBike-{count}.npz", points=points, cells=cells.astype("int32"))
gmsh.finalize()
