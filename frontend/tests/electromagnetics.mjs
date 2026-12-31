import assert from "node:assert/strict";
import {
  difference, apertureArea, phaseZero, waveComponents, signedSurfaces, validWaveSettings, temReference, redistributedPower, scatteredElectric,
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

// The Re(E exp(-iωt)) quarter-cycle must recover +Im, with a fixed level.
const tetra={points:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]],cells:[[0,1,2,3]]};
const components=waveComponents([
  {name:"Re Hx",unit:"A/m",values:[10,10,10,10]},
  {name:"Im Hx",unit:"A/m",values:[1,1,1,1]},
  {name:"Re Ex",unit:"V/m",values:[2,2,2,2]},
  {name:"Re Ey",unit:"V/m",values:[-1,-1,-1,-1]},
  {name:"Im Ey",unit:"V/m",values:[-1,1,-1,-1]},
]);
assert.deepEqual(components.map(c=>c.name),["Ey","Hx"]);
const [negative,positive]=signedSurfaces(tetra,components[0],90,.5/Math.SQRT2);
assert.ok(positive.points.length===3 && negative.points.length===3);
assert.ok(positive.points.every(([x])=>Math.abs(x-.75)<1e-12));
assert.ok(negative.points.every(([x])=>Math.abs(x-.25)<1e-12));
assert.ok(signedSurfaces(tetra,components[0],0,.5/Math.SQRT2).every(s=>!s.triangles.length));
assert.ok(validWaveSettings({component:"Ez",degrees:90,level:55,flow:true}));
for (const invalid of [{degrees:360},{level:0},{strength:"false"},{component:"E"},{cutoff:100}])
  assert.equal(validWaveSettings(invalid),false);

// Centroid z=.25, input z=-.25. For n=1.5 and vacuum wavelength 3,
// the unit incident phasor advances exactly a quarter cycle.
const fixture={physics:"wave",items:[],bg:{n:1.5},wavelength:3};
const solution={...tetra,labels:[0],volumes:[1/6]};
const tem=temReference(fixture,solution);
assert.equal(tem.homogeneous,true);
for (const [n,loss,expected] of [[1.5,0,true],[1.6,0,false],[1.5,.1,false]]) {
  const model={...fixture,items:[{op:"layer",mat:{n,loss}}]};
  assert.equal(temReference(model,{...solution,labels:[1]}).homogeneous,expected);
  assert.equal(temReference(model,solution).homogeneous,true);
}
assert.equal(temReference({...fixture,guidedMode:1},solution),undefined);
assert.equal(temReference({...fixture,physics:"static"},solution),undefined);
// Ey = i, Hx = -i n/Z0. A quadrature reference also catches missing conjugation.
const admittance=1.5/376.730313668;
for(const [ratio,expected] of [[1,0],[.5,-50],[0,-100],[-.25,-125],[1.5,50]]) {
  const rows=[[0,0,0,0,1,0,0,0,0,-ratio*admittance,0,admittance/4]];
  const field=redistributedPower(solution,rows,tem.incidentPower);
  assert.ok(field.values.every(v=>Math.abs(v-expected)<1e-10));
  assert.ok(Math.abs(field.vectors[0][2]-expected)<1e-10);
  assert.ok(Math.abs(field.vectors[0][0]-25)<1e-10);
  assert.equal(field.vectors[0][1],0);
}
const incident=[[0,0,0,0,1,0]];
assert.ok(Math.hypot(...scatteredElectric(tetra,incident,tem.beta,.5)[0])<1e-14);
assert.ok(Math.hypot(...scatteredElectric(tetra,incident,-tem.beta,.5)[0])>1.99);
const combined=[[.2,.3,0,0,1.4,0]];
const [residual]=scatteredElectric(tetra,combined,tem.beta,.5);
assert.ok(Math.abs(Math.hypot(...residual)**2-.29)<1e-14);
assert.equal(combined[0][4],1.4);
assert.ok(validWaveSettings({scattering:true,scatteringFlow:false}));
assert.equal(validWaveSettings({scattering:1}),false);

