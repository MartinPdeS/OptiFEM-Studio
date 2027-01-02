"""Rebuild air around rigid instances of a fitted boundary, retaining its exact facets."""

from threading import Lock

import numpy as np
from OptiFEM import FunctionSpace

_lock = Lock()


def instance_mesh(*, points, cells, size, grid, instances, budget, regions=None):
    """Reuse the original box, dielectric and absorbing meshes. Only air changes."""
    if not isinstance(instances, list) or not 1 <= len(instances) <= 4:
        raise ValueError("Choose one to four fitted objects.")
    try:
        import gmsh
    except (ImportError, OSError) as exc:
        raise ValueError("Install the Studio CAD extra for fitted object transforms, or reset the objects.") from exc

    # Work in units of the longest side to keep geometric tolerances independent of scale.
    length = max(size) * 1e-6
    half = size * 0.5e-6 / length
    points = points / length
    inside = np.all(abs(points[cells].mean(axis=1)) < half, axis=1)
    body = regions >= 0 if regions is not None else np.zeros(len(cells), dtype=bool)
    ids, local = np.unique(cells[inside & ~body], return_inverse=True)
    air = FunctionSpace(points=points[ids], cells=local.reshape(-1, 4))
    facets = ids[air.boundary_facets]
    internal = (abs(points[facets]) < half * (1 - 1e-8)).all(axis=(1, 2))
    shells = []
    fixed = []
    coordinates = []
    bounds = []
    for index, instance in enumerate([None, *instances]):
        triangles = facets[internal if index else ~internal]
        retained = cells[body if index else ~inside]
        nodes = np.unique(np.concatenate([triangles.ravel(), retained.ravel()]))
        offset = sum(map(len, coordinates))
        xyz = points[nodes]
        if index:
            if not isinstance(instance, dict):
                raise ValueError("Invalid fitted object.")
            shift = np.asarray(instance.get("offset"), dtype=float)
            angle, scale = instance.get("angle"), instance.get("scale")
            if (
                shift.shape != (3,)
                or not np.isfinite(shift).all()
                or not isinstance(angle, (int, float))
                or not -360 <= angle <= 360
                or not isinstance(scale, (int, float))
                or not 0.1 <= scale <= 3
            ):
                raise ValueError("Check object position, rotation and scale.")
            c, s = np.cos(np.deg2rad(angle)), np.sin(np.deg2rad(angle))
            xyz = xyz @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) * scale + shift * 1e-6 / length
            if np.any(abs(xyz) >= half * (1 - 1e-6)):
                raise ValueError("Keep the fitted object inside the domain with air on all sides.")
            lo, hi = xyz.min(axis=0), xyz.max(axis=0)
            if any(np.all(hi >= a) and np.all(lo <= b) for a, b in bounds):
                raise ValueError("Separate the bounding boxes of the fitted objects before meshing.")
            bounds.append((lo, hi))
        coordinates.append(xyz)
        shells.append(np.searchsorted(nodes, triangles) + offset)
        fixed.append(np.searchsorted(nodes, retained) + offset)
    xyz = np.concatenate(coordinates)
    if sum(map(len, fixed)) + sum(map(len, shells)) // 4 > budget:
        raise ValueError("Fitted copies exceed the mesh budget. Choose a coarser mesh.")
    with _lock:
        if gmsh.isInitialized():
            raise ValueError("Finish the current CAD operation before remeshing.")
        gmsh.initialize(readConfigFiles=False, interruptible=False)
        try:
            gmsh.option.setNumber("General.Terminal", 0)
            gmsh.option.setNumber("General.NumThreads", 1)
            gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)
            gmsh.option.setNumber("Mesh.MeshSizeMax", 1 / max(grid))
            gmsh.option.setNumber("Mesh.MeshOnlyEmpty", 1)
            gmsh.option.setNumber("Mesh.Renumber", 0)
            model = gmsh.model
            model.add("air")
            loops = []
            for triangles in shells:
                tag = model.addDiscreteEntity(2)
                nodes = np.unique(triangles)
                model.mesh.addNodes(2, tag, nodes + 1, xyz[nodes].ravel())
                model.mesh.addElementsByType(tag, 2, [], triangles.ravel() + 1)
                loops.append(model.geo.addSurfaceLoop([tag]))
            model.geo.addVolume(loops)
            model.geo.synchronize()
            model.mesh.generate(3)
            tags, coords, _ = model.mesh.getNodes()
            tetra = model.mesh.getElementsByType(4)[1].reshape(-1, 4)
        except Exception as exc:
            raise ValueError("Cannot fit the air mesh. Increase clearance or reset the objects.") from exc
        finally:
            gmsh.finalize()
    if not len(tetra) or len(tetra) + sum(map(len, fixed)) > budget:
        raise ValueError("Remeshed air is empty or over budget. Choose a coarser mesh.")
    # Tags on both sides of each interface must agree, including after optimization.
    order = np.argsort(tags)
    tags = tags[order]
    coords = coords.reshape(-1, 3)[order]
    joined = np.unique(np.concatenate(shells))
    positions = np.searchsorted(tags, joined + 1)
    if (
        np.any(positions >= len(tags))
        or not np.array_equal(tags[positions], joined + 1)
        or not np.allclose(coords[positions], xyz[joined], rtol=0, atol=1e-10)
    ):
        raise ValueError("Air mesh moved a shared interface.")
    remap = np.empty(len(tags), dtype=int)
    remap[positions] = joined
    added = ~np.isin(tags, joined + 1)
    remap[added] = len(xyz) + np.arange(added.sum())
    points = np.concatenate([xyz, coords[added]]) * length
    air_cells = remap[np.searchsorted(tags, tetra)]
    ids, local = np.unique(air_cells, return_inverse=True)
    actual = ids[FunctionSpace(points=points[ids], cells=local.reshape(-1, 4)).boundary_facets]
    if set(map(tuple, np.sort(actual, axis=1))) != set(map(tuple, np.sort(np.concatenate(shells), axis=1))):
        raise ValueError("Air mesh changed a shared facet. Try a different mesh density.")
    result = np.concatenate([air_cells, *fixed])
    labels = np.full(len(result), -1, dtype=int)
    labels[len(air_cells) + len(fixed[0]) :] = 0
    return points, result, labels
