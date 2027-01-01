"""Translate Studio solid groups into temporary OpenCASCADE assemblies."""

import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from OptiFEM import CAD
from ._inputs import _number
from .mesh import triple
from .step_meshing import _mesh_request, preflight


def inspect_assembly(*, items, export=False, study=None):
    """Check layer interference or serialize STEP without accepting filesystem paths.

    Parameters
    ----------
    items : list of dict
        Ordered Studio solids with sizes and centers in micrometres.
    study : dict, optional
        Planar end loading and interface laws for a separate assembly test.
    export : bool
        Write STEP coordinates in millimetres when true.

    Returns
    -------
    dict or bytes
        Part names, volumes in µm³ and positive overlaps, or STEP contents.
        The background, material assignments and solver settings are excluded.
    """
    if not isinstance(items, list) or not 1 <= len(items) <= 24 or not all(isinstance(item, dict) for item in items):
        raise ValueError("Choose 1–24 solids.")
    groups = []
    names = []
    try:
        with CAD() as cad:
            for item in items:
                center = triple(values=item["center"])
                size = triple(values=item["size"], low=1e-6)
                lower = center - size / 2
                angle = np.deg2rad(_number(value=item.get("angle", 0), low=-360, high=360))
                kind = item["kind"]
                if kind == "box":
                    part = [cad.occ.addBox(*lower, *size)]
                elif kind == "cylinder" and size[0] == size[1]:
                    part = [cad.occ.addCylinder(center[0], center[1], lower[2], 0, 0, size[2], size[0] / 2)]
                elif kind == "sphere" and np.all(size == size[0]):
                    part = [cad.occ.addSphere(*center, size[0] / 2)]
                elif kind == "extrusion":
                    outline = np.asarray(item["points"], float)
                    if outline.ndim != 2 or outline.shape[1] != 2 or not 3 <= len(outline) <= 32 or not np.all(abs(outline) <= 0.5):
                        raise ValueError("Use 3–32 points inside the sketch.")
                    if item.get("revolved"):
                        points = center + np.column_stack(((outline[:, 0] + 0.5) * size[0] / 2, np.zeros(len(outline)), outline[:, 1] * size[2]))
                        part = cad.revolve(surface=cad.profile(points=points), origin=center)
                    else:
                        points = np.column_stack((center[:2] + outline * size[:2], np.full(len(outline), lower[2])))
                        part = cad.extrude(surface=cad.profile(points=points), vector=(0, 0, size[2]))
                else:
                    raise ValueError("Use boxes, circular cylinders, spheres or extrusions.")
                if angle:
                    cad.occ.rotate([(3, tag) for tag in part], *center, 0, 0, 1, angle)
                op = item["op"]
                if op == "layer":
                    groups.append(part)
                    names.append(str(item["name"])[:100])
                elif groups and op in ("union", "subtract", "intersect"):
                    groups[-1] = cad.combine(first=groups[-1], second=part, operation={"union": "union", "subtract": "difference", "intersect": "intersection"}[op])
                else:
                    raise ValueError("Start each group with a layer.")
                if not groups[-1]:
                    raise ValueError("A Boolean operation left an empty part.")
            if export:
                with TemporaryDirectory() as directory:
                    path = Path(directory) / "assembly.step"
                    cad.export_step(path=path)
                    return path.read_bytes()
            volumes = [sum(cad.occ.getMass(3, tag) for tag in group) for group in groups]
            report = dict(names=names, volumes=volumes, overlaps=cad.interferences(groups=groups))
            report["contacts"] = cad.contact_areas(groups=groups)
            if study is not None:
                from OptiFEM.contact import solve_contact

                if not isinstance(study, dict) or report["overlaps"] or not report.get("contacts"):
                    raise ValueError("Use touching components without volume overlaps.")
                pairs = [(i, j) for i, j, _ in report["contacts"]]
                laws = dict(zip(pairs, study["laws"], strict=True))
                regions = {f"part{i:02}": group for i, group in enumerate(groups)}
                extent = max(np.cbrt(sum(volumes)), max(max(item["size"]) for item in items))
                spacing = extent / 5
                sizes = {f"part{i:02}": spacing / 2 for pair in pairs for i in pair} if study.get("refine") else {}
                space = cad.mesh(regions=regions, spacing=spacing, sizes=sizes, curvature=14)
                if len(space.points) > 12000:
                    raise ValueError("Simplify the solids or switch off contact refinement for this direct solve.")
                if [space.region_names[i] for i in np.unique(space.cell_labels)] != list(regions):
                    raise ValueError("Unable to match the meshed components to the assembly.")
                solution = solve_contact(space=space, physics=study["physics"], properties=study["properties"],
                                         interfaces=laws, axis=study["axis"], load=study["load"], slide=study["slide"])
                report["solution"] = dict(reaction=solution["reaction"], cells=len(space.cells),
                                          flux=[solution["interfaces"].get(pair) for pair in pairs])
            return report
    except (ImportError, OSError) as error:
        raise ValueError("Assembly tools require the optional OptiFEM[cad] installation.") from error
    except (ValueError, TypeError, KeyError, RuntimeError):
        raise
    except Exception as error:
        raise ValueError(f"OpenCASCADE could not build the assembly: {error}") from error


