// Structural declarations keep WebGPU optional in TypeScript consumers.
type BufferGPU = { destroy(): void; mapAsync(mode: number): Promise<void>; getMappedRange(): ArrayBuffer };
type Device = {
  limits: { maxStorageBufferBindingSize: number; maxComputeWorkgroupsPerDimension: number };
  createBuffer(config: object): BufferGPU;
  createShaderModule(config: object): object;
  createComputePipelineAsync(config: object): Promise<{ getBindGroupLayout(index: number): object }>;
  createBindGroup(config: object): object;
  createCommandEncoder(): {
    beginComputePass(): {
      setPipeline(p: object): void;
      setBindGroup(i: number, b: object): void;
      dispatchWorkgroups(n: number): void;
      end(): void;
    };
    copyBufferToBuffer(a: BufferGPU, i: number, b: BufferGPU, j: number, n: number): void;
    finish(): object;
  };
  queue: { submit(commands: object[]): void; writeBuffer(b: BufferGPU, offset: number, data: Float32Array): void };
  destroy(): void;
};
type GPU = { requestAdapter(): Promise<{ requestDevice(): Promise<Device> } | null> };

// Rebuild with wabt 1.0.37 from frontend/interpolate.wat.
const binary =
  "AGFzbQEAAAABBgFgAn99AAMCAQAFAwEAAQcQAgZtZW1vcnkCAANtaXgAAAo2ATQBAX8DQCACIAIqAgBDAACAPyABk5QgACACaioCACABlJI4AgAgAkEEaiECIAIgAEkNAAsL";

/** Interpolate matching node coordinates or field frames. Explicitly opt in
 * to GPU readback, which can outweigh compute savings for small frames. */
export async function frameInterpolator(prefer: "webgpu" | "wasm" | "cpu" = "wasm") {
  let device: Device | undefined;
  let pipeline: Awaited<ReturnType<Device["createComputePipelineAsync"]>> | undefined;
  let wasm: { memory: WebAssembly.Memory; mix(bytes: number, t: number): void } | undefined;
  let closed = false;
  if (prefer === "webgpu")
    try {
      const gpu = (globalThis.navigator as unknown as { gpu?: GPU } | undefined)?.gpu;
      const adapter = await gpu?.requestAdapter();
      if (adapter) {
        device = await adapter.requestDevice();
        pipeline = await device.createComputePipelineAsync({
          layout: "auto",
          compute: {
            entryPoint: "blend",
            module: device.createShaderModule({
              code: `
    @group(0) @binding(0) var<storage,read> a:array<f32>;
    @group(0) @binding(1) var<storage,read> b:array<f32>;
    @group(0) @binding(2) var<storage,read_write> c:array<f32>;
    @group(0) @binding(3) var<uniform> t:f32;
    @compute @workgroup_size(64)
    fn blend(@builtin(global_invocation_id) id:vec3<u32>){
     if(id.x<arrayLength(&c)){c[id.x]=mix(a[id.x],b[id.x],t);}
    }`,
            }),
          },
        });
      }
    } catch {
      device?.destroy();
      device = undefined;
    }
  if (prefer !== "cpu")
    try {
      const module = await WebAssembly.instantiate(Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)));
      wasm = module.instance.exports as unknown as NonNullable<typeof wasm>;
    } catch {
      /* Strict content policies may disable Wasm. */
    }
  return {
    dispose() {
      closed = true;
      device?.destroy();
      device = undefined;
      wasm = undefined;
    },
    async interpolate(a: Float32Array, b: Float32Array, t: number) {
      if (closed) throw Error("Interpolator disposed");
      if (!a.length || a.length !== b.length || !(t >= 0 && t <= 1)) throw RangeError("Invalid frame blend");
      const size = a.byteLength,
        groups = Math.ceil(a.length / 64);
      if (
        device &&
        pipeline &&
        size <= device.limits.maxStorageBufferBindingSize &&
        groups <= device.limits.maxComputeWorkgroupsPerDimension
      ) {
        const buffers: BufferGPU[] = [];
        try {
          // STORAGE, COPY_DST, COPY_SRC, UNIFORM and MAP_READ usage bits.
          for (const usage of [136, 136, 132, 72, 9])
            buffers.push(device.createBuffer({ size: usage === 72 ? 4 : size, usage }));
          const [left, right, out, fraction, read] = buffers;
          device.queue.writeBuffer(left, 0, a);
          device.queue.writeBuffer(right, 0, b);
          device.queue.writeBuffer(fraction, 0, new Float32Array([t]));
          const group = device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: buffers.slice(0, 4).map((buffer, binding) => ({ binding, resource: { buffer } })),
          });
          const encoder = device.createCommandEncoder(),
            pass = encoder.beginComputePass();
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.dispatchWorkgroups(groups);
          pass.end();
          encoder.copyBufferToBuffer(out, 0, read, 0, size);
          device.queue.submit([encoder.finish()]);
          await read.mapAsync(1);
          return { backend: "webgpu", values: new Float32Array(read.getMappedRange().slice(0)) };
        } catch {
          device?.destroy();
          device = undefined;
        } finally {
          for (const buffer of buffers) buffer.destroy();
        }
      }
      if (wasm && size <= 128 * 1024 * 1024) {
        const pages = Math.ceil((size * 2 - wasm.memory.buffer.byteLength) / 65536);
        if (pages > 0) wasm.memory.grow(pages);
        const data = new Float32Array(wasm.memory.buffer);
        data.set(a);
        data.set(b, a.length);
        wasm.mix(size, t);
        return { backend: "wasm", values: data.slice(0, a.length) };
      }
      const values = new Float32Array(a.length);
      for (let i = 0; i < a.length; i++) values[i] = (1 - t) * a[i] + t * b[i];
      return { backend: "cpu", values };
    },
  };
}

