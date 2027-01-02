import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  modelFields, resultFields, checkPorts, physicsPlan, physicsLinks, selectEngineeringModel, engineeringChoices, engineeringIssue,
  selectPhysics, preset, checks, prepare, parseVolume, applySetup, captureSetup,
} from "./api.mjs";

const catalog = JSON.parse(readFileSync(new URL("../src/generated-examples.json", import.meta.url)));
for (const {kind, model, validation} of Object.values(catalog)) {
  if (kind === "guided") continue;
  const project = model.format === 3 ? prepare(structuredClone(model)) : structuredClone(model);
  const fields=modelFields(project);
  const names=new Set(fields.map(f=>f.name));
  assert.ok(fields.length && fields.every(f=>f.unit),model.name);
  assert.equal(names.size,fields.length,model.name);
  if(project.fieldSystem){
    checkPorts(project.fieldSystem,fields);
    for(const row of project.fieldSystem.stages.flat())names.add(row.name);
  }
  for(const name of validation?.required_fields??[])assert.ok(names.has(name),model.name+" · "+name);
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
const fast=structuredClone(solid);
fast.analysis.options.rpm=100000;
assert.equal(parseVolume(structuredClone(fast)).analysis.options.rpm,100000);
assert.ok(checks(fast,null).some(f=>f.severity==="Warning" && f.message.includes("small-deformation")));
assert.ok(!checks(fast,null).some(f=>f.severity==="Error"));
fast.analysis.options.prescribeSpeed=0;
assert.ok(!checks(fast,null).some(f=>f.message.includes("small-deformation")));
fast.analysis.options.prescribeSpeed=1;
fast.analysis.options.rpm=-1;
assert.ok(checks(fast,null).some(f=>f.severity==="Error" && f.message.includes("Shaft speed")));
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
const registry=JSON.parse(readFileSync(new URL("../../optifem_studio/physics.json",import.meta.url)));
const projects=Object.values(catalog).filter(entry=>entry.kind!=="guided").map(entry=>entry.model);
assert.deepEqual(new Set(projects.flatMap(m=>m.analysis?[m.analysis.kind]:[])),new Set(Object.keys(registry.models)));
assert.ok(projects.every(m=>!m.driveHistory && !m.savedDrive));
for(const [name,kind] of [["Centrifugal rotor","rotation"],["Swirl-driven turbine","swirlDrive"],["Jet turbine rotor","axialStage"]]){
  const rotor=preset(name);
  assert.equal(rotor.analysis.kind,kind);
  const conditions=physicsPlan(rotor).conditions;
  assert.ok(conditions.some(row=>row.label==="Centrifugal load"));
  assert.equal(conditions.some(row=>row.label==="Gas thrust and torque"),kind!=="rotation");
}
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

// A user-created graph survives setup transfer and follows its links even
// when a consumer appears first in the project file.
const coupled = structuredClone(catalog["Twin heaters"].model);
const response = {
  name:"sensor", unit:"K", diffusion:1e-12, reaction:1, source:0, drift:[0,0], coupling:[0],
  faces:Array.from({length:4},()=>({kind:"flux",value:0})), regions:{},
  inputs:[{from:"model", field:"Temperature", unit:"K", gain:1, reference:0}],
};
const readout = {...structuredClone(response),name:"filtered",
  inputs:[{from:"stage",field:"sensor",unit:"K",gain:1,reference:0}]};
coupled.fieldSystem = {version:1,stages:[[readout],[response]]};
const restored = applySetup(catalog["Twin heaters"].model,captureSetup(coupled,"Sensor"));
const sequence = physicsPlan(restored);
assert.deepEqual(sequence.equations.slice(-2).map(row=>row.field),["sensor · Stage 2","filtered · Stage 1"]);
assert.deepEqual(sequence.links.slice(-2).map(link=>link.to),["sensor","filtered"]);
assert.ok(sequence.measurements.some(row=>row.label==="Mean filtered (K)"));
restored.fieldSystem.stages[0][0].inputs[0].unit="V";
assert.throws(()=>physicsPlan(restored),/needs sensor/);
response.inputs=[{from:"stage",field:"filtered",unit:"K",gain:1,reference:0}];
assert.throws(()=>physicsPlan(coupled),/Circular dependency/);

const woundMotor=catalog["Wound rotor motor"].model;
const stored=[{name:"Other",unit:""},{name:"Flux density",unit:"T",planar:[[1,0]]}];
assert.deepEqual(resultFields(woundMotor,stored).map(f=>[f.name,f.unit,f.vector]),[["Other","1",false],["Flux density","T",true]]);
const flowFields=modelFields({format:3,physics:"fluid"});
const inputs=[{from:"model",field:"Velocity x",unit:"m/s",effect:"velocity"}];
const chain={stages:[[{name:"tracer",inputs}]]};
assert.throws(()=>checkPorts(chain,flowFields),/velocity vector/);
inputs[0].field="Speed";
checkPorts(chain,flowFields);
assert.throws(()=>checkPorts(chain,modelFields(woundMotor)),/Reconnect/);

// Live checks depend on the edited geometry and current mesh, not a template identity.
const pair=structuredClone(plane);
pair.items=[0,1.5].map((x,i)=>({...plane.items[0],name:"Disk "+i,kind:"circle",x,y:0,w:2-i,h:2-i}));
assert.ok(!checks(pair,null).some(f=>f.message.includes(" overlaps ")));
pair.items[1].x=1.49;
assert.ok(checks(pair,null).some(f=>f.message.includes("Disk 1 overlaps Disk 0") && f.severity==="Warning"));
pair.items[1].op="subtract";
assert.ok(!checks(pair,null).some(f=>f.message.includes(" overlaps ")));
const meshPlan={quality:[],fields:[],scalarBudget:{estimatedMiB:90,limitMiB:100}};
assert.ok(checks(pair,meshPlan).some(f=>f.severity==="Warning" && f.message.includes("90 MiB")));
meshPlan.scalarBudget.estimatedMiB=110;
assert.ok(checks(pair,meshPlan).some(f=>f.severity==="Error" && f.message.includes("110 MiB")));
const hot=preset("Blank volume");
selectPhysics(hot,"heat");
hot.transient={duration:1,steps:5,initial:500};
hot.temperature=300;
hot.bg.thermalSlope=-.01;
assert.ok(checks(hot,null).some(f=>f.message.includes("500 K") && f.message.includes("393.15")));
hot.transient.initial=300;
assert.ok(!checks(hot,null).some(f=>f.message.includes("nonpositive")));
const prism={kind:"box",op:"layer",name:"Lower",size:[1,1,1],center:[0,0,0],points:[],mat:hot.bg};
hot.items=[prism,{...prism,name:"Upper",angle:45,center:[1.1,0,1]}];
assert.ok(!checks(hot,null).some(f=>f.message.includes(" overlaps ")));
hot.items[1].center[2]=0.9;
assert.ok(checks(hot,null).some(f=>f.message.includes("Upper overlaps Lower")));
const cavity=preset("Blank volume");
selectPhysics(cavity,"fluid");
cavity.fluid.buoyancy={hot:320,cold:300,expansion:.01,conductivity:.6,capacity:4.18e6,tolerance:1e-5};
assert.ok(checks(cavity,null).some(f=>f.severity==="Error" && f.message.includes("10 K or less")));
cavity.fluid.buoyancy.hot=310;
assert.ok(!checks(cavity,null).some(f=>f.message.includes("β ΔT")));
cavity.fluid.buoyancy.hot=295;
assert.ok(checks(cavity,null).some(f=>f.message.includes("warmer")));
const impact=preset("Blank volume");
selectPhysics(impact,"solid");
selectEngineeringModel(impact,"impact");
impact.analysis.options.pulse=1;
assert.ok(checks(impact,null).some(f=>f.message.includes("span the pulse")));
impact.analysis.options.frames=200;
impact.analysis.options.window=20;
assert.ok(!checks(impact,null).some(f=>f.message.includes("span the pulse")));
pair.items[1].op="layer";
pair.items[1].x=0;
assert.ok(checks(pair,null).some(f=>f.severity==="Tip" && f.message.includes("Disk 1 overlaps Disk 0")));
const wave=prepare(preset("Mie sphere"));
const host=wave.media.find(m=>m.id===wave.background);
host.spectrum={source:"Measured",rows:[[400,1,0],[700,1.3,0]]};
wave.wavelength=.8;
assert.ok(checks(wave,null).some(f=>f.severity==="Error" && f.message.includes("400–700 nm")));
wave.wavelength=.7;
assert.ok(!checks(wave,null).some(f=>f.message.includes("400–700 nm")));
const coil=preset("Wireless charging coupler");
Object.assign(coil.analysis.options,{windingOhm:0,loadOhm:0,reactanceOhm:0});
assert.ok(checks(coil,null).some(f=>f.severity==="Error" && f.message.includes("impedance")));
coil.analysis.options.reactanceOhm=1;
assert.ok(!checks(coil,null).some(f=>f.severity==="Error" && f.message.includes("impedance")));
const screening=preset("Jet turbine rotor");
Object.assign(screening.analysis.options,{prescribeSpeed:1,rpm:60000});
assert.ok(checks(screening,null).some(f=>f.severity==="Warning" && f.message.includes("stress scale")));
screening.analysis.options.rpm=9000;
assert.ok(!checks(screening,null).some(f=>f.message.includes("stress scale")));
