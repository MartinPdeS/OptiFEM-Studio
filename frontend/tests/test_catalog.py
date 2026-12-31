"""Integration tests requiring the locked frontend dependencies."""

import json
from pathlib import Path
import subprocess

import numpy as np
import pytest

from optifem_studio.builder import calculate

frontend = Path(__file__).resolve().parents[1]


def test_photonic_crystal_design_decisions():
    """Prepare design variants with Studio's parameter bindings and solve the resulting physical solids."""
    script = """
    const {buildSync} = require("esbuild");
    const source = buildSync({
        stdin: {contents: 'export {preset} from "./src/solid"; export {prepare} from "./src/project3"; export {parameterInputs} from "./src/parameters";', resolveDir: process.cwd()},
        bundle: true, format: "cjs", write: false
    }).outputFiles[0].text;
    const {preset, prepare, parameterInputs} = new Function("module", source + ";return module.exports;")({exports:{}});
    const variants = [];
    for (const [kind, values] of Object.entries({woodpile:[120,160], channel:[140,220], slab:[0,30], vacancy:[40,160]})) {
        const model = preset("Photonic crystal " + kind);
        const [axis] = parameterInputs(model);
        for (const value of values) {
            axis.set(model, value);
            variants.push(prepare(model));
        }
    }
    console.log(JSON.stringify(variants));
    """
    variants = json.loads(subprocess.check_output(["node", "-e", script], cwd=frontend))
    assert np.isclose(variants[0]["items"][0]["center"][2], -0.18)
    assert np.isclose(variants[3]["items"][5]["center"][0], -0.15)
    assert np.isclose(variants[4]["items"][1]["size"][2], 0.28)
    assert np.isclose(variants[7]["items"][-1]["size"][2], 0.16)
    results = []
    for model in variants:
        metrics = dict(calculate(project=model, solve=True)["metrics"])
        assert metrics["Reflection"] + metrics["Transmission"] == pytest.approx(1, abs=0.003)
        results.append(metrics)
    assert results[0]["Reflection"] < 0.60 < results[1]["Reflection"]
    assert -10 * np.log10(results[2]["Transmission"]) < 0.1 < -10 * np.log10(results[3]["Transmission"])
    assert results[4]["Transmission"] < 0.95 < results[5]["Transmission"]
    assert results[7]["Reflection"] - results[6]["Reflection"] == pytest.approx(0.021, abs=0.002)
