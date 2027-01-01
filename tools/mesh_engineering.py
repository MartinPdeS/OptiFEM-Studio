"""Package five nested tetrahedral meshes and named physical patches from engineering_cad.py."""

import gzip
import json
from pathlib import Path
import sys

import numpy as np
from OptiFEM import FunctionSpace

root = Path(__file__).resolve().parents[1]
assets = root / "optifem_studio/assets"
designs = json.loads((root / "frontend/src/engineeringHardware.json").read_text())
for key in sys.argv[1:] or designs:
    if key not in designs:
        raise ValueError(f"Unknown CAD design: {key}")
    path = root / "build" / f"{key}-base.npz"
    with np.load(path) as data:
        mesh = FunctionSpace(points=data["points"], cells=data["cells"])
        data_origin = data["origin"]
        points = mesh.points * 1000 + data_origin
    size = np.ceil(np.ptp(points, axis=0) * 1000).astype(int).tolist()
    cx, cy, cz = points[mesh.cells].mean(axis=1).T
    x, y, z = points[mesh.boundary_facets].mean(axis=1).T
    r = np.hypot(x, y)
    radius = np.hypot(cx, cy)
    tags = {}
    patches = {}
    if key == "birdsx":
        patches = dict(y_min=z < -120.92, z_min=(abs(z-102.425) < .01) & (r < 58))
    elif key == "reflector":
        patches = dict(y_min=z < -27.99, z_min=(r > 74) & (abs(z-r*r/960) < .35))
    elif key == "ventrotor":
        patches = dict(z_max=z > 47.99)
        heated = (radius > 98) & ((cz < 3) | ((cz > 27) & (cz < 30)))
    elif key == "waterblock":
        # Cool only the wetted surfaces inside the machined cavity.
        patches = dict(z_max=(abs(x) < 43.01) & (abs(y) < 30.01) & (z >= 3.999) & (z < 11.999))
        heated = (abs(cx) < 18) & (abs(cy) < 18) & (cz < 2)
    elif key == "c3x":
        from scipy.spatial import cKDTree

        holes = np.loadtxt(root / "tools/cad/passages.csv", delimiter=",", skiprows=1)
        walls = np.zeros(len(x), dtype=bool)
        for hx, hy, hr in holes:
            on_circle = abs(np.hypot(points[:, 0]-hx, points[:, 1]-hy)-hr) < 1e-5
            wall = on_circle[mesh.boundary_facets].all(axis=1)
            if not wall.any():
                raise ValueError("Missing a radial passage")
            walls |= wall
        patches = dict(z_max=walls)
        exterior = ~walls & (z > .001) & (z < 76.199)
        distances, _ = cKDTree(np.column_stack([x[exterior], y[exterior]])).query(np.column_stack([cx, cy]))
        heated = distances < 2
    elif key == "ignition":
        # Only the electrode cavities are Dirichlet boundaries. Outer air is insulating.
        interior = (r < 6.5) & (z > .001) & (z < 8.999)
        pin = interior & (r < 1.06) & (z < 4.001)
        patches = dict(x_min=pin, x_max=interior & ~pin)
    elif key == "blisk":
        patches = dict(y_min=r < 17.01, z_min=radius.max() - r < 5)
    elif key == "runner":
        patches = dict(y_min=r < 13.01, z_min=(r > 55) & (r < 79) & (z > 14) & (z < 68))
    elif key == "manipulator":
        patches = dict(y_min=z < 0.01, z_min=(z < 244.01) & (z > 243.99) & (x > 130))
    elif key == "feedhorn":
        patches = dict(y_min=z < 0.01)
    elif key == "regen":
        stations = [0, 26, 67, 113, 132, 146, 165, 180, 242]
        radii = [90, 72, 50, 32, 29, 33, 49, 54, 54]
        offset = r - np.interp(z, stations, radii)
        patches = dict(z_max=(offset > 1.5) & (offset < 12.5) & (z > 0.01) & (z < 241.99))
        heated = (radius - np.interp(cz, stations, radii) < 4) & (cz > 82) & (cz < 178)
    elif key == "fanjet":
        with np.load(path) as data:
            wall_ids = {tuple(row) for row in np.sort(data["coolant"], axis=1)}
        coolant = np.array([tuple(row) in wall_ids for row in np.sort(mesh.boundary_facets, axis=1)])
        if coolant.sum() != len(wall_ids):
            raise ValueError("Missing blade passage faces")
        # Tag exposed blade rows and the gas-facing inner cylinder of the liner.
        patches = dict(z_max=r < 3.01, coolant=coolant, liner=(r > 49) & (r < 50.1) & (z > 175) & (z < 204))
        for i, stage in enumerate([91, 125, 159, 221, 250], 1):
            patches[f"stage{i}"] = (abs(z - stage) < 12) & (r > (34 if i < 4 else 40)) & (r < 90) & ~coolant
        heated = (cz > 175) & (cz < 204) & (radius > 50) & (radius < 62)
    elif key == "vblock":
        patches = dict(z_max=z < 0.01)
        heated = abs(cy) * np.sin(0.54) + cz * np.cos(0.54) > 92
    elif key == "lattice":
        patches = dict(z_max=z < -29.9)
        heated = cz > 24
    elif key == "hbm":
        patches = dict(z_max=z < 0.01)
        heated = (abs(cx) < 14) & (abs(cy) < 18) & (cz > 5)
        tags["regions"] = np.select([cz < 3, cz < 5, heated], [0, 1, 2], default=3).astype("int8")
    elif key == "divertor":
        patches = dict(z_max=(np.hypot(y - 28 * np.round(y / 28), z - 21) < 7.1) & (abs(x) < 144.99))
        heated = cz > 31
    else:
        raise ValueError(key)
    if "z_max" in patches:
        tags["heated"] = heated
        if not heated.any():
            raise ValueError("Empty source")
        if "regions" not in tags:
            tags["regions"] = np.zeros(len(mesh.cells), dtype="int8")
    if not all(mask.any() for mask in patches.values()):
        raise ValueError("Missing patch")
    counts = []
    layers = []
    for level in (8, 10, 13, 17, 22):
        if counts:
            # Bisect the largest elements and their conforming neighbours.
            fraction = np.clip(
                (1800 if level == 10 and key in ("runner", "manipulator", "blisk") else 4500) / len(mesh.cells),
                0.035,
                0.21,
            )
            marked = mesh.measures >= np.quantile(mesh.measures, 1 - fraction)
            child = mesh.refine(marked=marked)
            if np.any(child.parent_facets < 0) or not np.isclose(child.measures.sum(), mesh.measures.sum(), atol=0):
                raise ValueError("Invalid refinement")
            tags = {k: v[child.parent_cells] for k, v in tags.items()}
            patches = {k: v[child.parent_facets] for k, v in patches.items()}
            mesh = child
        counts.append(len(mesh.cells))
        print(key, level, counts[-1], round(mesh.cell_quality.min(), 5), flush=True)
        if mesh.cell_quality.min() <= 0 or counts[-1] > 950000:
            raise ValueError(key)
        np.savez_compressed(
            assets / f"{key}-{level}.npz",
            points=mesh.points,
            cells=mesh.cells.astype("int32"),
            **tags,
            **{"patch_" + k: v for k, v in patches.items()},
        )
        if level == 10 or (level == 13 and "heated" in tags):
            # Boundary facets are unordered node triples. Orient each triangle away
            # from its owning tetrahedron before Studio computes smooth normals.
            faces = mesh.cells[:, [[1, 2, 3], [0, 2, 3], [0, 1, 3], [0, 1, 2]]].reshape(-1, 3)
            _, indices, multiplicity = np.unique(np.sort(faces, axis=1), axis=0, return_index=True, return_counts=True)
            indices = indices[multiplicity == 1]
            owners = indices // 4
            skin = mesh.points[faces[indices]] * 1e6
            normal = np.cross(skin[:, 1] - skin[:, 0], skin[:, 2] - skin[:, 0])
            inward = (normal * (mesh.points[mesh.cells[owners, indices % 4]] * 1e6 - skin[:, 0])).sum(axis=1) > 0
            skin[inward] = skin[inward, ::-1]
            if level == 10:
                (assets / f"{key}.f32").write_bytes(skin.astype("<f4").tobytes())
                if key == "ignition":
                    electrodes = mesh.boundary_facets[patches["x_min"] | patches["x_max"]]
                    ids = {tuple(row) for row in np.sort(electrodes, axis=1)}
                    skin = skin[[tuple(row) in ids for row in np.sort(faces[indices], axis=1)], ::-1]
                    (assets / f"{key}.f32.gz").write_bytes(gzip.compress(skin.astype("<f4").tobytes(), mtime=0))
            else:
                groups = tags["regions"][owners] if key == "hbm" else tags["heated"][owners].astype(int)
                colors = [0x29685B, 0xB09764, 0x527FB0, 0x646685] if key == "hbm" else [0xB4C6CF, 0xCE7742]
                # Use machined surfaces for the CAD preview. The elementwise heat
                # mask only approximates the source depth and cuts across faces.
                if key in ("waterblock", "ventrotor", "c3x"):
                    coords = skin / 1000 + data_origin
                    heights = coords[:, :, 2]
                    if key == "waterblock":
                        colors = [0xC77E51, 0xE5A575]
                        groups = np.all(abs(heights-12) < .001, axis=1).astype(int)
                    elif key == "ventrotor":
                        colors = [0x758697, 0xCFD3D7]
                        groups = (np.all(abs(heights-30) < .001, axis=1)
                                  | np.all(abs(heights) < .001, axis=1)).astype(int)
                    else:
                        colors = [0x8FA6BC, 0xDDE3EA]
                        groups = np.all(abs(heights-76.2) < .001, axis=1).astype(int)
                layers = [[int((groups == i).sum()), color] for i, color in enumerate(colors)]
                raw = skin[np.argsort(groups)].astype("<f4").tobytes()
                (assets / f"{key}.f32.gz").write_bytes(gzip.compress(raw, mtime=0))
    (root / f"build/{key}-mesh.json").write_text(
        json.dumps(dict(size=size, cells=counts, layers=layers, faces=list(patches)))
    )
