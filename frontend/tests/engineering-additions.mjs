import assert from "node:assert/strict";
import { ResultStream, compareMeasurements, resolveGeometry } from "./api.mjs";

const model = {
  format: 3,
  size: [20, 20, 20],
  items: ["seed", "child"].map((selectionId, i) => ({
    name: selectionId,
    selectionId,
    kind: "box",
    op: "layer",
    size: [1, 1, 1],
    center: [i * 2, 0, 0],
    medium: "m" + i,
  })),
  patterns: [
    { seed: "seed", members: ["child"], columns: 2, rows: 1, dx: 2, dy: 0, cx: 0, cy: 0, circular: false },
  ],
};
model.items[0].center[1] = 3;
model.items[0].size[2] = 4;
resolveGeometry(model);
assert.deepEqual(model.items[1].center, [2, 3, 0]);
assert.equal(model.items[1].size[2], 4);
assert.equal(model.items[1].medium, "m1");
assert.equal(model.items[1].selectionId, "child");
model.patterns[0].circular = true;
resolveGeometry(model);
assert.equal(model.items[1].center[1], -3);
model.items.shift();
assert.throws(() => resolveGeometry(model), /Detach/);

const rows = [2, 0, 1].map((x) => ({ point: { x }, metrics: { y: 2 * x } }));
const data = compareMeasurements(rows, "x", "y", "x,measured,sigma\n0,1,1\n1.5,6,2");
assert.equal(data.offset, 1.4);
assert.equal(data.readings[1].predicted, 3);
assert.throws(() => compareMeasurements(rows, "x", "y", "x,measured\n-1,2\n1,2"), /outside/);
assert.throws(() => compareMeasurements(rows, "x", "y", "x,measured,sigma\n0,2,0\n1,2,1"), /positive/);

const envelope = JSON.stringify({
  result: { cells: null, fields: [{ values: null }] },
  arrays: [
    [[], "cells", [3, 3], "u32"],
    [["fields", 0], "values", [3]],
  ],
});
const meta = Buffer.from(envelope.padEnd(Math.ceil(envelope.length / 8) * 8));
const length = Buffer.alloc(8);
length.writeBigUInt64LE(BigInt(meta.length));
const frame = Buffer.concat([
  length,
  meta,
  Buffer.from(Uint32Array.from([0, 1, 2, 1, 2, 3, 2, 3, 4, 0]).buffer),
  Buffer.from(Float64Array.from([1, -0.5, 3]).buffer),
]);
for (const size of [8, 16, 24, frame.length]) {
  const stream = new ResultStream({ binary: frame.length, profile: {} });
  let decoded;
  for (let i = 0; i < frame.length; i += size) {
    decoded = stream.receive(Uint8Array.from(frame.subarray(i, i + size)).buffer);
    if (i + size < frame.length) assert.equal(decoded, undefined);
  }
  assert.deepEqual(decoded, {
    cells: [
      [0, 1, 2],
      [1, 2, 3],
      [2, 3, 4],
    ],
    fields: [{ values: [1, -0.5, 3] }],
  });
}
