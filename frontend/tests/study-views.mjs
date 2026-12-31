import assert from "node:assert/strict";
import { projectView, requestedViews, resolveStudyView, viewBytes, readingLabel, splitStudyPlan } from "./api.mjs";

const heat = { name: "Temperature", unit: "K", values: [302] };
const flux = { name: "Heat flux", unit: "W/m²", values: [10], planar: [[10, 0]] };
const potential = { name: "Potential", unit: "V", values: [1] };
const field = { mode: "Field", display: "Slice", field: "" };
const section = {
  points: [[0, 0], [1, 0], [0, 1]],
  cells: [[0, 1, 2]],
  fields: [heat, flux, potential],
  metrics: [],
  temperatureDefects: [0.7, 0.00001],
  timeline: { samples: [] },
  verification: { passed: true },
};
const saved = projectView(section, [field]);
assert.deepEqual(saved.fields, [heat, flux]);
assert.equal(saved.points, section.points);
assert.equal(saved.temperatureDefects, section.temperatureDefects);
assert.equal(saved.verification, section.verification);
assert.ok(!("timeline" in saved));
assert.ok("timeline" in section);
assert.equal(viewBytes(saved) - viewBytes({ ...saved, temperatureDefects: undefined }), 16);
assert.deepEqual(projectView(saved, [field]), saved);
const other = projectView(section, [{ ...field, field: "Potential" }]);
assert.equal(other.primaryField, heat.name);
assert.equal(resolveStudyView(other, field).ready, false);
assert.equal(resolveStudyView(other, field, true).field, potential);
assert.equal(resolveStudyView(undefined, { mode: "Geometry" }).ready, true);
assert.equal(resolveStudyView(undefined, { mode: "Mesh" }).ready, false);
assert.equal(resolveStudyView(saved, { mode: "Mesh" }).ready, true);

const volume = {
  points: [[0, 0, 0]], cells: [], volumes: [], fields: [heat],
  displacementNm: [[0, 1, 0]], couplingDefects: [0.1, 0.001],
};
const motion = { ...field, display: "Deformation" };
const flow = { ...field, display: "Streamlines" };
const scalar = projectView(volume, [field]);
assert.equal(scalar.couplingDefects, volume.couplingDefects);
assert.equal(resolveStudyView(scalar, motion).ready, false);
assert.equal(resolveStudyView(scalar, flow).ready, false);
assert.equal(resolveStudyView(projectView(volume, [motion]), motion).ready, true);
const velocity = { name: "Velocity", vectors: [[1, 0, 0]] };
assert.equal(resolveStudyView({ ...volume, fields: [velocity] }, flow).ready, true);

const plan = {
  source: { format: 3 }, axes: [{ key: "size" }], field: { unit: "K" },
  view: field, layout: "Single", plots: [{ widget: "Model" }, { widget: "Model", view: motion }],
};
assert.deepEqual(requestedViews(plan), [field]);
assert.deepEqual(requestedViews({ ...plan, layout: "Grid" }), [field, motion]);
const { inputs, presentation } = splitStudyPlan(plan);
assert.deepEqual(inputs, splitStudyPlan({ ...plan, view: motion, layout: "Grid", columns: 4 }).inputs);
assert.notDeepEqual(inputs, splitStudyPlan({ ...plan, axes: [] }).inputs);
assert.equal(presentation.view, field);
assert.equal(readingLabel(plan, "Field monitor"), "Field monitor (K)");
assert.equal(readingLabel(plan, "Resistance (Ω)"), "Resistance (Ω)");

import { assessment, refineStudy, correlation, insideBrush, gridEffects, interpolateGrid, robustCandidate } from "./api.mjs";
{
  const axes=[{key:"x",low:0,high:4,count:5,spacing:"Linear"}];
  const sweep={axes,method:"Sweep",metric:"y",title:"Resonance",constraint:"y",limit:1,direction:"≤"};
  const rows=[4,1,0,1,4].map((y,x)=>({point:{x},metrics:{y}}));
  assert.equal(assessment(sweep,rows[0]).feasible,false);
  assert.equal(assessment(sweep,rows[2]).numerical,undefined);
  assert.deepEqual(refineStudy(sweep,rows,axes,[1,3],0,"Uniform").axes[0].values,[1,1.5,2,2.5,3]);
  assert.deepEqual(refineStudy(sweep,rows,axes,[],0,"Peak or dip").axes[0].values,[0,1,1.5,2,2.5,3,4]);
  assert.deepEqual(refineStudy(sweep,rows,axes,[],0,"Limit crossings").axes[0].values,[0,0.5,1,2,3,3.5,4]);
  assert.throws(()=>refineStudy(sweep,rows,[{...axes[0],integer:true}],[],0,"Uniform"));
  assert.equal(axes[0].spacing,"Linear");
  assert.equal(robustCandidate(sweep,rows,1,"y","Minimize").index,2);
  assert.equal(correlation([1,2,3],[3,2,1]),-1);
  assert.equal(correlation([1,1,1],[1,2,3]),undefined);
  const polygon=[{x:0,y:0},{x:1,y:0},{x:0,y:1}];
  assert.equal(insideBrush({x:.25,y:.25},polygon,true),true);
  assert.equal(insideBrush({x:.75,y:.75},polygon,true),false);
  assert.equal(insideBrush({x:.75,y:.75},[{x:1,y:1},{x:0,y:0}],false),true);
  const square=[0,1].flatMap(x=>[0,1].map(z=>({point:{x,z},metrics:{y:x+2*z,other:(x-.5)*(z-.5)}})));
  const dimensions=[{key:"x"},{key:"z"}];
  const grid=gridEffects(square,dimensions,"y");
  assert.deepEqual(grid.effects,[.2,.8]);
  assert.equal(gridEffects(square,dimensions,"other").interaction,1);
  assert.equal(gridEffects(square.slice(0,3),dimensions,"y"),undefined);
  assert.deepEqual(interpolateGrid(grid,[.25,.5]),{value:1.25,exact:false});
  assert.equal(interpolateGrid(grid,[2,1]),undefined);
}
