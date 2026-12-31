"""Save editable, solved projects and VTK grids for the real-world engineering collection."""

import argparse
import gzip
import json
from pathlib import Path

from optifem_studio.automation import write_vtu
from optifem_studio.batch import solve_archive

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, required=True)
out = parser.parse_args().output
out.mkdir(parents=True, exist_ok=False)
catalog = json.loads((root / "frontend/src/generated-examples.json").read_text(encoding="utf-8"))
for entry in catalog.values():
    project = entry["model"]
    if "hardware" not in project:
        continue
    archive = out / (project["hardware"] + ".ofem")
    solution = solve_archive(project=project, output=archive)
    write_vtu(solution, archive.with_suffix(".vtu"))
    document = json.loads(gzip.decompress(archive.read_bytes()))
    state = document["state"]
    plot = entry["visualization"]["plots"]["solution"]
    field = [f["name"] for f in solution["fields"]].index(plot["field"])
    state.update(view=plot["display"], fieldIndex=field, axis=plot["axis"], position=plot["position"])
    state["options"].update(palette=plot["palette"], overlay=False, frame=False, resultGrid=False, paths=False)
    direction = plot["direction"]
    radius = 2.4 / plot["zoom"] / sum(v**2 for v in direction) ** 0.5
    state["options"]["pose"] = {
        "eye": {axis: radius * v for axis, v in zip("xyz", direction, strict=True)},
        "up": {axis: int(axis == plot["up"]) for axis in "xyz"},
        "center": dict(x=0, y=0, z=0),
        "projection": {"type": "orthographic"},
    }
    archive.write_bytes(gzip.compress(json.dumps(document, allow_nan=False, ensure_ascii=False).encode(), mtime=0))
    print(project["name"], len(solution["cells"]), solution["metrics"], flush=True)