def _editable_box(cad, part):
    """Recognize the complete edge graph of a Cartesian cuboid without fitting.

    OCC bounding boxes include a modeling tolerance, so read actual vertices.
    The only coordinate tolerance below covers floating-point roundoff.
    """
    faces = part["faces"]
    if len(faces) != 6 or any(face["kind"] not in ("Plane", "BSpline surface") or face["edge_count"] != 4 for face in faces):
        return None
    model = cad.model
    edges = set(model.getBoundary([(2, face["tag"]) for face in faces], combined=False, oriented=False))
    if len(edges) != 12 or any(model.getType(*edge) not in ("Line", "BSpline") for edge in edges):
        return None
    links = [model.getBoundary([edge], combined=False, oriented=False) for edge in edges]
    vertices = sorted({point for link in links for point in link})
    if len(vertices) != 8 or any(len(link) != 2 for link in links):
        return None
    points = np.asarray([model.getValue(*point, []) for point in vertices], float) * (cad.unit * 1e6)
    if not np.all(np.isfinite(points)):
        return None
    low, high = points.min(axis=0), points.max(axis=0)
    size = high - low
    center = low + size / 2
    tol = 64 * np.finfo(float).eps * np.max(abs(points))
    if np.min(size) <= 2 * tol:
        return None
    bits = points > center
    if np.any(abs(points - np.where(bits, high, low)) > tol):
        return None
    corners = dict(zip(vertices, bits @ [1, 2, 4], strict=True))
    if len(set(corners.values())) != 8:
        return None
    pairs = {tuple(sorted((corners[a], corners[b]))) for a, b in links}
    if len(pairs) != 12 or any(a ^ b not in (1, 2, 4) for a, b in pairs):
        return None
    # OCC unit conversion can write straight lines and planes as splines.
    # Require chord-length edges and the planar area of each rectangular loop.
    for edge, (a, b) in zip(edges, links, strict=True):
        axis = int(corners[a] ^ corners[b]).bit_length() - 1
        length = cad.occ.getMass(*edge) * (cad.unit * 1e6)
        if not np.isclose(length, size[axis], rtol=1e-11, atol=tol):
            return None
    planes = set()
    for face in faces:
        tag = face["tag"]
        boundary = model.getBoundary([(2, tag)], combined=False, oriented=False)
        loop = {corners[v] for edge in boundary for v in model.getBoundary([edge], combined=False, oriented=False)}
        if len(loop) != 4:
            return None
        fixed = [axis for axis in range(3) if len({(v >> axis) & 1 for v in loop}) == 1]
        if len(fixed) != 1:
            return None
        axis = fixed[0]
        planes.add((axis, (min(loop) >> axis) & 1))
        if not np.isclose(face["area_m2"] * 1e12, size.prod() / size[axis], rtol=1e-11, atol=0):
            return None
        if face["kind"] != "Plane":
            u, v = np.linspace(*model.getParametrizationBounds(2, tag), 5).T
            uv = np.stack(np.meshgrid(u, v), axis=-1).ravel()
            normals = np.asarray(model.getNormal(tag, uv)).reshape(-1, 3)
            if not np.allclose(abs(normals), np.eye(3)[axis], rtol=0, atol=1e-11):
                return None
    if len(planes) != 6:
        return None
    if not np.isclose(size.prod(), part["volume_m3"] * 1e18, rtol=1e-9, atol=0):
        return None
    if np.any(abs(center - np.asarray(part["center_m"]) * 1e6) > tol + 1e-9 * size):
        return None
    return dict(center=center.tolist(), size=size.tolist())


