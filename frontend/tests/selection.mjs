import assert from "node:assert/strict";
import { sameStepSolids, pattern, regionStats, alignment } from "./api.mjs";

// Integrate f(x,y) = 2x + y over a rectangle straddling a diagonal.
{
 const cut = {vertices:[[0,0,0],[1,0,0],[1,1,0],[0,1,0]],triangles:[[0,1,2],[0,2,3]],intensity:[0,2,3,1]};
 const stats=regionStats(cut,[.75,.75,0],[.25,.25,0],[1,0,0],[0,1,0]);
 assert.deepEqual(stats,{area:.25,integral:.375,average:1.5});
 const clipped=regionStats(cut,[-2,-1,0],[.5,2,0],[1,0,0],[0,1,0]);
 assert.ok(Math.abs(clipped.integral-.5)<1e-12 && Math.abs(clipped.area-.5)<1e-12);
 const project={size:[6,6,6],items:[{name:"A",kind:"box",center:[1,0,0],size:[1,.5,.5]}]};
 const asym={size:[6,6,6],items:[{...project.items[0],kind:"extrusion",angle:30,points:[[-.2,0],[.4,0],[.1,.4]]}]};
 const reflected=pattern(asym,0,2,1,0,0,false,[0,0],{axis:0,offset:0});
 assert.deepEqual(reflected.copies[0].center,[-1,0,0]);
 assert.equal(reflected.copies[0].angle,-30);
 assert.deepEqual(reflected.copies[0].points,[[-.1,.4],[-.4,0],[.2,0]]);
 assert.equal(asym.items[0].points[0][0],-.2);
 const ring=pattern(project,0,4,1,0,0,true,[0,0]);
 assert.equal(ring.error,"");
 assert.equal(ring.copies.length,3);
 assert.ok(Math.abs(ring.copies[0].center[0])<1e-12 && ring.copies[0].center[1]===1);
 assert.equal(ring.copies[0].angle,90);
 assert.equal(pattern(project,0,3,2,-1,1,false,[0,0]).copies.length,5);
 assert.ok(pattern(project,0,2,1,2,0,false,[0,0]).error);
 assert.ok(pattern(project,0,5,5,0,0,false,[0,0]).error);
 assert.deepEqual(alignment(.52,1,[0,2],.03),{position:.5,guide:0});
 assert.equal(alignment(.52,1,[0,2],.01),undefined);
}

import {finishVertex,cornerProfile,constrainProfile} from "./api.mjs";
{
  const outline={size:[3,1,1],points:[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],lockAxes:true,edgeLengths:[2,null,null,null]};
  constrainProfile(outline);
  assert.ok(Math.abs((outline.points[1][0]-outline.points[0][0])*3-2)<1e-7);
  assert.ok(Math.abs(outline.points[1][0]-outline.points[2][0])<1e-7);
  outline.points[2][0]+=1e-10;
  outline.edgeLengths[0]=1.5;
  constrainProfile(outline);
  assert.ok(Math.abs(outline.points[1][0]-outline.points[2][0])<1e-7);
  outline.edgeLengths[0]=4;
  assert.throws(()=>constrainProfile(outline),/conflict/);
}

for(let mask=1;mask<16;mask++){
  const profile=cornerProfile([2,3,1],.25,true,mask);
  assert.equal(profile.length,4+5*mask.toString(2).split("1").length-5);
  assert.equal(profile.some(([x,y])=>x===.5 && y===.5),!(mask&1));
}
assert.throws(()=>cornerProfile([2,3,1],.25,true,0));

{
  const outline=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  const arc=finishVertex(outline,[4,2,1],2,.25,true);
  for(const [x,y] of arc.slice(2,8))assert.ok(Math.abs(Math.hypot(4*x-1.75,2*y-.75)-.25)<1e-10);
  assert.equal(finishVertex(outline,[4,2,1],0,.2,false).length,5);
  assert.throws(()=>finishVertex(outline,[4,2,1],0,2,true));
}

import { parseVolume, prepare, preset, validate } from "./api.mjs";

