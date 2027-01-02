import "./tests/lattice.mjs";
import "./sync-shared.mjs";
import "./tests/inspectors.mjs";
import "./tests/engineering-additions.mjs";
import "./tests/engineering-workflows.mjs";
import "./tests/diagnostics.mjs";
import { OrthographicCamera, Vector3 } from "three";
import assert from "node:assert/strict";
import {
  coreSegments, bodySurfaces, opacityField, layerField, velocityFields, frameVolume, studySamples, propose, customList, linkInputs, passes, studyLabels, studyScale, gridAxis, studyReading, appendReading, studyDefaults, resonance, stages, wakeReading, assessSolution, auditRun, spectrum, distribution, polarization,
  tutorials, flagships, SweepQueue, references, sample, opticalRange, unavailable,
  applyReference, assignVolume, sampledOptimum, designCases, scoreDesign, validProfile, extendEnd,
  nextDesign, cornerProfile, volumeAbove, parseSpectrum, opticalSample, rankDesigns, dispersionRows,
  tolerancePairs, importLayout, designSolid, designBody, cellAt, traceFlow, flowTexture,
  checks, solveTiming, budgetGuide, previewRefinement, readDrawings, writeDrawings, recoverVolume, saveDraft, runJob,
  probeTriangle, isosurface, volumeFigure, phaseSamples, companionVector, fieldRange, peakMagnitude,
  recoverCorners, fraction, crossing, levels, automaticPalette, palettes, polygonTarget, blank,
  item, referenceSamples, extremePoint, pathSample, onPath, triangleArea, derive,
  parameterInputs, expressions, geometry, bindDimension, constrain, dimensionInput, EditHistory,
  catalog, examples, previews,
  stretchFace, prepare, scatteringCheck, wavelengthGrid, assign, validate, displayField,
  rescaleGrid, meshSeries, convergenceRows, meshCandidates, meshLimit, difference, exterior,
  indexAt, resolve, project, adaptiveQuantity, parse, captions,
  preset, activePhysics, selectPhysics, parseVolume, extrude,
  interpolate, formatIntegral, boxSection, sliceIntegral, cutSection, meshFaces, meshEdges,
  curvedSurface, roundLayers,
} from "./tests/api.mjs";
import "./tests/playback.mjs";
import "./tests/physics-plots.mjs";
import "./tests/physics-plan.mjs";
import "./tests/study-views.mjs";

// A zoomed model stays centered in the space beside the floating inspector.
{
  globalThis.innerWidth = 1340;
  const panel = {offsetWidth:325,getBoundingClientRect:()=>({left:1186-panel.offsetWidth,right:1186})};
  const drawer = {offsetHeight:0,getBoundingClientRect:()=>({top:723-drawer.offsetHeight})};
  const host = {
    clientWidth:1186, clientHeight:723,
    getBoundingClientRect:()=>({left:0,right:1186,width:1186,height:723,bottom:723}),
    closest: selector => selector === ".float-host" ? host : null,
    querySelector: selector => selector === ".studio-inspector" ? panel : selector === ".results-drawer" ? drawer : null
  };
  const camera = new OrthographicCamera();
  frameVolume(host, camera, 4);
  for (const zoom of [1, 1.4, 2.65]) {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    const center = new Vector3().project(camera);
    assert.ok(Math.abs((center.x + 1) * host.clientWidth - (host.clientWidth - 325)) < 1e-6);
  }
  panel.offsetWidth = 0;
  drawer.offsetHeight = 180;
  frameVolume(host, camera, 4);
  const center = new Vector3().project(camera);
  assert.ok(Math.abs(center.x) < 1e-6);
  assert.ok(Math.abs(center.y * host.clientHeight - 180) < 1e-6);
  delete globalThis.innerWidth;
}

// The twin-bead electrode is held at 1 V. Numerical jitter must not fill the plot.
{
  const axis = gridAxis([900,950,1000,1050,1100], 0, 500, true, true);
  assert.deepEqual(axis.edges, [0,100,200,300,400,500]);
  assert.deepEqual(axis.ticks.map(t => t.at), [50,150,250,350,450]);
  const uneven = gridAxis([1,2,4], 70, 0, true, false);
  assert.equal(uneven.edges[2], (uneven.position(2) + uneven.position(4)) / 2);
  const dense = gridAxis(Array.from({length:101}, (_, i) => i), 0, 374, true, true);
  assert(dense.ticks.length < 20);
  assert.equal(dense.ticks.at(-1).text, "100");
  const readings = [1.0000000000003753, 1.00000000000165];
  const scale = studyScale(readings);
  assert(scale.padded);
  assert(scale.fraction(readings[1]) - scale.fraction(readings[0]) < 1e-6);
  assert.deepEqual(studyLabels(scale.ticks), ["1.00005", "1", "0.99995"]);
  assert.deepEqual(studyScale([1,1]).ticks, [1]);
  assert.equal(studyScale([0,0]).fraction(0), 0.5);
  assert.deepEqual(studyScale([-2e-12,0,1e-12], true).ticks, [2e-12,0,-2e-12]);
  assert.equal(studyScale([-1.000000001,-1]).padded, true);
  assert.equal(studyScale([1e-17,2e-17]).padded, false);
  assert.deepEqual(studyLabels([0.8,0.9,1,1.1,1.2]), ["0.8","0.9","1","1.1","1.2"]);
  assert.equal(new Set(studyLabels([1, 1.00000001, 1.00000002])).size, 3);
  assert.equal(new Set(studyLabels(studyScale([0,scale.span]).ticks)).size, 3);
}

import "./tests/electromagnetics.mjs";
import "./tests/quantities.mjs";
import "./tests/selection.mjs";
import "./tests/renderer.mjs";
import "./tests/serialization.mjs";
for (const [name] of catalog) {
  assert.ok(previews[name] && captions[name], `Missing thumbnail or caption for ${name}`);
  if (name !== "EME cavity") {
    const model = project(name);
    assert.equal(parse(model).name, name);
    model.name = "Changed";
    assert.equal(project(name).name, name, `Example ${name} must return a fresh copy`);
  }
}
for (const name of examples) {
  assert.ok(previews[name] && captions[name], `Missing thumbnail or caption for ${name}`);
  const model = preset(name);
  assert.equal(parseVolume(model).name, name);
  model.name = "Changed";
  assert.equal(preset(name).name, name, `Example ${name} must return a fresh copy`);
}
const snapDrawing = blank();
const validCopy = {id:"test",date:100,model:snapDrawing};
assert.deepEqual(readDrawings(JSON.stringify([null,validCopy,{model:{}}]),true),[validCopy]);
assert.deepEqual(readDrawings(JSON.stringify([{},snapDrawing,null,snapDrawing]),false),[snapDrawing,snapDrawing]);
assert.throws(()=>readDrawings("{}",false),/collection/);
for (const original of ["{", JSON.stringify([null,validCopy])]) {
  const saved = new Map([["studio-copies",original]]);
  const storage = { getItem:key=>saved.get(key), setItem:(key,value)=>saved.set(key,value) };
  assert.equal(writeDrawings(storage,"studio-copies",[validCopy]),true);
  assert.equal(saved.size,2);
  assert.ok([...saved.values()].includes(original));
  assert.equal(writeDrawings(storage,"studio-copies",[validCopy]),false);
  saved.set("studio-copies",original);
  storage.setItem = () => { throw Error("Full"); };
  assert.throws(()=>writeDrawings(storage,"studio-copies",[]),/Full/);
  assert.equal(saved.get("studio-copies"),original);
}
const block = item(snapDrawing, "rectangle", 0.1, 0.2, 1, 0.8);
snapDrawing.items.push(block);
assert.deepEqual(polygonTarget(snapDrawing, [], [0.64,-0.23], 100, 0.2).point, [0.6,-0.2]);
const midpointSnap = polygonTarget(snapDrawing, [], [0.62,0.22], 100, 0.2);
assert.equal(midpointSnap.kind, "point");
assert.ok(Math.abs(midpointSnap.point[1]-0.2)<1e-12 && midpointSnap.point[0]===0.6);
const edgeSnap = polygonTarget(snapDrawing, [], [0.64,0.04], 100, 0.2);
assert.equal(edgeSnap.kind, "edge");
assert.ok(Math.abs(edgeSnap.point[1]-0.04)<1e-12 && edgeSnap.point[0]===0.6);
assert.equal(polygonTarget(snapDrawing, [], [0.64,0.04], 300, 0.2).kind, "grid");
assert.equal(polygonTarget(snapDrawing, [], [0.64,0.04], 100, 0).kind, "free");
block.hidden = true;
assert.equal(polygonTarget(snapDrawing, [], [0.64,0.12], 100, 0.2).kind, "grid");
assert.equal(polygonTarget(snapDrawing, [], [1.97,0.43], 100, 0.2).kind, "edge");
assert.deepEqual(polygonTarget(snapDrawing, [[0.31,0.41]], [0.28,1.01], 100, 0.2).point,[0.31,1]);
assert.equal(polygonTarget(snapDrawing, [[0,0],[1,0],[1,1]], [0.08,0], 100, 0.2).kind,"close");
snapDrawing.items.push(item(snapDrawing, "circle", 0, 0, 1, 1));
const rimSnap = polygonTarget(snapDrawing, [], [0.32,0.42], 100, 0.2);
assert.equal(rimSnap.kind, "edge");
assert.ok(Math.abs(Math.hypot(...rimSnap.point)-0.5)<1e-12);
const expr = expressions("width = 500 nm\ngap = 0.15 µm\npitch = width + gap");
assert.equal(expr.length("-pitch/2"), -0.325);
assert.throws(() => expr.length("width + 1"));
assert.throws(() => expr.length("window.alert(1)"));
assert.throws(() => expr.length("width / 0"));
assert.throws(() => indexAt("silicon", 500));
assert(Math.abs(indexAt("silica", 1550) - 1.444023621703261) < 1e-12);
assert(indexAt("silica", 1310) > indexAt("silica", 1550));
const drawing = project("Directional coupler");
drawing.bg.model = "silica";
drawing.parameters = "gap = 100 nm";
drawing.items[0].bind = { x: "-(gap + 500 nm) / 2" };
assert.equal(resolve(drawing).items[0].x, -0.3);
drawing.study.wavelength = 1310;
drawing.parameters = "gap = 200 nm";
assert.equal(resolve(drawing).items[0].x, -0.35);
assert.equal(drawing.bg.n, indexAt("silica", 1310));
assert.deepEqual(parse(JSON.parse(JSON.stringify(drawing))), drawing);

