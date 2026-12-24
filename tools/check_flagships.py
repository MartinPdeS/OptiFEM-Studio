"""Reproduce the eight gallery studies from the editable TypeScript presets."""

import argparse
import copy
import json
from pathlib import Path
import subprocess
import numpy as np
from optifem_studio.builder import calculate

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--refine", action="store_true", help="Run the full mesh and time studies, including direct Maxwell solves")
args = parser.parse_args()
frontend = Path(__file__).resolve().parents[1] / "frontend"
script = """
const {buildSync} = require("esbuild");
const source = buildSync({
    stdin: {contents: 'export {project} from "./src/catalog"; export {preset} from "./src/solid";', resolveDir: process.cwd()},
    bundle: true, format: "cjs", write: false
}).outputFiles[0].text;
const {preset, project} = new Function("module", source + ";return module.exports;")({exports:{}});
const names = JSON.parse(require("fs").readFileSync(0, "utf8"));
console.log(JSON.stringify(names.map(name=>name==="Graded-index fiber" || name==="Ring-heated guide" ? project(name) : preset(name))));
"""
# Ordered by increasing spatial resolution. None retains the preset exactly.
series = {
    "Photonic crystal cavity": [24, 36, None],
    "Transient microheater": [None, 24, 28],
    "Microchip cooling": [None, 24, 28],
    "Comb capacitor": [None, 24, 28],
    "Graded-index fiber": [24, None, 48],
    "Ring-heated guide": [18, None, 36],
    "Mie sphere": [5, 6, None],
    "Plasmonic nanorod dimer": [70, 45, None, 20],
}
models = json.loads(subprocess.check_output(["node", "-e", script], input=json.dumps(list(series)), cwd=frontend, text=True))
for original in models:
    name = original["name"]
    print(name, flush=True)
    for level in series[name] if args.refine else [None]:
        model = copy.deepcopy(original)
        if level is not None:
            if model["format"] == 2:
                model["study"]["res"] = level
            elif name == "Photonic crystal cavity":
                model["grid"][2] = level
            elif name == "Plasmonic nanorod dimer":
                for rod in model["items"]:
                    rod["meshSize"] = level / 1000
            elif name == "Mie sphere":
                model["grid"] = [level] * 3
            else:
                model["grid"] = [level, 3 * level // 4, level // 2]
        result = calculate(project=model, solve=True)
        metrics = dict(result.get("observables", result["metrics"]))
        if name == "Photonic crystal cavity":
            value = metrics["Transmission"]
            assert abs(value - 1) < 0.01 and abs(value + metrics["Reflection"] - 1) < 0.001
            if level is None:
                detuned = calculate(project=dict(model, wavelength=1.1), solve=True)
                assert dict(detuned["metrics"])["Transmission"] < 0.45
        elif name == "Transient microheater":
            # The film spans both electrodes, so the two parallel paths have uniform E.
            np.testing.assert_allclose(metrics["Joule power (W)"], 1.5**2 * (1600 * 0.1 + 1e-4 * 5.9) * 1e-12 / 4e-6, rtol=1e-7)
            trace = np.max(result["timeline"]["samples"][0], axis=1)
            assert np.all(np.diff(trace) > 0)
            value = trace[-1] - model["temperature"]
            assert 2 < value < 2.5
            if args.refine and level is None:
                for steps in (48, 96):
                    timed = calculate(project=dict(model, transient=dict(model["transient"], steps=steps)), solve=True)
                    rise = dict(timed["metrics"])["Final peak temperature (K)"] - model["temperature"]
                    print(f"  {steps} steps: {rise:.7g} K")
                    assert abs(rise - value) < 0.02
        elif name == "Microchip cooling":
            value = metrics["Peak above sink (K)"]
            if level is None:
                model["items"][0]["mat"]["k"] = model["bg"]["k"]
                bare = dict(calculate(project=model, solve=True)["metrics"])["Peak above sink (K)"]
                print(f"  Without spreader: {bare:.7g} K")
                assert bare > 2 * value
            assert 8 < value < 8.5
        elif name == "Comb capacitor":
            value = 2e15 * metrics["Stored energy (J)"] / model["voltage"] ** 2
            assert 0.6 < value < 0.8
            if level is None:
                half = dict(calculate(project=dict(model, voltage=0.5), solve=True)["metrics"])
                np.testing.assert_allclose(4 * half["Stored energy (J)"], metrics["Stored energy (J)"], rtol=1e-7)
        elif name == "Graded-index fiber":
            value = metrics["Mode 1 Re(neff)"]
            assert abs(value - 1.45797) < 5e-5
            assert abs(value - metrics["Mode 2 Re(neff)"]) < 5e-5
        elif name == "Ring-heated guide":
            model["items"][0]["mat"]["q"] = 0
            cold = dict(calculate(project=model, solve=True)["observables"])
            value = metrics["Mode 1 Re(neff)"] - cold["Mode 1 Re(neff)"]
            assert 0.0022 < value < 0.0024
        elif name == "Mie sphere":
            value = metrics["Scattering (µm²)"]
            # Independent partial-wave calculation in tests/test_scattering.py.
            np.testing.assert_allclose(
                [value, metrics["Absorption (µm²)"], metrics["Extinction (µm²)"]],
                [0.00882163, 0.00456512, 0.01338674],
                rtol=0.06 if level else 0.03,
            )
        else:
            value = metrics["Scattering (µm²)"]
            assert 0 < value and metrics["Absorption (µm²)"] > 0
            if level is None:
                transverse = dict(calculate(project=dict(model, angles=[0, 0, 0]), solve=True)["metrics"])
                print(f"  Transverse scattering: {transverse['Scattering (µm²)']:.7g} µm²")
                assert value > 10 * transverse["Scattering (µm²)"]
        print(f"  {level or 'preset'}: {len(result['cells'])} physical cells, {value:.9g}", flush=True)
