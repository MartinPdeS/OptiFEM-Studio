import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  physicsPlan, physicsLinks, selectEngineeringModel, engineeringChoices, engineeringIssue,
  selectPhysics, preset, checks, prepare,
} from "./api.mjs";

const catalog = JSON.parse(readFileSync(new URL("../src/generated-examples.json", import.meta.url)));
for (const {kind, model} of Object.values(catalog)) {
  if (kind === "guided") continue;
  const project = model.format === 3 ? prepare(structuredClone(model)) : structuredClone(model);
  const original = structuredClone(project);
  const plan = physicsPlan(project);
  assert.deepEqual(project, original, model.name);
  assert.deepEqual(structuredClone(plan), plan, model.name);
  assert.ok(!JSON.stringify(plan).includes("undefined"), model.name);
}

const solid = preset("Blank volume");
selectPhysics(solid, "solid");
assert.throws(() => selectEngineeringModel(solid, "sliding"), /incompatible/);
assert.ok(!solid.analysis);
selectEngineeringModel(solid, "axialStage");
assert.ok(checks(solid, null).some(issue => issue.message.includes("equal X and Y")));
solid.size[1] = solid.size[0];
assert.equal(engineeringIssue(solid), undefined);
const driven = physicsPlan(solid);
assert.equal(driven.links.filter(link => link.required).length, 4);
assert.ok(driven.inputs.some(input => input.id === "shaftDrag"));
assert.ok(!driven.inputs.some(input => input.id === "rpm"));
solid.analysis.options.prescribeSpeed = 1;
const fixed = physicsPlan(solid);
assert.ok(fixed.inputs.some(input => input.id === "rpm"));
assert.ok(!fixed.inputs.some(input => input.id === "shaftDrag"));
assert.equal(fixed.measurements.find(m => m.label === "Rotor speed (rpm)").source, "Prescribed");
assert.ok(fixed.equations.some(row => row.field === "Fixed speed · Prescribed"));
assert.ok(driven.equations.some(row => row.field.includes("Shaft dynamics")));
selectEngineeringModel(solid, "standard");
assert.equal(solid.analysis, undefined);
selectPhysics(solid, "fluid");
selectEngineeringModel(solid, "sliding");
assert.equal(engineeringIssue(solid, 12000), undefined);
assert.equal(engineeringIssue(solid, 12001).mode, "Mesh");

const motor = structuredClone(catalog["Wound rotor motor"].model);
motor.items[0].name += " renamed";
assert.match(engineeringIssue(motor).message, /Refresh winding/);
const plane = structuredClone(catalog["Current bottleneck"].model);
assert.ok(physicsPlan(plane).conditions.some(row => row.target === "Left" && row.value === "2 V"));
const joule = physicsLinks(plane).find(edge => edge.quantity.includes("Joule"));
assert.ok(joule.active);
joule.change(plane);
assert.ok(!physicsPlan(plane).links.some(link => link.active && link.to === "Heat"));
assert.ok(!physicsPlan(plane).equations.some(row => row.formula.includes("σ|∇V|")));
const blisk = preset("Jet turbine rotor");
assert.ok([...engineeringChoices(blisk).groups.values()].flat().some(row => row.id === "axialStage"));
assert.throws(() => selectEngineeringModel(blisk, "pmDrive"), /incompatible/);
