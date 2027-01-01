"""Reproduce the engineering showcase projects, grids and three-level mesh studies."""

import argparse
from copy import deepcopy
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from optifem_studio.automation import write_vtu
from optifem_studio.batch import solve_archive
from optifem_studio.builder import calculate

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=root / "showcase/engineering")
parser.add_argument("--category", action="append")
parser.add_argument("--example", action="append")
args = parser.parse_args()
catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
errors = []
for entry in catalog.values():
    name = entry["name"]
    if "refinement" not in entry:
        continue
    if args.category and entry["category"] not in args.category or args.example and name not in args.example:
        continue
    study = entry["studies"][0]
    slug = study["id"]
    directory = args.output / slug
    if directory.exists():
        raise FileExistsError(directory)
    args.output.mkdir(parents=True, exist_ok=True)
    quantity = entry["refinement"]["quantity"]
    levels = []
    try:
        with TemporaryDirectory(dir=args.output) as folder:
            archive = Path(folder) / f"{slug}.ofem"
            for index, level in enumerate(entry["refinement"]["levels"]):
                model = deepcopy(entry["model"])
                volume = model["format"] == 3
                grid = level["grid"]
                if volume:
                    model["grid"] = grid
                else:
                    model["study"]["res"] = grid[0]
                if index == 1:
                    if model != entry["model"]:
                        raise ValueError("The middle mesh must match the editable preset")
                    data = solve_archive(project=model, output=archive)
                    if (
                        not data["verification"]["passed"]
                        and data["verification"].get("reason") != "No applicable numerical evidence"
                    ):
                        raise ValueError(data["verification"])
                    write_vtu(data, archive.with_suffix(".vtu"))
                    plot = entry["visualization"]["plots"][entry["visualization"]["default"]]
                    document = json.loads(gzip.decompress(archive.read_bytes()))
                    state = document["state"]
                    field_index = [field["name"] for field in data["fields"]].index(plot["field"])
                    if volume:
                        state.update(
                            view=plot["display"], axis=plot["axis"], position=plot["position"], fieldIndex=field_index
                        )
                        state["options"].update(
                            palette=plot["palette"], camera=plot.get("camera", "iso"), paths=plot.get("paths", False)
                        )
                    else:
                        state.update(field=field_index, palette=plot["palette"])
                    archive.write_bytes(
                        gzip.compress(
                            json.dumps(document, ensure_ascii=False, allow_nan=False).encode(), compresslevel=3
                        )
                    )
                else:
                    data = calculate(project=model, solve=True)
                value = dict(data.get("observables", data["metrics"]))[quantity]
                if model["physics"] == "solid" and not model.get("hardware"):
                    # The normal traction acts on the entire planar end. Compare
                    # the reaction to its integral over the loaded triangles.
                    xyz = np.asarray(data["points"])
                    axis = "xyz".index(model["solid"]["face"][0])
                    cells = np.asarray(data["cells"])
                    end = np.isclose(xyz[:, axis], model["size"][axis] / 2, rtol=0, atol=1e-7)
                    loaded = cells[end[cells].sum(axis=1) == 3]
                    a, b, c = xyz[loaded[end[loaded]]].reshape(-1, 3, 3).transpose(1, 0, 2)
                    area = np.linalg.norm(np.cross(b - a, c - a), axis=1).sum() / 2
                    force = area * abs(model["solid"]["traction"]) * 1e-6
                    reaction = dict(data["metrics"])["Clamp reaction (N)"]
                    if not force or not np.isclose(force, reaction, rtol=1e-5, atol=1e-12):
                        raise ValueError(f"Unbalanced load {force} vs {reaction}")
                if not np.isfinite(value) or not all(np.isfinite(field["values"]).all() for field in data["fields"]):
                    raise ValueError("Non-finite solution")
                levels.append(dict(grid=grid, cells=len(data["cells"]), value=value))
            record = dict(quantity=quantity, levels=levels)
            (Path(folder) / "refinement.json").write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n")
            Path(folder).rename(directory)
        print(name, [(level["cells"], float("%.5g" % level["value"])) for level in levels], flush=True)
    except Exception as exc:
        print("FAIL", name, str(exc)[:300], flush=True)
        errors.append(name)
if errors:
    raise SystemExit(errors)
