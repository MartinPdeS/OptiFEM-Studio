import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  physicsPlan, physicsLinks, selectEngineeringModel, engineeringChoices, engineeringIssue,
  selectPhysics, preset, checks, prepare, parseVolume, applySetup, captureSetup,
} from "./api.mjs";

const catalog = JSON.parse(readFileSync(new URL("../src/generated-examples.json", import.meta.url)));
for (const {kind, model} of Object.values(catalog)) {
  if (kind === "guided") continue;
  const project = model.format === 3 ? prepare(structuredClone(model)) : structuredClone(model);
  const original = structuredClone(project);
  const study = captureSetup(project,"Study");
  const renamed = structuredClone(project);
  renamed.name = "User model";
  for (const key of Object.keys(study.inputs)) delete renamed[key];
  const recreated = applySetup(renamed,study);
  assert.equal(recreated.name, "User model");
  assert.deepEqual(physicsPlan(recreated),physicsPlan(project),model.name);
  assert.ok(!("items" in study.inputs) && !("media" in study.inputs));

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
assert.equal(driven.links.filter(link => link.required).length, 2);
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

const stator = physicsLinks(blisk).find(edge=>edge.from==="Stator");
stator.change(blisk);
assert.equal(blisk.analysis.kind, "swirlDrive");
physicsLinks(blisk).find(edge=>edge.from==="Stator").change(blisk);
blisk.analysis.options.massFlow = 5;
const drive = structuredClone(blisk.analysis);
assert.throws(()=>selectPhysics(blisk, "fluid"), /Incompatible/);
selectPhysics(blisk, "current");
assert.equal(blisk.analysis, undefined);
assert.deepEqual(blisk.contacts, {terminal:"z_min",ground:"y_min"});
physicsLinks(blisk).find(edge=>edge.from==="Current").change(blisk);
assert.equal(blisk.physics, "joule");
physicsLinks(blisk).find(edge=>edge.to==="Elasticity").change(blisk);
assert.ok(!checks(blisk,null).some(issue=>issue.severity==="Error"));
assert.equal(blisk.structural.young, blisk.solid.young);
assert.equal(blisk.structural.clamp, "y_min");
assert.ok(physicsPlan(blisk).conditions.some(row=>row.label==="Fixed face" && row.target==="Shaft bore"));
const reopened = parseVolume(structuredClone(blisk));
selectPhysics(reopened, "solid");
assert.deepEqual(reopened.analysis, drive);
assert.equal(reopened.structural, undefined);
assert.equal(reopened.contacts, undefined);

const gasTorque = physicsLinks(reopened).find(edge=>edge.quantity.includes("Angular momentum"));
gasTorque.change(reopened);
assert.equal(reopened.analysis.kind,"rotation");
physicsLinks(reopened).find(edge=>edge.from==="Heat").change(reopened);
physicsLinks(reopened).find(edge=>edge.from==="Gas").change(reopened);
assert.equal(reopened.analysis.kind,"swirlDrive");
physicsLinks(reopened).find(edge=>edge.from==="Stator").change(reopened);
assert.ok(reopened.thermalLoad);
assert.equal(reopened.analysis.options.vaneAngle,drive.options.vaneAngle);
assert.ok(physicsPlan(reopened).measurements.some(item=>item.label==="Peak temperature (K)"));