def _mesh_data(result, names, thermal, args, attempts):
    """Return labelled SI tetrahedra and the checks on the actual mesh."""
    checked = result.intersections_checked
    if (args.get("strict") or args.get("intersections")) and not checked:
        raise ValueError("The engine did not confirm global intersection checks.")
    if args.get("strict") and any(not 0 < (p.deviation_bound_m or 0) <= args["max_deviation"] for p in result.parts.values()):
        raise ValueError("The engine did not confirm the requested trimmed face bounds.")
    mesh = result.space
    ids = {name:i for i, name in enumerate(names, 1)}
    lookup = np.array([ids.get(name, 0) for name in mesh.region_names])
    labels = lookup[mesh.cell_labels]
    if set(labels) != set(ids.values()):
        raise ValueError("Missing or unexpected STEP region. Check the original solids.")
    parts = [result.parts[name] for name in names]
    data = dict(
        points=mesh.points.tolist(), cells=mesh.cells.tolist(), labels=labels.tolist(), minimum=result.minimum_ratio,
        attempts=attempts, intersections=checked, limit=args["max_deviation"]*1e9,
        contacts=[[ids[a], ids[b], area*1e12] for (a,b), area in result.contact_areas.items()],
        parts=[dict(cells=p.tetrahedra, volume=p.mesh_volume*1e18, error=p.relative_error*100,
                    areaError=p.worst_face_area_error*100, deviation=p.sampled_deviation*1e9,
                    bound=p.deviation_bound_m*1e9 if args.get("strict") else None) for p in parts],
    )

    if thermal:
        from OptiFEM.cad_conduction import solve_cad_conduction

        if len(thermal["k"]) != len(names):
            raise ValueError("Supply a conductivity for each solid.")
        solution = solve_cad_conduction(mesh=mesh, conductivity=dict(zip(names, thermal["k"], strict=True)),
                                        axis=thermal["axis"], start=thermal["start"], end=thermal["end"])
        data["thermal"] = dict(values=solution.values.tolist(), heat=float(solution.heat_W),
                               resistance=float(solution.resistance_K_W), imbalance=float(solution.imbalance),
                               activeNodes=solution.active_nodes)
    return data


