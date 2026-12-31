"""Save the gallery wind tunnels with solved meshes and portable VTK fields."""

import argparse
import json
from pathlib import Path

from optifem_studio.automation import read_solution, write_vtu
from optifem_studio.batch import read_project, solve_archive

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--output", type=Path, default=root / "showcase/wind-tunnels")
output = parser.parse_args().output
output.mkdir(parents=True, exist_ok=True)
catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
runs = []
for entry in sorted(catalog.values(), key=lambda item: item["catalog_order"]):
    if "mesh_reference" not in entry:
        continue
    slug = entry["studies"][0]["id"].removesuffix("-drag")
    archive = output / f"{slug}.ofem"
    grid = archive.with_suffix(".vtu")
    if grid.exists():
        raise FileExistsError(grid)
    solve_archive(project=entry["model"], output=archive)
    solution = read_solution(archive)
    if read_project(path=archive) != entry["model"]:
        raise ValueError(f"{slug} project changed during export")
    write_vtu(solution, grid)
    print(slug, len(solution["cells"]), solution["observables"], flush=True)
    runs.append(
        {
            "name": entry["name"],
            "slug": slug,
            "detail": entry["description"].removeprefix("Wind tunnel · ").split(" Low-speed")[0],
            **entry["mesh_reference"][1],
        }
    )
(output / "runs.js").write_text("const runs = " + json.dumps(runs, indent=2, ensure_ascii=False) + ";\n")