const section = project("Directional coupler");
const solid = extrude(section);
assert.equal(solid.physics, "wave");
assert.equal(solid.wavelength, 1.55);
assert.equal(solid.items[0].center[0], section.items[0].x);
assert.equal(solid.items[0].size[2], solid.size[2] / 2);
assert.throws(() => extrude(project("Biaxial guide")));
assert.throws(() => parseVolume({ ...solid, grid: [1] }));

const sphere = preset("Dielectric sphere");
const { vertices, triangles } = curvedSurface(sphere.items[0]);
assert.equal(triangles.length, 2 * vertices.length - 4);
for (const point of vertices) assert.ok(Math.abs(Math.hypot(...point) - 0.8) < 1e-12);
const incidences = new Map();
for (const tri of triangles)
  for (let k = 0; k < 3; k++) {
    const key = [tri[k], tri[(k + 1) % 3]].sort((a, b) => a - b).join(",");
    incidences.set(key, (incidences.get(key) ?? 0) + 1);
  }
assert.ok([...incidences.values()].every((n) => n === 2));
assert.equal(roundLayers(sphere).length, 1);
assert.equal(roundLayers(preset("Perforated bridge")).length, 0);
const points = Array.from({ length: 8 }, (_, i) => sphere.size.map((s, k) => s * (((i >> k) & 1) - 0.5)));
points.push([0.13, -0.41, 0.22]);
const cells = [];
for (const [a, b, c, d] of [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
])
  cells.push([a, b, c, 8], [a, c, d, 8]);
const mesh = { points, cells };
const outer = meshFaces(mesh, () => 1);
assert.equal(outer.length, 12);
assert.equal(meshEdges(points, outer).length, 18 * 3);
assert.ok(outer.every((f) => !f.slice(0, 3).includes(8) && f.slice(0, 3).every((n) => cells[f[4]].includes(n))));
assert.equal(meshFaces(mesh, (c) => (c === 2 ? 1 : -1)).length, 4);
const interfaces = meshFaces(mesh, (c) => (c === 2 ? 1 : 0));
assert.equal(interfaces.filter((f) => f[3] === 1 && f[4] === 2).length, 4);
assert.equal(interfaces.length, 15);
const samples = points.map(([x, y, z]) => 2 * x - 3 * y + 4 * z + 7);
for (const pt of [...vertices, [2, 1.5, 1], [-2, -1.5, -1]])
  assert.ok(Math.abs(interpolate(mesh, samples, pt) - (2 * pt[0] - 3 * pt[1] + 4 * pt[2] + 7)) < 1e-11);

for (const plane of [-1, -0.41, 0, 0.22, 0.61, 1]) {
  const cut = cutSection(mesh, samples, 2, plane, plane === -1);
  let area = 0;
  for (const triangle of cut.triangles) {
    const [a, b, c] = triangle.map((i) => cut.vertices[i]);
    area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  assert.ok(Math.abs(area - 12) < 1e-10);
  cut.vertices.forEach(([x, y, z], i) => {
    assert.ok(Math.abs(z - plane) < 1e-11);
    assert.ok(Math.abs(cut.intensity[i] - (2 * x - 3 * y + 4 * z + 7)) < 1e-11);
  });
}
assert.ok(Number.isNaN(interpolate(mesh, samples, [2.1, 0, 0])));

assert.equal(new Set(references.map(item=>item.name)).size, references.length);
for (const item of references) {
  const limits = opticalRange(item);
  if (limits) {
    for (let i=0; i<=100; i++) {
      const nm = i===100 ? limits[1] : limits[0] + (limits[1]-limits[0])*i/100;
      const optical = sample(item,nm);
      assert.ok(optical.n>0 && optical.loss>=0, item.name);
    }
    assert.throws(()=>sample(item,limits[1]+1));
  }
  if (item.k) assert.ok(item.k>0 && item.capacity>0);
  if (item.sigma) assert.ok(item.sigma>0);
  if (item.alpha !== undefined) assert.ok(item.sigma>0 && item.alpha>0);
  if (item.cp) assert.equal(item.capacity,item.cp*item.rho);
}
const silicon = references.find(item => item.formula === "Si");
const wafer = applyReference({alpha:.01,q:12}, silicon, {fields:["n","k","sigma","eps"],nm:1550});
assert.equal(wafer.model,"silicon");
assert.equal(wafer.n,indexAt("silicon",1550));
assert.deepEqual([wafer.k,wafer.capacity,wafer.sigma,wafer.eps,wafer.alpha,wafer.q],[130,2329*700,.0003125,11.7,undefined,12]);
const crystal = {name:"Lab",tensor:[[2,.1,0],[.1,3,0],[0,0,4]]};
assert.ok(unavailable(crystal,{fields:["n"],nm:1550}));
assert.deepEqual(applyReference({n:1,loss:.1},crystal,{planar:true,fields:["n"],nm:1550}).tensor,crystal.tensor);
const solidStudy = prepare(preset("Buried heat source"));
solidStudy.structural = {young:70,poisson:.33,expansion:20,clamp:"z_min"};
assignVolume(solidStudy,[0],silicon,{fields:["k"],nm:1550},true);
assert.deepEqual(solidStudy.structural,{young:130,poisson:.28,expansion:2.6,clamp:"z_min"});
const copper = references.find(item=>item.formula==="Cu");
const gold = references.find(item=>item.formula==="Au");
const light = {fields:["n"],nm:520.9};
assert.deepEqual(sample(gold,520.9),{n:0.62,loss:2.081});
assert.ok(unavailable(gold,{...light,lossless:true}));
assert.ok(unavailable(copper,{...light,fields:["eps"]}));
assert.ok(Math.abs(indexAt("CaF2",589.3)-1.4338)<0.0002);
assert.ok(Math.abs(indexAt("H2O",589.3)-1.33334906)<1e-8);
const active = applyReference({n:1.5,q:430,sigma:1,model:"silica",thermalSlope:0.002},copper,{fields:["k","sigma"],nm:1550});
assert.equal(active.sigma,59.6e6);
assert.equal(active.capacity,8960*385);
assert.equal(active.thermalSlope,undefined);
assert.equal(active.model,"silica");
assert.equal(active.q,430);
const libraryModel = prepare(preset("Buried heat source"));
const heaterSource = libraryModel.items[1].mat.q;
assignVolume(libraryModel,[0,1],copper,{fields:["k"],nm:1550});
const count = libraryModel.media.length;
assignVolume(libraryModel,[0,1],copper,{fields:["k"],nm:1550});
assert.equal(libraryModel.media.length,count);
assert.equal(libraryModel.items[1].mat.q,heaterSource);
assert.equal(libraryModel.items[0].mat.k,401);
const opticalVolume = prepare(preset("Mie sphere"));
assignVolume(opticalVolume,[0],gold,light);
opticalVolume.wavelength=0.5486;
assert.equal(prepare(parseVolume(JSON.parse(JSON.stringify(opticalVolume)))).items[0].mat.loss,2.455);

const shared = prepare(preset("Buried heat source"));
assert.equal(shared.compute, "cpu");
assert.equal(shared.workers, 6);
const explicit = prepare({ ...shared, compute: "metal", workers: 2 });
assert.equal(explicit.compute, "metal");
assert.equal(explicit.workers, 2);
const previousHeat = shared.items[1].mat.q;
assign(shared, 1, shared.items[0].medium);
shared.media.find((m) => m.id === shared.items[0].medium).mat.k = 17;
const linked = prepare(shared);
assert.equal(linked.items[1].mat.k, 17);
assert.equal(linked.items[1].mat.q, previousHeat);
assert.equal(linked.items[0].mat.q, 0);
assert.deepEqual(parseVolume(JSON.parse(JSON.stringify(linked))), linked);
assert.deepEqual(validate(linked), []);
assert.deepEqual(validate({ ...linked, grid: [48, 48, 48] }), []);
assert.deepEqual(validate({ ...linked, grid: [56, 56, 56] }), []);
// The server checks fitted nodes and RAM for direct solves as well as CG.
assert.deepEqual(validate({ ...linked, compute: "direct", grid: [56, 56, 56] }), []);
assert.throws(() => parseVolume({ ...linked, contacts: { sink: { meshId: "x", faces: [[0, 1, -1]] } } }));
const local = structuredClone(linked);
assign(local, 1, "");
local.media.find((m) => m.id === local.items[1].medium).mat.k = 8;
const detached = prepare(parseVolume(JSON.parse(JSON.stringify(local))));
assert.equal(detached.items[1].mat.k, 8);
assert.equal(detached.items[0].mat.k, 17);
assert.equal(detached.items[1].mat.q, previousHeat);
assign(detached, 1, linked.items[0].medium);
assert.deepEqual(prepare(detached), linked);
const dense = { ...local, physics: "wave", grid: [6, 6, 20], pml: 4 };
dense.items[0].meshSize = 0.1;
const candidates = [...meshCandidates(dense)];
assert.deepEqual(candidates[0].grid, dense.grid);
assert.ok(candidates[0].items[0].meshSize > 0.1);
assert.equal(dense.items[0].meshSize, 0.1);
assert.ok(
  candidates.every(
    (p) => p.grid[2] === 20 && p.pml === 4 && p.wavelength === dense.wavelength && validate(p).length === 0,
  ),
);
assert.ok(meshLimit("Reduce mesh intervals or increase local spacing to stay within 16,000 tetrahedra."));
assert.ok(!meshLimit("Ports need a lossless background."));
const regionMesh = { ...mesh, labels: cells.map(() => 1) };
assert.equal(exterior(regionMesh, 1).length, 12);
const base = { project: sphere, data: { ...mesh, fields: [{ name: "Potential", unit: "V", values: samples }] } };
const shifted = { name: "Potential", unit: "V", values: samples.map((n) => n + 2) };
assert.ok(difference(base, base, shifted).values.every((v) => Math.abs(v - 2) < 1e-10));
assert.equal(difference(base, base, { ...shifted, unit: "K" }), undefined);

// Two materials sharing a face have distinct one-sided current densities.
const interfaceMesh = {
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ],
  cells: [
    [0, 1, 2, 3],
    [0, 1, 2, 4],
  ],
  labels: [1, 0],
  volumes: [1, 3],
};
const current = { name: "Current density", unit: "A/m²", values: [8, 8, 8, 2, 10], cellValues: [2, 10] };
const separated = displayField(interfaceMesh, current, "material");
assert.deepEqual(separated.limits, [2, 10]);
assert.equal(separated.corner(0, 0), 2);
assert.equal(separated.corner(1, 0), 10);
const mixed = displayField({ ...interfaceMesh, labels: [1, 1] }, current, "material");
assert.equal(mixed.corner(0, 0), 8);
const raw = displayField(interfaceMesh, current, "raw");
assert.equal(raw.corner(0, 0), 2);
assert.equal(displayField(interfaceMesh, current, "nodal").corner, undefined);
for (const field of [separated, raw]) {
  const cut = cutSection(interfaceMesh, field.values, 0, 0.2, false, [], field.corner);
  assert.deepEqual(cut.owners, [0, 1]);
  cut.triangles.forEach((tri, i) => tri.forEach((n) => assert.equal(cut.intensity[n], current.cellValues[i])));
  assert.equal(interpolate(interfaceMesh, field.values, [0.25, 0.25, -0.25], field.corner), 10);
  const clipped = cutSection(
    interfaceMesh,
    field.values,
    0,
    0.2,
    false,
    meshFaces(interfaceMesh, () => 1),
    field.corner,
  );
  clipped.triangles.forEach((tri, i) =>
    tri.forEach((n) => assert.equal(clipped.intensity[n], current.cellValues[clipped.owners[i]])),
  );
}
const model = prepare({...preset("Perforated bridge"), grid:[16,12,10]});
model.items[1].meshSize = 0.15;
const coarse = structuredClone(model);
rescaleGrid(coarse, [8, 6, 5]);
assert.equal(coarse.items[1].meshSize, 0.3);
const trial = {
  id: 1,
  project: coarse,
  data: { meshId: "a", cells: [0, 1], metrics: [["Power", 0]], fields: [current] },
};
const refined = {
  id: 2,
  project: model,
  data: { meshId: "b", cells: [0, 1, 2], metrics: [["Power", 1]], fields: [{ ...current, cellValues: [3, 11, 4] }] },
};
const series = meshSeries(
  [refined, trial, { ...trial, project: { ...model, voltage: 8 }, data: { ...trial.data, meshId: "c" } }],
  refined,
);
assert.deepEqual(series, [trial, refined]);
assert.equal(convergenceRows(series, "Peak |Current density| (A/m²)")[1].percent, 10);
assert.equal(convergenceRows(series, "Power")[1].percent, undefined);
assert.equal(convergenceRows(series, "Power")[1].change, 1);

