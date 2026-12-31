"""Rebuild the thermal hardware surfaces and fitted meshes. See assets/hardware.txt for inputs."""

import argparse
import gzip
from hashlib import sha256
from pathlib import Path

import gmsh
import numpy as np
from OptiFEM import FunctionSpace

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--source", type=Path, required=True)
parser.add_argument("--output", type=Path, required=True)
args = parser.parse_args()
out = args.output
out.mkdir(parents=True, exist_ok=True)
files = {
    "heatsink-4rdimm-8mmc2c.step": "d5f705e2756cf820776a62d1f73805559b27e81219899bd8516cf47af362e637",
    "ramblock-body.step": "0ed2f783146faecf31b7529bfcc94630009af378c8d5113fb733ce32e040e4b5",
    "ramblock-lid.step": "b2b9d56298de91c1f661c569875ae46b27638295a0c2dbc3cbd255cce2c09186",
    "w7x.step": "384d025207b7d6ccc00bef364611526ef0c3093b091f6f4005fb8586ae4f34e3",
}
for filename, checksum in files.items():
    if sha256((args.source / filename).read_bytes()).hexdigest() != checksum:
        raise ValueError(f"Unexpected revision of {filename}")

gmsh.initialize()
gmsh.option.setNumber("General.NumThreads", 1)
gmsh.option.setNumber("General.Verbosity", 1)
gmsh.option.setNumber("Mesh.MinCircleNodes", 24)
gmsh.option.setNumber("Mesh.MeshSizeMax", 4)
model = gmsh.model


def triangles():
    """Tessellate the current CAD reference in millimetres."""
    model.occ.synchronize()
    model.mesh.generate(2)
    ids, points, _ = model.mesh.getNodes()
    lookup = np.empty(int(ids.max()) + 1, dtype=int)
    lookup[ids] = np.arange(len(ids))
    faces = model.mesh.getElementsByType(2)[1].reshape(-1, 3)
    return points.reshape(-1, 3)[lookup[faces]]


def surface(tag, nu, nv):
    """Sample a STEP face in its own parameter bounds, including the periodic seam."""
    low, high = model.getParametrizationBounds(2, tag)
    uv = np.meshgrid(*[np.linspace(a, b, n + 1) for a, b, n in zip(low, high, (nu, nv), strict=True)], indexing="ij")
    return model.getValue(2, tag, np.stack(uv, axis=-1).ravel()).reshape(nu + 1, nv + 1, 3)


def skin(samples):
    return np.stack([samples[:-1, :-1], samples[1:, :-1], samples[1:, 1:], samples[:-1, 1:]], axis=-2)[
        ..., [0, 1, 2, 0, 2, 3], :
    ].reshape(-1, 3, 3)


def reference(key, groups):
    sizes = [len(g) for g in groups]
    raw = (np.concatenate(groups) * 1000).astype("<f4").tobytes()
    (out / f"{key}.f32.gz").write_bytes(gzip.compress(raw, mtime=0))
    print(key, "triangles per material", sizes, flush=True)


def save(key, level, points, bricks, hot, cold, regions):
    # Compatible six-tet split on the common body diagonal, including periodic joins.
    pattern = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]]
    idx, cells = np.unique(bricks[:, pattern].ravel(), return_inverse=True)
    cells = cells.reshape(-1, 4).astype(np.int32)
    xyz = points[idx] * 0.001
    determinants = np.linalg.det(xyz[cells[:, 1:]] - xyz[cells[:, :1]])
    if np.all(determinants < 0):
        cells[:, [1, 2]] = cells[:, [2, 1]]
    elif not np.all(determinants > 0):
        raise ValueError((key, level, np.sum(determinants <= 0), len(cells)))
    mesh = FunctionSpace(points=xyz, cells=cells)
    heated = np.repeat(hot, 6)
    cooled = cold[idx]
    if not heated.any() or not cooled.any() or np.min(mesh.cell_quality) <= 0:
        raise ValueError(key)
    labels = np.repeat(regions, 6).astype(np.uint8)
    np.savez_compressed(
        out / f"{key}-{level}.npz", points=xyz, cells=cells, heated=heated, cooled=cooled, regions=labels
    )
    if level == 10:
        (xyz[mesh.boundary_facets] * 1e6).astype("<f4").tofile(out / f"{key}.f32")
    print(key, level, len(cells), np.sum(mesh.measures[heated]), np.min(mesh.cell_quality), flush=True)


parts = []
for i, filename in enumerate(list(files)[:3]):
    gmsh.clear()
    model.occ.importShapes(str(args.source / filename))
    faces = triangles()
    faces[:, :, 2] *= -1
    parts.append(np.concatenate([faces + [0, 12.25 - 8 * j, -37] for j in range(1 if i == 0 else 4)]))
reference("rdimm", parts)

# Fan and shroud give context only. The finned plate is the conduction domain.
gmsh.clear()
occ = model.occ
outer = occ.addCylinder(12, 0, -4.85, 0, 0, 10.5, 15)
inner = occ.addCylinder(12, 0, -5, 0, 0, 11, 13.8)
occ.cut([(3, outer)], [(3, inner)])
occ.addCylinder(12, 0, -4.85, 0, 0, 11, 5)
for angle in np.linspace(0, 2 * np.pi, 22, endpoint=False):
    blade = occ.addBox(17, -0.35, -4.85, 8, 0.7, 10)
    occ.rotate([(3, blade)], 17, 0, 0, 0, 0, 1, 0.32)
    occ.rotate([(3, blade)], 12, 0, 0, 0, 0, 1, angle)
