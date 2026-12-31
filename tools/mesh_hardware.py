"""Build the real-world engineering meshes from files listed in assets/hardware.txt.

Use an unused output directory. Requires the shared mesh toolchain plus
Manifold3D 4.0, SciPy, Pillow and Shapely. No network access is needed.
"""

import argparse
import gzip
import json
from hashlib import sha256
from pathlib import Path
import re
from zipfile import ZipFile

import gmsh
import manifold3d as m
import numpy as np
from OptiFEM import FunctionSpace
from PIL import Image
import pyvista as pv
from scipy import ndimage
from scipy.ndimage import gaussian_filter1d
from shapely import Polygon, LineString, union_all, box, affinity

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--source", type=Path, required=True)
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()
src = args.source
out = args.output
out.mkdir(parents=True, exist_ok=False)
with ZipFile(src / "webb.zip") as archive:
    (out / "webb.stl").write_bytes(
        archive.read("STScI-01G2ZGC3XJ31A395Z6WBVYKEEH.11 Primary mirror and instruments.stl")
    )
inputs = {"ada": src / "ada.stl", "webb": out / "webb.stl", "rover": src / "board.txt", "violin": src / "violin.jpg"}
hashes = {
    "ada": "181ad04fba0cbbcbe53f1e0e8c6902d934b87db0df76b9b1f72b5aef6ce3a0ec",
    "webb": "6ffdeb36483ed1a004b8417518a24c31a26d1a2295b55ccc889ae4699f481b06",
    "violin": "a5a35cfeacf66857666c585321d7a9594a0e7d7ac50e91907ca0446cbce84202",
    "rover": "f81de6c94ded588af402ff2a263ede59c969891e117e3d45e169d5e8ea2ab66b",
}
for key, file in inputs.items():
    if sha256(file.read_bytes()).hexdigest() != hashes[key]:
        raise ValueError(f"Unexpected design revision for {key}")
origins = {"ada": [32, 29, 22], "webb": [324.5, 395, 328], "violin": [171.4, 0, 2], "rover": [128.9565, -57.42, 0.0175]}


def save_mesh(name, level, points, cells):
    """Centre reference millimetres and export SI elements and a medium display skin."""
    p = (points - origins[name]) * 0.001
    space = FunctionSpace(points=p, cells=cells)
    if not np.all(space.cell_quality > 0) or not len(cells):
        raise ValueError(f"Invalid volume mesh for {name}")
    grid = [8, 10, 13][level - 1]
    np.savez_compressed(out / f"{name}-{grid}.npz", points=p, cells=cells.astype("int32"))
    if grid == 10:
        (p[space.boundary_facets] * 1e6).astype("<f4").tofile(out / f"{name}.f32")
    print(name, grid, len(cells), flush=True)


# The display geometry retains finer surface detail than the sealed solver envelopes.
gmsh.initialize()
gmsh.option.setNumber("General.Verbosity", 1)
gmsh.option.setNumber("General.NumThreads", 1)
for name in ["ada", "webb"]:
    mesh = pv.read(inputs[name])
    detailed = mesh.decimate_pro(1 - 65000 / mesh.n_cells, preserve_topology=True, splitting=False)
    vertices = ((detailed.points[detailed.regular_faces] - origins[name]) * 1000).astype("<f4")
    (out / f"{name}.f32.gz").write_bytes(gzip.compress(vertices.tobytes(), mtime=0))
    step = max(np.ptp(mesh.points, axis=0)) / (175 if name == "ada" else 145)
    ref = pv.ImageData(
        dimensions=np.ceil(np.ptp(mesh.points, axis=0) / step).astype(int) + 12,
        origin=mesh.points.min(0) - step * 6,
        spacing=(step,) * 3,
    )
    vox = mesh.voxelize_binary_mask(reference_volume=ref)
    a = vox.active_scalars.reshape(vox.dimensions, order="F")
    if name == "webb":
        # Close the thin sandwich in the direction normal to the mirror.
        # Smoothing the two skins separately loses the outer reflector panels.
        a = ndimage.binary_closing(a, structure=np.ones((1, 11, 1)))
    a = ndimage.gaussian_filter(
        ndimage.binary_closing(a, iterations=2).astype("float32"), 1.4 if name == "ada" else 1.9
    )
    ref["v"] = a.ravel(order="F")
    skin = (
        ref.contour([0.42 if name == "ada" else 0.395], method="flying_edges")
        .extract_largest()
        .extract_surface(algorithm="dataset_surface")
        .triangulate()
    )

    print(name, skin.n_open_edges, skin.n_cells, skin.volume, flush=True)

    body = m.Manifold(m.Mesh(skin.points.copy(), skin.faces.reshape(-1, 4)[:, 1:].astype("uint32")))
    for n, t in enumerate([1.2, 0.82, 0.54] if name == "ada" else [0.85, 0.5, 0.27], 1):
        a = body.simplify(t)
        v = a.to_mesh()
        s = pv.PolyData.from_regular_faces(v.vert_properties[:, :3].copy(), v.tri_verts.copy())
        print(name, n, s.n_cells, s.n_open_edges, s.volume, flush=True)
        s.save(str(out / f"{name}-{n}.stl"))
        gmsh.clear()
        gmsh.merge(str(out / f"{name}-{n}.stl"))
        geo = gmsh.model.geo
        geo.addVolume([geo.addSurfaceLoop([gmsh.model.getEntities(2)[0][1]])])
        geo.synchronize()
        gmsh.model.mesh.generate(3)
        ids, pts, _ = gmsh.model.mesh.getNodes()
        remap = np.zeros(ids.max() + 1, dtype=int)
        remap[ids] = np.arange(len(ids))
        cells = remap[gmsh.model.mesh.getElementsByType(4)[1]].reshape(-1, 4)
        nodes, idx = np.unique(cells.ravel(), return_inverse=True)
        points = pts.reshape(-1, 3)[nodes]
        save_mesh(name, n, points, idx.reshape(-1, 4))