const particle = preset("Broadside cylinder");
assert.equal(particle.physics, "scattering");
assert.equal(preset("Scattering post").physics, "wave");
assert.deepEqual(validate(prepare(particle)), []);
assert.throws(() => parseVolume({ ...particle, angles: [1, 2] }));
assert.throws(() => parseVolume({ ...particle, shell: 0 }));
assert.deepEqual(validate({ ...particle, grid: [24, 24, 24], shell: 6 }), []);
assert.throws(() => parseVolume({ ...particle, ramPercent: 81 }));
assert.throws(() => parseVolume({ ...particle, maxMinutes: -1 }));
assert.ok(meshLimit("RAM estimate 1,122 MiB exceeds the 454 MiB budget."));
assert.ok(meshLimit("Mesh preview needs at least 40,000 tetrahedra including PML."));
assert.ok(meshLimit("Estimated solve 123 s exceeds the 1 min budget."));
assert.ok(validate({ ...particle, bg: { ...particle.bg, loss: 0.1 } }).some((issue) => issue.mode === "Materials"));
assert.deepEqual(wavelengthGrid(particle, 8), [10, 10, 10]);
assert.deepEqual(prepare({ ...particle, wavelength: 0.5 }).grid, [16, 16, 16]);
assert.throws(() => parseVolume({ ...particle, linearSolver: "other" }));
const recoveredMesh = {
  points: [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  cells: [[0, 1, 2, 3]],
  sampleIds: Array.from({ length: 10 }, (_, i) => i),
};
const quadratic = displayField(
  recoveredMesh,
  { values: [0, 1, 0, 0], cellValues: [0.0625], quadratic: [0, 1, 0, 0, 0.25, 0, 0, 0.25, 0.25, 0] },
  "quadratic",
);
const trace = cutSection(recoveredMesh, quadratic.values, 2, 0.2, false, [], quadratic.corner);
assert.equal(trace.triangles.length, 4);
assert.equal(trace.owners.length, 4);
trace.vertices.forEach(([x], i) => assert.ok(Math.abs(trace.intensity[i] - x * x) < 1e-12));
assert.ok(Math.abs(interpolate(recoveredMesh, quadratic.values, [0.3, 0.1, 0.2], quadratic.corner) - 0.09) < 1e-12);
const convergenceChecks = [1, 1.02, 1.03].map((v, i) => ({
  data: {
    cells: Array(i + 1),
    metrics: [
      ["Scattering", v],
      ["Absorption", 0],
      ["Extinction", v],
      ["Mismatch", 1],
    ],
  },
}));
assert.equal(scatteringCheck(convergenceChecks.slice(1)), undefined);
assert.equal(scatteringCheck(convergenceChecks).stable, true);
convergenceChecks[2].data.metrics[3][1] = 5;
assert.equal(scatteringCheck(convergenceChecks).stable, false);

// A tilted plane x + y + z = 0.5 cuts exactly three edges of this tetrahedron.
const tilted = cutSection(
  {
    points: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    cells: [[0, 1, 2, 3]],
  },
  [0, 2, 4, 6],
  0,
  0.5,
  false,
  [],
  undefined,
  [1, 1, 1],
);
assert.equal(tilted.triangles.length, 1);
assert.deepEqual(tilted.intensity.slice().sort(), [1, 2, 3]);
for (const [x, y, z] of tilted.vertices) assert.equal(x + y + z, 0.5);
const fieldSamples = [
  { name: "x", values: [3, 5] },
  { name: "y", values: [4, 12] },
];
assert.deepEqual(derive(fieldSamples, "sqrt(f1^2 + f2^2)", "r", "m").values, [5, 13]);
assert.deepEqual(derive(fieldSamples, "-f1^2 + 3e0", "r", "m").values, [-6, -22]);
for (const invalid of ["f3", "f1/0", "constructor()", "1; 2", "sqrt(-1)", "f1.x"]) {
  assert.throws(() => derive(fieldSamples, invalid, "r", "m"));
}

const boundVolume = preset("Buried heat source");
boundVolume.parameters = "pitch = 500 nm";
boundVolume.bindings = ["pitch * 10", "", ""];
boundVolume.items[0].bindings = ["pitch * 2", "", ""];
const resolvedVolume = prepare(boundVolume);
assert.equal(resolvedVolume.size[0], 5);
assert.equal(resolvedVolume.items[0].size[0], 1);
assert.throws(() => prepare({ ...boundVolume, parameters: "pitch = -1 nm" }));

const timed = project("Heated strip");
assert.equal(solveTiming(timed,100),undefined);
solveTiming(timed,100,1);
solveTiming(timed,400,4);
assert.deepEqual(solveTiming(timed,200),{measured:false,seconds:2});
assert.equal(solveTiming(timed,500),undefined);
assert.equal(solveTiming({...timed,adaptiveMesh:true},200),undefined);
assert.equal(solveTiming({...timed,h:timed.h*2},200),undefined);
const gapTest = project("Directional coupler");
gapTest.items.forEach((s,i)=>{ s.x = (i?1:-1) * (s.w/2 + 0.001); });
assert.ok(checks(gapTest,null).some(f=>f.resolveGap && f.message.includes("2 nm")));
assert.ok(!checks({...gapTest,featureResolution:2},null).some(f=>f.resolveGap));
gapTest.items[1].y += gapTest.h;
assert.ok(!checks(gapTest,null).some(f=>f.resolveGap));
const connected = project("Heated strip");
connected.coupling = { joule: true, thermal: true, pockels: false };
connected.feedback = 0.0039;
connected.featureResolution = 2;
assert.deepEqual(parse(structuredClone(connected)), connected);
assert.throws(() => parse({ ...connected, feedback: Infinity }));
assert.throws(() => parse({ ...connected, featureResolution: 0 }));
const adaptive = {...connected, adaptiveMesh:true, adaptiveTarget:0.1, adaptiveStrips:[[-0.2], [0.1,0.3]]};
assert.deepEqual(parse(structuredClone(adaptive)), adaptive);
assert.throws(() => parse({...adaptive, adaptiveTarget:0}));
assert.throws(() => parse({...adaptive, adaptiveStrips:[[0.51], []]}));
assert.equal(adaptiveQuantity(project("Directional coupler")), "Mode 1 Re(neff)");
assert.equal(adaptiveQuantity({flow:{}}), "Pressure drop (Pa)");
assert.equal(adaptiveQuantity({transient:{}}), "Final peak temperature (K)");
assert.equal(adaptiveQuantity({equations:[{name:"u", unit:"K"}]}), "Mean u (K)");
const bridge = preset("Perforated bridge");
assert.equal(activePhysics(bridge), "joule");
selectPhysics(bridge, "electrothermal");
assert.equal(bridge.physics, "joule");
assert.equal(bridge.feedback, 0.0039);
for (const coefficient of [0, -0.002, 0.004]) {
  bridge.feedback = coefficient;
  const reopened = parseVolume(JSON.parse(JSON.stringify(bridge)));
  assert.equal(activePhysics(reopened), "electrothermal");
  assert.equal(reopened.feedback, coefficient);
}
selectPhysics(bridge, "joule");
assert.equal(activePhysics(bridge), "joule");
assert.ok(!("feedback" in bridge));
const sphereContact = preset("Dielectric sphere");
sphereContact.contacts = { terminal: { body: "Sphere", surface: true } };
assert.deepEqual(parseVolume(structuredClone(sphereContact)), sphereContact);
assert.equal(validate(prepare(sphereContact)).length, 0);
sphereContact.contacts.terminal.plane = "z_min";
assert.throws(() => parseVolume(sphereContact));
delete sphereContact.contacts.terminal.surface;
assert.ok(validate(prepare(sphereContact)).some((issue) => issue.mode === "Physics"));
sphereContact.items[0].kind = "cylinder";
assert.equal(validate(prepare(sphereContact)).length, 0);
sphereContact.contacts.terminal.plane = "x_max";
assert.ok(validate(prepare(sphereContact)).some((issue) => issue.mode === "Physics"));
const named = preset("Thermal vias");
named.contacts = { sink: { body: "Via 1", plane: "z_min" } };
assert.deepEqual(parseVolume(structuredClone(named)), named);
assert.equal(validate(prepare(named)).length, 0);
named.items[1].name = "Other";
assert.ok(validate(prepare(named)).some((issue) => issue.mode === "Physics"));
assert.throws(() => parseVolume({ ...named, irradiance: -1 }));

const splitSquare = {
  points: [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ],
  cells: [
    [0, 1, 2],
    [0, 2, 3],
  ],
  fields: [{ name: "T", values: [5, 9] }],
};
const route = [
  [0, 0.5],
  [1, 0.5],
  [1, 1],
];
const pathTrace = pathSample(splitSquare, 0, route);
assert.equal(pathTrace.length, 1.5);
assert.deepEqual(pathTrace.segments, [
  [-0.75, -0.25, 9],
  [-0.25, 0.25, 5],
  [0.25, 0.75, 5],
]);
assert.deepEqual(onPath(route, 1.25), [1, 0.75]);
assert.equal(triangleArea(splitSquare, 0), 0.5);
const relativeChange = difference(base, base, shifted, true);
assert.equal(relativeChange.unit, "%");
assert.ok(relativeChange.values.every((v) => Math.abs(v - 200 / Math.max(...samples.map(Math.abs))) < 1e-8));

const squareMesh = { points: [[0,0],[1,0],[0,1],[1,1]], cells: [[0,1,2],[1,3,2]] };
const reordered = { ...squareMesh, cells: [...squareMesh.cells].reverse() };
assert.deepEqual(referenceSamples(reordered, squareMesh, [4,7]), [7,4]);
assert.throws(() => referenceSamples(reordered, {...squareMesh, cells: [[0,1,2]]}, [4]), /cover/);
const singleTet = { points: [[0,0,0],[1,0,0],[0,1,0],[0,0,1]], cells: [[0,1,2,3]] };
assert.deepEqual(extremePoint(singleTet, {values: [0,1,2,3]}, 2), [0,1,0]);
assert.deepEqual(extremePoint(singleTet, {corner: () => 7}, 7), [0.25,0.25,0.25]);


const recoveryMesh = {
  points: [[0,0],[1,0],[0,1],[0,-2],[-1,0]],
  cells: [[0,1,2],[0,3,1],[0,2,4]],
  labels: [1,1,2],
};
const original = [1,4,50];
const denseSamples = new Float64Array(1_000_000);
denseSamples[200_000] = -7;
denseSamples[denseSamples.length-1] = 4;
assert.deepEqual(fieldRange(denseSamples), [-7,4]);
assert.equal(peakMagnitude(denseSamples), 7);
assert.deepEqual(recoverCorners(recoveryMesh, original), [[3,3,1],[3,4,3],[50,50,50]]);
assert.deepEqual(original,[1,4,50]);
assert.deepEqual(crossing([[0,0],[2,0],[0,2]],[0,2,2],1),[[1,0],[0,1]]);
assert.deepEqual(crossing([[0,0],[2,0],[0,2]],[1,1,1],1),[]);
assert.equal(fraction(4,4,4,false),.5);
for (const log of [true,false]) {
  levels(0,100,log).forEach((value,i)=>assert.ok(Math.abs(fraction(value,0,100,log)-(i+1)/10)<1e-10));
}
assert.equal(automaticPalette("Temperature",false),"Inferno");
assert.equal(automaticPalette("Δ Temperature",true),"Balance");
const signedColors = palettes[automaticPalette("Pressure", true)];
assert.equal(signedColors[(signedColors.length - 1) / 2], "#000000");
assert.equal(signedColors[0], "#398aff");
assert.equal(signedColors.at(-1), "#ff493d");
assert.ok(Math.abs(phaseSamples([1],[2],90)[0]-2)<1e-12);
assert.ok(Math.abs(phaseSamples([1],[2],180)[0]+1)<1e-12);
assert.equal(companionVector([{name:"Current density"},{name:"Heat flux"}],"Temperature").name,"Heat flux");

// A plane intersecting a unit tetrahedron has either three or four crossings.
{
 const points=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]], cells=[[0,1,2,3]];
 for (const [field,count] of [[([x])=>x,1],[([x,y])=>x+y,2]]){
   const iso=isosurface(points,cells,points.map(field),.25);
   assert.equal(iso.triangles.length,count);
   assert.ok(iso.points.every(p=>field(p)===.25));
 }
 assert.equal(isosurface(points,cells,[0,0,0,1],1).triangles.length,0);
 const cube=Array.from({length:8},(_,i)=>[0,1,2].map(k=>((i>>k)&1)-.5));
 const mesh={points:cube,cells:[[0,1,3,7],[0,1,5,7],[0,2,3,7],[0,2,6,7],[0,4,5,7],[0,4,6,7]]};
 const scalar=([x,y,z])=>x+2*y+4*z;
 const field={values:cube.map(scalar),limits:[-3.5,3.5],unit:"K",name:"Temperature"};
 // An affine field must be exact at all clipped vertices, including
 // intersections between a tetrahedron edge and two independent bounds.
 for (const [low,high] of [[[-.4,-.23,-.1],[.12,.33,.41]],[[-.5,-.5,-.5],[.5,.5,.5]]]) {
   const box=boxSection(mesh,field.values,[low,high]);
   const [x,y,z]=high.map((v,k)=>v-low[k]);
   assert.ok(Math.abs(sliceIntegral(box,[0,0,1]).area-2*(x*y+y*z+x*z))<1e-12);
   box.vertices.forEach((point,i)=>{
     assert.ok(point.every((v,k)=>v>=low[k]-1e-12 && v<=high[k]+1e-12));
     assert.ok(Math.abs(box.intensity[i]-scalar(point))<1e-12);
   });
   const raw=boxSection(mesh,field.values,[low,high],cell=>cell+1);
   raw.triangles.forEach((tri,i)=>assert.ok(tri.every(n=>raw.intensity[n]===raw.owners[i]+1)));
 }
 const plane=cutSection(mesh,field.values,2,.25,false);
 const totals=sliceIntegral(plane,[0,0,1],mesh.cells.map(()=>[4,5,-2]));
 assert.ok(Math.abs(totals.area-1)<1e-12 && Math.abs(totals.integral-1)<1e-12);
 assert.ok(Math.abs(totals.flux+2)<1e-12);
 const patch=[[-.3,-.25,.1],[.3,-.25,.1],[-.3,.15,.4]];
 const traceField={...field,vectors:mesh.cells.map(()=>[0,0,2])};
 const face=probeTriangle(mesh,traceField,patch);
 assert.ok(Math.abs(face.area-.15)<1e-12 && Math.abs(face.flux-.24)<1e-12);
 assert.ok(Math.abs(face.integral/face.area-patch.map(scalar).reduce((a,b)=>a+b)/3)<1e-12);
 assert.ok(Math.abs(probeTriangle(mesh,traceField,[...patch].reverse()).flux+.24)<1e-12);
 assert.equal(probeTriangle(mesh,field,[patch[0],patch[0],patch[2]]),undefined);
 const flagged={...mesh,labels:mesh.cells.map(()=>0),ratios:mesh.cells.map((_,i)=>i ? .1 : .05),quality:{minimum:.05}};
 const preview={size:[1,1,1],grid:[2,2,2],items:[]};
 for (const meshView of ["Full mesh","Solids","Full mesh"]) {
   const figure=volumeFigure(preview,flagged,"Mesh",undefined,2,.5,.5,false,-1,{quality:"wire",meshView},[]);
   assert.deepEqual(figure.flaggedCells,meshView==="Solids" ? [] : [0]);
   const hot=figure.data.find(layer=>layer.name==="Low quality");
   if(meshView==="Solids") assert.equal(hot,undefined);
   else {
     assert.equal(hot.triangles.length,4);
     assert.ok(hot.triangles.every(face=>face[4]===0));
   }
 }
 const sliced=volumeFigure(preview,{...flagged,ratios:mesh.cells.map(()=>.05)},"Mesh",undefined,2,.25,.5,false,-1,{quality:"wire",meshView:"Section"},[]);
 assert.deepEqual(sliced.flaggedCells,[...new Set(sliced.cut.owners)]);
 assert.ok(sliced.flaggedCells.length>0);
 const electric={...field,name:"Electric field",unit:"V/m",vectors:mesh.cells.map(()=>[100,0,0])};
 for (const [quantity, options, expected] of [[field,{},false],[field,{showMax:true},true],[electric,{},true],[electric,{showMax:false},false]]) {
   const figure=volumeFigure(preview,flagged,"Surface",quantity,2,.5,.5,false,-1,options,[]);
   assert.ok(figure.data.some(layer=>layer.type==="surface" && layer.triangles.length));
   assert.equal(figure.marks.some(mark=>mark.text.startsWith("Max ·")),expected);
 }
 const inclusion = {...flagged,labels:mesh.cells.map((_,i)=>i===0?1:0),displacementNm:mesh.points.map(()=>[0,0,1])};
 for (const revealPoor of [false,true]) {
   const figure=volumeFigure({...preview,items:[{name:"Part",op:"layer"}]},inclusion,"Mesh",undefined,2,.5,.5,false,-1,
     {quality:"wire",meshView:"Solids",revealPoor},[]);
   assert.equal(figure.data.find(layer=>layer.meta===0).opacity,1);
   assert.equal(figure.meshEdges,true);
   assert.equal(figure.revealPoor,revealPoor);
   assert.deepEqual(figure.flaggedCells,[0]);
 }
 assert.equal(sliced.meshEdges,false);
 assert.equal(sliced.data.filter(layer=>layer.type==="surface").length,1);
 assert.ok(sliced.data.find(layer=>layer.type==="surface").facecolor.every(c=>c==="#ff4056"));
 const joined = {...flagged,fields:[],labels:mesh.cells.map((_,i)=>i===0?1:2)};
 const exteriorFaces = meshFaces(joined,()=>1);
 for (const view of ["Slice","Isosurface","Streamlines","Wavefield"]) {
   const shells = [.01,.95].map(shellOpacity =>
     volumeFigure(preview,joined,view,field,2,.5,.5,false,-1,{ghost:true,shellOpacity},[]).contextShell);
   assert.equal(shells[0].triangles.length,exteriorFaces.length);
   assert.equal(shells[0].triangles,shells[1].triangles);
   if (view!=="Wavefield") {
     assert.deepEqual(shells.map(s=>s.opacity),[.01,.95]);
     assert.equal(volumeFigure(preview,joined,view,field,2,.5,.5,false,-1,{ghost:false},[]).contextShell,undefined);
   }
 }
 for (const pillar of [
   {...preview,physics:"scattering",fittedRegions:[{name:"Airframe"}]},
   {...preview,physics:"scattering",items:[{op:"layer",kind:"box"}]},
   {...preview,physics:"solid",items:[{op:"layer",kind:"box"}]},
 ]) {
   const displaced = volumeFigure(pillar,inclusion,"Deformation",field,2,.5,.5,false,-1,{overlay:true},[]);
   const skin = displaced.data.find(layer=>layer.type==="surface");
   const {layer, endpoints} = displaced.deformationMesh;
   assert.equal(endpoints.length, 12);
   assert.deepEqual(endpoints.map(i=>mesh.points[i]), displaced.data[layer].points.filter(p=>Number.isFinite(p[0])));
   assert.equal(skin.triangles.length,4);
   assert.ok(skin.triangles.every(face=>face[4]===0));
 }
 for (const view of ["Surface", "Slice", "Clip", "Deformation"]) {
   const result = {...flagged, displacementNm:mesh.points.map(()=>[0,0,0])};
   for (const opacity of [undefined, 0, 0.35, 1]) {
     const options = {overlay:true, meshOpacity:opacity};
     const figure = volumeFigure(preview,result,view,field,2,.25,.5,false,-1,options,[]);
     assert.ok(figure.data.some(layer=>layer.type==="lines" && layer.points.length && layer.opacity===(opacity ?? .55)),view);
   }
 }
 const coverage = seeding => volumeFigure({size:[1,1,1],grid:[8,8,8],items:[]},
   {...mesh,volumes:mesh.cells.map(()=>1/6),fields:[electric]},
   "Streamlines",electric,2,.5,.5,false,-1,{seeding,density:seeding.density},[]).trajectories;
 const domainPaths=coverage({});
 const colored=volumeFigure({size:[1,1,1],grid:[8,8,8],items:[]},
   {...mesh,volumes:mesh.cells.map(()=>1/6),fields:[electric]},
   "Streamlines",{...field,values:mesh.points.map(()=>17)},2,.5,.5,false,-1,{},[]);
 assert.equal(colored.lineSource,"Electric field");
 assert.ok(colored.trajectories.length>0);
 assert.deepEqual(colored.trajectories.map(t=>t.points),domainPaths.map(t=>t.points));
 assert.ok(colored.trajectories.every(t=>t.values.every(v=>Math.abs(v-17)<1e-10)));
 for (const axis of [1,2]) {
   assert.ok(domainPaths.some(path=>path.points[0][axis]<-.3));
   assert.ok(domainPaths.some(path=>path.points[0][axis]>.3));
 }
 assert.ok(coverage({density:9}).length>coverage({density:4}).length);
 assert.ok(coverage({source:"plane"}).every(path=>path.points.every(p=>p[2]===0)));
 assert.equal(coverage({source:"boundary",face:0}).length,36);
 assert.deepEqual(coverage({source:"probes"}),[]);
 const drift=volumeFigure({size:[1,1,1],grid:[8,8,8],items:[]},{...mesh,volumes:mesh.cells.map(()=>1/6),fields:[electric]},
   "Streamlines",electric,0,.5,.5,false,-1,{probeSeeds:true,mobility:1e-4},[[0,0,0]]).trajectories[0];
 assert.ok(drift.points.length>4);
 drift.points.forEach(([x],i)=>assert.ok(Math.abs(drift.seconds[i]-x*1e-6/(100*1e-4))<1e-15));
 const layers=[.25,.75].map(level=>volumeFigure({size:[1,1,1],grid:[2,2,2],items:[]},mesh,"Volume",field,2,.5,level,false,-1,{},[]).data[0]);
 assert.equal(layers[0].samples,layers[1].samples);
 assert.equal(layers[1].threshold,1.75);
 const {samples,dimensions:[nx,ny,nz]}=layers[0];
 for(let k=0;k<nz;k++) for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){
   const expected=scalar([i/(nx-1)-.5,j/(ny-1)-.5,k/(nz-1)-.5]);
   assert.ok(Math.abs(samples[i+nx*(j+ny*k)]-expected)<2e-7);
 }
}


