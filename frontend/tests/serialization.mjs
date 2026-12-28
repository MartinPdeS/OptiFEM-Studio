import assert from "node:assert/strict";
import { prepare, importBoxes, checkBoxMesh, openArchive, catalog, previews, captions, project, parse, examples, preset, parseVolume } from "./api.mjs";

assert.equal(new Set(catalog.map(([name]) => name)).size, catalog.length);
for (const [name] of catalog) {
  assert.match(previews[name], /^[/]assets[/]gallery[/][a-z0-9-]+-thumbnail[.]webp[?]v=[a-f0-9]{12}$/);
  assert.ok(captions[name]);
  if (name === "EME cavity") continue;
  const model = project(name);
  assert.equal(model.name, name);
  if (name === "Heat pulses") {
    assert.equal(model.items.length, 0);
    assert.equal(model.transient.steps, 40);
    assert.throws(() => parse({...model, transient: {...model.transient, steps: 0}}));
  } else if (name==="Heated microchannel" || name==="Channel startup" || name==="Turbulent channel" || name==="Turbulent cooling plate" || name==="Duct closure comparison") {
    assert.equal(model.items.length,0);
    assert.ok(model.flow.speed>0);
    assert.throws(()=>parse({...model,flow:{...model.flow,transport:"invalid"}}));
  } else assert.ok(model.items.length > 0 && model.items.length <= 24);
  for (const shape of model.items) {
    assert.ok(2 * Math.abs(shape.x) + shape.w <= model.w + 1e-10, name);
    assert.ok(2 * Math.abs(shape.y) + shape.h <= model.h + 1e-10, name);
  }
  assert.deepEqual(parse(JSON.parse(JSON.stringify(model))), model);
}
assert.equal(new Set([...examples, ...catalog.map(([name]) => name)]).size, examples.length + catalog.length);
for (const name of examples) {
  assert.match(previews[name], /^[/]assets[/]gallery[/][a-z0-9-]+-thumbnail[.]webp[?]v=[a-f0-9]{12}$/);
  assert.ok(captions[name]);
  const volume = preset(name);
  assert.deepEqual(parseVolume(JSON.parse(JSON.stringify(volume))), volume);
  assert.equal(volume.name, name);
  assert.ok(volume.grid.reduce((a, b) => a * b, 1) <= (volume.physics === "wave" ? 2000 : 12000));
}


for (const schema of ["ofem/1", "ofem/3", null]) {
  const raw = new Blob([JSON.stringify({schema,kind:"section",model:project("Heat pulses"),state:{},saved:"2026-12-26",runtime:{studio:"x",engine:"y"}})]);
  const bytes = await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  await assert.rejects(openArchive(new File([bytes],"invalid.ofem")), /ofem\/2/);
}

// A legacy matching run stays current after the browser assigns solid IDs.
{
  const model = preset("Twin bead capacitor");
  const data = {
    points:[[0,0,0],[1,0,0],[0,1,0],[0,0,1]], cells:[[0,1,2,3]], labels:[1],
    volumes:[1/6], ratios:[0.84], quality:{histogram:[1]}, metrics:[], fields:[],
    selections:{terminal:[[1,2,3]]},
  };
  const state = {
    jobs:[], logs:[], configs:[], runId:0, runs:[{id:1,project:model,data}], view:"Mesh", axis:2,
    options:{palette:"Auto"}, probes:[], hidden:[], quality:"wire", meshView:"Full mesh",
    report:[], study:{count:4}, position:0, level:0.5, low:0, high:1,
  };
  async function reopen() {
    const raw = new Blob([JSON.stringify({schema:"ofem/2",kind:"volume",model,state,saved:"2026-12-26",runtime:{studio:"x",engine:"y"}})]);
    const bytes = await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    return openArchive(new File([bytes],"legacy.ofem"));
  }
  const archive = await reopen();
  assert.ok(archive.model.contacts.terminal.bodyId);
  assert.deepEqual(archive.model, archive.state.runs[0].project);
  data.volumes[0] = 0;
  await assert.rejects(reopen(), /Invalid tetrahedral mesh/);
  data.volumes[0] = 1/6;
  data.selections.terminal[0] = [1,2,4];
  await assert.rejects(reopen(), /Invalid tetrahedral mesh/);
  data.selections.terminal[0] = [1,2,3];
  data.cells[0] = [0,1,2,2];
  await assert.rejects(reopen(), /Invalid result arrays/);
}


// Opt-in row grading round-trips without changing older section files.
{
  const model = project("Directional coupler");
  model.layerGrading = {growth: 1.4, layers: 5};
  assert.deepEqual(parse(JSON.parse(JSON.stringify(model))), model);
  for (const layerGrading of [null, {}, {growth: 2.1, layers: 2}, {growth: 1.3, layers: 0.5}])
    assert.throws(() => parse({...model, layerGrading}));
}

// Import is one project edit. An invalid solid must leave all prior assignments intact.
{
  const original = prepare(preset("Blank volume"));
  const before = structuredClone(original);
  const a = {name:"Parts/Fin", box:{center:[-0.5,0,0],size:[1,1,1]},volume:1};
  const b = {...a, box:{...a.box,center:[0.5,0,0]}};
  const medium = "project:"+original.background;
  const pair = importBoxes(original, [a,b], [medium,medium], false);
  assert.deepEqual(pair.items.map(item => item.name), ["Fin","Fin · 2"]);
  assert.deepEqual(pair.items.map(item => item.medium), [original.background,original.background]);
  assert.notEqual(pair.items[0].selectionId,pair.items[1].selectionId);
  assert.deepEqual(parseVolume(JSON.parse(JSON.stringify(pair))),pair);
  assert.throws(() => importBoxes(original,[a,{...b,box:null}],[medium,medium],false), /axis-aligned/);
  assert.throws(() => importBoxes(original,[a,b],[medium],false), /material/);
  assert.throws(() => importBoxes(pair,[a],[medium],false), /intersects/);
  const remote = {...a,box:{...a.box,center:[10,0,0]}};
  assert.throws(() => importBoxes(original,[remote],[medium],false), /exceed/);
  assert.equal(importBoxes(original,[remote],[medium],true).size[0],21*1.1);
  assert.deepEqual(original,before);
  checkBoxMesh(original,[a,b],{labels:[0,1,2],volumes:[22,1,1]});
  assert.throws(() => checkBoxMesh(original,[a,b],{labels:[0,1,1],volumes:[22,.5,.5]}), /solid 2/);
}
