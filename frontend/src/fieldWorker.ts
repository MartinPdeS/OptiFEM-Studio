/// <reference types="@webgpu/types" />
import { gridMap, packMesh, type PackedMesh } from "./lattice";
import type { Vec, VolumeResult } from "./solid";

type Job = {
  id: number;
  mesh?: PackedMesh | Pick<VolumeResult, "cells" | "points">;
  dimensions: Vec;
  size: Vec;
  fields: Float32Array[];
  gpu: boolean;
};

let mesh: PackedMesh | undefined;
let cache: { key: string; map: ReturnType<typeof gridMap> } | undefined;
let device: GPUDevice | undefined;
let pipeline: GPUComputePipeline | undefined;
let resident: { owner: GPUBuffer; weights: GPUBuffer } | undefined;
let pending: Job | undefined;
let busy = false;

// Only the latest unstarted request matters. A mesh update invalidates every
// previous grid and must survive coalescing while a GPU readback is in flight.
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  pending = { ...data, mesh: data.mesh ?? pending?.mesh };
  if (busy) return;
  busy = true;
  try {
    while (pending) {
      const job: Job = pending;
      pending = undefined;
      const { id, fields, dimensions, size, gpu } = job;
      const key = [...dimensions, ...size].join(",");
      if (job.mesh) {
        mesh = "xyz" in job.mesh ? job.mesh : packMesh(job.mesh);
        cache = undefined;
      }
      if (!mesh || fields.some(f => f.length !== mesh!.cells.length)) throw RangeError("Invalid field");
      const reused = cache?.key === key;
      if (!cache || !reused) {
        resident?.owner.destroy();
        resident?.weights.destroy();
        resident = undefined;
        cache = { key, map: gridMap(mesh, size, dimensions) };
      }
      const { owner, weights, backend } = cache.map;
      const n = owner.length;
      const output = fields.map(() => new Float32Array(n));
      let accelerated = false;
      if (gpu && navigator.gpu && fields.length && mesh.cells.length) {
        const temporary: GPUBuffer[] = [];
        try {
          if (!device || !pipeline) {
            const adapter = await navigator.gpu.requestAdapter();
            if (!adapter) throw Error("No WebGPU adapter");
            device = await adapter.requestDevice();
            const module = device.createShaderModule({ code: `
              @group(0) @binding(0) var<storage,read> owner: array<u32>;
              @group(0) @binding(1) var<storage,read> weights: array<vec4f>;
              @group(0) @binding(2) var<storage,read> field: array<vec4f>;
              @group(0) @binding(3) var<storage,read_write> result: array<f32>;
              @compute @workgroup_size(64)
              fn main(@builtin(global_invocation_id) id: vec3u) {
                let i=id.x;
                if(i<arrayLength(&result)){
                  let cell=owner[i];
                  if(cell<arrayLength(&field)){result[i]=dot(field[cell],weights[i]);}
                  else {result[i]=0.;}
                }
              }` });
            pipeline = await device.createComputePipelineAsync({
              layout: "auto", compute: { module, entryPoint: "main" },
            });
          }
          const usage = GPUBufferUsage;
          const bytes = 4 * n;
          if (Math.ceil(n/64) > device.limits.maxComputeWorkgroupsPerDimension ||
              Math.max(weights.byteLength, fields[0].byteLength) > device.limits.maxStorageBufferBindingSize ||
              bytes * fields.length > device.limits.maxBufferSize) throw RangeError("Grid exceeds adapter limits");
          device.pushErrorScope("validation");
          device.pushErrorScope("out-of-memory");
          if (!resident) {
            const upload = (values: Uint32Array | Float32Array) => {
              const buffer = device!.createBuffer({size:values.byteLength,usage:usage.STORAGE | usage.COPY_DST});
              device!.queue.writeBuffer(buffer, 0, values.buffer as ArrayBuffer, values.byteOffset, values.byteLength);
              return buffer;
            };
            resident = {owner:upload(owner), weights:upload(weights)};
          }
          const field = device.createBuffer({size:fields[0].byteLength, usage:usage.STORAGE | usage.COPY_DST});
          const result = device.createBuffer({size:bytes, usage:usage.STORAGE | usage.COPY_SRC});
          const read = device.createBuffer({size:bytes*fields.length, usage:usage.COPY_DST | usage.MAP_READ});
          temporary.push(field,result,read);
          const binding = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: [resident.owner,resident.weights,field,result].map((buffer,binding)=>({binding,resource:{buffer}})),
          });
          // Queue both quadratures before a single mapAsync synchronization.
          for (const [k, values] of fields.entries()) {
            device.queue.writeBuffer(field, 0, values.buffer as ArrayBuffer, values.byteOffset, values.byteLength);
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginComputePass();
            pass.setPipeline(pipeline);
            pass.setBindGroup(0,binding);
            pass.dispatchWorkgroups(Math.ceil(n/64));
            pass.end();
            encoder.copyBufferToBuffer(result,0,read,k*bytes,bytes);
            device.queue.submit([encoder.finish()]);
          }
          await read.mapAsync(GPUMapMode.READ);
          const mapped = read.getMappedRange();
          output.forEach((v,k)=>v.set(new Float32Array(mapped,k*bytes,n)));
          read.unmap();
          const errors = await Promise.all([device.popErrorScope(),device.popErrorScope()]);
          if (errors.some(Boolean)) throw Error("GPU interpolation failed");
          accelerated = true;
        } catch {
          device?.destroy();
          device = pipeline = resident = undefined;
        } finally {
          for (const buffer of temporary) buffer.destroy();
        }
      }
      if (!accelerated) for (const [k,a] of fields.entries()) {
        const b = output[k];
        for (let i=0;i<n;i++) {
          const j=owner[i]*4,r=i*4;
          b[i]=owner[i]===0xffffffff ? 0 :
            a[j]*weights[r]+a[j+1]*weights[r+1]+a[j+2]*weights[r+2]+a[j+3]*weights[r+3];
        }
      }
      self.postMessage({id,output,accelerated,backend,reused}, {transfer:output.map(a=>a.buffer)});
    }
  } finally {
    busy = false;
  }
};