# Digitize half-widths and mirror the traced sound hole about the longitudinal axis.
rgb = np.array(Image.open(inputs["violin"])).astype(float)
widths = []
for y in range(255, 592):
    x = np.where((rgb[y, :, 0] - rgb[y, :, 2] > 25))[0]
    widths.append((x.max() - x.min()) * 0.5)
widths = gaussian_filter1d(widths, 1.3)
outer = Polygon([(i, s * w) for s in (1, -1) for i, w in list(enumerate(widths))[::s]]).simplify(0.85)
# Sampled left aperture on The Met DP105130. Reflect across the centre line.
hole = Polygon(
    [
        (y - 255, 272 - x)
        for x, y in [
            (214, 460),
            (218, 462),
            (217, 467),
            (215, 468),
            (220, 474),
            (226, 472),
            (230, 463),
            (232, 433),
            (235, 418),
            (239, 411),
            (244, 408),
            (250, 409),
            (254, 416),
            (252, 421),
            (247, 420),
            (246, 415),
            (249, 412),
            (244, 410),
            (240, 414),
            (239, 428),
            (238, 452),
            (236, 463),
            (232, 470),
            (225, 475),
            (218, 476),
            (211, 472),
            (209, 465),
            (210, 462),
        ]
    ]
)
violin = affinity.scale(
    outer.difference(hole).difference(affinity.scale(hole, 1, -1, origin=(0, 0))),
    203 / outer.bounds[3] / 2,
    203 / outer.bounds[3] / 2,
    origin=(0, 0),
)
board = inputs["rover"].read_text()
routes = []
context = []
for row in re.findall(r"\n\t\(segment\n(.*?)\n\t\)", board, re.S):
    x, y, u, v, w, side, net = re.search(
        r'\(start (\S+) ([^)]*)\).*?\(end (\S+) ([^)]*)\).*?\(width ([^)]*)\).*?\(layer "([^"]+)"\).*?\(net "([^"]+)"',
        row,
        re.S,
    ).groups()
    if net == "+3.3V_motor" and side == "B.Cu":
        routes.append(LineString([(float(x), -float(y)), (float(u), -float(v))]).buffer(float(w) / 2, quad_segs=6))
    elif side == "B.Cu":
        part = LineString([(float(x), -float(y)), (float(u), -float(v))]).intersection(box(104, -70, 154, -45))
        if not part.is_empty:
            context.append([round((a - origins["rover"][i]) * 1000) for pt in part.coords for i, a in enumerate(pt)])
(out / "rover-routing.json").write_text(json.dumps(context) + "\n")
trace = max(union_all(routes).geoms, key=lambda r: r.area).simplify(0.009)
# Square off the two rounded ends for ideal contacts.
trace = trace.intersection(box(105.84, -70, 152.073, -48))
for name, shape, thickness, sizes in [("violin", violin, 4, [15, 10, 8.5]), ("rover", trace, 0.035, [0.25, 0.18, 0.13])]:
    print(name, shape.bounds, len(shape.interiors), flush=True)
    for n, h in enumerate(sizes, 1):
        gmsh.clear()
        geo = gmsh.model.geo
        loops = []
        for edge in [shape.exterior, *shape.interiors]:
            p = [geo.addPoint(x, y, 0, h) for x, y in list(edge.coords)[:-1]]
            loops.append(geo.addCurveLoop([geo.addLine(a, b) for a, b in zip(p, p[1:] + p[:1])]))
        surface = geo.addPlaneSurface(loops)
        geo.extrude([(2, surface)], 0, 0, thickness, [2 if name == "violin" else 1])
        geo.synchronize()
        gmsh.model.mesh.generate(3)
        ids, pts, _ = gmsh.model.mesh.getNodes()
        remap = np.zeros(ids.max() + 1, dtype=int)
        remap[ids] = np.arange(len(ids))
        cells = remap[gmsh.model.mesh.getElementsByType(4)[1]].reshape(-1, 4)
        points = pts.reshape(-1, 3)
        save_mesh(name, n, points, cells)
gmsh.finalize()