// The direction texture is display data. Read back only packed RGBA, then
// release the device so a dormant panel holds no WebGPU resources.
export async function computeConvolution(width:number,height:number,xy:Float32Array){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||xy.length!==width*height*2)
    throw RangeError("Invalid LIC grid");
  const gpu=(globalThis.navigator as unknown as {gpu?:GPU}|undefined)?.gpu;
  const buffers:BufferGPU[]=[];
  let device:Device|undefined;
  try{
    const adapter=await gpu?.requestAdapter();
    if(!adapter)return;
    device=await adapter.requestDevice();
    const groups=Math.ceil(width*height/64);
    if(groups>device.limits.maxComputeWorkgroupsPerDimension||xy.byteLength>device.limits.maxStorageBufferBindingSize)return;
    const pipeline=await device.createComputePipelineAsync({
      layout:"auto",compute:{entryPoint:"convolve",module:device.createShaderModule({code:`
      @group(0) @binding(0) var<storage,read> vectors:array<vec2f>;
      @group(0) @binding(1) var<storage,read_write> colors:array<u32>;
      @group(0) @binding(2) var<uniform> shape:vec2f;
      fn noise(i:u32)->f32{
        var v=i*747796405u+2891336453u;
        v=((v>>((v>>28u)+4u))^v)*277803737u;
        return f32((v>>22u)^v)/4294967296.;
      }
      @compute @workgroup_size(64)
      fn convolve(@builtin(global_invocation_id) id:vec3u){
        if(id.x>=arrayLength(&colors)){return;}
        let width=u32(shape.x);
        var sum=0.;var total=0.;
        for(var sign=-1;sign<=1;sign+=2){
          var p=vec2f(vec2u(id.x%width,id.x/width))+vec2f(.5);
          for(var j=0;j<=12;j++){
            if(any(p<vec2f(0.))||any(p>=shape)){break;}
            let k=u32(p.x)+width*u32(p.y);
            let dir=vectors[k];let magnitude=length(dir);
            if(!(magnitude>0.)){break;}
            let weight=select(1.-f32(j)/13.,.5,j==0);
            sum+=weight*noise(k);total+=weight;
            p+=f32(sign)*dir/magnitude;
          }
        }
        if(total>0.){
          let value=clamp((128.+650.*(sum/total-.5))/255.,0.,1.);
          colors[id.x]=pack4x8unorm(vec4f(value,value,value,1.));
        }else{colors[id.x]=0u;}
      }`})}
    });
    const size=width*height*4;
    for(const [bytes,usage] of [[xy.byteLength,136],[size,132],[8,72],[size,9]])
      buffers.push(device.createBuffer({size:bytes,usage}));
    device.queue.writeBuffer(buffers[0],0,xy);
    device.queue.writeBuffer(buffers[2],0,new Float32Array([width,height]));
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:buffers.slice(0,3).map((buffer,binding)=>({binding,resource:{buffer}}))});
    const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(groups);pass.end();
    encoder.copyBufferToBuffer(buffers[1],0,buffers[3],0,size);
    device.queue.submit([encoder.finish()]);
    await buffers[3].mapAsync(1);
    return new Uint8Array(buffers[3].getMappedRange().slice(0));
  }catch{
    return;
  }finally{
    for(const buffer of buffers)buffer.destroy();
    device?.destroy();
  }
}