{
  const result = { ...refined.data, quality: {minimum: 0.5}, volumes: [], heatImbalance: 1 };
  assert.ok(checks(model,{...result,volumes:[1,1000],fields:[{...current,cellValues:[100,0]}]}).some(f=>f.message.includes("volume RMS")));
  assert.ok(!checks(model, result).some(f => f.message.includes("imbalance")));
  assert.ok(checks(model, {...result, heatImbalance: 1.1}).some(f => f.message.includes("imbalance")));
  assert.ok(checks(prepare(particle), {...result, metrics: [["Energy mismatch (%)", 3.1]]})
    .some(f => f.mode === "Study" && f.severity === "Warning"));
  const wave = prepare(preset("Scattering post"));
  assert.ok(checks(wave, {...result, ports: {S11:[0,0], S21:[1,0]}, metrics: [["Min. steps / λ", 7]]})
    .some(f => f.message.includes("eight steps")));
  for (const [power, warn] of [[0.5, false], [1, false], [1.01, true]])
    assert.equal(checks(wave, {...result, ports: {S11:[0,0], S21:[0, Math.sqrt(power)]}})
      .some(f => f.message.includes("power exceed")), warn);

  const signal = new AbortController().signal;
  const step = await previewRefinement(coarse, trial.data, model, undefined, signal, async candidate => {
    if (candidate.grid[0] > 12) throw Error("Mesh preview exceeds 16,000 tetrahedra");
    return result;
  });
  assert.equal(budgetGuide({...wave, linearSolver:"direct"}, step.limit).setting, "Linear solver");
  assert.equal(budgetGuide(wave, step.limit).setting, undefined);
  assert.equal(budgetGuide({...wave, linearSolver:"matrix_free"}, step.limit).setting, undefined);
  const scatter = {...wave, physics:"scattering"};
  assert.equal(budgetGuide(scatter, "RAM estimate").setting, "Available RAM share");
  assert.equal(budgetGuide({...scatter, ramPercent:80}, "RAM estimate").setting, undefined);
  assert.equal(budgetGuide(scatter, "Estimated solve 50 s exceeds the 0.5 min budget.").setting, "Time budget");
  assert.equal(step.model.grid[0], 12);
  assert.equal(step.data, result);
  assert.equal(coarse.grid[0], 8);
  assert.equal(model.grid[0], 16);
  const target = structuredClone(model);
  target.items[1].meshSize = 0.1;
  const local = await previewRefinement(model, result, target, 1, signal, async candidate => {
    assert.deepEqual(candidate.grid, model.grid);
    assert.deepEqual(candidate.items[0], model.items[0]);
    return candidate.items[1].meshSize < 0.125 ? {resources:{warning:"RAM estimate"}} : trial.data;
  });
  assert.equal(local.model.items[1].meshSize, 0.125);
  await assert.rejects(previewRefinement(model, result, target, 1, AbortSignal.abort(), async () => result), /abort/i);
  await assert.rejects(previewRefinement(model, result, target, 1, signal, async () => { throw Error("Invalid solid"); }), /Invalid solid/);

  const stores = {};
  globalThis.window = Object.fromEntries(["sessionStorage", "localStorage"].map(store => [store, {
    getItem: () => stores[store], setItem: (_, value) => { stores[store] = value; },
  }]));
  assert.deepEqual(saveDraft(model, true), []);
  saveDraft(coarse, false);
  assert.deepEqual(recoverVolume().grid, coarse.grid);
  stores.sessionStorage = "{";
  assert.deepEqual(recoverVolume().grid, model.grid);
  window.localStorage.setItem = () => {throw Error("Quota exceeded");};
  assert.deepEqual(saveDraft(model, true), ["localStorage"]);
  delete globalThis.window;

  const requests = [];
  globalThis.location = new URL("http://localhost/");
  globalThis.WebSocket = class {
    constructor() { queueMicrotask(() => this.onopen()); }
    send(request) {
      requests.push(request);
      this.onmessage({data:JSON.stringify({result:{cells:[1], resources:request.includes("dynamic") ? {} : undefined}})});
      this.onclose();
    }
  };
  const first = await runJob(model,"mesh",signal,()=>{});
  first.cells[0] = 4;
  assert.equal((await runJob(model,"mesh",signal,()=>{})).cells[0], 1);
  assert.equal(requests.length, 1);
  await runJob(coarse,"mesh",signal,()=>{});
  for (let i=0; i<2; i++) {
    await runJob(model,"solve",signal,()=>{});
    await runJob({name:"dynamic"},"mesh",signal,()=>{});
  }
  assert.equal(requests.length, 6);
  for (const data of ["{", "null", '{"stage":1}', '{"result":{},"error":"bad"}', '{"result":null}', '{"error":"bad","diagnostic":{}}']) {
    let closed = false;
    globalThis.WebSocket = class {
      constructor() { queueMicrotask(() => this.onopen()); }
      send() { this.onmessage({data}); }
      close() { closed = true; this.onclose(); }
    };
    await assert.rejects(runJob(model,"solve",signal,()=>{}));
    assert.ok(closed);
  }
  delete globalThis.WebSocket;
  delete globalThis.location;
}

