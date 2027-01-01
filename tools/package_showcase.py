"""Bundle the saved engineering runs, native previews and offline gallery."""

from pathlib import Path
import argparse
import json
from zipfile import ZIP_DEFLATED, ZipFile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--cad-only", action="store_true", help="Export the fitted STEP models in a separate archive")
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
folder = root / "showcase/engineering"
examples = json.loads((root / "frontend/src/generated-examples.json").read_text())
destination = root / "build" / ("cad-studies.zip" if args.cad_only else "engineering-showcase.zip")
destination.parent.mkdir(exist_ok=True)
runs = []
with ZipFile(destination, "w", compression=ZIP_DEFLATED, compresslevel=3) as bundle:
    page = (folder / "index.html").read_text()
    bundle.writestr("index.html", page.replace("../../examples/", "examples/"))
    for entry in sorted(examples.values(), key=lambda row: row["catalog_order"]):
        if "refinement" not in entry:
            continue
        (study,) = entry["studies"]
        slug = study["id"]
        step = folder / f"{slug}.step"
        if step.exists():
            bundle.write(step, step.name)
        elif args.cad_only:
            continue
        record = json.loads((folder / slug / "refinement.json").read_text())
        if record != entry["refinement"] or not entry["verified"]:
            raise ValueError(f"Stale showcase data for {slug}")
        runs.append(
            dict(
                name=entry["name"],
                group="Photonics and fibers" if entry["category"] in ("Fibers", "Photonics") else entry["category"],
                slug=slug,
                **({"cad": step.name} if step.exists() else {}),
                detail=entry["description"].removeprefix("Engineering showcase · "),
                axis=study["plan"]["axes"][0]["key"],
                field=entry["thumbnail_caption"],
                motion=entry["motion"],
                samples=study["plan"]["axes"][0]["count"],
                **record,
            )
        )
        for filename in (f"{slug}.ofem", f"{slug}.vtu", "refinement.json"):
            bundle.write(folder / slug / filename, f"{slug}/{filename}")
        images = ["geometry", "mesh", "thumbnail"]
        if entry["motion"]:
            images.append("time")
        for stem in [*(f"{slug}/{image}" for image in images), f"studies/{slug}"]:
            filename = f"examples/{stem}.webp"
            bundle.write(root / filename, filename)
    script = "const runs = " + json.dumps(runs, ensure_ascii=False, indent=2) + ";\n"
    if not args.cad_only:
        (folder / "runs.js").write_text(script)
    bundle.writestr("runs.js", script)
print(destination, len(runs), "projects")
