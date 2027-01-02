import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {buildSync} from "esbuild";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

// Render the inspector entry points without starting a solver or WebGL context.
const bundle = buildSync({
  stdin: {resolveDir:process.cwd(), contents:`
    export {Preset} from "./src/presets";
    export {prepare} from "./src/project3";
    export {exampleData} from "./src/exampleData";
    export {PlanarInspector} from "./src/PlanarInspector";
    export {VolumeGeometry} from "./src/VolumeGeometry";
    export {VolumePhysics} from "./src/VolumePhysics";
    export {VolumeMeshingStudy} from "./src/VolumeMeshingStudy";
  `},
  loader:{".css":"empty"}, bundle:true, write:false, format:"cjs", jsx:"automatic",
  external:["react","react-dom"],
});
const entry = {exports:{}};
new Function("module","require","localStorage",bundle.outputFiles[0].text)(entry,createRequire(import.meta.url),{getItem:()=>null});
const {Preset, prepare, exampleData, PlanarInspector, VolumeGeometry, VolumePhysics, VolumeMeshingStudy} = entry.exports;
for (const {model,name,kind} of exampleData) {
  if (kind==="guided") {
    // Model controls load over HTTP. The browser test exercises those controls and the solve.
    const html = renderToStaticMarkup(createElement(Preset,{doc:model, active:true}));
    assert.ok(html.includes("studio-inspector") && html.includes("studio-navigation"),name);
    continue;
  }
  const p = model.format===3 ? prepare(structuredClone(model)) : model;
  for (const [mode,node,component] of [
    ["Geometry","domain",VolumeGeometry],
    ["Physics","physics",VolumePhysics],
    ["Materials","domain",VolumePhysics],
    ["Mesh","mesh",VolumeMeshingStudy],
  ]) {
    const state = {
      p, draft:p, mode, node, ids:[], studies:{runs:[]}, book:{}, selected:-1, multi:-1, target:-1,
      axes:["x","y","z"], wave:p.physics==="wave", scattering:p.physics==="scattering",
    };
    const View = p.format===3 ? component : PlanarInspector;
    const html = renderToStaticMarkup(createElement(View,{state}));
    const context = name+" · "+mode;
    if (mode==="Materials" && html.includes('aria-label="Material regions"')) {
      assert.equal(html.includes("assignment-list"),false,context);
      assert.ok(html.includes("material-list") || html.includes("single-region") || html.includes("region-pair"),context);
    } else assert.ok(html.includes("inspector-card"),context);
    if (mode==="Geometry") assert.ok(html.includes("geometry-card"),context);
    if (mode==="Physics") {
      assert.ok(html.includes("Active physics"),context);
      if (p.analysis || p.flow) assert.ok(html.includes("model-equations"),context);
      if (p.equations) assert.ok(html.includes("Custom equations"),context);
    }
    if (mode==="Mesh") assert.ok(html.includes('aria-label="Mesh density"'),context);
    const copy = {...p,name:"Renamed project"};
    const renamed = renderToStaticMarkup(createElement(View,{state:{...state,p:copy,draft:copy}}));
    assert.equal(html,renamed,context);
  }
}
