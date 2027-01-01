import assert from "node:assert/strict";
import { MotionClock, rotorState, drivenShaft, sampleSeries, frameAtTime, sectionFrame } from "./api.mjs";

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

// An unsupported or unpowered shaft must stay still, including during export.
const shaft = {rpm:60, slowdown:1, inertia:1};
assert.equal(rotorState(1,shaft).angle,0);
assert.ok(Math.abs(rotorState(1,{...shaft,motion:"prescribed"}).angle-2*Math.PI)<1e-12);
const drive = {...shaft,motion:"torque",startingTorque:2*Math.PI,timeConstant:1};
assert.equal(drivenShaft({...drive,startingTorque:0}),false);
assert.equal(rotorState(0,drive).rpm,0);
assert.ok(Math.abs(rotorState(1,drive).rpm-60*(1-1/Math.E))<1e-12);
const clock = new MotionClock();
let angle;
const release = clock.subscribe(time => {angle=rotorState(time,drive).angle});
clock.seek(1);
assert.ok(Math.abs(angle-2*Math.PI/Math.E)<1e-12);
clock.sample(0);
assert.equal(angle,0);
assert.equal(clock.time,1);
release();