{
const squareMesh = { points:[[-1,-1],[1,-1],[1,1],[-1,1]], cells:[[0,1,2],[0,3,2]] };
assert.equal(cellAt(squareMesh,[.4,-.2]),0);
assert.equal(cellAt(squareMesh,[-.4,.2]),1);
assert.equal(cellAt(squareMesh,[0,0]),0);
assert.equal(cellAt(squareMesh,[1.1,0]),-1);
const texture=flowTexture(squareMesh,[[1,0],[1,0]],2,2,64);
const signed=i=>(texture.pixels[4*i]?1:-1)*texture.pixels[4*i+3];
let across=0,along=0;
for(let i=0;i<64*63;i++) if(i%64<63){
  across+=Math.abs(signed(i)-signed(i+64));
  along+=Math.abs(signed(i)-signed(i+1));
}
assert.ok(across>along*2);
assert.ok(flowTexture(squareMesh,[[0,0],[0,0]],2,2,32).pixels.every(x=>x===0));
const lines=traceFlow(squareMesh,[[1,0],[1,0]],2,2);
assert.ok(lines.length>0);
const uniform=[[1,0],[1,0]];
assert.deepEqual(traceFlow(squareMesh,uniform,2,2),lines);
assert.ok(traceFlow(squareMesh,uniform,2,2,{density:9}).length>lines.length);
assert.equal(traceFlow(squareMesh,uniform,2,2,{source:"boundary",face:0}).length,18);
const [both]=traceFlow(squareMesh,uniform,2,2,{source:"probes"},[0,.333]);
assert.ok(both[0][0]<-.95 && both.at(-1)[0]>.95 && both.every(p=>p[1]===.333));
const filtered=traceFlow(squareMesh,[[1,0],[.01,0]],2,2,{minimum:.5});
assert.ok(filtered.length && filtered.every(line=>line.every(p=>cellAt(squareMesh,p)===0)));
for(const line of lines) for(const [i,[x,y]] of line.entries()){
  assert.ok(Math.abs(x)<=1 && Math.abs(y)<=1);
  assert.equal(y,line[0][1]);
  if(i)assert.ok(x>line[i-1][0]);
}
assert.deepEqual(traceFlow(squareMesh,[[0,0],[0,0]],2,2),[]);
}

