import assert from "node:assert/strict";
import {
  energyDensity,
  energyMaterials,
  projectField,
  samples,
  modeSummary,
  powerFlow,
  automaticPalette,
  project,
} from "./api.mjs";

// A circular plane wave traveling along +z. E=(1,i,0) and H=(-i,1,0) in normalized impedance units.
const row = [1, 0, 0, 0, 1, 0, 0, 1, 0, -1, 0, 0];
const data = {
  points: [
    [0, 0],
    [1, 0],
    [0, 1],
  ],
  cells: [[0, 1, 2]],
  labels: [1],
  phasors: [[row]],
};
const name = "Mode 1 · |E|²";
const rows = samples(data, name);
assert.deepEqual(powerFlow(row), [0, 0, 1]);
assert.deepEqual(modeSummary(data, rows), { te: 0.5, confinement: 1, cell: 0 });
assert.equal(energyMaterials(project("Lossy overlay")), undefined);
const epsilon = energyMaterials(project("Biaxial guide"))[1];
assert.ok(
  Math.abs(
    energyDensity([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], epsilon) - (8.8541878128e-12 * (4.84 + 4.62 + 0.52)) / 4,
  ) < 1e-22,
);
const selection = { quantity: "E", axis: "y", display: "Real" };
assert.equal(projectField(data, rows, name, selection, 0).values[0], 0);
assert.equal(projectField(data, rows, name, selection, 90).values[0], 1);
assert.equal(projectField(data, rows, name, { ...selection, display: "Phase" }, 0).values[0], Math.PI / 2);
assert.equal(
  projectField(data, rows, name, { ...selection, quantity: "H", axis: "x", display: "Imaginary" }, 0).values[0],
  -1,
);
assert.equal(automaticPalette("Mode 1 · Re(Ex)", false), "Balance");
assert.equal(automaticPalette("Mode 1 · Phase Ey", true), "Phase");
assert.equal(automaticPalette(name, false), "Inferno");
const wave = {
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  cells: [[0, 1, 2, 3]],
  volumes: [1],
  labels: [0],
  fields: ["E", "H"].flatMap((symbol) =>
    ["Re", "Im"].flatMap((part) => [..."xyz"].map((axis) => ({ name: part + " " + symbol + axis }))),
  ),
};
wave.fields.forEach((f, i) => (f.cellValues = [row[i]]));
const samples3 = samples(wave, "|E|");
assert.deepEqual(samples3, rows);
const flux = projectField(wave, samples3, "|E|", { quantity: "S", axis: "z", display: "Magnitude" }, 0);
assert.deepEqual(flux.cellValues, [1]);
assert.deepEqual(flux.values, [1, 1, 1, 1]);
