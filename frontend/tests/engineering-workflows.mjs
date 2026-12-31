import assert from "node:assert/strict";
import {
  integrateField,
  lineReadings,
  compareModes,
  selectionDraft,
  auditRun,
  derive,
  designFront,
  project,
  preset,
  resolve,
  parseVolume,
} from "./api.mjs";

const mesh = {
  points: [
    [0, 0],
    [2, 0],
    [2, 1],
    [0, 1],
  ],
  cells: [
    [0, 1, 2],
    [0, 2, 3],
  ],
  labels: [1, 0],
  fields: [{ name: "f", unit: "K", values: [2, 4] }],
  quality: [0.7, 0.8],
  metrics: [],
  observables: [],
};
assert.deepEqual(integrateField(mesh, [2, 4]), { measure: 2, bulk: 6, mean: 3, boundary: 6, edge: 18 });
assert.equal(integrateField(mesh, [2, 4], 0).bulk, 4);
assert.throws(() => integrateField(mesh, [2, 4], 2));
assert.deepEqual(derive(mesh.fields, "f1 / max(f1)", "relative", "1").values, [0.5, 1]);
assert.throws(() => derive(mesh.fields, "f1 / (min(f1)-2)", "bad", "1"));
const tet = {
  points: [
    [0, 0, 0],
    [2, 0, 0],
    [0, 1, 0],
    [0, 0, 3],
  ],
  cells: [[0, 1, 2, 3]],
  volumes: [1],
  labels: [1],
};
const linear = [1, 3, 2, 4];
assert.equal(integrateField(tet, linear).bulk, 2.5);
assert.equal(integrateField(tet, [1, 1, 1, 1]).edge, 9);
assert.equal(lineReadings(tet, linear, [0, 0, 0], [2, 0, 0], 4).integral, 4);
assert.throws(() => lineReadings(mesh, [2, 4], [0, 0], [3, 1], 4), /leaves/);
assert.equal(auditRun(mesh).status, "Mesh unchecked");
assert.equal(auditRun({ ...mesh, fields: [{ values: [NaN, 2] }] }).status, "Review");
assert.equal(auditRun({ ...mesh, quality: [0.001, 0.8] }).status, "Review");
const meshWarning = [{severity:"Warning", mode:"Mesh", message:"Thin PML"}];
assert.equal(auditRun(mesh, meshWarning).displayStatus, "Mesh warning");
assert.equal(auditRun({...mesh, quality:[0.02,0.8]}).displayStatus, "Mesh warning");
assert.equal(auditRun({...mesh, quality:[0,0.8]}).displayStatus, "Review");
assert.equal(auditRun({...mesh, heatImbalance:2},meshWarning).displayStatus, "Review");
assert.equal(auditRun(mesh,[{...meshWarning[0],severity:"Error"}]).displayStatus, "Review");
const fittedStudy = {
  reason: "Finest supplied hardware mesh reached", tolerance: 1, passed: false,
  history: [{elements:43200, value:154.61, change:null}, {elements:76800, value:155.31, change:0.45}],
};
const shortStudy = auditRun({...mesh, refinement:fittedStudy});
assert.equal(shortStudy.status, "Inconclusive");
assert.match(shortStudy.guidance[0], /only change was 0.45%/);
assert.match(auditRun({...mesh, refinement:{...fittedStudy, history:fittedStudy.history.slice(0,1)}}).guidance[0], /No mesh comparison/);
const modes = {
  ...mesh,
  observables: [
    ["Mode 1 Re(neff)", 2],
    ["Mode 2 Re(neff)", 1.5],
  ],
  phasors: [
    [
      [1, 0, 0, 0, 0, 0],
      [2, 0, 0, 0, 0, 0],
    ],
    [
      [0, 0, 0, 2, 0, 0],
      [0, 0, 0, 4, 0, 0],
    ],
    [
      [0, 1, 0, 0, 0, 0],
      [0, 1, 0, 0, 0, 0],
    ],
  ],
};
const m = compareModes(modes, 0, 1, 1, 1550);
assert.ok(Math.abs(m.overlap - 1) < 1e-14);
assert.equal(m.confinement, 0.2);
assert.equal(m.beat, 3.1);
assert.equal(compareModes(modes, 0, 2, 0, 1550).overlap, 0);
const p = project("Directional coupler");
p.parameters = "pitch = 500 nm";
const pair = selectionDraft(p, [0, 1], "Rails", "center0", "pitch * ($i - 0.5)");
assert.equal(pair.items[0].x, -0.25);
pair.items.reverse();
pair.parameters = "pitch = 600 nm";
resolve(pair);
assert.equal(pair.items[0].x, 0.3);
assert.equal(pair.items[0].folder, "Rails");
assert.notEqual(p.items[0].folder, "Rails");
assert.throws(() => selectionDraft(p, [0, 1], "Rails", "size0", "-1 um"));
const solid = selectionDraft(preset("Thermal vias"), [0, 1], "Parts", "center1", "100 nm * $i");
assert.equal(parseVolume(solid).items[1].folder, "Parts");
const plan = {
  metric: "x",
  goal: "Target",
  target: 10,
  objective: { key: "y", goal: "Maximize" },
  constraint: "z",
  direction: "≤",
  limit: 1,
};
const rows = [
  [9, 4, 1],
  [10, 2, 1],
  [11, 4, 0],
  [8, 1, 1],
  [10, 9, 2],
  [9, 3, 0],
].map(([x, y, z]) => ({ metrics: { x, y, z } }));
const front = designFront(plan, rows, 1);
assert.equal(front.length, 5);
assert.deepEqual(
  front.filter((d) => d.front).map((d) => d.i),
  [1, 0, 2],
);
assert.equal(designFront(plan, rows, 0)[0].i, 0);
assert.equal(designFront({ ...plan, verify: {} }, rows, 1).length, 0);
assert.equal(auditRun({ ...mesh, metrics: [["Mode 1 · residual", "3.4e-4"]] }).status, "Review");
assert.equal(
  auditRun({ ...mesh, refinement: { history: [], reason: "No estimate", passed: true, tolerance: 1 } })
    .status,
  "Refine",
);
