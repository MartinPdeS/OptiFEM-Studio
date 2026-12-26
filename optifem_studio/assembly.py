"""Translate Studio solid groups into temporary OpenCASCADE assemblies."""

import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from OptiFEM import CAD
from .builder import _number
from .mesh import triple


def inspect_assembly(*, items, export=False):
    """Check layer interference or serialize STEP without accepting filesystem paths.

    Parameters
    ----------
    items : list of dict
        Ordered Studio solids with sizes and centers in micrometres.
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
    if not hasattr(CAD, "export_step"):
        raise ValueError("Update the OptiFEM engine for assembly tools.")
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
            if hasattr(cad, "contact_areas"):
                report["contacts"] = cad.contact_areas(groups=groups)
            return report
    except (ImportError, OSError) as error:
        raise ValueError("Assembly tools require the optional OptiFEM[cad] installation.") from error
    except (ValueError, TypeError, KeyError, RuntimeError):
        raise
    except Exception as error:
        raise ValueError(f"OpenCASCADE could not build the assembly: {error}") from error


if __name__ == "__main__":
    destination = Path(sys.argv[1])
    try:
        payload = inspect_assembly(items=json.load(sys.stdin), export=destination.suffix == ".step")
    except (ValueError, TypeError, KeyError, RuntimeError) as error:
        raise SystemExit(str(error)) from error
    if isinstance(payload, bytes):
        destination.write_bytes(payload)
    else:
        destination.write_text(json.dumps(payload, allow_nan=False), encoding="utf-8")
