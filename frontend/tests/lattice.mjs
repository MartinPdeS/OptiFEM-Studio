import {buildSync} from "esbuild";
import assert from "node:assert/strict";
const {outputFiles} = buildSync({entryPoints:["src/lattice.ts"], bundle:true, write:false, format:"esm"});
const {packMesh,gridMap} = await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].contents).toString("base64"));
const benchmark = process.argv.includes("--benchmark");
const m=benchmark?16:3, dims=benchmark?[53,53,53]:[13,10,7];
const points=[], cells=[];
const side=m+1;
for(let z=0;z<=m;z++)for(let y=0;y<=m;y++)for(let x=0;x<=m;x++){
  const i=points.length;
  points.push([x/m-.5,y/m-.5,z/m-.5]);
  if(x===m||y===m||z===m)continue;
  const steps=[1,side,side*side];
  for(const a of steps)for(const b of steps)if(a!==b)
    cells.push([i,i+a,i+a+b,i+1+side+side*side]);
}
const mesh=packMesh({points,cells});
const times={wasm:[],typescript:[]};
for(let trial=0;trial<(benchmark?8:1);trial++){
  const maps={};
  for(const use of trial%2?[false,true]:[true,false]){
    const start=performance.now();
    const map=gridMap(mesh,[1,1,1],dims,use);
    const ms=performance.now()-start;
    assert.equal(map.backend,use?"wasm":"typescript");
    if(trial)times[map.backend].push(ms);
    maps[map.backend]=map;
  }
  assert.deepEqual(maps.wasm.owner,maps.typescript.owner);
  assert.deepEqual(maps.wasm.weights,maps.typescript.weights);
}
const sparse=packMesh({points,cells:[cells[0]]});
assert.equal(gridMap(sparse,[1,1,1],dims).owner.at(-1),0xffffffff);
if(benchmark){
  for(const v of Object.values(times))v.sort((a,b)=>a-b);
  console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,
    cells:cells.length,dims,gridBytes:20*dims.reduce((a,b)=>a*b),milliseconds:times}));
}

// Non-cubic grids, a sloping boundary, reversed orientation, duplicate cells
// and a degenerate cell exercise ownership without relying on the regular mesh.
const sloping=packMesh({
  points:[[-.65,-.48,-.4],[.65,-.48,-.4],[.13,.53,-.4],[.11,-.04,.47],[.09,.22,-.5]],
  cells:[[0,0,0,0],[0,2,1,3],[0,1,2,4],[0,2,1,3]],
});
for(const size of [[1.3,1.1,1],[.8,.5,.3]]){
  const js=gridMap(sloping,size,[23,15,19],false), wasm=gridMap(sloping,size,[23,15,19]);
  assert.deepEqual(wasm.owner,js.owner);
  assert.deepEqual(wasm.weights,js.weights);
  assert.ok(wasm.owner.includes(1) && !wasm.owner.includes(3));
}
assert.throws(()=>gridMap(sloping,[1,1,1],[0,1,2]),RangeError);
assert.throws(()=>gridMap({...sloping,cells:new Uint32Array([0,1,2,99])},[1,1,1],[2,2,2]),RangeError);