const slab={op:"layer",kind:"box",mat:{n:2,loss:0},size:[1,1,.5],center:[0,0,0]};
const stack={...fixture,size:[1,1,1],items:[slab]};
const layered=temReference(stack,{...solution,labels:[1]});
assert.ok(layered.layered);
for(const patch of [{angle:10},{center:[.1,0,0]},{kind:"sphere"},{size:[.99,1,.5]}]){
  assert.equal(temReference({...stack,items:[{...slab,...patch}]},{...solution,labels:[1]}).layered,false);
}
const axial=redistributedPower(solution,[[0,0,0,0,1,0,0,0,0,-.5*admittance,0,admittance/4]],tem.incidentPower,layered.layered);
assert.deepEqual(axial.vectors[0].slice(0,2),[0,0]);
assert.ok(Math.abs(axial.vectors[0][2]+50)<1e-10);
assert.ok(axial.values.every(v=>Math.abs(v+50)<1e-10));
assert.ok(validWaveSettings({scatteringCloud:true,lineDensity:6,lineWidth:50}));
for (const bad of [{scatteringCloud:1},{lineDensity:8},{lineWidth:0},{lineWidth:201}]) {
  assert.equal(validWaveSettings(bad),false);
}

assert.equal(phaseZero([1,0,-1],[0,1,-1]).sign,1);
assert.equal(phaseZero([1,0,-1],[0,-1,1]).sign,-1);
assert.equal(phaseZero([1,2,3],[-1,0,1]),undefined);
assert.equal(phaseZero([0,1,-1],[0,1,1]),undefined);
assert.equal(phaseZero([1,0,-1],[1,0,-1]),undefined);
assert.ok(validWaveSettings({optical:"Phase",seeds:"power",mid:40,axis:2,db:20}));
for (const bad of [{maximum:0},{profile:"on"},{axis:3},{mid:NaN},{seeds:"unknown"},{optical:"RGB"}])
  assert.equal(validWaveSettings(bad),false);

assert.ok(validWaveSettings({quality:"Scientific",palette:"Ocean",fronts:4,planeOpacity:0,low:12}));
for(const bad of [{fronts:-1},{palette:"custom"},{low:120},{quality:"?"},{hideCloud:"true"}])assert.ok(!validWaveSettings(bad));

const triangle=[[0,0,0],[2,0,0],[0,2,0]];
assert.equal(apertureArea(triangle,[0,0,0],[1,1,0],2),1);
assert.equal(apertureArea(triangle,[2,2,0],[1,0,0],2),.5);
assert.equal(apertureArea(triangle,[3,3,0],[4,4,0],2),0);
assert.equal(apertureArea(triangle.map(([x,y,z])=>[x,z,y]),[0,0,0],[2,0,2],1),2);

assert.ok(validWaveSettings({ramp:["#000000","#aabbcc","#ffeedd"],webgpu:true}));
assert.ok(!validWaveSettings({ramp:["#000000","red","#ffeedd"]}));

const run3={project:{size:[1,1,1]},data:{meshId:"same",points:[[0,0,0],[1,0,0]]}};
const ref3={name:"E",unit:"V/m",values:[0,2]}, test3={...ref3,values:[1,1]};
assert.deepEqual(difference(run3,run3,test3,false,ref3,"absolute").values,[1,1]);
assert.deepEqual(difference(run3,run3,test3,false,ref3,"pointwise",10).values,[500,-50]);
assert.deepEqual(difference(run3,run3,test3,false,ref3,"ratio",10).values,[0,.5]);
const phaseRef={name:"Phase",unit:"rad",values:[3.1,-.2]};
assert.ok(difference(run3,run3,{...phaseRef,values:[3.6-2*Math.PI,.3]},false,phaseRef,"aligned").values.every(x=>Math.abs(x)<1e-10));

const self3={...test3,values:[1.2,-2.5]};
assert.deepEqual(difference(run3,run3,self3,false,self3,"ratio",2).values,[1,1]);