// A body name can be reused after deletion. Only an explicit reassignment
// should attach the boundary condition to its replacement.
{
  const original = preset("Twin bead capacitor");
  const model = prepare(original);
  const anode = model.items.find(s => s.name === "Anode");
  const target = model.contacts.terminal;
  assert.ok(target.bodyId && target.bodyId === anode.selectionId);
  assert.equal(original.contacts.terminal.bodyId, undefined);
  const roundTrip = prepare(parseVolume(JSON.parse(JSON.stringify(model))));
  assert.equal(roundTrip.contacts.terminal.bodyId, target.bodyId);
  roundTrip.items.reverse();
  roundTrip.grid[0]++;
  assert.deepEqual(validate(roundTrip), []);
  const copy = pattern(model, model.items.indexOf(anode), 2, 1, 0, 0.1, false, [0,0]).copies[0];
  assert.equal(copy.selectionId, undefined);
  const rejected = p => validate(prepare(p)).some(i => i.mode === "Physics" && i.message.includes("Terminal"));
  model.items.push({...anode, name:"Another"});
  assert.ok(rejected(model));
  model.items.pop();
  delete anode.selectionId;
  assert.ok(rejected(model));
  delete target.bodyId;
  const rebound = prepare(model);
  assert.notEqual(rebound.contacts.terminal.bodyId, roundTrip.contacts.terminal.bodyId);
  assert.ok(!rejected(rebound));
  target.bodyId = "";
  assert.throws(() => parseVolume(model), /Invalid contacts/);

  const missing = prepare({...original, items: []});
  missing.items = original.items;
  assert.ok(rejected(missing));
}

import { sphereVolumes } from "./api.mjs";

// A Boolean operand consumes an item index but no material label.
{
  const model = preset("Twin bead capacitor");
  const [a,b] = model.items;
  const exact = Math.PI / 6;
  const mesh = {cells:[[],[],[],[]], labels:[1,0,2,1], volumes:[0.5*exact,2,1.01*exact,0.49*exact]};
  const rows = sphereVolumes(model,mesh);
  assert.equal(rows[0].comparison.exact,exact);
  assert.ok(Math.abs(rows[0].comparison.percent + 1) < 1e-12);
  assert.ok(Math.abs(rows[1].comparison.percent - 1) < 1e-12);
  assert.equal(rows[1].comparison.measured,mesh.volumes[2]);
  const missing = sphereVolumes(model,{...mesh,labels:[1,0,0,1]});
  assert.equal(missing[1].comparison,undefined);
  assert.equal(sphereVolumes(model,{...mesh,volumes:[NaN,2,3,4]})[0].comparison,undefined);
  assert.equal(sphereVolumes(model,{...mesh,labels:[1,0,3,1]})[0].comparison,undefined);
  const csg = sphereVolumes({...model,items:[a,{...a,op:"subtract"},b]},mesh);
  assert.equal(csg[0].comparison,undefined);
  assert.equal(csg[1].label,2);
  assert.equal(csg[1].comparison.measured,mesh.volumes[2]);
  for (const center of [[0,0,0],[0.32,0,0]]) {
    const touching = sphereVolumes({...model,items:[a,{...b,center}]},mesh);
    assert.ok(touching.every(row=>!row.comparison));
  }
  for (const center of [[1.5,0,0],[1.51,0,0]])
    assert.equal(sphereVolumes({...model,items:[a,{...b,center}]},mesh)[1].comparison,undefined);
  const blocker = {...b,kind:"box",center:[0.2,0,0],size:[0.1,1.8,1],angle:90};
  assert.equal(sphereVolumes({...model,items:[a,blocker]},mesh)[0].comparison,undefined);
  assert.equal(sphereVolumes({...model,items:[a,{...b,size:[1,0.9,1]}]},mesh)[1].comparison,undefined);
}

// Scaling all lengths from 1 µm to 1 nm should leave percentage errors unchanged.
{
  const model = preset("Twin bead capacitor");
  for (const body of model.items) {
    body.size = body.size.map(x => x / 1000);
    body.center = body.center.map(x => x / 1000);
  }
  model.size = model.size.map(x => x / 1000);
  const exact = Math.PI / 6 * 1e-9;
  const mesh = {cells:[[],[]], labels:[1,2], volumes:[0.99*exact,1.01*exact]};
  const rows = sphereVolumes(model,mesh);
  assert.ok(Math.abs(rows[0].comparison.percent + 1) < 1e-12);
  assert.ok(Math.abs(rows[1].comparison.percent - 1) < 1e-12);
}

{
 const a={name:"foil",faces:6,volume:1e9,center:[0,6.54e-21,0],box:{center:[0,0,0],size:[1000,1000,1000]}};
 const b={...a,name:"pad"};
 assert.ok(sameStepSolids([a],[{...a,center:[0,-4.16e-22,0],volume:1e9+1e-5}]));
 for(const changed of [null,b,{...a,faces:5},{...a,center:[0,1e-8,0]},{...a,volume:1e9+1},
   {...a,box:null},{...a,box:{...a.box,size:[1000,1000,999]}},{...a,center:[0,null,0]}])
   assert.equal(sameStepSolids([a],[changed]),false);
 assert.equal(sameStepSolids([a,b],[b,a]),false);
 assert.equal(sameStepSolids([a,a],[a,a]),false);
}
