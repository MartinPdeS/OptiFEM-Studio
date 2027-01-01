"""Generate conforming swept P1 meshes in metres and reference skins in µm."""

from pathlib import Path

import gmsh
import numpy as np
from OptiFEM import FunctionSpace

assets = Path(__file__).resolve().parents[1] / "optifem_studio/assets"


def bricks(ids):
    corners = np.lib.stride_tricks.sliding_window_view(ids, (2, 2, 2)).reshape(*np.subtract(ids.shape, 1), 8)
    return corners[..., [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]]]


def save(key, level, points, cells, support, load):
    nodes, index = np.unique(cells.reshape(-1), return_inverse=True)
    mesh = FunctionSpace(points=points[nodes], cells=index.reshape(-1, 4))
    boundary = mesh.boundary_facets
    fixed = support[nodes][boundary].all(1)
    driven = load[nodes][boundary].all(1)
    assert fixed.any() and driven.any() and not np.any(fixed & driven)
    print(key, level, len(mesh.cells), mesh.cell_quality.min(), flush=True)
    np.savez_compressed(
        assets / f"{key}-{level}.npz",
        points=mesh.points,
        cells=mesh.cells.astype("i4"),
        patch_y_min=fixed,
        patch_z_min=driven,
    )
    if level == 13:
        for index, child in enumerate((17, 22), 1):
            # Refine the original surface, preserving loaded areas and sharp edges.
            fine = mesh.refine(marked=np.arange(len(mesh.cells)) % (5 - index * 2) == 0)
            assert np.all(fine.parent_facets >= 0)
            print(key, child, len(fine.cells), fine.cell_quality.min(), flush=True)
            np.savez_compressed(
                assets / f"{key}-{child}.npz",
                points=fine.points,
                cells=fine.cells.astype("i4"),
                patch_y_min=fixed[fine.parent_facets],
                patch_z_min=driven[fine.parent_facets],
            )
            mesh = fine
            fixed = fixed[fine.parent_facets]
            driven = driven[fine.parent_facets]
    if level == 10:
        (mesh.points[boundary] * 1e6).astype("<f4").tofile(assets / f"{key}.f32")


for level, n in zip((8, 10, 13), (2, 3, 4), strict=True):
    # Three tapered blades with camber, swept tips and spanwise twist.
    r, u, v = np.mgrid[0 : 1 : complex(16 * n + 1), -1 : 1 : complex(2 * n + 1), -1 : 1 : complex(n + 1)]
    chord = 0.047 - 0.034 * r
    tilt = np.deg2rad(28 - 23 * r)
    y = chord * u
    z = chord * (0.23 * v * np.sqrt(1.15 - u * u) + 0.09 * (1 - u * u))
    x = 0.066 + 0.532 * r
    sweep = 0.036 * r**3 + y * np.cos(tilt) - z * np.sin(tilt)
    blade = np.stack([x, sweep, y * np.sin(tilt) + z * np.cos(tilt)], axis=-1).reshape(-1, 3)
    points = []
    for angle in np.arange(3) * 2 * np.pi / 3:
        c, s = np.cos(angle), np.sin(angle)
        points.append(blade @ [[c, s, 0], [-s, c, 0], [0, 0, 1]])
    cells = bricks(np.arange(r.size).reshape(r.shape))
    save(
        "windwheel",
        level,
        np.vstack(points),
        np.vstack([cells + i * r.size for i in range(3)]),
        np.tile(r.ravel() == 0, 3),
        np.tile(v.ravel() == -1, 3),
    )

    if level == 13:
        blade_profiles = blade.reshape(*r.shape, 3) * 1000

    # Laminated annulus with eight equally spaced axial cooling slots.
    r, t, z = np.mgrid[0 : 1 : complex(3 * n + 1), 0 : 1 : complex(16 * n + 1), -0.04 : 0.04 : complex(2 * n + 1)]
    radius = 0.019 + 0.051 * r
    points = np.column_stack(
        [(radius * np.cos(2 * np.pi * t)).ravel(), (radius * np.sin(2 * np.pi * t)).ravel(), z.ravel()]
    )
    ids = np.arange(r.size).reshape(r.shape)
    ids[:, -1] = ids[:, 0]
    cells = bricks(ids)
    i, j, k = np.indices(cells.shape[:3])
    slots = (i >= n) & (i < 2 * n) & (j % (2 * n) < n)
    save("tractioncore", level, points, cells[~slots], r.ravel() == 0, r.ravel() == 1)

    # Central silicon plate and two narrow torsion bars along X.
    x, y, z = np.mgrid[
        -0.0015 : 0.0015 : complex(16 * n + 1),
        -0.00075 : 0.00075 : complex(12 * n + 1),
        -25e-6 : 25e-6 : complex(n + 1),
    ]
    cells = bricks(np.arange(x.size).reshape(x.shape))
    i, j, k = np.indices(cells.shape[:3])
    plate = (i >= 4 * n) & (i < 12 * n)
    bars = (j >= 6 * n - n) & (j < 6 * n + n)
    save(
        "torsionmirror",
        level,
        np.column_stack([x.ravel(), y.ravel(), z.ravel()]),
        cells[plate | bars],
        (abs(x) > 0.001499).ravel(),
        ((abs(x) < 0.000751) & (y >= -1e-12) & (z < -24.99e-6)).ravel(),
    )

# Neutral CAD masters in millimetres. Keep all support and load faces exposed.
gmsh.initialize()
gmsh.option.setNumber("General.Terminal", 0)
occ = gmsh.model.occ
try:
    for key in ("tractioncore", "torsionmirror", "windwheel"):
        gmsh.model.add(key)
        if key == "tractioncore":
            outer = occ.addCylinder(0, 0, -40, 0, 0, 80, 70)
            holes = [(3, occ.addCylinder(0, 0, -41, 0, 0, 82, 19))]
            for i in range(8):
                slot = occ.addCylinder(0, 0, -41, 0, 0, 82, 53, angle=np.pi / 8)
                plug = occ.addCylinder(0, 0, -42, 0, 0, 84, 36)
                cut, _ = occ.cut([(3, slot)], [(3, plug)])
                occ.rotate(cut, 0, 0, 0, 0, 0, 1, i * np.pi / 4)
                holes.extend(cut)
            occ.cut([(3, outer)], holes)
        elif key == "torsionmirror":
            plate = occ.addBox(-0.75, -0.75, -0.025, 1.5, 1.5, 0.05)
            bar = occ.addBox(-1.5, -0.125, -0.025, 3, 0.25, 0.05)
            occ.fuse([(3, plate)], [(3, bar)])
        else:
            wires = []
            for profile in blade_profiles[::4]:
                top = [occ.addPoint(*point) for point in profile[:, -1]]
                bottom = [occ.addPoint(*point) for point in profile[::-1, 0]]
                wires.append(
                    occ.addWire(
                        [
                            occ.addSpline(top),
                            occ.addLine(top[-1], bottom[0]),
                            occ.addSpline(bottom),
                            occ.addLine(bottom[-1], top[0]),
                        ]
                    )
                )
            blade = occ.addThruSections(wires, makeSolid=True)
            for i in (1, 2):
                occ.rotate(occ.copy(blade), 0, 0, 0, 0, 0, 1, i * 2 * np.pi / 3)

        occ.synchronize()
        assert len(gmsh.model.getEntities(3)) == (3 if key == "windwheel" else 1)
        gmsh.write(str(assets.parents[1] / "showcase/engineering" / f"{key}.step"))
        gmsh.model.remove()
finally:
    gmsh.finalize()
