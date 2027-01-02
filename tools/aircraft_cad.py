"""Rebuild the NASA Common Research Model scattering meshes with Gmsh and PyVista.

Requires SciPy and PyMeshLab 2025.7.post1 for surface reconstruction.
Pass DPW4_wbt_ih+0_n+p_v04.stp from NASA's High Speed CRM Geometry page
https://www.nasa.gov/common_research_model/high-speed-crm/geometry/
Wing/Body/Nacelle/Pylon/Tail = 0 deg, STP. NASA supplies the positive half.
"""

import argparse
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory

import gmsh
import numpy as np
import pyvista as pv
import pymeshlab as ml
from scipy import ndimage

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("step", type=Path)
args = parser.parse_args()
if (
    hashlib.sha256(args.step.read_bytes()).hexdigest()
    != "a9c277c7aac8aaaedef494aca824b0d4cbdc837c752238a383831f8c455deedd"
):
    parser.error("Use the original DPW4 v04 STEP file")
assets = Path(__file__).resolve().parents[1] / "optifem_studio/assets"
gmsh.initialize()
gmsh.option.setNumber("General.NumThreads", 1)
gmsh.option.setNumber("General.Verbosity", 1)
occ = gmsh.model.occ
mesh = gmsh.model.mesh
occ.importShapes(str(args.step))
occ.synchronize()
gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 24)
gmsh.option.setNumber("Mesh.MeshSizeMax", 650)
gmsh.option.setNumber("Mesh.MeshSizeMin", 55)
mesh.generate(2)
with TemporaryDirectory() as folder:
    path = str(Path(folder) / "crm.stl")
    gmsh.write(path)
    half = pv.read(path).clean(tolerance=1, absolute=True).triangulate()
# Centre the fuselage in the optical cell and scale the nose-to-tail length to 0.8 µm.
points = half.points.astype(float)
points[np.abs(points[:, 1]) < 1, 1] = 0
points -= [(points[:, 0].max() + points[:, 0].min()) / 2, 0, 3900]
half.points = points * (0.8 / np.ptp(points[:, 0]))
aircraft = half.merge(half.flip_y(point=(0, 0, 0))).clean()
skin = half.decimate_pro(0.7).compute_normals(auto_orient_normals=True)
triangles = skin.points[skin.faces.reshape(-1, 4)[:, 1:]]
full = np.concatenate((triangles, triangles[:, ::-1] * [1, -1, 1]))
full.astype("<f4").tofile(assets / "crm.f32")
gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 0)
gmsh.option.setNumber("Mesh.MeshSizeMin", 0)
gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)

# Seal open CAD seams on a 1 nm lattice. The 5 voxel closing and smoothing
# approximate thin trailing edges while retaining the two nacelle passages.
# Rasterize along three axes to suppress streaks at open STEP seams.
dims = np.array([821, 751, 131])
votes = np.zeros(dims, dtype=np.uint8)
for order in [(0, 1, 2), (1, 2, 0), (2, 0, 1)]:
    surface = aircraft.copy()
    surface.points = aircraft.points[:, order] * 1000
    shape = dims[list(order)]
    grid = pv.ImageData(dimensions=shape, origin=-(shape - 1) / 2)
    mask = surface.voxelize_binary_mask(reference_volume=grid)
    votes += mask.active_scalars.reshape(shape, order="F").transpose(np.argsort(order)).astype(np.uint8)

