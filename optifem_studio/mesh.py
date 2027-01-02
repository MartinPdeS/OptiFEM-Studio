"""3D mesh planning and the OptiFEM native membership interface.

The engine currently exposes overlap masks and exact edge numbering only
through native bindings. Keep those calls here, outside the study builder.
"""

import json
from pathlib import Path

import numpy as np
import OptiFEM
from OptiFEM import FunctionSpace, _native
from OptiFEM.scattering import _scattering_dofs
from ._inputs import _number
from .limits import MAX_LENGTH_UM
from .embedded import instance_mesh


HARDWARE = json.loads(Path(__file__).with_name("hardware.json").read_text())


def triple(*, values, low=-MAX_LENGTH_UM, high=MAX_LENGTH_UM):
    """Validate three Cartesian entries with inclusive bounds."""
    if not isinstance(values, list) or len(values) != 3:
        raise ValueError("Expected three Cartesian entries.")
    return np.array([_number(value=v, low=low, high=high) for v in values], dtype=float)


def scattering_size(*, mesh, active, order):
    """Count free Maxwell unknowns with the engine's exact numbering."""
    _, count = _scattering_dofs(points=mesh.points, cells=np.sort(mesh.cells, axis=1), active=active, order=order, local_order=True)
    return count


class HardwareSpace(FunctionSpace):
    """Use physical attachment and load patches on nonplanar hardware surfaces."""

    def __init__(self, *, design, stretch, patches=None, heated=None, cooled=None, regions=None, **kwargs):
        super().__init__(**kwargs)
        self.design = design
        self.stretch = stretch
        self.patches = patches or {}
        self.patch_names = HARDWARE[design]["faces"]
        self.regions = regions
        self.heated = heated
        self.cooled = cooled

    def face_indices(self, *, name):
        if name in self.patches:
            return np.flatnonzero(self.patches[name])
        if self.cooled is not None and name == "z_max":
            return np.flatnonzero(self.cooled[self.boundary_facets].all(axis=1))
        # Centroids in the reference STL coordinates, shifted to the Studio origin.
        if self.design == "ada" and name in ("y_min", "z_min"):
            centers = self.points[self.boundary_facets].mean(axis=1) * 1000 / self.stretch
            if name == "y_min":
                return np.flatnonzero(centers[:, 1] < -90)
            return np.flatnonzero((centers[:, 1] > 82) & (centers[:, 2] < -15))
        if self.design == "webb" and name == "y_min":
            return np.flatnonzero(self.points[self.boundary_facets, 1].mean(axis=1) < -0.030 * self.stretch[1])
        if self.design == "violin" and name == "x_min":
            return np.concatenate([super().face_indices(name="x_min"), super().face_indices(name="x_max")])
        return super().face_indices(name=name)