fan = triangles()
offsets = np.array([[x, y, z] for z in range(2) for y in range(2) for x in range(2)])
for key in ["rdimm", "picooler"]:
    for level, spacing in [(8, 9), (10, 5), (13, 4)]:
        if key == "rdimm":
            fins = np.arange(8) * 4.3 - 15.7
            rails = np.arange(4) * 8 - 15.7
            axes = [
                [-69.5, -59.4, -49.5, 49.5, 59.4, 69.5],
                [*fins, *(fins + 1.3), *(rails[:, None] + [0, 2.5, 2.9, 4.5, 4.9, 7.4]).ravel()],
                [-37, -3, -1, 37],
            ]
        else:
            pins = -30 + np.arange(6) * 4
            rows = -20 + np.arange(8) * 5.35
            axes = [
                [-31.75, *pins, *(pins + 2.25), 3, 18, 31.75],
                [-21.25, *rows, *(rows + 3), -8, 8, 21.25],
                [-6.85, -4.85, 6.85],
            ]
            spacing = {8: 6, 10: 3.2, 13: 2}[level]
        edges = []
        for axis in axes:
            cuts = np.unique(np.round(axis, 5))
            edges.append(
                np.concatenate(
                    [
                        np.linspace(a, b, int(np.ceil((b - a) / spacing)), endpoint=False)
                        for a, b in zip(cuts[:-1], cuts[1:], strict=True)
                    ]
                    + [cuts[-1:]]
                )
            )
        points = np.stack(np.meshgrid(*edges, indexing="ij"), axis=-1).reshape(-1, 3)
        shape = np.array([len(edge) for edge in edges])
        indices = np.indices(shape - 1).reshape(3, -1).T
        bricks = np.ravel_multi_index((indices[:, None, :] + offsets).transpose(2, 0, 1), shape)
        x, y, z = points[bricks].mean(axis=1).T
        if key == "rdimm":
            posts = (z < -3) & (np.mod(y + 15.7, 8) < 7.4)
            plate = (abs(x) < 59.4) & (z > -3) & (z < -1)
            ribs = (abs(x) < 49.5) & (z > -1) & (np.mod(y + 15.7, 4.3) < 1.3)
            # Symmetric stack across each 7.4 mm rail, with a 1.6 mm board and two 0.4 mm pads.
            distance = abs(np.mod(y + 15.7, 8) - 3.7)
            regions = np.select([ribs, plate, distance > 1.2, distance > 0.8], [0, 1, 2, 3], default=4)
            keep, hot = posts | plate | ribs, posts
        else:
            plate = z < -4.85
            ribs = (
                (x > -30) & (x < -7) & (y > -20) & (y < 20.5) & (np.mod(x + 30, 4) < 2.25) & (np.mod(y + 20, 5.35) < 3)
            )
            regions = ribs.astype(int)
            keep = plate | ribs
            hot = plate & (x > 3) & (x < 18) & (abs(y) < 8)
        save(key, level, points, bricks[keep], hot[keep], points[:, 2] == edges[2][-1], regions[keep])
reference("picooler", [np.fromfile(out / "picooler.f32", dtype="<f4").reshape(-1, 3, 3) / 1000, fan])

gmsh.clear()
model.occ.importShapes(str(args.source / "w7x.step"))
model.occ.synchronize()
# STEP assembly solids 1–50 are coils, 54 is the blanket. Use STEP millimetres.
coil_faces = [skin(surface(tag, 1, 80)) for tag in range(1, 201)]
outer, inner = [tag for _, tag in model.getBoundary([(3, 54)], oriented=False)]
reference("stellarator", [np.concatenate(coil_faces), skin(surface(outer, 48, 320))])
for level, nu, nv, layers in [(8, 18, 125, 1), (10, 24, 150, 2), (13, 32, 200, 2)]:
    walls = []
    for tag in (inner, outer):
        samples = surface(tag, nu, nv)
        assert np.allclose(samples[0], samples[-1]) and np.allclose(samples[:, 0], samples[:, -1])
        walls.append(samples[:-1, :-1])
    points = np.linspace(*walls, layers + 1, axis=2).reshape(-1, 3)
    indices = np.indices((nu, nv, layers)).reshape(3, -1).T
    bricks = np.ravel_multi_index((indices[:, None, :] + offsets).transpose(2, 0, 1), (nu, nv, layers + 1), mode="wrap")
    # Five outboard cooling stations, equally spaced in the toroidal parameter.
    u, v, w = np.indices((nu, nv, layers + 1)).reshape(3, -1)
    cold = (w == layers) & (v % (nv // 5) <= nv // 25)
    # Tag the through-wall strips directly beneath the cooled surface facets.
    bands = indices[:, 1] % (nv // 5) < nv // 25
    save("stellarator", level, points, bricks, np.ones(len(bricks), dtype=bool), cold, bands)
gmsh.finalize()
