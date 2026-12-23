"""Solve the illustrated Studio presets and check the guide's physical claims."""

import json
from pathlib import Path
import subprocess
import numpy as np
from optifem_studio.builder import calculate

frontend = Path(__file__).resolve().parents[1] / "frontend"
names = ["Twin bead capacitor", "Insulated microheater", "Self-heating microbridge"]
script = """
const {buildSync} = require("esbuild");
const source = buildSync({entryPoints:["src/solid.ts"],bundle:true,format:"cjs",write:false}).outputFiles[0].text;
const {preset} = new Function("module", source + ";return module.exports;")({exports:{}});
console.log(JSON.stringify(JSON.parse(process.argv[1]).map(preset)));
"""
models = json.loads(subprocess.check_output(["node", "-e", script, json.dumps(names)], cwd=frontend, text=True))
for model in models:
    result = calculate(project=model, solve=True)
    fields = {field["name"]: np.asarray(field["values"]) for field in result["fields"]}
    if model["physics"] == "static":
        for key, voltage in (("terminal", 1), ("ground", 0)):
            nodes = np.unique(result["selections"][key])
            np.testing.assert_allclose(fields["Potential"][nodes], voltage, atol=1e-8)
        # Studio projects cell values separately on each side of a material interface.
        field = next(field for field in result["fields"] if field["name"] == "Electric field")
        ids = np.asarray(result["cells"]) + len(result["points"]) * np.asarray(result["labels"])[:, None]
        weights = np.repeat(result["volumes"], 4)
        volumes = np.bincount(ids.ravel(), weights)
        sums = np.bincount(ids.ravel(), weights * np.repeat(field["cellValues"], 4))
        occupied = volumes > 0
        np.testing.assert_allclose((sums[occupied] / volumes[occupied]).max(), 3.12e6, rtol=0.01)
    elif model["physics"] == "heat":
        peak = fields["Temperature"].max()
        np.testing.assert_allclose(peak, 316.66, atol=0.1)
        model["items"][0]["mat"]["k"] = model["bg"]["k"]
        bare = calculate(project=model, solve=True)
        assert peak > max(bare["fields"][0]["values"])
    else:
        np.testing.assert_allclose(fields["Temperature"].max(), 313.75, atol=0.1)
        del model["feedback"]
        fixed = calculate(project=model, solve=True)
        assert dict(result["metrics"])["Joule power (W)"] < dict(fixed["metrics"])["Joule power (W)"]
    print(model["name"], len(result["cells"]), "tetrahedra")