def inspect_step(*, source, settings=None, thermal=None):
    """Inspect untouched STEP geometry and optionally fit a fresh, labelled mesh."""
    try:
        from OptiFEM.cad_import import checked_import

        with checked_import(path=source, unit=1e-3, heal_tolerance=None) as model:
            if not model.after or len(model.after) != len(model.tags):
                raise ValueError("Solid count changed during inspection. Review the STEP assembly.")
            solids = [
                dict(name=(part["name"] or "")[:200], volume=float(part["volume_m3"]) * 1e18,
                     faces=len(part["faces"]), center=part["center_m"], box=_editable_box(model.cad, part))
                for part in model.after
            ]
            report = dict(solids=solids)
            if settings is None:
                if len(solids) <= 24:
                    report["preflight"] = preflight(model)
                return report
            from OptiFEM.cad_verification import checked_cad_mesh

            if not isinstance(settings, dict):
                raise ValueError("Check STEP mesh settings.")
            settings = settings.copy()
            analysis = settings.pop("analysis", None)
            export = settings.pop("export", None)
            tags, args, passes = _mesh_request(model, settings)
            if export is not None:
                if thermal is not None or analysis is not None or passes != 1 or not isinstance(export, dict):
                    raise ValueError("Choose one fit pass and export without a solver.")
                ids = {name: i for i, name in enumerate(tags, 1)}
                if export == {"kind": "tet10"}:
                    from OptiFEM.cad_curved import checked_curved_mesh

                    curved = checked_curved_mesh(cad=model.cad, regions={n: [tag] for n,tag in tags.items()},
                                                 spacing=settings["spacing"]*1e-3, **args)
                    mesh = curved.space
                    cells = mesh.cells.copy()
                    # Gmsh puts the 2–3 midpoint before the 1–3 midpoint.
                    cells[:, [8, 9]] = cells[:, [9, 8]]
                    lookup = np.array([ids.get(name, 0) for name in mesh.region_names])
                    labels = lookup[mesh.cell_labels]
                    points = mesh.points
                    minimum = curved.min_jacobian_m3
                    element = 11
                elif export.get("kind") == "hex8" and set(export) == {"kind","zRatio","rows","first","growth"}:
                    from OptiFEM.cad_blocks import sweep_boxes

                    h = settings["spacing"] * 1e-6
                    ratio = _number(value=export["zRatio"], low=0.05, high=20)
                    rows = export["rows"]
                    if type(rows) is not int or not 0 <= rows <= 30 or "fit" in settings:
                        raise ValueError("Use 0–30 swept rows without tetrahedron controls.")
                    first = _number(value=export["first"], low=1e-6, high=1e8)*1e-6
                    growth = _number(value=export["growth"], low=1, high=1.5)
                    sweep = sweep_boxes(cad=model.cad, parts=tags, contacts=args["contacts"], max_cells=75000,
                                        metric=np.diag([1,1,1/ratio**2])/h**2,
                                        layers={("z",0,1):(first,rows,growth)} if rows else None)
                    mesh = sweep.fit.mesh
                    cells = np.concatenate([block.cells for block in mesh.blocks])
                    points = mesh.points
                    labels = sweep.cell_values(ids)
                    minimum = sweep.fit.min_jacobian
                    element = 5
                else:
                    raise ValueError("Choose a supported mesh export.")
                if set(labels) != set(ids.values()) or not minimum > 0 or len(cells) > 75000:
                    raise ValueError("Check region assignments, Jacobians and mesh budget.")
                report["export"] = dict(element=element, points=points.tolist(), cells=cells.tolist(),
                                         labels=labels.tolist(), minimum=float(minimum))
                return report
            if passes == 1:
                result = checked_cad_mesh(cad=model.cad, regions={n: [tag] for n,tag in tags.items()},
                                          spacing=settings["spacing"]*1e-3, **args)
                checks = [result.parts]
                sizes = [settings["spacing"]]
                curves = [settings["curvature"]]
            else:
                from OptiFEM.cad_selections import capture_selections
                selections = capture_selections(imported=model, parts=tags, faces={})
        if passes > 1:
            # Fitting opens its own fresh CAD sessions. Rebind the inspected
            # solids and their face signatures on each pass before meshing.
            from OptiFEM.cad_verification import fit_imported_cad
            fit = fit_imported_cad(path=source, selections=selections, spacing=settings["spacing"]*1e-6,
                                   retry="profile", max_passes=passes, **args)
            result, checks = fit.result, fit.history
            sizes = [s*1e6 for s in fit.spacing_history_m]
            curves = fit.curvature_history
        attempts = [dict(spacing=h, curvature=c, cells=sum(p.tetrahedra for p in row.values()),
                         deviation=1e9*max(p.sampled_deviation for p in row.values()),
                         bound=1e9*max(p.deviation_bound_m for p in row.values()) if args.get("strict") else None,
                         geometry=100*max(max(p.relative_error,p.worst_face_area_error) for p in row.values()))
                    for h,c,row in zip(sizes,curves,checks,strict=True)]
        report["mesh"] = _mesh_data(result, list(tags), thermal, args, attempts)
        data = report["mesh"]
        if not thermal and len(result.space.cells) <= 12000:
            from OptiFEM.device_physics import planar_apertures

            mesh = result.space
            patches = planar_apertures(mesh=mesh)[:64]
            data["patches"] = [
                dict(center=(center * 1e6).tolist(), area=area * 1e12, count=len(ids))
                for ids, center, area in patches
            ]
        if analysis is not None:
            if thermal or len(result.space.cells) > 12000 or not isinstance(analysis, dict):
                raise ValueError("Use a separate STEP solve with at most 12,000 tetrahedra.")
            if analysis.get("kind") == "ports":
                from OptiFEM import MaxwellVolume, verify_network

                if len(mesh.cells) > 6000:
                    raise ValueError("Use up to 6,000 tetrahedra for direct STEP ports.")
                selected = analysis.get("faces")
                if not isinstance(selected, list) or not 2 <= len(selected) <= 6:
                    raise ValueError("Select two to six planar STEP ports.")
                aperture_ids = []
                for signature in selected:
                    matches = [ids for ids, center, area in patches if
                               np.isclose(area * 1e12, signature["area"], rtol=1e-6, atol=0)
                               and np.linalg.norm(center * 1e6 - signature["center"]) < 1e-5 * np.sqrt(area) * 1e6]
                    if len(matches) != 1:
                        raise ValueError("The chosen STEP aperture changed or is ambiguous. Generate the mesh again.")
                    aperture_ids.append(matches[0])
                n = _number(value=analysis["index"], low=0.01, high=100)
                wavelength = _number(value=analysis["wavelength"], low=1e-6, high=1e8) * 1e-6
                device = MaxwellVolume(mesh=mesh, port_faces=aperture_ids, permittivity=n*n)
                ports = device.ports(wavelength=wavelength)
                incoming = analysis["mode"]
                if type(incoming) is not int or not 1 <= incoming <= ports.left_count:
                    raise ValueError(f"Choose an input mode between 1 and {ports.left_count}.")
                outgoing, edges = ports.excite(amplitudes=np.eye(len(ports.beta))[incoming-1])
                magnitude = np.linalg.norm(device.electric(values=edges), axis=1)
                weights = np.repeat(mesh.measures, 4)
                nodal = np.bincount(mesh.cells.ravel(), weights * np.repeat(magnitude, 4)) / np.bincount(mesh.cells.ravel(), weights)
                audit = verify_network(scattering=ports.scattering, lossless=True)
                powers = np.add.reduceat(abs(outgoing)**2, np.cumsum([0,*device.port_counts[:-1]]))
                data["solution"] = dict(name="|E|", unit="V/m", values=nodal.tolist(),
                    metrics=[[f"Port {j+1} (W)",float(power)] for j,power in enumerate(powers)],
                    network=audit, counts=list(device.port_counts), matrix=np.stack((ports.scattering.real, ports.scattering.imag), axis=2).tolist())
            elif analysis.get("kind") in ("flow", "static", "modes", "harmonic"):
                from OptiFEM import FunctionSpace
                from OptiFEM.device_physics import flow_volume

                part = analysis["part"]
                if type(part) is not int or not 1 <= part <= len(tags):
                    raise ValueError("Choose a STEP solid.")
                selected_cells = mesh.cells[np.asarray(data["labels"]) == part]
                nodes, local = np.unique(selected_cells.ravel(), return_inverse=True)
                part_mesh = FunctionSpace(points=mesh.points[nodes], cells=local.reshape(-1,4))
                if analysis["kind"] == "flow":
                    state, inlet, outlet = flow_volume(mesh=part_mesh, inlet=analysis["inlet"], outlet=analysis["outlet"],
                        density=_number(value=analysis["density"],low=1e-9,high=1e6),
                        viscosity=_number(value=analysis["viscosity"],low=1e-10,high=1e6),
                        speed=_number(value=analysis["speed"],low=1e-10,high=1e3))
                    if not inlet > 0:
                        raise ValueError("Choose an open inlet with resolved interior nodes.")
                    speed = np.zeros(len(mesh.points))
                    speed[nodes] = np.linalg.norm(state.velocity,axis=1)
                    data["solution"] = dict(name="Speed", unit="m/s", part=part, values=speed.tolist(),
                        metrics=[["Pressure span (Pa)", float(np.ptp(state.pressure))], ["Inlet (m³/s)",inlet],
                                 ["Outlet (m³/s)",outlet], ["Flux imbalance (%)",100*abs(inlet-outlet)/inlet]])
                else:
                    from OptiFEM import ElasticSolid
                    from OptiFEM.device_physics import plane_load

                    solid = ElasticSolid(
                        space=part_mesh, clamp=analysis["inlet"],
                        young=_number(value=analysis["young"], low=1e-6, high=1e5)*1e9,
                        poisson=_number(value=analysis["poisson"], low=-.99, high=.499),
                    )
                    density = _number(value=analysis["density"], low=1e-9, high=1e6)
                    metrics = []
                    unit, name = "nm", "Displacement"
                    if analysis["kind"] == "modes":
                        mode = analysis["mode"]
                        if type(mode) is not int or not 1 <= mode <= 8:
                            raise ValueError("Choose a mode from 1 to 8.")
                        frequencies, modes = solid.modes(density=density, count=mode)
                        response = modes[:, :, -1]
                        response /= np.linalg.norm(response, axis=1).max()
                        name, unit = "Mode shape", "1"
                        metrics.append(["Frequency (Hz)", float(frequencies[-1])])
                    else:
                        if analysis["inlet"] == analysis["outlet"]:
                            raise ValueError("Choose separate clamp and load faces.")
                        normal, area = plane_load(part_mesh, analysis["outlet"])
                        traction = _number(value=analysis["traction"], low=-1e6, high=1e6)
                        force = area[:, None] * normal * traction * 1e6
                        if analysis["kind"] == "static":
                            state = solid.solve(nodal_force=force)
                            response = state.displacement * 1e9
                            metrics.append(["Peak von Mises (MPa)", float(state.von_mises.max()*1e-6)])
                        else:
                            response = solid.harmonic(
                                forces=force, density=density,
                                frequency=_number(value=analysis["frequency"], low=1e-6, high=1e15),
                                loss=_number(value=analysis["loss"], low=1e-8, high=1),
                            ) * 1e9
                            name = "Displacement amplitude"
                    magnitude = np.zeros(len(mesh.points))
                    magnitude[nodes] = np.linalg.norm(response, axis=1)
                    if unit == "nm":
                        metrics.append(["Peak displacement (nm)", float(magnitude.max())])
                    data["solution"] = dict(name=name, unit=unit, part=part, values=magnitude.tolist(),
                        metrics=metrics, nodes=nodes.tolist(), real=response.real.tolist(), imaginary=response.imag.tolist())
            else:
                raise ValueError("Choose a supported STEP analysis.")
        return report
    except (ImportError, OSError) as error:
        raise ValueError("STEP inspection requires an OptiFEM build with checked_import and the CAD extra.") from error