// Signed volume catches reversed faces. Surface area also catches interior
// walls left behind when the fingers meet their bus along a shared plane.
function measureSolid(base, tools) {
  const geometry = designSolid(base, tools);
  const position = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  let volume = 0, area = 0;
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map(j => new Vector3().fromBufferAttribute(position, j));
    const cross = b.sub(a).cross(c.sub(a));
    assert.ok(cross.dot(new Vector3().fromBufferAttribute(normals, i)) >= -1e-7);
    area += cross.length() / 2;
    volume += a.dot(cross) / 6;
  }
  geometry.dispose();
  return { volume, area };
}

// A ray normal to a cable end must encounter one cap per side, even
// inside a nested screen. Check area and orientation on both ends.
{
  const layers = preset("Three-core buried cable").items;
  const before = JSON.stringify(layers);
  const area = [0,0];
  for (const [i, body] of layers.entries()) {
    const mesh = designSolid(body, [], layers.slice(i+1));
    const pos = mesh.getAttribute("position");
    const index = mesh.index.array;
    for (let j=0;j<index.length;j+=3) {
      const [a,b,c] = [0,1,2].map(k=>new Vector3().fromBufferAttribute(pos,index[j+k]));
      if (a.z!==b.z || a.z!==c.z) continue;
      const twice = b.sub(a).cross(c.sub(a)).z;
      assert.ok(twice*a.z>=0);
      area[Number(a.z>0)] += Math.abs(twice)/2;
    }
    mesh.dispose();
  }
  const expected=40*(layers[0].size[0]/2)**2*Math.sin(Math.PI/40);
  for(const end of area) assert.ok(Math.abs(end-expected)<1e-6*expected);
  assert.equal(JSON.stringify(layers),before);
}

const combItems = preset("Comb capacitor").items;
for (const start of [0, 4]) {
  const { volume, area } = measureSolid(combItems[start], combItems.slice(start + 1, start + 4));
  assert.ok(Math.abs(volume - 1.5625) < 1e-6);
  assert.ok(Math.abs(area - 16.75) < 1e-6);
}
const [beam, bore] = preset("Perforated bridge").items;
assert.ok(Math.abs(measureSolid(beam, [bore]).volume - (2.4 - 0.4 * Math.PI * 0.475 ** 2)) < 0.0004);
const cube = designBody("box", [2, 2, 2]);
for (const [op, expected] of [["union", 12], ["subtract", 4], ["intersect", 4]]) {
  const tool = { ...cube, op, center: [1, 0, 0] };
  assert.ok(Math.abs(measureSolid(cube, [tool]).volume - expected) < 1e-6, op);
}

const cavity = { ...designBody("sphere", [1, 1, 1]), op: "subtract" };
assert.ok(Math.abs(measureSolid(cube, [cavity]).volume - (8 - Math.PI / 6)) < 0.005);
const prism = { ...designBody("extrusion", [1, 1, 1]), angle: 30, op: "intersect" };
assert.ok(Math.abs(measureSolid(cube, [prism]).volume - 0.5) < 1e-6);

{
  const table = parseSpectrum("measured.csv", "wavelength_nm,n,k\n1500,1.8,0\n1600,1.6,0.02");
  assert.ok(Math.abs(opticalSample(table,1550).n-1.7)<1e-12);
  assert.equal(opticalSample(table,1550).loss,0.01);
  assert.throws(()=>opticalSample(table,1450));
  assert.throws(()=>parseSpectrum("bad.csv","wavelength_nm,n,k\n500,1,0\n450,1,0"));
  const ranking = rankDesigns([10,8,7,5],true,[9,8,3,7],true,8);
  assert.deepEqual(ranking.available,[1,2,3]);
  assert.deepEqual([...ranking.frontier],[1,2]);
  const draws = tolerancePairs([[1,2],[5,7]],16,42);
  assert.deepEqual(draws,tolerancePairs([[1,2],[5,7]],16,42));
  assert.ok(draws.every(([x,y])=>x>=1 && x<2 && y>=5 && y<7));
  const [[nm,ng,D]] = dispersionRows([1500,1550,1600].map(x=>[x,2+x*1e-4+1e-8*(x-1550)**2]),1);
  assert.equal(nm,1550);
  assert.ok(Math.abs(ng-2)<1e-10);
  assert.ok(Math.abs(D+1550*2e-8*1e15/299792458)<1e-6);
  const dxf = "0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nCIRCLE\n8\ncore\n10\n0.1\n20\n0.2\n40\n0.002\n0\nENDSEC\n0\nEOF";
  const drawing = await importLayout({name:"core.dxf",size:dxf.length,text:async()=>dxf});
  assert.equal(drawing.items[0].w,4);
  assert.equal(drawing.items[0].x,0);
  await assert.rejects(importLayout({name:"bad.dxf",size:dxf.length,text:async()=>dxf.replace("CIRCLE","LINE")}));
  const gds = Buffer.from("00140305"+"00".repeat(8)+"3e40000000000000"+"00040500"+"00040800"+"00060d020001"+"002c1003"+
    "00000000000000000000000400000000000000040000000400000000000000040000000000000000"+"00041100"+"00040700"+"00040400","hex");
  const imported=await importLayout({name:"chip.gds",size:gds.length,arrayBuffer:async()=>Uint8Array.from(gds).buffer});
  assert.equal(imported.items[0].kind,"rectangle");
  assert.equal(imported.items[0].w,3906.25);
}

{
const linked = project("Directional coupler");
linked.parameters = "pitch = width + gap\ngap = 160 nm\nwidth = 450 nm";
linked.domainBindings = {w:"pitch * 10"};
linked.items[0].bind = {x:"-pitch/2",w:"width"};
assert.equal(resolve(linked).w,6.1);
for (const [name, spacing, count] of [["300 GHz grating mirror", 300, 9], ["Tunable air-gap filter", 450, 6]]) {
  const stack = preset(name);
  const [rib, gap] = parameterInputs(stack);
  rib.set(stack, 30);
  gap.set(stack, spacing);
  const layers = prepare(stack).items;
  assert.equal(layers.length, count);
  assert(layers.every(item => item.size[0] === 30));
  assert.equal(layers[3].center[2] - layers[0].center[2] - 100, spacing);
  assert.equal(layers[0].center[2], -layers.at(-1).center[2]);
}
const linkedVolume = extrude(linked);
const inputs = parameterInputs(linkedVolume);
assert.equal(inputs.length,2);
inputs[0].set(linkedVolume,200);
inputs[1].set(linkedVolume,500);
const moved = prepare(linkedVolume);
assert.equal(moved.items[0].center[0],-0.35);
assert.equal(moved.items[0].size[0],0.5);
assert.equal(moved.size[0],7);
assert.throws(()=>expressions("a = b\nb = a"),/Circular/);
assert.throws(()=>resolve({...linked,domainBindings:{w:"width - width"}}),/Domain/);
}

{
  const mesh={volumes:[2],cells:[[0,1,2,3]]};
  for (const [values,expected] of [
    [[1,0,0,0],.125], [[0,1,0,1],.5], [[1,1,1,0],.875], [[.5,.5,.5,.5],1], [[0,0,0,0],0]
  ]) assert.equal(volumeAbove(mesh,{values},.5).percent,expected*100);
  const values=[0.1,0.2,0.6,1.3];
  const exact=values.reduce((sum,x,i)=>x<=.5?sum:sum+(x-.5)**3/values.reduce((q,y,j)=>i===j?q:q*(x-y),1),0);
  assert.ok(Math.abs(volumeAbove(mesh,{values},.5).volume-2*exact)<1e-12);
  const model=preset("Self-heating microbridge");
  model.transient={duration:200,steps:20,initial:300};
  model.bg.capacity=1.5e6;
  model.bg.thermalSlope=.002;
  const stored=prepare(model);
  assert.deepEqual(prepare(parseVolume(JSON.parse(JSON.stringify(stored)))),stored);
  assert.throws(()=>parseVolume({...stored,transient:{...model.transient,steps:0}}));
}


assert.equal(formatIntegral(-2, "A/m²", 2), "-2 pA");
assert.equal(formatIntegral(3e12, "W/m³", 3), "3 µW");
assert.equal(formatIntegral(1, "C/m²", 2), "1 pC");

assert.deepEqual(Object.keys(tutorials).sort(),[...flagships.keys()].sort());
for(const lessons of Object.values(tutorials))for(const lesson of lessons){
  assert.ok(lesson.points.length>=2 && lesson.points.every(([x,y])=>Number.isFinite(x+y)));
  assert.equal(new Set(lesson.points.map(([x])=>x)).size,lesson.points.length);
}
{
  const queue=new SweepQueue();
  const controller=new AbortController();
  const visits=[];
  let active=0, peak=0;
  await assert.rejects(queue.execute("A",5,true,controller.signal,async i=>{
    active++;
    peak=Math.max(peak,active);
    visits.push(i);
    if(i===2)controller.abort();
    await Promise.resolve();
    active--;
    return i;
  }),/Cancelled/);
  assert.equal(peak,2);
  assert.ok(queue.resumable("A") && !queue.resumable("B"));
  const resumed=[];
  const ordered=await queue.execute("A",5,true,new AbortController().signal,async i=>{
    resumed.push(i);
    return i;
  });
  assert.deepEqual(ordered,[0,1,2,3,4]);
  assert.ok(!resumed.includes(0) && resumed.includes(4));
  assert.ok(!queue.resumable("A"));
}

