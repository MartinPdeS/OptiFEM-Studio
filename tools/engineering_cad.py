"""Generate Studio's original engineering solids. Dimensions in millimetres.

Run with Gmsh 4.15, OptiFEM and PyVista. Pass design keys to rebuild a subset.
An optional --cad directory receives neutral STEP files and the implicit gyroid STL.
"""

import argparse
import gzip
from pathlib import Path
from tempfile import TemporaryDirectory

import gmsh
import numpy as np
from OptiFEM import FunctionSpace
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

root = Path(__file__).resolve().parents[1]
(root / "build").mkdir(exist_ok=True)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("designs", nargs="*")
parser.add_argument("--cad", type=Path)
args = parser.parse_args()
if args.cad:
    args.cad.mkdir(exist_ok=True, parents=True)
gmsh.initialize()
gmsh.option.setNumber("General.NumThreads", 1)
gmsh.option.setNumber("General.Verbosity", 1)
model = gmsh.model
occ = model.occ
tau = np.pi * 2


def cylinder(r, z, h, x=0, y=0):
    return (3, occ.addCylinder(x, y, z, 0, 0, h, r))


def box(*coords):
    return (3, occ.addBox(*coords))


def cut(body, tools):
    return occ.cut([body], tools)[0][0]


def fuse(parts):
    result = occ.fuse(parts[:1], parts[1:])[0]
    if len(result) != 1:
        raise ValueError(f"Unbonded assembly: {result}")
    return result[0]


def ring(inner, outer, z, h):
    return cut(cylinder(outer, z, h), [cylinder(inner, z - 1, h + 2)])


def profile(points):
    """Turn a radial section around the shaft axis."""
    vertices = [occ.addPoint(r, 0, z) for r, z in points]
    wire = occ.addCurveLoop([occ.addLine(a, b) for a, b in zip(vertices, vertices[1:] + vertices[:1])])
    face = occ.addPlaneSurface([wire])
    return occ.revolve([(2, face)], 0, 0, 0, 0, 0, 1, tau)[1]


def array(part, n):
    copies = [part]
    for i in range(1, n):
        new = occ.copy([part])
        occ.rotate(new, 0, 0, 0, 0, 0, 1, i * tau / n)
        copies.extend(new)
    return copies


def vanes(sections, n):
    """Loft staggered, cambered sections, then pattern around the rotor."""
    wires = []
    for r, y, z, chord, thickness, angle in sections:
        t = np.linspace(0, tau, 12, endpoint=False)
        u = chord / 2 * np.cos(t)
        v = thickness / 2 * np.sin(t) + 0.13 * chord * np.sin(t) ** 2
        c, s = np.cos(angle), np.sin(angle)
        ids = [occ.addPoint(r, a, b) for a, b in zip(y + u * c - v * s, z + u * s + v * c)]
        wires.append(occ.addWire([occ.addSpline((ids + ids[:1])[j : j + 4]) for j in range(0, 12, 3)]))
    blade = occ.addThruSections(wires, makeSolid=True, makeRuled=True)[0]
    return array(blade, n)


