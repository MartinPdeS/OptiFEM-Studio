import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importStudyYaml, exportStudyYaml, readPlan, prepare, geometryColors, importBoxes, checkBoxMesh, openArchive, catalog, previews, captions, project, parse, examples, preset, parseVolume } from "./api.mjs";

const motorColors=geometryColors(project("Wound rotor motor"));
assert.equal(new Set(motorColors.slice(0,4)).size,4);
assert.equal(new Set(motorColors.slice(4,10)).size,1);
assert.notEqual(motorColors[4],motorColors[10]);

// Match properties even when the editor creates a separate record for every bar.
{
  const stack = prepare(preset("Photonic crystal woodpile"));
  const [first, second] = stack.items;
  assert.notEqual(first.medium, second.medium);
  assert.equal(new Set(geometryColors(stack)).size, 1);
  const record = stack.media.find(m => m.id === first.medium);
  record.model = "dispersive";
  assert.notEqual(geometryColors(stack)[0], geometryColors(stack)[1]);
  second.medium = first.medium;
  assert.equal(geometryColors(stack)[0], geometryColors(stack)[1]);
  const slab = prepare(preset("Photonic crystal slab"));
  assert.equal(new Set(geometryColors(slab)).size, 1);

  const rails = project("Directional coupler");
  rails.items[1].mat = Object.fromEntries(Object.entries(rails.items[0].mat).reverse());
  rails.items[1].mat.q = 123;
  assert.equal(new Set(geometryColors(rails)).size, 1);
  rails.items[1].mat.k += 1;
  assert.equal(new Set(geometryColors(rails)).size, 2);
}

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
  } else if (model.analysis?.kind==="resonance" || model.analysis?.kind==="acoustic") {
    assert.equal(model.items.length, model.analysis.kind==="resonance" ? 2 : 8);
    assert.ok(model.analysis.options.sound>0);
    assert.throws(()=>parse({...model,analysis:{...model.analysis,options:{sound:0}}}));
  } else if (["peltier","sheath","nozzle","sloshing","ultrasound","fracture","sonication"].includes(model.analysis?.kind)) {
    assert.equal(model.items.length,0);
    assert.ok(Object.keys(model.analysis.options).length>=3);
    assert.throws(()=>parse({...model,analysis:{...model.analysis,options:{badControl:1}}}));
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
  assert.ok(volume.grid.every(n => Number.isInteger(n) && n >= 2 && n <= 2147483647), name);
}


for (const schema of ["ofem/1", "ofem/3", null]) {
  const raw = new Blob([JSON.stringify({schema,kind:"section",model:project("Heat pulses"),state:{},saved:"2026-12-26",runtime:{studio:"x",engine:"y"}})]);
  const bytes = await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  await assert.rejects(openArchive(new File([bytes],"invalid.ofem")), /ofem\/2/);
}

// Read candidate 1.0 artifacts without relying on the current catalog or writers.
{
  const base = new URL("../../tests/compatibility/v1.0/", import.meta.url);
  for (const kind of ["section", "volume"]) {
    const name = kind + ".ofem";
    const archive = await openArchive(new File([readFileSync(new URL(name, base))], name));
    assert.equal(archive.kind, kind);
    assert.deepEqual(archive.model, archive.state.runs[0].project);
    assert.equal(archive.state.runs[0].data.fields[0].unit, "K");
  }
  const bracket = readPlan(readFileSync(new URL("bracket.ofstudy", base), "utf8"));
  assert.equal(bracket.method, "Topology optimization");
  assert.equal(bracket.topology.fill, 40);
  assert.equal(bracket.axes[0].count, 11);
  const splitter = importStudyYaml(readFileSync(new URL("splitter.yaml", base), "utf8"));
  assert.equal(splitter.source.workbench.kind, "ports");
  assert.equal(splitter.metric, "Worst target miss (pp)");
}

// Exercise both catalog layouts with the same reader as user imports.
{
  const entries = JSON.parse(readFileSync(new URL("../src/generated-examples.json", import.meta.url)));
  for (const {model, studies} of Object.values(entries)) {
    for (const {id, plan} of studies) {
      const loaded = importStudyYaml(exportStudyYaml({...plan, source:model}));
      assert.deepEqual(importStudyYaml(exportStudyYaml(loaded)), loaded, id);
    }
  }
  const file = new URL("../../examples/studies/adjoint-splitter.yml", import.meta.url);
  const standalone = importStudyYaml(readFileSync(file, "utf8"));
  assert.deepEqual(importStudyYaml(exportStudyYaml(standalone)), standalone);
}

// The guide download is a complete study, including the geometry.
{
  const file = new URL("../../docs/source/bracket-topology.yaml", import.meta.url);
  const text = readFileSync(file, "utf8");
  const plan = importStudyYaml(text);
  assert.equal(plan.source.name, "Lightweight bracket");
  assert.equal(plan.method, "Topology optimization");
  assert.deepEqual(importStudyYaml(exportStudyYaml(plan)), plan);
  assert.throws(() => importStudyYaml(text + "title: duplicate\n"), /unique keys/);
  assert.throws(() => importStudyYaml(text + "extra: [&a value, *a]\n"));
  assert.throws(() => importStudyYaml(text.replace("fill: 40", "fill: -1")));
}

// Name-based batch contacts stay consistent across matching runs.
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
  async function reopen(active = model) {
    const raw = new Blob([JSON.stringify({schema:"ofem/2",kind:"volume",model:active,state,saved:"2026-12-26",runtime:{studio:"x",engine:"y"}})]);
    const bytes = await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    return openArchive(new File([bytes],"batch.ofem"));
  }
  const archive = await reopen();
  assert.ok(archive.model.contacts.terminal.bodyId);
  assert.deepEqual(archive.model, archive.state.runs[0].project);
  // A resolved solver request remains intact. Only an explicit Study
  // definition belongs in the list of project studies.
  const sample = preset("Lightweight bracket");
  sample.topology = {face:"z_max", flux:1e6, fill:35, radius:1, iterations:4};
  const reopened = await reopen(sample);
  assert.deepEqual(reopened.model, sample);
  assert.deepEqual(reopened.state.runs, state.runs);
  assert.equal(reopened.state.plans, undefined);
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
