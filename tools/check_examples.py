"""Solve the illustrated Studio presets and check the guide's physical claims."""

from copy import deepcopy
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import numpy as np
from optifem_studio.batch import solve_archive
from optifem_studio.builder import calculate

frontend = Path(__file__).resolve().parents[1] / "frontend"
script = """
const {buildSync} = require("esbuild");
const source = buildSync({
    stdin: {contents: 'export {project} from "./src/catalog"; export {preset, volumeAdditions} from "./src/solid";', resolveDir: process.cwd()},
    bundle: true, format: "cjs", write: false
}).outputFiles[0].text;
const {preset, project, volumeAdditions} = new Function("module", source + ";return module.exports;")({exports:{}});
const additions = volumeAdditions.map(([name]) => name);
const volumes = [...additions, "Twin bead capacitor", "Insulated microheater", "Self-heating microbridge", "Comb capacitor", "Fabry-Perot cavity"];
const sections = ["Two-stream mixer", "Wavelength demultiplexer", "Broadband mode splitter", "Thermal cloak", "Thermal concentrator", "SSH waveguide chain", "Octagonal holey fiber", "Reactive screen", "Heat capacity race", "Serpentine heater", "Defect lattice"];
console.log(JSON.stringify({ additions, models: [...volumes.map(preset), ...sections.map(project)] }));
"""
cases = json.loads(subprocess.check_output(["node", "-e", script], cwd=frontend))
# Keep the original coarse-grid regressions alongside the refined gallery defaults.
reference_cases = {"Twin bead capacitor", "Insulated microheater", "Self-heating microbridge"}
coarse = [dict(deepcopy(model), grid=[16, 12, 10]) for model in cases["models"] if model["name"] in reference_cases]
for model in [*coarse, *cases["models"]]:
    # These solves run serially on CI. Allow the full supported RAM share
    # for the fixed 3D meshes while respecting the host's available memory.
    if model["name"] in cases["additions"]:
        model["ramPercent"] = 80
    baseline = model["name"] in reference_cases and model["grid"] == [16,12,10]
    if not baseline and model["name"] in ("Twin bead capacitor", "Heat capacity race"):
        # Exercise the actual browser reader against the batch writer on both dimensions.
        with TemporaryDirectory() as folder:
            output = Path(folder) / "study.ofem"
            result = solve_archive(project=model, output=output)
            reader = """
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openArchive } from "./tests/api.mjs";
const payload = await openArchive(new File([readFileSync(process.argv[1])], "study.ofem"));
assert.equal(payload.model.name, process.argv[2]);
assert.deepEqual(payload.state.runs[0].project, payload.model);
assert.equal(payload.state.runs[0].data.fields.length, Number(process.argv[3]));
"""
            subprocess.run(
                ["node", "--input-type=module", "-e", reader, str(output), model["name"], str(len(result["fields"]))],
                cwd=frontend,
                check=True,
            )
    else:
        result = calculate(project=model, solve=True)
    fields = {field["name"]: np.asarray(field["values"]) for field in result["fields"]}
    name = model["name"]
    if name in cases["additions"]:
        assert fields and all(values.size and np.isfinite(values).all() for values in fields.values()), name
        metrics = dict(result["metrics"])
        if model.get("topology"):
            assert metrics["Compliance reduction (%)"] > 5
            np.testing.assert_allclose(metrics["Material fraction (%)"], 40)
        elif model["physics"] == "wave":
            assert metrics["Relative residual"] < 1e-8
            power = metrics["Reflection"] + metrics["Transmission"]
            # Fixed-grid regression values for the fixtures with dielectric loss.
            absorption = {
                "Absorbing window": 32.8,
                "Microwave interference shield": 44.77,
                "Microwave oven cavity insert": 5.285,
                "Shielded enclosure vents": 59.131,
            }.get(name, 0)
            np.testing.assert_allclose(power, 1 - absorption / 100, atol=0.005)
            if absorption:
                np.testing.assert_allclose(metrics["Unreturned power (%)"], absorption, atol=0.5)
            transmission = {
                "Split-ring metamaterial": 0.9401,
                "Asymmetric metasurface": 0.9141,
                "300 GHz grating mirror": 0.0168076,
                "Tunable air-gap filter": 0.9893202,
                "Crossed bilayer grating": 0.9324,
                "Photonic crystal woodpile": 0.3715642,
                "Photonic crystal slab": 0.9761857,
                "Photonic crystal channel": 0.9958197,
                "Photonic crystal vacancy": 0.7183644,
            }
            if name in transmission:
                np.testing.assert_allclose(metrics["Transmission"], transmission[name], atol=0.001)
        elif model["physics"] == "scattering":
            assert metrics["Scattering (µm²)"] > 0
            assert metrics["Energy mismatch (%)"] < 1
        elif name in ("Sliding wall", "Sliding wall with SST", "Flexible channel wall"):
            assert metrics["Wall travel (µm)"] > 0 and metrics["Wall speed (mm/s)"] > 0
            if name == "Flexible channel wall":
                assert metrics["Coupling residual"] < 1e-6
            else:
                assert metrics["Fluid reaction (mN)"] < 0
                if name == "Sliding wall with SST":
                    assert metrics["Peak turbulent energy (m²/s²)"] > 0
        elif model["physics"] == "fluid":
            assert metrics["Final relative update"] < 1e-8
            if model["fluid"].get("buoyancy"):
                assert metrics["Coupling residual"] <= model["fluid"]["buoyancy"]["tolerance"]
            elif model["fluid"]["outlet"] is not None:
                assert metrics["Flux imbalance (%)"] < 1e-5
            else:
                assert metrics["Peak viscosity ratio"] > 1
        elif model["physics"] == "solid":
            quantity = {
                "Structural vibration modes": "Natural frequency (Hz)",
                "Antonius violin plate": "Natural frequency (Hz)",
                "Harmonic response": "Peak amplitude (nm)",
                "Linear buckling": "Buckling factor",
                "Cyclic fatigue assessment": "Estimated cycles",
            }.get(name, "Peak displacement (nm)")
            assert metrics[quantity] > 0
            if model["solid"].get("stop"):
                solid = model["solid"]
                normal = "xyz".index(solid["face"][0])
                area_um2 = np.prod(np.delete(model["size"], normal))
                applied_n = abs(solid["traction"]) * area_um2 * 1e-6  # MPa × µm²
                np.testing.assert_allclose(
                    metrics["Clamp reaction (N)"] + metrics["Stop reaction (N)"], applied_n, rtol=1e-6
                )
        elif model["physics"] in ("static", "current"):
            assert np.ptp(fields["Potential"]) > 0
        elif "Tracer" in fields:
            # The custom transport equation uses the scalar solver and reports concentration.
            assert np.ptp(fields["Tracer"]) > 0
            assert 0 < metrics["Mean Tracer (1)"] < 1
            if name == "Contaminant breakthrough filter":
                np.testing.assert_allclose(metrics["Peak Tracer at +X (1)"], 0.22157, atol=0.001)
        else:
            assert fields["Temperature"].max() > model["temperature"]
        print(name, len(result["cells"]), "tetrahedra")
        continue
    if name == "Two-stream mixer":
        obs = dict(result["observables"])
        np.testing.assert_allclose(obs["Outlet dye mean"], 0.5, atol=0.005)
        assert 0 < obs["Outlet dye deviation"] < 0.5
        continue
    if model["format"] == 2:
        centers = np.asarray(result["points"])[np.asarray(result["cells"])].mean(axis=1)
        if model.get("workbench", {}).get("kind") == "ports":
            obs = dict(result["observables"])
            assert model["workbench"]["steps"] == 0
            assert obs["Power defect"] < 1e-8 and "Final loss" not in obs
            study = deepcopy(model)
            study["workbench"]["steps"] = 3
            optimized = dict(calculate(project=study, solve=True)["observables"])
            assert optimized["Final loss"] < optimized["Initial loss"]
            assert optimized["Seed gradient max absolute error"] < 1e-5
        elif name in ("Thermal cloak", "Thermal concentrator"):
            radius = np.linalg.norm(centers, axis=1)
            if name == "Thermal cloak":
                assert 0 <= dict(result["observables"])["Background RMS distortion (K)"] < 0.03
                outside = radius > 1.3
                np.testing.assert_allclose(fields["Temperature"][outside], 323.15 - 10 * centers[outside, 0], atol=0.03)
            else:
                center = radius < 0.35
                slope = np.polyfit(centers[center, 0], fields["Temperature"][center], 1)[0]
                assert slope < -11
        elif name in ("SSH waveguide chain", "Octagonal holey fiber"):
            metrics = dict(result["metrics"])
            for index in range(1, model["study"]["count"] + 1):
                assert float(metrics[f"Mode {index} · residual"]) < 1e-6
                assert model["bg"]["n"] < float(metrics[f"Mode {index} · Re(nₑff)"]) < max(item["mat"]["n"] for item in model["items"])
        elif name == "Reactive screen":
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
        np.testing.assert_allclose((sums[occupied] / volumes[occupied]).max(), 3.12e6 if baseline else 3.37e6, rtol=0.01)
    elif model["physics"] == "heat":
        peak = fields["Temperature"].max()
        np.testing.assert_allclose(peak, 316.66 if baseline else 317.13, atol=0.1)
        model["items"][0]["mat"]["k"] = model["bg"]["k"]
        bare = calculate(project=model, solve=True)
        assert peak > max(bare["fields"][0]["values"])
    else:
        np.testing.assert_allclose(fields["Temperature"].max(), 313.75 if baseline else 313.57, atol=0.1)
        del model["feedback"]
        fixed = calculate(project=model, solve=True)
        assert dict(result["metrics"])["Joule power (W)"] < dict(fixed["metrics"])["Joule power (W)"]
    print(model["name"], len(result["cells"]), "tetrahedra")
