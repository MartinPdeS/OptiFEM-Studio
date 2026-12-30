import assert from "node:assert/strict";
import { describeFailure, guidanceText, SolverError } from "./api.mjs";

const guide={format:3,physics:"wave",size:[1.2,.4,2.4],items:[],bg:{n:1},guidedMode:1,wavelength:3};
const cutoff=new SolverError("Guide is below cutoff");
const one=describeFailure(guide,"solve",cutoff);
assert.equal(one.detail,cutoff.message);
assert.match(one.advice,/2\.16 µm/);
assert.deepEqual(one.target,{mode:"Physics",field:"Vacuum wavelength"});
const pair=describeFailure({...guide,modeMix:{mode:2}},"solve",cutoff);
assert.match(guidanceText(pair),/1\.08 µm/);
assert.match(pair.advice,/second mode .*1\.2 µm/);
const rotated=describeFailure({...guide,guidedMode:2,size:[.9,1.2,2.4],bg:{n:1.5}},"solve",cutoff);
assert.match(rotated.advice,/second mode .*2\.7 µm/);
for (const patch of [{items:[{}]},{portFaces:["x_min","x_max"]},{portSweep:{stop:4}},{guidedMode:3}]) {
  const report=describeFailure({...guide,...patch},"solve",cutoff);
  assert.doesNotMatch(report.advice,/estimated cutoff/);
  assert.match(report.advice,/short/i);
}
const mix=describeFailure({...guide,modeMix:{mode:2}},"solve","Choose another input mode from 1 to 1.");
assert.equal(mix.target.field,"Mix a second mode");
assert.match(mix.advice,/turn off/);
const structured={title:"Solver did not converge",detail:"Residual 0.02",advice:"Try a coarser mesh.",parameter:"resolution"};
const error=new SolverError("Tolerance missed",structured);
assert.deepEqual(describeFailure({format:2},"solve",error),structured);
assert.equal(describeFailure(guide,"solve",error).target.field,"Target spacing");
assert.equal(describeFailure(guide,"mesh","A solid has no sampled cells.").target.mode,"Mesh");
assert.match(describeFailure(guide,"solve","Solver disconnected.").advice,/server/);
assert.match(guidanceText(describeFailure(guide,"solve",new Error("Unrecognized reason"))),/Unrecognized reason/);