sizes = {
    "birdsx": 10,
    "reflector": 22, "ventrotor": 13, "waterblock": 5, "ignition": .65, "c3x": 4,
    "regen": 8,
    "fanjet": 6,
    "vblock": 13,
    "lattice": 4,
    "blisk": 7,
    "hbm": 3,
    "manipulator": 14,
    "runner": 9,
    "feedhorn": 7,
    "divertor": 9,
}
for key in args.designs or sizes:
    gmsh.clear()
    model.add(key)
    print("Building", key, flush=True)
    if key == "birdsx":
        with TemporaryDirectory() as temp:
            path = Path(temp) / "birdsx.step"
            path.write_bytes(gzip.decompress((root / "tools/cad/birdsx.step.gz").read_bytes()))
            frame = occ.importShapes(str(path))
        if len(frame) != 7:
            raise ValueError("Expected four rails and three bulkheads")
        # Bond nearly coincident rail interfaces by expanding each rail about its centre.
        for rail in frame[:4]:
            x0, y0, _, x1, y1, _ = occ.getBoundingBox(*rail)
            occ.dilate([rail], (x0+x1)/2, (y0+y1)/2, 0, 1.015, 1.015, 1)
        fuse(frame)
    elif key == "reflector":
        # 600 mm prime-focus dish. Two parabolic Bezier meridians, f/D = 0.4.
        curves = []
        for dz in (0, -6):
            vertices = [occ.addPoint(r, 0, z + dz) for r, z in
                        [(24, .6), (162, 7.5), (300, 93.75)]]
            curves.append((vertices, occ.addBezier(vertices)))
        (u, top), (v, back) = curves
        wire = occ.addCurveLoop([top, occ.addLine(u[-1], v[-1]), -back, occ.addLine(v[0], u[0])])
        shell = occ.revolve([(2, occ.addPlaneSurface([wire]))], 0, 0, 0, 0, 0, 1, tau)[1]
        mount = cut(ring(24, 72, -28, 27), array(cylinder(5, -29, 18, 53), 8))
        mast = profile([(13, 215), (13, 253), (23, 253), (23, 233), (41, 215)])
        leg = (3, occ.addCylinder(274, 0, 76, -246, 0, 145, 6))
        fuse([shell, mount, ring(292, 300, 77, 12), mast, *array(leg, 4)])
    elif key == "ventrotor":
        # Twin friction rings joined by swept vanes and an offset mounting bell.
        bell = profile([(34, 39), (34, 48), (86, 48), (86, 6), (96, 6), (96, 0), (76, 0), (76, 39)])
        bell = cut(bell, array(cylinder(7, 37, 13, 57), 5))
        vane = box(95, -4, 6, 53, 8, 18)
        occ.rotate([vane], 95, 0, 0, 0, 0, 1, .41)
        fuse([bell, ring(91, 158, 0, 8), ring(91, 158, 22, 8), *array(vane, 32)])
    elif key == "c3x":
        # NASA CR-174827 Table II stations in cm. Simplified round coolant passages.
        xy = np.loadtxt(root / "tools/cad/c3x.csv", delimiter=",", skiprows=1) * 10
        nodes = [occ.addPoint(x, y, 0) for x, y in xy]
        loop = occ.addCurveLoop([occ.addSpline(nodes + nodes[:1])])
        face = occ.addPlaneSurface([loop])
        vane = occ.extrude([(2, face)], 0, 0, 76.2)[1]
        holes = np.loadtxt(root / "tools/cad/passages.csv", delimiter=",", skiprows=1)
        cut(vane, [cylinder(r, -1, 79, x, y) for x, y, r in holes])
    elif key == "waterblock":
        # Open copper block. The two vertical manifold ports enter from below.
        base = box(-51, -38, 0, 102, 76, 12)
        cavity = box(-43, -30, 4, 86, 60, 10)
        base = cut(base, [cavity, *[cylinder(5, -1, 7, x) for x in (-35, 35)],
                          *[cylinder(2.6, -1, 15, x, y) for x in (-46, 46) for y in (-33, 33)]])
        fuse([base, *[box(-26, y-0.8, 3, 52, 1.6, 9) for y in range(-27, 28, 3)]])
    elif key == "ignition":
        # Solve the dielectric surrounding a pin and J-shaped return electrode.
        pin = cylinder(1.05, -1, 5)
        strap = fuse([box(-1.6, -1.3, 4.9, 6.4, 2.6, 1.4), box(3.4, -1.3, -1, 1.4, 2.6, 7)])
        cut(cylinder(7, 0, 9), [pin, strap])
    elif key == "regen":
        # Coolant bores follow the throat and divergent section of a bell nozzle.
        line = [(90, 0), (72, 26), (50, 67), (32, 113), (29, 132), (33, 146), (49, 165), (54, 180), (54, 242)]
        jacket = profile(line + [(r + 14, z) for r, z in reversed(line)])
        path = [occ.addWire([occ.addCircle(r + 7, 0, z, 3.8)]) for r, z in line]
        bore = occ.addThruSections(path, makeSolid=True, makeRuled=True)[0]
        jacket = cut(jacket, array(bore, 24))
        flange = cut(ring(66, 82, 229, 10), array(cylinder(3.2, 228, 12, 75), 12))
        fuse([jacket, flange, ring(102, 110, 0, 3), ring(67, 72, 184, 6), ring(42, 48, 130, 5)])
    elif key == "fanjet":
        # Half cowl exposes the compressor and turbine stages.
        cowl = profile(
            [(139, 0), (146, 0), (151, 14), (150, 88), (134, 153), (128, 153), (139, 85), (139, 24), (137, 12)]
        )
        cowl = cut(cowl, [box(-180, -180, -2, 360, 178, 160)])
        shaft = profile(
            [(3, -33), (17, -23), (38, 6), (38, 72), (29, 98), (29, 208), (39, 217), (39, 244), (16, 300), (3, 312)]
        )
        # Place the shaft seam between roots to avoid tiny split edges.
        occ.rotate([shaft], 0, 0, 0, 0, 0, 1, tau / 28)
        parts = [
            shaft,
            cowl,
            *vanes([(32, 0, 31, 39, 8, 1.17), (80, 5, 28, 51, 7, 0.76), (123, 29, 28, 52, 6, 0.48)], 18),
        ]
        for z, r in [(91, 83), (125, 75), (159, 67), (221, 78), (250, 81)]:
            tip = (r, 12, z, 28, 5, 0.61) if z < 200 else (r, 0, z, 24, 6, 0.92)
            parts.extend(vanes([(26, 0, z, 22, 6, 1.1), tip], 14))
        parts.extend([ring(50, 62, 175, 29), box(-5, 22, 179, 10, 36, 20)])
        for a in [0.55, 1.57, 2.59]:
            strut = box(24, -4, 66, 122, 8, 16)
            occ.rotate([strut], 0, 0, 0, 0, 0, 1, a)
            parts.append(strut)
        rotor = fuse(parts)
        # A blind coolant passage follows the camber line from each turbine
        # tip into the hub. The coolant film is prescribed on the bore walls.
        passages = []
        for z, r in [(221, 78), (250, 81)]:
            # Eight planar walls keep the small passage conforming even
            # on a mesh much coarser than the blade span.
            vertices = [
                occ.addPoint(22, -2.55 + 1.3 * np.cos(t), z + 1.3 + 1.3 * np.sin(t)) for t in np.arange(8) * tau / 8
            ]
            wire = occ.addCurveLoop([occ.addLine(a, b) for a, b in zip(vertices, vertices[1:] + vertices[:1])])
            face = occ.addPlaneSurface([wire])
            passages.extend(array(occ.extrude([(2, face)], r - 20, 0, 0)[1], 14))
        cut(rotor, passages)
    elif key == "vblock":
        parts = [box(-148, -70, 0, 296, 140, 62), box(-158, -80, 0, 316, 160, 12)]
        holes = []
        for sign in (-1, 1):
            bank = [box(-144, -48, 38, 288, 96, 110), box(-150, -52, 140, 300, 104, 13)]
            for x in (-140, -50, 45, 136):
                bank.append(box(x, -54, 53, 6, 108, 88))
            drills = [cylinder(37, 78, 80, x) for x in (-94, 0, 94)]
            drills.extend(cylinder(4.5, 126, 30, x, y) for x in (-137, -47, 47, 137) for y in (-40, 40))
            for x in (-94, 0, 94):
                drills.append((3, occ.addCylinder(x, sign * 25, 100, 0, sign * 45, 0, 14)))
            occ.rotate(bank + drills, 0, 0, 0, 1, 0, 0, -sign * 0.54)
            parts.extend(bank)
            holes.extend(drills)
        cut(fuse(parts), holes + [(3, occ.addCylinder(-170, 0, 28, 340, 0, 0, 20))])
    elif key == "blisk":
        disk = profile(
            [
                (17, -23),
                (34, -23),
                (38, -7),
                (69, -7),
                (73, -17),
                (81, -17),
                (81, 17),
                (73, 17),
                (69, 7),
                (38, 7),
                (34, 23),
                (17, 23),
            ]
        )
        disk = cut(disk, array(cylinder(8, -15, 30, 53), 12) + array(cylinder(3, -25, 50, 26), 12))
        fuse([disk, *vanes([(77, 0, 0, 32, 7, 1.16), (115, 3, 0, 40, 6, 0.83), (153, 32, 4, 48, 5, 0.46)], 24)])
    elif key == "hbm":
        parts = [box(-40, -36, 0, 80, 72, 3), box(-34, -30, 3, 68, 60, 2), box(-14, -18, 5, 28, 36, 4)]
        for x in (-30, 18):
            for y in (-26, -12, 2, 16):
                for i in range(4):
                    parts.append(box(x + i % 2 * 0.5, y, 5 + i, 12 - i % 2, 10, 1))
        for x in range(-36, 37, 6):
            for y in (-34, 31):
                parts.append(box(x - 2, y, 3, 4, 3, 2))
        for x in (-37, 37):
            for y in range(-27, 28, 6):
                parts.append(box(x - 1.5, y - 2, 3, 3, 4, 2))
        occ.fragment(parts[:1], parts[1:])
    elif key == "manipulator":
        parts = [cylinder(90, 0, 18), cylinder(71, 16, 48), cylinder(45, 62, 48)]
        holes = array(cylinder(5, -1, 20, 81), 10)
        for x, z, r in [(0, 113, 53), (-85, 357, 47), (181, 427, 34)]:
            parts.extend(
                [(3, occ.addCylinder(x, -52, z, 0, 104, 0, r)), (3, occ.addCylinder(x, -62, z, 0, 124, 0, r * 0.73))]
            )
            holes.append((3, occ.addCylinder(x, -65, z, 0, 130, 0, r * 0.34)))
        for x, z, dx, dz, w in [(0, 113, -85, 244, 72), (-85, 357, 266, 70, 53)]:
            length = np.hypot(dx, dz)
            links = [box(x - w / 2, -34, z, w, 68, length)]
            drills = [box(x - w * 0.23, -38, z + 66, w * 0.46, 76, length - 122)]
            occ.rotate(links + drills, x, 0, z, 0, 1, 0, np.arctan2(dx, dz))
            parts.extend(links)
            holes.extend(drills)
        parts.extend([box(163, -20, 317, 36, 40, 94), cylinder(34, 320, 28, 181), box(136, -20, 300, 90, 40, 18)])
        for x in (139, 208):
            parts.append(box(x, -14, 244, 15, 28, 57))
        cut(fuse(parts), holes)
    elif key == "runner":
        hub = profile([(13, 0), (55, 0), (49, 22), (42, 58), (26, 94), (13, 97)])
        shroud = profile([(110, 0), (120, 0), (120, 10), (103, 27), (96, 65), (96, 79), (84, 79), (84, 60), (95, 22)])
        blades = vanes([(32, 0, 37, 65, 10, 1.41), (64, 14, 40, 84, 9, 1.02), (98, 36, 32, 62, 8, 0.68)], 13)
        fuse([hub, shroud, *blades])
    elif key == "feedhorn":
        outline = [(9, 0), (9, 28)]
        for i in range(14):
            z, r = 28 + i * 8, 9 + 3 * i
            outline.extend([(r + 5, z), (r + 6.5, z + 4), (r + 1.5, z + 4), (r + 3, z + 8)])
        outline += [(61, 140), (61, 132), (59, 132), (18, 23), (18, 8), (31, 8), (31, 0)]
        cut(profile(outline), array(cylinder(3, -1, 10, 25), 8))
    elif key == "divertor":
        parts = [box(-127, -46, 0, 254, 92, 12)]
        for y in (-28, 0, 28):
            parts.append((3, occ.addCylinder(-145, y, 21, 290, 0, 0, 12)))
            for x in range(-120, 120, 20):
                parts.append(box(x, y - 13, 11, 18, 26, 26))
        cut(fuse(parts), [(3, occ.addCylinder(-146, y, 21, 292, 0, 0, 7)) for y in (-28, 0, 28)])
    elif key == "lattice":
        import pyvista as pv

        # A sheet gyroid bounded by a cube, extracted from the implicit level set.
        grid = pv.ImageData(dimensions=(65,) * 3, spacing=(1,) * 3, origin=(-32,) * 3)
        x, y, z = (grid.points * tau / 30).T
        g = np.sin(x) * np.cos(y) + np.sin(y) * np.cos(z) + np.sin(z) * np.cos(x)
        grid["wall"] = np.maximum(abs(g) - 0.52, (abs(grid.points).max(axis=1) - 30.13) * 0.32)
        skin = grid.contour([0], scalars="wall").triangulate().decimate(0.83).clean()
        assert skin.n_open_edges == 0
        with TemporaryDirectory() as temp:
            path = (args.cad or Path(temp)) / "lattice.stl"
            skin.save(path)
            gmsh.merge(str(path))
        geo = model.geo
        geo.addVolume([geo.addSurfaceLoop([s for _, s in model.getEntities(2)])])
        geo.synchronize()
    else:
        raise ValueError(key)
    if key != "lattice":
        occ.synchronize()
        if args.cad:
            gmsh.write(str(args.cad / f"{key}.step"))

    model.mesh.setOrder(1)
    gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)
    gmsh.option.setNumber("Mesh.MeshSizeMin", {"birdsx": 1.3, "reflector": 4.5, "c3x": 0.85}.get(key, sizes[key] * 0.55))
    gmsh.option.setNumber("Mesh.MeshSizeMax", sizes[key])
    gmsh.option.setNumber("Mesh.MinimumCirclePoints", 12 if key in ("runner", "regen") else 6 if key == "birdsx" else 18)
    gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 0 if key in ("fanjet", "runner", "blisk") else 6 if key == "birdsx" else 22)
    model.mesh.generate(3)
    if key in ("manipulator", "runner", "fanjet"):
        model.mesh.optimize("Netgen")
    ids, points, _ = model.mesh.getNodes()
    lookup = np.zeros(int(ids.max()) + 1, dtype=int)
    lookup[ids] = np.arange(len(ids))
    cells = lookup[model.mesh.getElementsByType(4)[1]].reshape(-1, 4)
    unique, inverse = np.unique(cells, return_inverse=True)
    points = points.reshape(-1, 3)[unique]
    cells = inverse.reshape(-1, 4)
    ij = np.column_stack((np.repeat(cells[:, 0], 3), cells[:, 1:].ravel()))
    graph = coo_matrix((np.ones(len(ij)), ij.T), shape=(len(points),) * 2)
    n, labels = connected_components(graph, directed=False)
    if n > 1 and key == "lattice":
        # Clipping the periodic sheet may leave isolated tips at the box corners.
        keep = labels[cells[:, 0]] == np.argmax(np.bincount(labels))
        print("Trimmed", (~keep).sum(), "isolated cells", flush=True)
        assert keep.mean() > 0.99
        unique, inverse = np.unique(cells[keep], return_inverse=True)
        points = points[unique]
        cells = inverse.reshape(-1, 4)
    elif n > 1:
        raise ValueError(f"{key} disconnected")
    lo, hi = points.min(axis=0), points.max(axis=0)
    origin = (lo + hi) / 2
    mesh = FunctionSpace(points=(points - origin) * 1e-3, cells=cells)
    print(key, len(mesh.cells), np.min(mesh.cell_quality), lo, hi, flush=True)
    tags = {}
    if key == "fanjet":
        walls = []
        for _, tag in model.getEntities(2):
            if model.getType(2, tag) == "Plane":
                bounds = model.getBoundingBox(2, tag)
                if (
                    bounds[5] - bounds[2] < 1.1
                    and bounds[2] > 210
                    and np.hypot(bounds[3] - bounds[0], bounds[4] - bounds[1]) > 50
                ):
                    walls.append(model.mesh.getElementsByType(2, tag)[1].reshape(-1, 3))
        if len(walls) != 28 * 8:
            raise ValueError(f"Expected 224 cooling passage walls, found {len(walls)}")
        tags["coolant"] = np.searchsorted(unique, lookup[np.vstack(walls)])
    np.savez_compressed(root / f"build/{key}-base.npz", points=mesh.points, cells=mesh.cells, origin=origin, **tags)
gmsh.finalize()