{
  const bounds = [[0,2],[0,2]], points = [], values = [];
  for (let i=0;i<20;i++) {
    const [x,y] = nextDesign(bounds,points,rankDesigns(values,false,[],true,0).available[0]);
    assert.ok(x>=0 && x<=2 && y>=0 && y<=2);
    points.push({x,y});
    values.push((x-1.5)**2+(y-.5)**2);
  }
  assert.equal(Math.min(...values),0);
  assert.equal(new Set(points.map(p=>JSON.stringify(p))).size,20);
  for (const rounded of [true,false]) {
    const polygon=cornerProfile([4,2,1],.25,rounded);
    assert.equal(polygon.length,rounded?24:8);
    assert.ok(validProfile(polygon));
    const area=polygon.reduce((sum,[x,y],i)=>{const [u,v]=polygon[(i+1)%polygon.length];return sum+(x*v-y*u)*4},0);
    assert.ok(Math.abs(area-(8-.25**2*(rounded?4-Math.PI:2)))<.004);
  }
  assert.throws(()=>cornerProfile([1,1,1],.5,true));
}

{
  assert.ok(!validProfile([[-.5,-.5],[.5,.4],[.4,-.5],[-.5,.5]]));
  assert.ok(!validProfile([[0,0],[0,.1],[0,.2]]));
  const box=designBody("box",[1,1,1]);
  extendEnd(box,.5,1);
  assert.equal(box.center[2]-box.size[2]/2,-.5);
  assert.equal(box.center[2]+box.size[2]/2,1);
  extendEnd(box,.5,-1);
  assert.equal(box.center[2]-box.size[2]/2,-1);
}

const harmonic=spectrum(Array.from({length:64},(_,i)=>10+3*Math.cos(2*Math.PI*5*i/64)),63);
assert.equal(harmonic[4].frequency,5/64);
assert.ok(Math.abs(harmonic[4].amplitude-3)<1e-12);
assert.equal(spectrum([1,1,1,1],3)[0].amplitude,0);
assert.equal(spectrum([2,-2,2,-2],3)[1].amplitude,2);
const weighted=distribution({volumes:[1,3],cells:[[0,1,2,3],[0,1,2,3]],points:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]},{cellValues:[1,3]});
assert.equal(weighted.bins.at(-1),.75);
assert.deepEqual(weighted.quantiles,[1,3,3]);
assert.equal(weighted.total,4);
assert.equal(weighted.rms,Math.sqrt(7));
assert.deepEqual(weighted.position,[.25,.25,.25]);

assert.equal(polarization(1,0,0,1).ellipticity,45);
assert.equal(polarization(1,0,0,-1).ellipticity,-45);
assert.equal(polarization(1,0,1,0).azimuth,45);
assert.equal(polarization(0,0,0,0),undefined);

assert.deepEqual(designCases(4,5,[1,2]),[[4,5],[3,3],[3,7],[5,3],[5,7]]);
const deviations=[{q:3},{q:5},{q:9}];
assert.equal(scoreDesign(deviations,"q","Target",5),4);
assert.equal(scoreDesign(deviations,"q","Maximize",0),3);
assert.equal(scoreDesign(deviations,"q","Minimize",0),9);

assert.equal(sampledOptimum([10,1,6,5,7],true,false).best,0);
assert.deepEqual(sampledOptimum([10,1,6,5,7],true,true),{best:3,scores:[null,1,1,5,null]});
assert.equal(sampledOptimum([4,3,2,1],false,true).best,2);
assert.throws(()=>sampledOptimum([0,NaN],true,false));

const assessed={metrics:[],heatImbalance:0.1,boundaryError:{K:0},scaledResidual:{Thermal:1e-10}};
assert.equal(assessSolution(assessed).status,"Mesh unchecked");
const historyRows=[null,.03,.01].map((change,i)=>({elements:100*2**i,value:1,change}));
const accurate={...assessed,refinement:{history:historyRows,passed:true,tolerance:.1}};
for (const override of [{history:historyRows.slice(1)}, {tolerance:.02}, {temporal:[{change:.2}]}, {history:[...historyRows,{value:NaN,elements:1,change:0}]}])
  assert.equal(assessSolution({...accurate,refinement:{...accurate.refinement,...override}}).status,"Refine");
assert.equal(assessSolution(accurate).status,"Passed");
const dip = assessSolution({...accurate,physicalChecks:{
  "Temperature undershoot":{value:2.25,limit:1e-6,unit:"K",step:8,locationUm:[1350,2050,1000]}
}});
assert.equal(dip.status,"Review");
assert.ok(dip.guidance.some(text=>text.includes("lumped heat capacity")));
assert.ok(dip.checks.some(c=>!c.pass && c.value.includes("step 8")));
const portStudy={metrics:[["Relative residual",1e-10]],volumes:[],networkCheck:{lossless:true,reciprocity:0,defect:0.0001},refinement:accurate.refinement};
assert.equal(assessSolution(portStudy).status,"Passed");
assert.equal(assessSolution({...portStudy,networkCheck:undefined,ports:{}}).status,"Partial");
assert.equal(assessSolution({...accurate,timeline:{}}).status,"Partial");
assert.equal(assessSolution({...portStudy,networkCheck:undefined,phasors:[{}]}).status,"Passed");
const coldRun=auditRun({...accurate,points:[[0,0]],cells:[[0]],quality:[1],fields:[{values:[300]}],
  scaledResidual:{Thermal:.0172},verification:{checks:{"Thermal residual":{value:.0172,limit:1e-6,status:"fail"}}},
  refinement:{...accurate.refinement,quantity:"Peak above sink (K)",passed:false,reason:"Level limit reached",
    history:historyRows.map((row,i)=>({...row,value:i===2?9.87598e-10:1.0043e-9}))}});
assert.equal(coldRun.status,"Review");
assert.equal(coldRun.checks.filter(c=>c.label==="Thermal residual").length,1);
assert.match(coldRun.guidance[0],/source power/);
assert.equal(assessSolution(accurate,1).status,"Review");
assert.equal(assessSolution({...accurate,heatImbalance:2}).status,"Review");
assert.equal(assessSolution({...accurate,boundaryError:{K:0.1}}).status,"Review");
assert.equal(assessSolution({...accurate,scaledResidual:{}}).status,"Partial");

assert.equal(assessSolution({...assessed, volumes:[], networkCheck:{lossless:false, excess:0.1, reciprocity:0, reverseResidual:1e-10}}).status, "Review");

{
  const section = project("Directional coupler");
  section.parameters = "pitch = 500 nm\ngap = 120 nm";
  section.items[0].bind = {x:"-pitch", w:"pitch / 2"};
  section.items[1].bind = {};
  const equal = constrain(resolve(section), 1, 0, 0, "Equal size");
  const mirrored = resolve(constrain(equal, 1, 0, 0, "Mirror center"));
  assert.equal(mirrored.items[1].x, 0.5);
  assert.equal(mirrored.items[1].w, 0.25);
  assert.deepEqual(section.items[1].bind, {});
  assert.throws(() => constrain(mirrored, 1, 0, 0, "Align centers"), /Clear/);
  assert.throws(() => constrain(equal, 1, 0, 0, "Gap", "-1 nm"), /nonnegative/);
  const spaced = resolve(constrain(equal, 1, 0, 0, "Gap", "gap"));
  const assembly = extrude(spaced);
  assert.equal(geometry(assembly, 1).center[0], -0.13);
  parameterInputs(assembly)[1].set(assembly, 200);
  assert.equal(prepare(assembly).items[1].center[0], -0.05);
  const aligned = prepare(constrain(assembly, 1, 0, 2, "Align centers"));
  assert.equal(aligned.items[1].center[2], aligned.items[0].center[2]);
  assert.ok(aligned.items[0].centerBindings[2]);
  assert.equal(dimensionInput("pitch / 4", section.parameters).value, 0.125);
  assert.equal(dimensionInput("350 nm").value, 0.35);
  assert.throws(() => dimensionInput("pitch * pitch", section.parameters), /length/);
  bindDimension(aligned, 1, "center", 2, "");
  assert.equal(geometry(aligned, 1).fields.at(-1).source, "");
  const edits = new EditHistory(2);
  edits.record(section);
  edits.record(equal);
  assert.equal(edits.step(spaced, false), equal);
  assert.equal(edits.step(equal, true), spaced);
  edits.step(spaced, false);
  edits.record(mirrored);
  assert.equal(edits.future.length, 0);
  assert.equal(edits.seek([section, equal, spaced], 0), section);
  assert.equal(edits.step(section, true), equal);
}


for (const sign of [-1, 1]) {
  for (const distance of [-10, -0.25, 0.5, 10]) {
    const resized = stretchFace(0.25, 1, sign, distance, 4, 0.01);
    assert.ok(resized.size >= 0.01);
    assert.ok(Math.abs(resized.center) + resized.size / 2 <= 2);
    assert.ok(Math.abs(resized.center - sign * resized.size / 2 - (0.25 - sign / 2)) < 1e-12);
  }
}
// A 15 Hz crossflow past a 2 mm post at 150 mm/s gives St = 0.2.
const wakeModel=project("Cylinder wake");
const downstream={cells:[[0,1,2]],points:[[-510,0],[-490,0],[-500,10]]};
const recording={duration:200,frames:Array.from({length:25},(_,i)=>[{planar:[[0,60*Math.sin(i*Math.PI/4-.4)]]}])};
const measuredWake=wakeReading(wakeModel,recording,downstream);
assert.ok(Math.abs(measuredWake.hz-15)<1e-10);
assert.ok(Math.abs(measuredWake.strouhal-.2)<1e-10);
assert.match(wakeReading(wakeModel,{...recording,frames:recording.frames.slice(0,9)},downstream).warning,/cycles/);
assert.match(wakeReading(wakeModel,{...recording,frames:recording.frames.map(()=>recording.frames[0])},downstream).warning,/Weak/);
const line=Array.from({length:41},(_,i)=>[1550+(i-20)*.25,1/(1+((i-20)*.25)**2)]);
for(const values of [line,line.map(([x,y])=>[x,1-y]).reverse()]){
  const estimate=resonance(values);
  assert.equal(estimate.center,1550);
  assert.ok(Math.abs(estimate.q/775-1)<.05);
}
assert.match(resonance(line.filter((_,i)=>!(i%5))),/samples/);
assert.match(resonance([[1,0],[2,1],[3,0],[4,1],[5,0]]),/Isolate/);
assert.match(resonance([[1,1],[2,1],[3,1],[4,1],[5,1]]),/interior/);
const bridgeModel=project("Current bottleneck");
const pathFields=["Temperature","Joule heating","Potential"].map(name=>({name}));
assert.deepEqual(stages(bridgeModel,pathFields).map(s=>s.index),[2,1,0]);
assert.deepEqual(stages({...bridgeModel,coupling:{joule:false}},pathFields),[]);
const loopFields=["Temperature","|E total|","Index shift","Absorbed power density","Displacement"].map(name=>({name}));
const feedbackPath=stages({format:3,physics:"scattering",irradiance:1,opticalFeedback:{}},loopFields);
assert.deepEqual(feedbackPath.map(s=>s.index),[1,3,0,4,2]);
assert.equal(feedbackPath.at(-1).loop,true);
assert.match(assessSolution({...accurate,heatImbalance:2}).guidance[0],/sinks/);
assert.deepEqual(assessSolution(accurate).guidance,[]);

