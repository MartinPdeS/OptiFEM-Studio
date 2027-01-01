"""Solve every gallery default and report failures without skipping later cases."""

from catalog_receipts import digest
import json
import os
from pathlib import Path
import subprocess
import sys
from time import perf_counter
import numpy as np
from fastapi.testclient import TestClient
from optifem_studio.builder import calculate
from optifem_studio.studio import create_app

root = Path(__file__).resolve().parents[1]
library = Path(os.environ.get("OPTIFEM_EXAMPLES", root / "examples")).resolve()
script = """
const {buildSync} = require("esbuild");
const source = buildSync({
    stdin: {contents: 'export {project, catalog} from "./src/catalog"; export {preset, volumeCatalog} from "./src/solid"; export {loadExample} from "./src/exampleData";', resolveDir: process.cwd()},
    bundle: true, format: "cjs", write: false
}).outputFiles[0].text;
const {catalog, project, volumeCatalog, preset, loadExample} = new Function("module", source + ";return module.exports;")({exports:{}});
console.log(JSON.stringify([
    ...catalog.map(([name]) => ["2D", name, name === "EME cavity" ? loadExample(name, "guided") : project(name)]),
    ...volumeCatalog.map(([name]) => ["3D", name, preset(name)])
]));
"""
models = json.loads(subprocess.check_output(["node", "-e", script], cwd=root / "frontend", text=True))
report = root / "build" / "catalog.json"
report.parent.mkdir(exist_ok=True)
records = []
catalog = json.loads((root / "frontend/src/generated-examples.json").read_text())
previous = library / "validation.json"
cached = json.loads(previous.read_text()) if "--changed" in sys.argv and previous.exists() else {}
checks = {}
for dimension, name, model in models:
    entry = catalog[name]
    spec = entry["validation"]
    fingerprint = digest([entry["model"], spec, entry["visualization"]])
    if cached.get(name) == {"inputs": fingerprint, "error": None}:
        checks[name] = cached[name]
        continue
    start = perf_counter()
    error = None
    try:
        if model.get("optifem") == 1:
            with TestClient(create_app()) as client:
                model["settings"] = client.get("/api/examples").json()[name]["settings"]
                response = client.post("/api/section/preset", json=model)
                response.raise_for_status()
                result = response.json()
            samples = np.asarray(result["field"]["z"], dtype=float)
            if not np.isfinite(samples).any() or np.isinf(samples).any():
                raise ValueError("Invalid cavity field inside the raster mask")
        else:
            if model["name"] != name:
                raise ValueError(f"Preset resolved to {model['name']}")
            if "STUDIO_PREVIEW_RAM_PERCENT" in os.environ:
                model.setdefault("ramPercent", int(os.environ["STUDIO_PREVIEW_RAM_PERCENT"]))
            result = calculate(project=model, solve=True)
            fields = [np.asarray(field["values"]) for field in result["fields"]]
            if not fields or any(not values.size or not np.isfinite(values).all() for values in fields):
                raise ValueError("Missing or non-finite field")
            available = {field["name"] for field in result["fields"]}
            requested = set(spec["required_fields"]) | {
                plot["field"] for plot in entry["visualization"]["plots"].values()
            }
            if requested - available:
                raise ValueError(f"Missing fields: {requested - available}")
            metrics = dict(result.get("observables", result.get("metrics", [])))
            for check in spec.get("metrics", []):
                measured = float(metrics[check["name"]])
                if not np.isfinite(measured) or abs(measured - check["expected"]) > check["tolerance"]:
                    raise ValueError(f"{check['name']} outside tolerance: {measured}")
    except Exception as exception:
        error = f"{type(exception).__name__} {exception}"
    checks[name] = {"inputs": fingerprint, "error": error}
    records.append(dict(dimension=dimension, name=name, seconds=perf_counter() - start, error=error))
    report.write_text(json.dumps(records, indent=2), encoding="utf-8")
    print(dimension, name, error or "PASS", flush=True)
(library / "validation.json").write_text(json.dumps(checks, indent=2, sort_keys=True, ensure_ascii=False) + "\n")
if not models or any(record["error"] for record in records):
    raise SystemExit("Gallery qualification failed")
