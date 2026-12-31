/// <reference types="@webgpu/types" />
import { locate } from "./tetra";
import type { Vec, VolumeResult } from "./solid";

type Job = {
  mesh: Pick<VolumeResult, "cells" | "points">;
  dimensions: Vec;
  size: Vec;
  fields: Float32Array[];
  gpu: boolean;
};

// Use the same double precision element lookup and cell ownership as a probe.
// The optional GPU stage only interpolates four material-specific corner values.
self.onmessage = async ({
  data: {
    mesh,
    dimensions: [nx, ny, nz],
    size,
    fields,
    gpu,
  },
}: MessageEvent<Job>) => {
  const n = nx * ny * nz;
  const owner = new Uint32Array(n);
  const weights = new Float32Array(4 * n);
  for (let z = 0, i = 0; z < nz; z++)
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++, i++) {
        const hit = locate(mesh, [
          size[0] * (x / (nx - 1) - 0.5),
          size[1] * (y / (ny - 1) - 0.5),
          size[2] * (z / (nz - 1) - 0.5),
        ]);
        if (!hit) {
          owner[i] = 0xffffffff;
          continue;
        }
        owner[i] = hit.cell;
        weights.set(hit.weights, i * 4);
      }
  const output = fields.map(() => new Float32Array(n));
  let device: GPUDevice | undefined;
  let accelerated = false;
  if (gpu && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        device = await adapter.requestDevice();
        const module = device.createShaderModule({
          code: `
          @group(0) @binding(0) var<storage,read> owner: array<u32>;
          @group(0) @binding(1) var<storage,read> weights: array<vec4f>;
          @group(0) @binding(2) var<storage,read> field: array<vec4f>;
          @group(0) @binding(3) var<storage,read_write> result: array<f32>;
          @compute @workgroup_size(64)
          fn main(@builtin(global_invocation_id) id: vec3u) {
            let i=id.x;
            if(i<arrayLength(&result) && owner[i]<arrayLength(&field)){
              result[i]=dot(field[owner[i]],weights[i]);
            }
          }`,
        });
        const pipeline = await device.createComputePipelineAsync({
          layout: "auto",
          compute: { module, entryPoint: "main" },
        });
        device.pushErrorScope("validation");
        const usage = GPUBufferUsage;
        const buffers = [owner, weights, fields[0], output[0]].map((v, i) =>
          device!.createBuffer({
            size: v.byteLength,
            usage: usage.STORAGE | (i === 3 ? usage.COPY_SRC : usage.COPY_DST),
          }),
        );
        device.queue.writeBuffer(buffers[0], 0, owner);
        device.queue.writeBuffer(buffers[1], 0, weights);
        const binding = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
        });
        const read = device.createBuffer({ size: 4 * n, usage: usage.COPY_DST | usage.MAP_READ });
        for (let k = 0; k < fields.length; k++) {
          device.queue.writeBuffer(buffers[2], 0, fields[k].buffer as ArrayBuffer);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginComputePass();
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, binding);
          pass.dispatchWorkgroups(Math.ceil(n / 64));
          pass.end();
          encoder.copyBufferToBuffer(buffers[3], 0, read, 0, 4 * n);
          device.queue.submit([encoder.finish()]);
          await read.mapAsync(GPUMapMode.READ);
          output[k].set(new Float32Array(read.getMappedRange()));
          read.unmap();
        }
        accelerated = !(await device.popErrorScope());
      }
    } catch {
      accelerated = false;
    } finally {
      device?.destroy();
    }
  }
  for (let k = 0; k < fields.length; k++) {
    const a = fields[k],
      b = output[k];
    for (let i = 0; i < n; i++) {
      if (owner[i] === 0xffffffff) {
        b[i] = 0;
        continue;
      }
      if (!accelerated) {
        const j = owner[i] * 4,
          r = i * 4;
        b[i] =
          a[j] * weights[r] + a[j + 1] * weights[r + 1] + a[j + 2] * weights[r + 2] + a[j + 3] * weights[r + 3];
      }
    }
  }
  self.postMessage({ output, accelerated }, { transfer: output.map((a) => a.buffer) });
};
