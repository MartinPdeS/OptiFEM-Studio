import assert from "node:assert/strict";
import { sampleSeries, frameAtTime, sectionFrame } from "./api.mjs";

// Different solver grids share physical time, even when a run was pinned mid-playback.
const thermalFrames = [[0, 10], [10, 20], [20, 30]];
assert.deepEqual(sampleSeries(thermalFrames, frameAtTime(3, 4, 2)), [15, 25]);
assert.deepEqual(sampleSeries(thermalFrames, frameAtTime(9, 4, 2)), [20, 30]);
const referenceHeat = { fields: [{values:[10, 20]}], timeline: {samples:[thermalFrames]} };
assert.deepEqual(sectionFrame(referenceHeat, 2).fields[0].values, [20, 30]);
const flowFrame = speed => [{values:[speed],planar:[[speed,0]]},{values:[speed*2]}];
const referenceWake = { metrics:[], fields:[...flowFrame(2),{values:[42]}],
  channel:{duration:10,last:20,frames:[flowFrame(0),flowFrame(4)]} };
const synced = sectionFrame(referenceWake, frameAtTime(2.5, 10, 20));
assert.deepEqual(synced.fields.map(f=>f.values), [[1],[2],[42]]);
assert.deepEqual(synced.fields[0].planar, [[1,0]]);
assert.deepEqual(sectionFrame(referenceWake,20).fields[0].values,[4]);
assert.deepEqual(referenceWake.fields[0].values,[2]);
