import assert from "node:assert/strict";
import { openArchive, catalog, previews, captions, project, parse, examples, preset, parseVolume } from "./api.mjs";

assert.equal(new Set(catalog.map(([name]) => name)).size, catalog.length);
for (const [name] of catalog) {
  assert.match(previews[name], /^data:image[/]webp;base64,/);
  assert.ok(captions[name]);
  if (name === "EME cavity") continue;
  const model = project(name);
  assert.equal(model.name, name);
  if (name === "Heat pulses") {
    assert.equal(model.items.length, 0);
    assert.equal(model.transient.steps, 40);
    assert.throws(() => parse({...model, transient: {...model.transient, steps: 0}}));
  } else if (name==="Heated microchannel" || name==="Channel startup" || name==="Turbulent channel") {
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
  assert.match(previews[name], /^data:image[/]webp;base64,/);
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
