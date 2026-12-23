"""Solve the illustrated Studio presets and check the guide's physical claims."""

import json
from pathlib import Path
import subprocess
import numpy as np
from optifem_studio.builder import calculate

frontend = Path(__file__).resolve().parents[1] / "frontend"
script = """
const {buildSync} = require("esbuild");
const source = buildSync({
    stdin: {contents: 'export {project} from "./src/catalog"; export {preset} from "./src/solid";', resolveDir: process.cwd()},
    bundle: true, format: "cjs", write: false
}).outputFiles[0].text;
const {preset, project} = new Function("module", source + ";return module.exports;")({exports:{}});
const volumes = ["Twin bead capacitor", "Insulated microheater", "Self-heating microbridge", "Comb capacitor", "Fabry-Perot cavity"];
const sections = ["Reactive screen", "Heat capacity race", "Serpentine heater", "Defect lattice"];
console.log(JSON.stringify([...volumes.map(preset), ...sections.map(project)]));
"""
models = json.loads(subprocess.check_output(["node", "-e", script], cwd=frontend, text=True))
for model in models:
    result = calculate(project=model, solve=True)
    fields = {field["name"]: np.asarray(field["values"]) for field in result["fields"]}
    name = model["name"]
    if model["format"] == 2:
        centers = np.asarray(result["points"])[np.asarray(result["cells"])].mean(axis=1)
        if name == "Reactive screen":
            # Immediately downstream the two openings transmit more than the absorbing center.
            samples = [fields["Tracer"][np.linalg.norm(centers - [0, y], axis=1).argmin()] for y in (-0.65, 0, 0.65)]
            assert min(samples[0], samples[2]) > 2 * samples[1] > 0
        elif name == "Heat capacity race":
            history = np.asarray(result["timeline"]["samples"][0])
            np.testing.assert_allclose(history[0], model["transient"]["initial"])
            peaks = [history[-1, centers[:, 0] * side > 0].max() for side in (-1, 1)]
            np.testing.assert_allclose(peaks, [331.7, 308.3], atol=0.5)
        elif name == "Serpentine heater":
            assert centers[fields["Temperature"].argmax(), 0] < -2.5
            assert abs(centers[fields["Joule heating"].argmax(), 0]) < 2.2
        elif name == "Defect lattice":
            central = next(item for item in model["items"] if item["name"] == "Defect")
            central["w"] = 0.32
            uniform = calculate(project=model, solve=True)
            area = "Mode 1 area (µm²)"
            assert dict(uniform["observables"])[area] > 3 * dict(result["observables"])[area]
        print(name, len(result["cells"]), "triangles")
        continue
    if model["physics"] == "wave":
        resonant = dict(result["metrics"])
        model["wavelength"] = 1.2
        detuned = dict(calculate(project=model, solve=True)["metrics"])
        for metrics in (resonant, detuned):
            np.testing.assert_allclose(metrics["Reflection"] + metrics["Transmission"], 1, atol=0.001)
        assert resonant["Transmission"] > 0.99
        np.testing.assert_allclose(detuned["Transmission"], 0.426, atol=0.01)
    elif model["physics"] == "static":
        for key, voltage in (("terminal", 1), ("ground", 0)):
            nodes = np.unique(result["selections"][key])
            np.testing.assert_allclose(fields["Potential"][nodes], voltage, atol=1e-8)
        if name == "Comb capacitor":
            # Both equipotential surfaces must include the interleaved tips beyond x = 0.
            for key, sign in (("terminal", 1), ("ground", -1)):
                nodes = np.unique(result["selections"][key])
                assert (sign * np.asarray(result["points"])[nodes, 0] > 0.9).any()
            print(name, len(result["cells"]), "tetrahedra")
            continue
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
