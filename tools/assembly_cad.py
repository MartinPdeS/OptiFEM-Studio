"""Rebuild six original load-bearing STEP parts and their five fitted meshes in mm."""

import argparse
import json
from pathlib import Path

import gmsh
import numpy as np
from OptiFEM import FunctionSpace

root = Path(__file__).resolve().parents[1]
assets = root / "optifem_studio/assets"
designs = {
    "voicecoil": ("Electromagnetic loudspeaker", "Rim", "Voice coil", 7),
    "fluxgear": ("Coaxial magnetic gear", "Output hub", "Magnet ring", 8),
    "recuperator": ("Regenerative brake dynamometer", "Hub", "Generator ring", 13),
    "chargepad": ("Wireless charging coupler", "Outer rim", "Receiver winding", 8),
    "tunedtower": ("Taipei-inspired tuned mass tower", "Foundation", "Roof", 44),
    "facemirror": ("Adaptive telescope mirror", "Rim", "Central actuator", 8),
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--design", choices=designs)
args = parser.parse_args()
gmsh.initialize()
gmsh.option.setNumber("General.NumThreads", 1)
gmsh.option.setNumber("General.Verbosity", 1)
occ = gmsh.model.occ


def disk(radius, height, x=0, y=0, z=0):
    return (3, occ.addCylinder(x, y, z, 0, 0, height, radius))


for key, (title, support, load, spacing) in designs.items():
    if args.design and args.design != key:
        continue
    gmsh.clear()
    gmsh.model.add(key)
    if key == "voicecoil":
        section = [
            (0, 7),
            (10, 5),
            (18, 0),
            (23, 0),
            (65, 26),
            (69, 26),
            (74, 30),
            (80, 30),
            (80, 33),
            (73, 33),
            (68, 29),
            (64, 29),
            (22, 3),
            (19, 3),
            (11, 8),
            (0, 10),
        ]
        points = [occ.addPoint(x, 0, z) for x, z in section]
        edges = [occ.addLine(a, b) for a, b in zip(points, points[1:] + points[:1])]
        surface = occ.addPlaneSurface([occ.addCurveLoop(edges)])
        occ.revolve([(2, surface)], 0, 0, 0, 0, 0, 1, 2 * np.pi)
    elif key == "tunedtower":
        blocks = [(3, occ.addBox(-80, -80, 0, 160, 160, 240))]
        for i in range(8):
            wires = []
            for side, z in [(64, 240 + 120 * i), (79, 360 + 120 * i)]:
                corners = [occ.addPoint(x * side, y * side, z) for x, y in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
                wires.append(occ.addWire([occ.addLine(a, b) for a, b in zip(corners, corners[1:] + corners[:1])]))
            blocks.extend(occ.addThruSections(wires))
        body = occ.fuse(blocks[:1], blocks[1:])[0]
        occ.cut(body, [disk(52, 1200, z=-10)])
    elif key in ("fluxgear", "recuperator"):
        gear = key == "fluxgear"
        radius, height, bore = (92, 26, 19) if gear else (155, 18, 34)
        holes = [disk(bore, height + 2, z=-1)]
        for n, r, hole in (
            [(8, 48, 13), (16, 76, 4)] if gear else [(6, 51, 6), (12, 81, 11), (24, 118, 4), (24, 139, 4)]
        ):
            for theta in np.arange(n) * 2 * np.pi / n + r / 50:
                holes.append(disk(hole, height + 2, r * np.cos(theta), r * np.sin(theta), -1))
        occ.cut([disk(radius, height)], holes)
    elif key == "chargepad":
        holes = [disk(12, 10, z=-1)]
        for theta in np.arange(12) * np.pi / 6:
            holes.append(disk(3, 10, 73 * np.cos(theta), 73 * np.sin(theta), -1))
        plate, _ = occ.cut([disk(80, 8)], holes)
        # Imprint the two rim edges and the underside winding footprint.
        rings = [(1, occ.addCircle(0, 0, z, radius)) for z, radius in ((8, 77), (0, 77), (0, 22), (0, 62))]
        occ.fragment(plate, rings)
    else:
        body = disk(100, 12)
        recesses = []
        for i in range(-3, 4):
            for j in range(-3, 4):
                x, y = 24 * i + 12 * j, 12 * np.sqrt(3) * j
                if 15 < np.hypot(x, y) < 82:
                    recesses.append(disk(9, 8, x, y, -1))
        occ.cut([body], recesses)
    occ.synchronize()
    step = root / "showcase/engineering" / (key + ".step")
    gmsh.write(str(step))
    step.write_text("".join(line.rstrip() + "\n" for line in step.read_text().splitlines()))
    counts = []
    gmsh.option.setNumber("Mesh.MinimumCirclePoints", 12)
    gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)
    for level, factor in zip([8, 10, 13], [1.35, 1, 0.81], strict=True):
        gmsh.model.mesh.clear()
        gmsh.option.setNumber("Mesh.MeshSizeMax", spacing * factor)
        gmsh.option.setNumber("Mesh.MeshSizeMin", spacing * factor * 0.55)
        gmsh.model.mesh.generate(3)
        if key in ("facemirror", "chargepad", "tunedtower"):
            gmsh.model.mesh.optimize("Netgen")
        ids, coords, _ = gmsh.model.mesh.getNodes()
        lookup = np.zeros(int(ids.max()) + 1, dtype=int)
        lookup[ids] = np.arange(len(ids))
        cells = lookup[gmsh.model.mesh.getElementsByType(4)[1]].reshape(-1, 4)
        used, indices = np.unique(cells, return_inverse=True)
        xyz = coords.reshape(-1, 3)[used]
        size = np.ptp(xyz, axis=0)
        xyz[:, 2] -= size[2] / 2
        mesh = FunctionSpace(points=xyz * 0.001, cells=indices.reshape(-1, 4))
        surface = mesh.points[mesh.boundary_facets] * 1000
        centers = surface.mean(axis=1)
        r = np.linalg.norm(centers[:, :2], axis=1)
        z = centers[:, 2] + size[2] / 2
        if key == "voicecoil":
            fixed, driven = r > 77, z < 0.01
        elif key == "tunedtower":
            fixed, driven = z < 0.01, z > 1199.99
        elif key in ("fluxgear", "recuperator"):
            fixed = r < bore + 0.01
            driven = (r > 0.8 * radius) & (z > height - 0.01)
        elif key == "chargepad":
            radii = np.linalg.norm(surface[:, :, :2], axis=2)
            fixed = radii.min(axis=1) >= 77 - 1e-6
            driven = (z < 0.01) & (radii.max(axis=1) <= 62 + 1e-6) & (radii.min(axis=1) >= 22 - 1e-6)
        else:
            fixed, driven = r > 96, (z < 0.01) & (r < 12)
        assert fixed.any() and driven.any() and not np.any(fixed & driven)
        counts.append(len(mesh.cells))
        np.savez_compressed(
            assets / f"{key}-{level}.npz",
            points=mesh.points,
            cells=mesh.cells.astype("int32"),
            patch_y_min=fixed,
            patch_z_min=driven,
        )
        if level == 10:
            (surface * 1000).astype("<f4").tofile(assets / f"{key}.f32")
        print(key, level, len(mesh.cells), mesh.cell_quality.min(), flush=True)
    # Preserve the fine CAD skin, including support and load areas, on both refinements.
    for level in (17, 22):
        mesh = mesh.refine(marked=np.ones(len(mesh.cells), dtype=bool))
        assert np.all(mesh.parent_facets >= 0) and np.all(mesh.cell_quality > 0)
        fixed, driven = fixed[mesh.parent_facets], driven[mesh.parent_facets]
        counts.append(len(mesh.cells))
        np.savez_compressed(
            assets / f"{key}-{level}.npz",
            points=mesh.points,
            cells=mesh.cells.astype("int32"),
            patch_y_min=fixed,
            patch_z_min=driven,
        )
    assert np.all(np.diff(counts) > 0)
    entry = dict(title=title, faces=dict(y_min=support, z_min=load), cells=counts, eye=[1, -1.45, 1.42], up="z")
    if key == "tunedtower":
        entry["eye"] = [1, -1.65, 0.45]
    path = root / "frontend/src/engineeringHardware.json"
    lines = path.read_text().splitlines()
    lines = [line for line in lines if not line.startswith(f'  "{key}":')]
    lines.insert(1, f'  "{key}": ' + json.dumps(entry) + ",")
    path.write_text("\n".join(lines) + "\n")
gmsh.finalize()
