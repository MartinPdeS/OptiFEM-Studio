"""Translate Studio solid groups into temporary OpenCASCADE assemblies."""

import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from OptiFEM import CAD
from .builder import _number
from .mesh import triple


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


def inspect_step(*, source):
    """Report each verified solid separately without repairing or rebinding it."""
    try:
        from OptiFEM.cad_import import checked_import

        with checked_import(path=source, unit=1e-3, heal_tolerance=None) as model:
            if not model.after or len(model.after) != len(model.tags):
                raise ValueError("Solid count changed during inspection. Review the STEP assembly.")
            solids = [
                dict(name=(part["name"] or "")[:200], volume=float(part["volume_m3"]) * 1e18, faces=len(part["faces"]))
                for part in model.after
            ]
            return dict(solids=solids)
    except (ImportError, OSError) as error:
        raise ValueError("STEP inspection requires an OptiFEM build with checked_import and the CAD extra.") from error


def _step_worker(destination):
    """Keep native diagnostics out of the HTTP response and discard all files."""
    source = destination.with_suffix(".step")
    source.write_bytes(sys.stdin.buffer.read())
    try:
        report = inspect_step(source=source)
    except ValueError as error:
        report = dict(error=str(error).replace(str(source), "STEP file")[:350])
    except Exception:
        report = dict(error="Cannot read the STEP geometry. Export a self-contained assembly of closed solids.")
    destination.write_text(json.dumps(report, allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    destination = Path(sys.argv[1])
    if sys.argv[2:] == ["--inspect-step"]:
        _step_worker(destination)
        raise SystemExit
    try:
        request = json.load(sys.stdin)
        items, study = (request["items"], request["study"]) if isinstance(request, dict) else (request, None)
        payload = inspect_assembly(items=items, study=study, export=destination.suffix == ".step")
    except (ValueError, TypeError, KeyError, RuntimeError) as error:
        raise SystemExit(str(error)) from error
    if isinstance(payload, bytes):
        destination.write_bytes(payload)
    else:
        destination.write_text(json.dumps(payload, allow_nan=False), encoding="utf-8")
