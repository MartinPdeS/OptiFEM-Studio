"""Measure projections from the same solved model, independent of network and rendering."""

import io
import json
from pathlib import Path
from statistics import median
from time import perf_counter

from optifem_studio.delivery import project_result, write_frame
from optifem_studio.execution import Model

catalog = Path(__file__).resolve().parents[1] / "frontend/src/generated-examples.json"
examples = json.loads(catalog.read_text())
for name in ("Twin heaters", "Annular microheater"):
    run = Model(project=examples[name]["model"]).solve()
    print(name, len(run.data["cells"]), "elements")
    previous = None
    for mode in ("json", "full", "preview", "shared preview", "metrics"):
        elapsed = []
        for iteration in range(4):
            stream = io.BytesIO()
            started = perf_counter()
            if mode == "json":
                stream.write(json.dumps({"result": run.data}, allow_nan=False, separators=(",", ":")).encode())
            else:
                projection = project_result(run, "preview" if mode == "shared preview" else mode, ["Temperature"])
                profile = {}
                write_frame(stream, projection, profile, previous if mode == "shared preview" else None)
                previous = profile.get("geometry")
            elapsed.append((perf_counter() - started) * 1000)
        print(f"  {mode:16} {stream.tell():10,d} bytes   {median(elapsed[1:]):8.2f} ms")
