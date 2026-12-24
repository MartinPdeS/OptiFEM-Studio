# Studio renderer

A framework-independent Three.js viewport for physical fields and meshes.
The source lives here. OptiFEM Studio imports the TypeScript directly so it
shares one copy of Three.js with CAD and flow views. MomentRT Studio loads
a pinned, self-contained ES module on the first tetrahedral mesh preview.

## Use in another browser app

Run `npm ci --prefix frontend` and `node frontend/renderer/build.mjs /path/to/studio-renderer.js`
from OptiFEM Studio. The renderer directory also builds independently with
`npm ci` and `npm run build` inside a standalone copy. Serve the resulting
module locally. Give the host a nonzero CSS width and height.

```js
import { mountViewport } from "./studio-renderer.js";

const domain = [6, 6, 4]; // full extents in mm
const viewport = mountViewport(document.querySelector("#view"), { size: Math.max(...domain) });
viewport.add({
  type: "indexed",
  positions: new Float32Array([-2, -2, 0, 2, -2, 0, 0, 2, 0]),
  indices: new Uint16Array([0, 1, 2]),
  color: "#47bfa8",
}, domain);
viewport.draw();
viewport.rig.focus("z");
```

All positions use the same physical unit and a centered, right-handed XYZ
frame. Convert display units, solver indices and depth conventions in the
consumer. The renderer imports no Studio models, React components or Python.
The adapter owns annotations, picking policy and numerical interpretation.

- `segments` accepts a Float32Array of XYZ endpoint pairs. `indexed` uses
  XYZ vertices and unsigned 16- or 32-bit triangle indices. Buffers are
  borrowed directly. Keep them immutable until `clear()` or `dispose()`.
- `lines`, `surface` and `volume` accept the field structures in layers.ts.
  Volume samples use x-fastest texture order. Field colors, log scales and
  volume thresholds are applied by the GPU.
- Batch layer additions and call `draw()` once. Resizes and orbit controls
  redraw automatically. The renderer has no continuous idle animation loop.
- `rig.focus("iso" | "x" | "y" | "z")` animates a preset. Save `rig.pose`
  and use `rig.restore("iso", pose)` to return to a view. For synchronized
  comparison, pass one StudioCamera to two mounts and set comparison on
  the second. Use at most one live mount per slot.
- `captureScene(viewport.canvas, 2048)` captures the WebGL scene at a
  minimum long edge of 2048 pixels. DOM annotations remain with the host.
- `clear()` releases managed layers. Dispose any extra objects you add
  directly to the scene. Call `viewport.dispose()` at unmount. An externally
  supplied rig stays alive until its owner calls `rig.dispose()`.

## Updating consumers

Run `make frontend` and `make browser` in OptiFEM Studio. In MomentRT Studio,
run `node frontend/sync-renderer.mjs`, then `make frontend-check` and
`make browser`. Commit the generated module and pin together. Normal builds
and packaged apps need no sibling checkout or remote service.