{
  const {exportLayout,readNetwork,writeNetwork,polygonBounds,constrainProfile}=await import("./tests/api.mjs");
  const source=readNetwork("directional.s2p","# GHz S RI R 75\n2 1 2 3 4 5 6 7 8");
  assert.deepEqual(source.matrices[0][1][0],[3,-4]);
  assert.deepEqual(readNetwork("pair.s2p",writeNetwork(source)),source);
  const three=readNetwork("tee.s3p","# Hz S RI R 50\n1 "+Array.from({length:18},(_,i)=>i).join(" "));
  assert.deepEqual(three.matrices[0][1][0],[6,-7]);
  assert.deepEqual(readNetwork("tee.s3p",writeNetwork(three)),three);
  assert.throws(()=>readNetwork("bad.s2p","# GHz S RI R 50\n1 0 1"));
  const drawing=blank();
  drawing.items.push(item(drawing,"rectangle",0,0,1.2,.3));
  drawing.items[0].name="Layer 42 · 1";
  const loaded=await importLayout(new File([exportLayout(drawing)],"test.gds"));
  assert.equal(loaded.items[0].name,"Layer 42 · 1");
  assert.ok(Math.abs(loaded.items[0].w-1.2)<1e-10);
  drawing.items.push(item(drawing,"rectangle",.2,0,.2,1.5));
  const cross=polygonTarget(drawing,[],[.304,.153],500,.1);
  assert.equal(cross.lines.length,2);
  assert.ok(Math.abs(cross.point[0]-.3)<1e-12);
  drawing.items=[item(drawing,"ellipse",0,0,2,1)];
  assert.throws(()=>exportLayout(drawing));
  const tangent=polygonTarget(drawing,[[2,0]],[.501,.43],500,.1);
  assert.deepEqual(tangent.point,[.5,Math.sqrt(3)/4]);
  assert.equal(polygonBounds([[0,0],[1,1],[1,0],[0,1]]),undefined);
  assert.throws(()=>constrainProfile({points:[[0,0],[1,0],[1,1],[0,1]],size:[1,1,1],lockAxes:true,edgeLengths:[1,null,.5,null]}),/Opposite/);
}

// Two cells of unequal area catch accidental unweighted averaging.
{
  const p=blank();
  p.items=[item(p,"rectangle",0,0,1,1)];
  const data={points:[[0,0],[2,0],[0,1],[0,-2]],cells:[[0,1,2],[0,3,1]],labels:[0,1],
    fields:[{name:"Signal",unit:"K",values:[2,5]}],metrics:[],observables:[]};
  const plan=p.workbench={...studyDefaults};
  assert.equal(studyReading(p,data)[1],4);
  plan.reduction="integral";
  assert.equal(studyReading(p,data)[1],12);
  plan.scope=p.items[0].name;
  assert.equal(studyReading(p,data)[1],10);
  Object.assign(plan,{reduction:"probe",x:.25,y:.25,expression:"f1^2"});
  assert.equal(studyReading(p,data)[1],4);
  plan.x=3;
  assert.throws(()=>studyReading(p,data),/inside/);
  Object.assign(plan,{reduction:"line",expression:"f1",x:.25,y:-1,x2:.25,y2:.5});
  appendReading(p,data);
  appendReading(p,data);
  assert.equal(data.observables.length,1);
  assert.equal(data.reading[1],6);
  plan.kind="ports";
  assert.throws(()=>appendReading(p,{...data,reading:undefined}),/different study/);
}

{
  const plan={...studyDefaults,kind:"ports"};
  const observables=[["Worst target miss (pp)",3],["Frozen mesh change (pp)",2],["Refined target miss (pp)",4],["1000 nm power defect",1e-12]];
  assert.equal(assessSolution({observables},0,plan).status,"One refinement");
  assert.equal(assessSolution({observables},0,{...plan,meshLimit:1}).status,"Review");
  assert.equal(assessSolution({observables:observables.slice(0,1)},0,plan).status,"Partial");
}

// Check stratification, physical units, deterministic restarts and bounded optimizers.
{
  const axes=["width","height","gap"].map(key=>({key,unit:"µm",low:0,high:1,min:0,max:1}));
  assert.deepEqual(customList("100 nm, 0.3 µm, 500 nm",axes[0]),[.1,.3,.5]);
  assert.throws(()=>customList("1 nm, 2 V",axes[0]));
  assert.throws(()=>customList("100 nm, 100 nm",axes[0]));
  const linked={axes:[axes[0]],links:[{key:"height",expression:"p1 / 2"}]};
  assert.deepEqual(linkInputs(linked,axes,{width:.5}),{width:.5,height:.25});
  assert.throws(()=>linkInputs(linked,[axes[0],{...axes[1],unit:"V"}],{width:.5}));
  assert(passes({checks:[{key:"v",bound:0,direction:"±",tolerance:.1}]},{v:.05}));
  assert(!passes({checks:[{key:"v",bound:0,direction:"±",tolerance:.1}]},{v:.12}));
  for(const strategy of ["Latin hypercube","Sobol"]){
    const plan={strategy,axes,seed:27};
    const design=studySamples(plan,axes,64);
    assert.deepEqual(design,studySamples(plan,axes,64));
    for (const a of axes) assert.equal(new Set(design.map(p=>Math.floor(64*p[a.key]))).size,64);
  }
  for(const strategy of ["Gradient","Evolutionary","Bayesian","Adaptive sweep"]){
    const plan={axes:[axes[0]],metric:"y",goal:"Minimize",seed:71,strategy};
    const rows=[0,.5,1].map(width=>({point:{width},metrics:{y:(width-.271)**2}}));
    for(let i=0;i<32;i++){
      const point=propose(plan,rows,axes);
      assert.deepEqual(point,propose(plan,rows,axes));
      assert(point.width>=0 && point.width<=1);
      rows.push({point,metrics:{y:(point.width-.271)**2}});
    }
    assert(Math.min(...rows.map(r=>r.metrics.y))<.003,strategy);
  }
}

// SI conversions, inferred units and dimensional failures in field measurements.
{
  const fields = [
    {name:"E", unit:"V/m", values:[2,4]},
    {name:"J", unit:"mA/m²", values:[500,250]},
    {name:"T", unit:"K", values:[300,310]},
  ];
  const heat = derive(fields, "f1*f2", "Q", "", true);
  assert.equal(heat.unit, "W/m³");
  assert.deepEqual(heat.values, [1,1]);
  assert.deepEqual(derive(fields,"f1*f2","Q","mW/m³",true).values,[1000,1000]);
  assert.deepEqual(derive(fields,"f3/max(f3)","ratio","1",true).values,[300/310,1]);
  assert.equal(derive(fields,"sqrt(f1^2)","field","",true).unit,"V/m");
  assert.throws(()=>derive(fields,"f1+f3","bad","",true),/different dimensions/);
  assert.throws(()=>derive(fields,"sin(f3)","bad","",true),/dimensionless/);
  assert.throws(()=>derive(fields,"f3","bad","V",true),/compatible/);
}

// Non-axis-aligned tetrahedron in micrometers. Rigid rotation at 3 rad/s.
const rotationNodes=[[1,1,2],[4,2,2],[1,3,2],[1,1,6]];
const [rotationQ, rotationCurl, strainRate, divergence]=velocityFields({
  points:rotationNodes, cells:[[0,1,2,3]],volumes:[4],
  fields:["x","y","z"].map((axis,i)=>({name:"Velocity "+axis,unit:"m/s",
    values:rotationNodes.map(([x,y])=>[-3*y,3*x,0][i]*1e-6)}))
});
assert.ok(rotationQ.values.every(v=>Math.abs(v-9)<1e-12));
assert.ok(rotationCurl.values.every(v=>Math.abs(v-6)<1e-12));

const axialRotation={points:rotationNodes,cells:[[0,1,2,3]],volumes:[4],
  fields:["x","y","z"].map((axis,i)=>({name:"Velocity "+axis,unit:"m/s",
    values:rotationNodes.map(([x,y])=>[-3*(y-1.6),3*(x-1.3),2][i]*1e-6)}))};
velocityFields(axialRotation);
const core=coreSegments.get(axialRotation);
assert.equal(core.length,6);
for(const i of [0,3]){
  assert.ok(Math.abs(core[i]-1.3)<1e-9);
  assert.ok(Math.abs(core[i+1]-1.6)<1e-9);
}

assert.ok(strainRate.values.every(v=>Math.abs(v)<1e-12));
assert.ok(divergence.values.every(v=>Math.abs(v)<1e-12));
assert.ok(velocityFields(axialRotation)[4].values.every(v=>Math.abs(v-12e-6)<1e-12));
{
  const result={points:[[0,0,0],[1,0,0],[0,1,0],[0,0,1],[0,0,-1]],
    labels:[1,2],cells:[[0,1,2,3],[0,2,1,4]],fields:[{name:"T",unit:"K",values:[1,2,3,4,5]}],
    timeline:{samples:[[[0,0,0,0,0],[1,2,3,4,5]]]}};
  const field=result.fields[0];
  const weights=opacityField(result,"f1-min(f1)").weights;
  assert.deepEqual([...weights],[0,.25,.5,.75,1]);
  assert.throws(()=>opacityField(result,"f1+1"),/dimension|unit/i);
  assert.throws(()=>opacityField(result,"f1-f1"),/varying/);
  const bodies=bodySurfaces(result,field,{},[{label:1,style:"Glass",alpha:.4}],weights);
  assert.equal(bodies.reduce((n,b)=>n+b.triangles.length,0),7);
  assert.equal(bodies.find(l=>l.finish==="Glass").triangles.length,3);
  assert.equal(bodies.find(l=>l.intensity).triangles.length,4);
  const visible=bodySurfaces(result,field,{},[{label:2,style:"Hidden",alpha:1}]);
  assert.equal(visible.length,1);
  assert.equal(visible[0].triangles.length,4);
  assert.deepEqual(layerField(result,{field:"T",frame:0}).values,[0,0,0,0,0]);
  assert.deepEqual(layerField(result,{formula:"f1-min(f1)"}).values,[0,1,2,3,4]);
  assert.equal(layerField(result,{field:"T",frame:3}),undefined);
}