occupancy = (votes >= 2).astype(np.float32)
occupancy = (occupancy + occupancy[:, ::-1, :]) * 0.5
filtered = ndimage.gaussian_filter(occupancy, 1.3)[::2, ::2, ::2]
dims = np.array(filtered.shape)
grid = pv.ImageData(dimensions=dims, spacing=(2, 2, 2), origin=-(dims - 1))
closed = ndimage.binary_closing(filtered > 0.24, iterations=5)
closed = ndimage.binary_fill_holes(closed)
grid["solid"] = ndimage.gaussian_filter(closed.astype(np.float32), 1.6).ravel(order="F")
skin = grid.contour([0.29], method="marching_cubes").extract_largest().triangulate().clean()
skin = skin.decimate_pro(0.75, preserve_topology=True, splitting=False).smooth_taubin(n_iter=20, pass_band=0.15)
skin = skin.decimate(0.82, volume_preservation=True).smooth_taubin(n_iter=20, pass_band=0.15)
for level, count, spacing in [(8, 1500, 240), (10, 1800, 190), (13, 2500, 128), (17, 3400, 130), (22, 5700, 105)]:
    gmsh.clear()
    radius = 600 + 2400 / level
    outer = occ.addBox(-radius, -radius, -radius, 2 * radius, 2 * radius, 2 * radius)
    inner = occ.addBox(-600, -600, -600, 1200, 1200, 1200)
    occ.synchronize()
    loops = []
    for box in (inner, outer):
        faces = gmsh.model.getBoundary([(3, box)], oriented=False)
        loops.append(gmsh.model.geo.addSurfaceLoop([t for _, t in faces]))
    occ.remove([(3, inner), (3, outer)], recursive=False)
    occ.synchronize()
    # Equalize spacing across the cylindrical fuselage. Leave the thin wing
    # and nacelle edges under curvature-sensitive decimation.
    ms = ml.MeshSet()
    ms.add_mesh(ml.Mesh(skin.points, skin.faces.reshape(-1, 4)[:, 1:]))
    ms.meshing_decimation_quadric_edge_collapse(
        targetfacenum=count,
        qualitythr=0.9,
        preservetopology=True,
        preservenormal=True,
        planarquadric=True,
        planarweight=0.01,
    )
    ms.compute_selection_by_condition_per_face(condselect="(abs(y0)<76) && (abs(y1)<76) && (abs(y2)<76)")
    ms.meshing_isotropic_explicit_remeshing(
        selectedonly=True,
        iterations=6,
        targetlen=ml.PureValue((700000 / count) ** 0.5),
        maxsurfdist=ml.PureValue(2.0),
        featuredeg=45,
    )
    b = ms.current_mesh()
    body = pv.PolyData.from_regular_faces(b.vertex_matrix(), b.face_matrix())
    body = body.smooth(n_iter=4, relaxation_factor=0.13)
    if body.n_open_edges or body.n_points - body.n_cells // 2 != -2:
        raise ValueError(f"Expected a closed airframe with two engine passages at level {level}")
    # Reuse the same discrete surface for the solid and air volumes.

    tag = gmsh.model.addDiscreteEntity(2)
    mesh.addNodes(2, tag, np.arange(1, body.n_points + 1), body.points.flatten())
    mesh.addElementsByType(tag, 2, [], (body.faces.reshape(-1, 4)[:, 1:] + 1).flatten())
    geo = gmsh.model.geo
    wall = geo.addSurfaceLoop([tag])
    solid = geo.addVolume([wall])
    geo.addVolume([loops[0], wall])
    geo.addVolume([loops[1], loops[0]])
    geo.synchronize()
    gmsh.option.setNumber("Mesh.MeshSizeMax", spacing)
    mesh.generate(3)
    ids, xyz, _ = mesh.getNodes()
    xyz = xyz.reshape(-1, 3)
    indices = np.zeros(ids.max() + 1, dtype=int)
    indices[ids] = np.arange(len(ids))
    tags, nodes = mesh.getElementsByType(4)
    cells = indices[nodes].reshape(-1, 4)
    material = np.isin(tags, mesh.getElementsByType(4, solid)[0])
    # Check the volume of the tetrahedra against the closed skin.
    if not material.any() or not np.isclose(
        mesh.getElementQualities(tags[material], "volume").sum(), body.volume, rtol=1e-5
    ):
        raise ValueError(f"Aircraft volume mismatch at level {level}")
    physical = (abs(xyz[cells].mean(axis=1)) < 600).all(axis=1)
    print(level, len(cells), physical.sum(), material.sum(), flush=True)
    np.savez_compressed(
        assets / f"crm-{level}.npz",
        points=xyz * 1e-9,
        cells=cells.astype(np.int32),
        regions=material.astype(np.int8) - 1,
    )
gmsh.finalize()
