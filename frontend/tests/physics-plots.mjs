import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  validWaveSettings,
  plotHistogram,
  percentileRange,
  propagationLimit,
  metallicScattering,
  levels,
  analysisPlots,
  physicsPlot,
  recommendedPlot,
  defaultPlot,
  physicsKey,
} from "./api.mjs";

const { models } = JSON.parse(
  readFileSync(new URL("../../optifem_studio/physics.json", import.meta.url)),
);
const examples = Object.values(
  JSON.parse(
    readFileSync(new URL("../src/generated-examples.json", import.meta.url)),
  ),
);
assert.deepEqual(Object.keys(analysisPlots).sort(), Object.keys(models).sort());
for (const [kind, { dimension }] of Object.entries(models)) {
  const project = { format: dimension, analysis: { kind } };
  const plot = recommendedPlot(project);
  assert.equal(plot.display === "Map", dimension === 2, kind);
  const fields = [{ name: "Other" }, { name: plot.field, vectors: [] }];
  assert.deepEqual(
    physicsPlot(project, { fields, displacementNm: [] }),
    plot,
    kind,
  );
  const examplesForKind = examples.filter(
    (e) => e.model.analysis?.kind === kind,
  );
  if (examplesForKind.length)
    assert.ok(
      examplesForKind.some((e) => defaultPlot(e.model)?.field === plot.field),
      kind,
    );
}
for (const { model, kind, visualization } of examples) {
  if (kind === "guided") continue;
  assert.deepEqual(
    defaultPlot(model),
    visualization.plots[visualization.default],
    model.name,
  );
}
const channel = examples.find((e) => e.name === "Turning microchannel").model;
assert.equal(defaultPlot(channel).display, "Slice");
assert.equal(defaultPlot({ ...channel, physics: "heat" }), undefined);
const flow = {
  fields: [{ name: "Pressure" }, { name: "Speed", vectors: [[1, 0, 0]] }],
};
assert.equal(physicsPlot(channel, flow).display, "Streamlines");
assert.equal(physicsPlot(channel, { ...flow, timeline: {} }).display, "Slice");
assert.equal(
  physicsPlot(channel, { fields: [{ name: "Speed" }] }).display,
  "Slice",
);
assert.equal(
  physicsPlot(channel, { fields: [{ name: "Pressure" }] }).palette,
  "Auto",
);
assert.equal(
  physicsPlot(
    { format: 3, physics: "solid" },
    { fields: [{ name: "Displacement" }] },
  ).display,
  "Surface",
);
assert.equal(
  recommendedPlot({ format: 3, physics: "joule", feedback: 0.003 }).field,
  "Temperature",
);
assert.equal(
  recommendedPlot({ format: 3, physics: "scattering", irradiance: 0 }).field,
  "Temperature",
);
assert.equal(
  recommendedPlot({ format: 3, physics: "wave", guidedMode: 1 }).display,
  "Slice",
);
assert.equal(
  recommendedPlot({ format: 2, flow: { wake: true } }).field,
  "Vorticity",
);
assert.equal(
  recommendedPlot({ format: 2, equations: [{ name: "Tracer" }] }).field,
  "Tracer",
);
assert.notEqual(
  physicsKey(channel),
  physicsKey({ ...channel, physics: "heat" }),
);

for (const physics of ["heat", "joule"]) {
  assert.equal(recommendedPlot({ format: 3, physics }).display, "Surface");
}
for (const { model, kind, motion } of examples) {
  if (kind !== "volume") continue;
  const plot = defaultPlot(model);
  if (plot.field === "Temperature")
    assert.equal(plot.display, "Surface", model.name);
  if (model.physics === "wave" && !model.guidedMode) {
    assert.equal(plot.display, "Wavefield", model.name);
    assert.equal(motion, "wavefield", model.name);
  }
}

const metal = examples.filter((e) => metallicScattering(e.model));
assert.equal(metal.length, 3);
for (const { model, motion } of metal) {
  assert.equal(motion, "wavefield");
  assert.equal(defaultPlot(model).display, "Wavefield");
  assert.equal(recommendedPlot(model).field, "|E scattered|");
  assert.equal(recommendedPlot(model).display, "Wavefield");
  assert.equal(metallicScattering({ ...model, irradiance: 1 }), false);
}
assert.equal(
  metallicScattering(examples.find((e) => e.name === "Mie sphere").model),
  false,
);
const real = new Float32Array(100).fill(3),
  imaginary = new Float32Array(100).fill(4);
real[99] = 90;
assert.equal(propagationLimit(real, imaginary, 91, 99), 5);
assert.equal(propagationLimit(imaginary, real, 91, 99), 5);
assert.equal(propagationLimit(real, imaginary, 91, 100), 91);
const samples = [100, 0, NaN, 50];
const histogram = plotHistogram(samples, [Infinity, -1]);
assert.equal(histogram.count, 4);
assert.equal(histogram.bins[0], 2);
assert.equal(histogram.bins.at(-1), 1);
assert.deepEqual(percentileRange(samples), [2, 98]);
assert.deepEqual(samples, [100, 0, NaN, 50]);
assert.equal(percentileRange([3, 3]), undefined);
assert.deepEqual(levels(0, 10, false, undefined, 5), [2, 4, 6, 8]);
assert.equal(levels(1, 100, true, undefined, 20)[9], 10);

assert.equal(validWaveSettings({amplitudePercentile:98}),false);
