"""Audit catalog coverage and build each default mesh without a solution sweep."""
import csv
import json
from pathlib import Path
import sys

from optifem_studio.builder import calculate
from optifem_studio.limits import POOR_QUALITY

root = Path(__file__).resolve().parents[1]
entries = json.loads((root / "frontend/src/generated-examples.json").read_text())
output = csv.DictWriter(sys.stdout, fieldnames=[
    "example", "category", "catalog_check", "reference_metrics", "reference_meshes",
    "elements", "poor_elements", "minimum_quality", "estimated_MiB", "mesh_note",
    "trial_settings", "trial_elements", "trial_poor_elements", "trial_minimum_quality",
])
output.writeheader()
for name, entry in entries.items():
    project = entry["model"]
    row = dict(example=name, category=entry["category"], catalog_check="passed" if entry["verified"] else "pending",
               reference_metrics=len(entry["validation"].get("metrics", [])),
               reference_meshes=len(entry.get("refinement", {}).get("levels", entry.get("mesh_reference", []))))
    if entry["kind"] == "guided":
        row["mesh_note"] = "Guided propagation uses a separate discretization"
    else:
        try:
            mesh = calculate(project=project, solve=False)
            quality = mesh["ratios"] if project["format"] == 3 else mesh["quality"]
            planning = mesh.get("resources") or mesh.get("scalarBudget") or mesh.get("opticalBudget") or {}
            row.update(elements=len(quality), poor_elements=sum(q < POOR_QUALITY for q in quality),
                       minimum_quality=round(min(quality), 6),
                       estimated_MiB=planning.get("peakMiB", planning.get("estimatedMiB", mesh.get("planningMiB"))),
                       mesh_note=planning.get("warning", ""))
            # Try a repair on a copy. Do not silently change a published benchmark.
            if row["poor_elements"] and project["format"] == 2 and project["items"] and not project.get("layerGrading"):
                passes = min(8, project.get("qualityPasses", 0) + 2)
                trial = calculate(project={**project, "qualityPasses": passes}, solve=False)["quality"]
                row.update(trial_settings=f"qualityPasses={passes}", trial_elements=len(trial),
                           trial_poor_elements=sum(q < POOR_QUALITY for q in trial),
                           trial_minimum_quality=round(min(trial), 6))
        except (ValueError, RuntimeError, KeyError) as error:
            row["mesh_note"] = str(error)
    output.writerow(row)
    sys.stdout.flush()