def _study_step(source, options):
    """Refine the original geometry, requiring two consecutive stable resistance changes."""
    if not isinstance(options, dict) or set(options) - {"fit"} != {"spacing", "curvature", "tolerance", "bonds", "thermal"}:
        raise ValueError("Supply STEP heat settings.")
    settings = options.copy()
    study = settings.pop("thermal")
    if not isinstance(study, dict) or set(study) != {"axis", "start", "end", "k", "target", "levels"}:
        raise ValueError("Supply end conditions and conductivities.")
    levels = study["levels"]
    if type(levels) is not int or levels not in (1, 3, 4):
        raise ValueError("Use one mesh or three to four refinement levels.")
    target = _number(value=study["target"], low=0.001, high=25)
    if not isinstance(study["k"], list) or not 1 <= len(study["k"]) <= 24:
        raise ValueError("Supply 1–24 conductivities.")
    for value in study["k"]:
        _number(value=value, low=1e-9, high=1e9)
    history = []
    report = None
    stable = 0
    status = "Single mesh" if levels == 1 else "Level limit reached"
    for level in range(levels):
        if level:
            settings["spacing"] /= 1.35
            settings["curvature"] = min(96, int(np.ceil(settings["curvature"] * 1.25)))
        try:
            candidate = inspect_step(source=source, settings=settings, thermal=study)
        except ValueError as error:
            if not history:
                raise
            status = f"Stopped before level {level+1}. {error}"
            break
        if report is not None and candidate["solids"] != report["solids"]:
            raise ValueError("Solid identities changed during refinement.")
        report = candidate
        mesh = report["mesh"]
        result = mesh["thermal"]
        cells = len(mesh["cells"])
        resistance = result["resistance"]
        change = abs(resistance-history[-1]["resistance"])/resistance*100 if level else None
        stable = stable+1 if level and change <= target and cells > history[-1]["cells"] else 0
        attempts = mesh.get("attempts", [settings])
        final = attempts[-1]
        settings["spacing"] = final["spacing"]
        settings["curvature"] = final["curvature"]
        history.append(dict(spacing=final["spacing"], curvature=final["curvature"], cells=cells,
                            passes=len(attempts), intersections=mesh.get("intersections",False),
                            bound=max((p.get("bound") or 0 for p in mesh["parts"]), default=0) or None,
                            nodes=len(mesh["points"]), minimum=mesh["minimum"], resistance=resistance,
                            heat=result["heat"], imbalance=result["imbalance"], change=change,
                            geometry=max(max(p["error"], p["areaError"]) for p in mesh["parts"])))
        print("@level " + json.dumps(history[-1], allow_nan=False), flush=True)
        if stable == 2:
            status = "Resistance target met"
            break
    result.update(history=history, status=status.replace(str(source), "STEP file")[:350])
    return report