def fitted_mesh(*, extent, size, grid, spacing, mode, layers, order, solids, project, budget, resources, cache=None):
    """Fit the solids and return the mesh, membership masks, caps and targets.

    Geometry and target lengths are in micrometers on the Studio side.
    The returned FunctionSpace uses meters.
    """
    instances = project.get("bodyInstances")
    if instances is not None and not (
        (project.get("hardware") == "crm" and mode in ("fluid", "scattering"))
        or project.get("windTunnel") == "motorBike"
    ):
        raise ValueError("Reset fitted objects before changing to a body-only study.")
    if "hardware" in project:
        design = project["hardware"]
        spec = HARDWARE.get(design) if isinstance(design, str) else None
        if not spec or mode not in spec.get("studies", [spec["physics"]]) or solids:
            raise ValueError("Use the supplied hardware physics and topology.")
        stretch = np.asarray(size) / spec["size"]
        # Assets retain their native coordinates. Accept legacy project sizes
        # without rescaling saved simulations when the gallery defaults change.
        scales = [1, spec.get("referenceScale", 1)]
        if spec.get("embeddedBody"):
            scales.append(10000)
        if not any(np.all((stretch >= 0.25 * scale) & (stretch <= 4 * scale)) for scale in scales):
            raise ValueError("Keep each hardware dimension between 25% and 400% of its original size.")
        if any(
            project.get(key)
            for key in (
                "wallLayers",
                "featureSizing",
                "bisections",
                "topology",
                "equations",
                "windTunnel",
                "complianceLoad",
            )
        ):
            raise ValueError("This hardware uses fitted surfaces and fixed boundary assignments.")
        contacts = project.get("contacts", {})
        if "studies" in spec and mode in ("heat", "current", "static", "joule"):
            faces = spec["faces"]
            if project.get("analysis") or project.get("ac"):
                raise ValueError("Remove mechanical drives and AC excitation for fitted transport studies.")
            if not isinstance(contacts, dict) or set(contacts) - {"terminal", "ground"}:
                raise ValueError("Use named fitted surfaces for the contacts.")
            terminal, ground = contacts.get("terminal"), contacts.get("ground")
            if mode != "heat" and (terminal not in faces or ground not in faces or terminal == ground):
                raise ValueError("Choose different fitted surfaces for terminal and ground.")
            if mode in ("heat", "joule"):
                restraint = project.get("structural") or {}
                if (
                    not isinstance(restraint, dict)
                    or project.get("sink") not in faces
                    or restraint.get("clamp", faces[0]) not in faces
                    or "pressure" in restraint
                ):
                    raise ValueError("Choose fitted surfaces for the heat sink and restraint.")
        elif contacts:
            raise ValueError("This hardware uses fixed boundary assignments.")
        level = int(grid[0])
        if level not in (8, 10, 13, 17, 22) or not np.all(grid == level):
            raise ValueError("Select a supplied hardware mesh from Coarse through Ultra Fine.")
        control = project.get("solid", {})
        if (
            mode == "solid"
            and len(spec["faces"]) == 2
            and (
                control.get("clamp") != "y_min"
                or control.get("face") != "z_min"
                or control.get("order", 1) != 1
                or control.get("stop")
            )
        ):
            raise ValueError("Use the supplied support and load patches with linear tetrahedra.")
        if design == "violin" and (
            control.get("clamp") != "x_min" or project.get("analysis", {}).get("kind") != "modes"
        ):
            raise ValueError("The violin plate requires clamped neck vibration modes.")
        if (
            mode == "heat"
            and spec["faces"] == ["y_min"]
            and (project.get("sink") != "y_min" or project.get("structural", {}).get("clamp") != "y_min")
        ):
            raise ValueError("Use the supplied mount for cooling and restraint.")
        if design == "rover" and (project.get("sink") != "x_min" or project.get("electrodes") != "x"):
            raise ValueError("Use the two cut ends and the left thermal anchor.")
        path = Path(__file__).with_name("assets") / f"{design}-{level}.npz"
        with np.load(path, allow_pickle=False) as data:
            if "turbofan" in project:
                if (
                    design != "fanjet"
                    or project.get("structural", {}).get("clamp") != "z_max"
                    or project["bg"].get("q")
                ):
                    raise ValueError("Use the cooled shaft restraint and surface heating alone for the turbofan.")
            if "heated" in data and (
                project.get("sink") != "z_max"
                or (project.get("structural") and "turbofan" not in project)
                or project.get("transient")
            ):
                raise ValueError("Use steady conduction with the supplied cooling patches.")
            points = data["points"] * stretch
            cells = data["cells"]
            regions = data.get("regions")
            if instances is not None:
                points, cells, regions = instance_mesh(
                    points=points, cells=cells, regions=regions, size=size, grid=grid, instances=instances, budget=budget
                )
            if mode == "scattering":
                if not project.get("fittedRegions"):
                    raise ValueError("Assign the aircraft dielectric before solving.")
                # Supplied meshes have two absorbing intervals per side. Stretch
                # only the exterior, keeping each physical interface fixed.
                boundary = size * 0.5e-6
                if layers:
                    points += np.sign(points) * np.maximum(abs(points) - boundary, 0) * (layers / 2 - 1)
                else:
                    # Geometry-only callers request the physical box without PML.
                    inside = np.all(abs(points[cells].mean(axis=1)) < boundary, axis=1)
                    used, indices = np.unique(cells[inside], return_inverse=True)
                    points, cells, regions = points[used], indices.reshape(-1, 4), regions[inside]
            elif spec.get("embeddedBody"):
                # The two subdomains share the exact same triangulated interface.
                body = regions >= 0
                inside = np.all(abs(points[cells].mean(axis=1)) < size * 0.5e-6, axis=1)
                selected = (inside & ~body) if mode == "fluid" else body
                used, indices = np.unique(cells[selected], return_inverse=True)
                points, cells, regions = points[used], indices.reshape(-1, 4), regions[selected]
            if len(cells) > budget:
                raise ValueError(
                    f"Hardware mesh needs {len(cells):,} tetrahedra. Current limit is {budget:,}. Choose a coarser resolution or free memory."
                )
            mesh = HardwareSpace(
                design=design,
                stretch=stretch,
                points=points,
                cells=cells,
                patches={key[6:]: data[key] for key in data.files if key.startswith("patch_")},
                heated=data.get("heated"),
                cooled=data.get("cooled"),
                regions=regions,
            )
        if spec.get("embeddedBody") and mode != "scattering":
            mesh.source_nodes = used
            if mode == "fluid":
                # Exclude every tunnel wall, including the inlet and outlet.
                interior = np.all(abs(mesh.points) < size * 0.5e-6 * (1 - 1e-8), axis=1)
                mesh.object_facets = np.flatnonzero(interior[mesh.boundary_facets].all(axis=1))
        if design == "crm":
            if mode in ("scattering", "fluid"):
                mesh.patch_names = []
            else:
                # Mount below the wing root and load both outboard wings.
                x, y, z = (mesh.points[mesh.boundary_facets].mean(axis=1) * 1e6 / stretch).T
                mesh.patches["y_min"] = (abs(x) < 0.06) & (abs(y) < 0.018) & (z < 0)
                mesh.patches["z_min"] = (abs(y) > 0.12) & (x < 0.24)
        kind = project.get("analysis", {}).get("kind")
        if kind == "rotation" and not spec.get("shaft"):
            raise ValueError("Use a fitted solid with a shaft support for centrifugal loads.")
        if kind in ("swirlDrive", "axialStage"):
            if "bladeRoot" not in spec:
                raise ValueError("Use a fitted rotor with exposed blade surfaces for gas loads.")
            if not np.isclose(stretch[0], stretch[1]):
                raise ValueError("Keep the turbine circular by scaling X and Y equally.")
            # Replace the static tip patch
            # with the exposed blade skins for both display and loading.
            centers = mesh.points[mesh.boundary_facets].mean(axis=1)
            mesh.patches["z_min"] = np.linalg.norm(centers[:, :2], axis=1) > spec["bladeRoot"] * 1e-6 * stretch[0]
        return mesh, np.zeros(len(mesh.cells), dtype=np.int64), {}, []

    if "windTunnel" in project:
        if project["windTunnel"] != "motorBike" or mode != "fluid" or solids or list(size) not in ([10000, 4000, 4000], [5000000, 2000000, 2000000]):
            raise ValueError("Use the supplied motorcycle tunnel dimensions without additional solids.")
        if project.get("wallLayers") or project.get("featureSizing") or project.get("bisections"):
            raise ValueError("Choose a supplied motorcycle mesh instead of local sizing.")
        facets = {(16, 6, 6): 1200, (20, 8, 8): 2400, (25, 10, 10): 4400, (32, 13, 13): 6600, (40, 17, 17): 9200}.get(tuple(grid))
        if not facets:
            raise ValueError("Select a supplied motorcycle mesh from Coarse through Ultra Fine.")
        # Files contain the air only, in benchmark metres centred on the box.
        # Older projects use a 1:500 tunnel. Match the size stored in each project.
        path = Path(__file__).with_name("assets") / f"motorBike-{facets}.npz"
        with np.load(path, allow_pickle=False) as data:
            points, cells = data["points"] * (size[0] / 5e6), data["cells"]
            if instances is not None:
                points, cells, _ = instance_mesh(
                    points=points, cells=cells, size=size, grid=grid, instances=instances, budget=budget
                )
            mesh = FunctionSpace(points=points, cells=cells)
        if len(mesh.cells) > budget:
            raise ValueError(f"Motorcycle mesh needs {len(mesh.cells):,} tetrahedra and exceeds the limit of {budget:,}.")
        return mesh, np.zeros(len(mesh.cells), dtype=np.int64), {}, []

    scattering = mode == "scattering"
    sample = _native.Sample(extent * 1e-6, -(extent if scattering else size) * 0.5e-6)
    features = project.get("featureSizing", False)
    wall = project.get("wallLayers")
    scalar = mode in ("heat", "current", "static", "joule")
    if type(features) is not bool:
        raise ValueError("Choose automatic feature sizing on or off.")
    if scalar and (features or wall is not None):
        if features:
            sample.feature_sizing(3, float(min(spacing)) * 0.04e-6)
        if wall is not None:
            if not isinstance(wall, dict) or wall.get("face") not in {a + side for a in "xyz" for side in ("_min","_max")} or type(wall.get("count")) is not int or not 1 <= wall["count"] <= 12:
                raise ValueError("Choose a domain face and 1–12 wall layers.")
            first = _number(value=wall.get("first"),low=1e-9,high=1e4)
            sample.boundary_layers(wall["face"], first * 1e-6, wall["count"], 1.4)
    planes = [size[2] * 0.5e-6] if layers else []
    # Scale feature targets with the linear resolution relative to Studio's Normal grid.
    normal_count = 216 if scattering else 5 * 5 * 20 if mode == "wave" else 16 * 12 * 10
    local_scale = np.cbrt(normal_count / np.prod(grid))
    # Maxwell already resolves the longitudinal direction with many short intervals.
    base_target = max(spacing) * (1 if mode == "wave" else 0.8)
    targets = []
    caps = {}
    profiles = []
    for i, s in enumerate(solids):
        name = str(i)
        center = triple(values=s["center"])
        radii = triple(values=s["size"], low=1e-6) / 2
        angle = np.deg2rad(_number(value=s.get("angle", 0), low=-360, high=360))
        cosine, sine = np.cos(angle), np.sin(angle)
        rotation = np.array([[cosine, -sine, 0], [sine, cosine, 0], [0, 0, 1]])
        extent_xy = abs(rotation) @ radii if s["kind"] in ("box", "extrusion") else radii
        if np.any(np.abs(center) + extent_xy > size / 2 + np.maximum(1e-10, size * 1e-13)):
            raise ValueError("Keep each solid inside the physical domain.")
        if scattering and np.any(np.abs(center) + extent_xy >= size / 2):
            raise ValueError("Leave background around the scatterer on all six sides.")
        lower = np.maximum(center - extent_xy, -size / 2)
        upper = np.minimum(center + extent_xy, size / 2)
        kind = s["kind"]
        requested = _number(value=s.get("meshSize", 0), low=0, high=MAX_LENGTH_UM)
        target = 0
        if s.get("revolved"):
            if kind != "extrusion" or radii[0] != radii[1] or angle:
                raise ValueError("Revolve a profile around Z with equal X and Y diameters.")
            sample.add_footprint(name, lower * 1e-6, upper * 1e-6, [])
            target = min(radii) / 2
        elif kind == "box" and abs(sine * cosine) > 1e-12:
            sample.add_solid(name, "box", center * 1e-6, radii * 1e-6, rotation)
            target = min(radii) / 2
        elif kind == "box":
            sample.add_box(name, lower * 1e-6, (upper - lower) * 1e-6)
        elif kind == "sphere" and radii[0] == radii[1] == radii[2]:
            sample.add_sphere(name, center * 1e-6, radii[0] * 1e-6)
            target = radii[0] / 3
        elif kind == "extrusion" or (kind == "cylinder" and radii[0] == radii[1]):
            polygon = []
            if kind == "extrusion":
                vertices = np.asarray(s["points"], dtype=float)
                if vertices.ndim != 2 or vertices.shape[1] != 2 or not 3 <= len(vertices) <= 32 or not np.all(abs(vertices) <= 0.5):
                    raise ValueError("Use 3–32 polygon vertices in the normalized footprint.")
                polygon = (center[:2] + (2 * vertices * radii[:2]) @ rotation[:2, :2].T) * 1e-6
                if lower[2] == -size[2] / 2 and upper[2] == size[2] / 2:
                    profiles.append(polygon)
            sample.add_footprint(name, lower * 1e-6, upper * 1e-6, polygon)
            caps[i] = (lower[2], upper[2])
            planes.extend(z * 1e-6 for z in caps[i] if abs(z) < size[2] / 2)
            target = min(radii[:2]) / (1 if mode == "wave" else 2)
            if scalar and features and kind == "cylinder":
                sag = min(float(min(spacing))*0.04, radii[0]*0.5)
                chord = 2*np.sqrt(sag*(2*radii[0]-sag))
                sample.refine_interface(name, chord*1e-6/1.45, 0, chord*1e-6)
        else:
            raise ValueError("Check primitive type and diameters.")
        if scattering and target:
            # Resolve the shorter local material wavelength as well as curvature.
            local_index = _number(value=s["mat"]["n"], low=1e-12, high=100) if s["op"] == "layer" else 1
            wavelength = _number(value=project["wavelength"], low=0.001, high=MAX_LENGTH_UM)
            if order == 2:
                target *= 1.8
            base_target = min(max(spacing) * (0.9 if order == 2 else 0.5), wavelength / (local_index * (6 if order == 2 else 8)))
        target = requested or min(target * local_scale, base_target)
        targets.append(float(target))
        if target:
            sample.refine_region(name, target * 1e-6, 0)
    if (
        mode == "solid" and project.get("solid", {}).get("freestanding")
        and profiles and len(profiles) == len(solids) and all(s["op"] == "layer" for s in solids)
    ):
        # Sweep a conforming section for through-cut profiles. A sampled volume
        # can lose narrow ligaments or join opposite sides of a slot.
        from OptiFEM.core.planar import fill_planar

        limit = budget // (3 * int(grid[2]))
        pitch = min(*targets, *spacing[:2]) * 1e-6
        nodes, segments, seeds = {}, set(), {}
        # Merge shared profile vertices to the same relative precision at every scale.
        digits = int(10 - np.floor(np.log10(max(size[:2]) * 1e-6)))
        for i, outline in enumerate(profiles):
            # A point just inside the first edge works even for concave profiles.
            edges = np.roll(outline, -1, axis=0) - outline
            signed = np.sum(outline[:, 0] * edges[:, 1] - outline[:, 1] * edges[:, 0])
            inward = np.array([-edges[0, 1], edges[0, 0]]) * np.sign(signed)
            seeds[str(i)] = outline[:2].mean(axis=0) + inward * 1e-5
            ids = []
            for start, edge in zip(outline, edges):
                count = max(1, int(np.ceil(np.linalg.norm(edge) / pitch - 1e-8)))
                if count > limit or len(nodes) > limit:
                    raise ValueError("Increase the spacing of the extruded profiles.")
                for point in start + np.arange(count)[:, None] * edge / count:
                    key = tuple(np.round(point, digits))
                    ids.append(nodes.setdefault(key, len(nodes)))
            segments.update(tuple(sorted(pair)) for pair in zip(ids, ids[1:] + ids[:1]))
        xy, triangles, labels = fill_planar(
            points=list(nodes), segments=sorted(segments), regions=seeds, spacing=pitch, max_cells=limit
        )
        heights = np.linspace(-size[2] / 2, size[2] / 2, grid[2] + 1) * 1e-6
        stack = OptiFEM.TetrahedralMesh.extrude(
            points=xy, triangles=triangles, heights=heights, labels=labels, names=list(seeds)
        )
        return FunctionSpace(points=stack.points, cells=stack.cells), 1 << stack.labels, caps, targets
    if scalar and features and caps:
        # Keep thin extrusions and gaps between caps resolved in z only.
        # Subdivide consecutive intervals to avoid extra cuts near shared ends.
        cuts = np.unique([-size[2]/2, size[2]/2, *(z for pair in caps.values() for z in pair)])
        for start,end in zip(cuts[:-1],cuts[1:]):
            if 0 < end-start < 3*spacing[2]:
                planes.extend((start+(end-start)*i/3)*1e-6 for i in (1,2))
    if (
        scalar and features and not wall and caps and len(caps) == len(solids)
        and all(item["kind"] == "cylinder" for item in solids)
    ):
        # A constrained section can be swept through all cap planes with
        # shared diagonals. Nested or intersecting profiles need Boolean fitting.
        ends = np.sort([-size[2] / 2, size[2] / 2, *(z * 1e6 for z in planes)])
        ends = ends[np.r_[True, np.diff(ends) > 64 * np.finfo(float).eps * size[2]]]
        counts = np.maximum(1, np.ceil(np.diff(ends) / spacing[2] - 1e-10)).astype(int)
        limit = budget // (3 * int(counts.sum()))
        if limit < 1:
            raise ValueError(f"Too many axial layers for the budget of {budget:,} tetrahedra.")
        centers = np.asarray([item["center"][:2] for item in solids]) * 1e-6
        radii = np.asarray([item["size"][:2] for item in solids]) * 0.5e-6
        lateral = float(min(spacing[:2])) * 1e-6
        # The axial partition and material properties can change without
        # invalidating the cross section. Retain one per worker.
        key = (tuple(size[:2]), centers.tobytes(), radii.tobytes(), lateral, tuple(targets))
        try:
            if cache is not None and cache.get("sectionKey") == key:
                section = cache["sectionMesh"]
                if len(section.cells) > limit:
                    raise ValueError("Section exceeds the updated budget.")
            else:
                section = OptiFEM.inclusion_mesh(
                    size=size[:2] * 1e-6, centers=centers, radii=radii, spacing=lateral,
                    targets=np.asarray(targets) * 1e-6, max_triangles=limit,
                )
                if cache is not None and section is not None:
                    cache.update(sectionKey=key, sectionMesh=section)
        except ValueError as error:
            if "budget" in str(error).lower():
                raise ValueError(f"Increase local spacing to stay within {budget:,} tetrahedra.") from error
            raise
        if section is not None:
            heights = np.concatenate([*(np.linspace(a, b, n, endpoint=False) for a,b,n in zip(ends[:-1],ends[1:],counts)), ends[-1:]])
            stack = OptiFEM.TetrahedralMesh.extrude(points=section.points,triangles=section.cells,heights=heights * 1e-6,labels=section.cell_labels,names=section.region_names)
            masks = np.left_shift(1, stack.labels) >> 1
            return FunctionSpace(points=stack.points,cells=stack.cells), masks, caps, targets
    if scattering:
        # Force mesh planes at both ends of each physical axis.
        sample.add_box("physical", -size * 0.5e-6, size * 1e-6)
    try:
        # Preserve port grids. Solid smoothing is opt-in and precedes refinement.
        passes = 0
        if scalar and (features or any(targets)):
            passes = 2 if features or caps else 1
        if mode == "solid" and project.get("solid", {}).get("smooth"):
            passes = 2
        native, memberships = sample.mesh_memberships(spacing * 1e-6, budget, planes, workers=project.get("workers", 1), passes=passes)
    except OverflowError as error:
        if scattering:
            raise ValueError(
                f"Mesh preview exceeds {budget:,} tetrahedra under the {resources.limit:,} MiB RAM budget. Increase local spacing or raise the RAM share."
            ) from error
        raise ValueError(f"Reduce mesh intervals or increase local spacing to stay within {budget:,} tetrahedra.") from error
    mesh = FunctionSpace._from_native(space=native)
    return mesh, memberships, caps, targets
