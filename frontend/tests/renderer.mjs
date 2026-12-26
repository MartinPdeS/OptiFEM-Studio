import assert from "node:assert/strict";
import { build } from "esbuild";

// Exercise the public renderer entry in isolation. Keep scientific arrays and
// Three.js objects in the same realm, without a DOM, React or solver imports.
const renderer = await build({
  entryPoints: ["vendor/scientific-renderer/index.ts"], bundle: true, format: "esm", write: false, metafile: true,
});
for (const path of Object.keys(renderer.metafile.inputs))
  assert(/^(vendor\/scientific-renderer\/|(?:.*\/)?node_modules\/three\/)/.test(path.replaceAll("\\", "/")), "Unexpected renderer dependency " + path);
const { buildLayer } = await import("data:text/javascript;base64," + Buffer.from(renderer.outputFiles[0].contents).toString("base64"));
const xyz = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
const indices = new Uint32Array([0, 1, 2]);
const surface = buildLayer({ type: "indexed", positions: xyz, indices, color: "#ffffff" }, [1,1,1], false);
assert.equal(surface.geometry.attributes.position.array, xyz);
assert.equal(surface.geometry.index.array, indices);
const endpoints = xyz.subarray(0, 6);
const wire = buildLayer({ type: "segments", positions: endpoints, color: "#ffffff" }, [1,1,1], false);
assert.equal(wire.geometry.attributes.position.array, endpoints);
assert.throws(() => buildLayer({ type: "segments", positions: xyz }, [1,1,1], false), /Incomplete/);
