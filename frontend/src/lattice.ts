import { latticeBinary } from "./latticeBinary";
import type { Vec, VolumeResult } from "./solid";
import { locate } from "./tetra";

type Mesh = Pick<VolumeResult, "points" | "cells">;
export type PackedMesh = { xyz: Float64Array; cells: Uint32Array };

export function packMesh(mesh: Mesh): PackedMesh {
  const xyz = new Float64Array(mesh.points.length * 3);
  const cells = new Uint32Array(mesh.cells.length * 4);
  mesh.points.forEach((point, i) => xyz.set(point, 3 * i));
  mesh.cells.forEach((cell, i) => cells.set(cell, 4 * i));
  return { xyz, cells };
}

let moduleCache: WebAssembly.Module | undefined;

// One owner and four interpolation weights per voxel. Inputs and outputs live
// in separate regions of a private wasm instance, never in the FE mesh buffers.
export function gridMap(mesh: PackedMesh, size: Vec, dimensions: Vec, wasm = true) {
  const [nx, ny, nz] = dimensions;
  const n = nx * ny * nz;
  const { xyz, cells } = mesh;
  if (!dimensions.every(v => Number.isSafeInteger(v) && v >= 2) ||
      !size.every(v => Number.isFinite(v) && v > 0) || n > 2 ** 25 ||
      xyz.length % 3 || cells.length % 4) throw RangeError("Invalid lattice");
  if (wasm && typeof WebAssembly !== "undefined") {
    try {
      moduleCache ??= new WebAssembly.Module(Uint8Array.from(atob(latticeBinary), c => c.charCodeAt(0)));
      const api = new WebAssembly.Instance(moduleCache).exports;
      const memory = api.memory as WebAssembly.Memory;
      const domain = Number(api.__heap_base);
      const points = domain + 24, elements = points + xyz.byteLength;
      const ids = elements + cells.byteLength, values = ids + 4 * n;
      const bytes = values + 16 * n;
      if (bytes > memory.buffer.byteLength)
        memory.grow(Math.ceil((bytes - memory.buffer.byteLength) / 65536));
      new Float64Array(memory.buffer, domain, 3).set(size);
      new Float64Array(memory.buffer, points, xyz.length).set(xyz);
      new Uint32Array(memory.buffer, elements, cells.length).set(cells);
      if ((api.lattice_map as CallableFunction)(points, xyz.length / 3, elements, cells.length / 4,
          domain, nx, ny, nz, ids, values)) throw RangeError("Invalid grid input");
      return {
        owner: new Uint32Array(memory.buffer, ids, n),
        weights: new Float32Array(memory.buffer, values, n * 4),
        backend: "wasm",
      };
    } catch (error) {
      // A browser policy may disable WebAssembly compilation.
      if (!(error instanceof WebAssembly.CompileError)) throw error;
    }
  }
  const fallback: Mesh = { points: [], cells: [] };
  for (let i = 0; i < xyz.length; i += 3) fallback.points.push([xyz[i], xyz[i+1], xyz[i+2]]);
  for (let i = 0; i < cells.length; i += 4) fallback.cells.push([cells[i], cells[i+1], cells[i+2], cells[i+3]]);
  const owner = new Uint32Array(n).fill(0xffffffff);
  const weights = new Float32Array(4 * n);
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        const hit = locate(fallback, [
          size[0] * (x / (nx - 1) - 0.5),
          size[1] * (y / (ny - 1) - 0.5),
          size[2] * (z / (nz - 1) - 0.5),
        ]);
        if (hit) {
          owner[i] = hit.cell;
          weights.set(hit.weights, 4 * i);
        }
      }
  return { owner, weights, backend: "typescript" };
}