def _step_worker(destination, action):
    """Keep native diagnostics out of the HTTP response and discard all files."""
    source = destination.with_suffix(".step")
    source.write_bytes(sys.stdin.buffer.read())
    try:
        meshing = action != "--inspect-step"
        settings = json.loads(destination.with_suffix(".options").read_text(encoding="utf-8")) if meshing else None
        if meshing and settings is None:
            raise ValueError("Supply STEP mesh settings.")
        if action == "--sew-step":
            from OptiFEM.cad_import import checked_import

            tolerance = _number(value=settings, low=0.1, high=10000) * 1e-9
            sewn = destination.with_name("sewn.step")
            with checked_import(path=source, unit=1e-3, heal_tolerance=tolerance) as model:
                model.cad.export_step(path=sewn)
            report = inspect_step(source=sewn)
            if len(report["solids"]) != len(model.tags):
                raise ValueError("Sewing changed the number of exported solids.")
        else:
            report = _study_step(source, settings) if action == "--heat-step" else inspect_step(source=source, settings=settings)
    except ValueError as error:
        report = dict(error=str(error).replace(str(source), "STEP file")[:350])
    except Exception:
        report = dict(error="Cannot read the STEP geometry. Export a self-contained assembly of closed solids.")
    destination.write_text(json.dumps(report, allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    destination = Path(sys.argv[1])
    if sys.argv[2:] in (["--inspect-step"], ["--mesh-step"], ["--heat-step"], ["--sew-step"]):
        _step_worker(destination, sys.argv[2])
        raise SystemExit
    try:
        request = json.load(sys.stdin)
        if sys.argv[2:] == ["design"]:
            from .cad_features import build_step

            build_step(request, destination)
            raise SystemExit
        items, study = (request["items"], request["study"]) if isinstance(request, dict) else (request, None)
        payload = inspect_assembly(items=items, study=study, export=destination.suffix == ".step")
    except (ValueError, TypeError, KeyError, RuntimeError) as error:
        raise SystemExit(str(error)) from error
    if isinstance(payload, bytes):
        destination.write_bytes(payload)
    else:
        destination.write_text(json.dumps(payload, allow_nan=False), encoding="utf-8")
