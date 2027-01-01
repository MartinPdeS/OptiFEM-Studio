export {phaseSurface} from "./phaseSurface";
import {navigationPreview} from "./stream";
import {accelerate} from "./spatial";
import {frameMeter} from "./diagnostics";
export {accelerate} from "./spatial";
export * from "./stream";
import {appearance,pixelRatio} from "./appearance";
export * from "./appearance";
export {metricSection} from "./section";
import { BufferAttribute, DepthTexture, WebGLRenderTarget, Mesh, Material, Vector2, Plane, Vector3, CatmullRomCurve3, TubeGeometry, Scene } from "three";
import { StudioCamera, bindOrbit, fitCamera, viewCamera, type ViewCamera } from "./camera";
import { buildLayer, type Layer, type PackedLayer, type Vec } from "./layers";

export { StudioCamera, bindOrbit, fitCamera, viewCamera, type ViewCamera, captureScene, type Pose } from "./camera";
export { buildLayer, type Layer, type PackedLayer, type Scale, type Vec } from "./layers";

type Options = {
  size: number;
  rig?: StudioCamera;
  label?: string;
  comparison?: boolean;
  perspective?: boolean;
  afterDraw?: (camera: ViewCamera) => void;
};

/** Capture opaque fragments using their original geometry and clipping state. */
export function opaqueDepthPass(gl:import("three").WebGLRenderer,scene:Scene,camera:ViewCamera){
  const screen=new Vector2();
  const depth={value:null as DepthTexture|null};
  const depthEnabled={value:false};
  const depthSize={value:screen};
  const inverseProjection={value:camera.projectionMatrixInverse};
  const depthUniforms={opaqueDepth:depth,depthEnabled,depthSize,inverseProjection};
  let target:WebGLRenderTarget|undefined;
  const prepare=(enabled:boolean,hidden:Set<Material>)=>{
    gl.getDrawingBufferSize(screen);
    depthEnabled.value=enabled && screen.x>0 && screen.y>0;
    if(depthEnabled.value){
      if(!target)target=new WebGLRenderTarget(1,1,{depthTexture:new DepthTexture(1,1)});
      target.setSize(screen.x,screen.y);
      depth.value=target.depthTexture;
      const previous=gl.getRenderTarget();
      try{
        for(const m of hidden)m.visible=false;
        gl.setRenderTarget(target);
        gl.render(scene,camera);
      }finally{
        gl.setRenderTarget(previous);
        for(const m of hidden)m.visible=true;
      }
    }
  };
  return {screen,depthUniforms,prepare,dispose:()=>target?.dispose()};
}

/** Mount an event-driven 3D viewport. The host supplies its CSS dimensions. */
export function mountViewport(host: HTMLElement, options: Options) {
  const { size, rig = new StudioCamera("iso"), afterDraw } = options;
  if (!Number.isFinite(size) || size <= 0) throw RangeError("Expected a positive scene size");
  const gl = rig.attach(host, options.label ?? "3D field", options.comparison);
  const canvas = gl.domElement;
  const scene = new Scene();
  const camera = viewCamera(size,options.perspective);
  const objects: ReturnType<typeof buildLayer>[] = [];
  const linear = gl.extensions.has("OES_texture_float_linear");
  const passes = new Set<()=>void>();
  const depthPass=opaqueDepthPass(gl,scene,camera);
  const {screen,depthUniforms}=depthPass;
  const stats=document.createElement("output");
  stats.style.cssText="max-width:calc(100% - 32px);position:absolute;bottom:48px;left:10px;z-index:6;pointer-events:none;background:#101721df;color:#dbe8ff;padding:5px 8px;border-radius:6px;font:11px monospace";
  const previews=new Map<Mesh,Mesh>();
  let moving=false,settle=0,finish=0,detail=1;
  const meter=frameMeter(gl);
  const draw = () => {
    const measuring=appearance.diagnostics;
    if(measuring)meter.begin();
    try {
    for(const [mesh,preview] of previews){
      if(detail<1 && mesh.children.length===0 && appearance.style!=="Scientific" && mesh.visible && mesh.parent===scene){
        preview.position.copy(mesh.position);preview.quaternion.copy(mesh.quaternion);
        preview.scale.copy(mesh.scale);preview.material=mesh.material;preview.renderOrder=mesh.renderOrder;
        mesh.visible=false;scene.add(preview);
      }
    }
    const hidden=new Set<Material>();
    let opaque=false, needsDepth=passes.size>0;
    scene.traverseVisible(object=>{
      const material=(object as Mesh).material;
      if(!material || Array.isArray(material) || !material.visible)return;
      const weight=material.userData.edgeWeight;
      if(weight)weight.value=appearance.wire?detail:0;
      if(material.userData.featureEdge)material.opacity=appearance.edges?material.userData.featureEdge:0;
      if(material.userData.elementEdge){
        material.opacity=(appearance.wire||material.userData.wireOnly)?material.userData.elementEdge*detail:0;
        const geometry=(object as Mesh).geometry;
        const count=geometry.attributes.position.count;
        if(count>150000){
          // Interleave four spatially distributed sets of complete segments.
          if(detail<1 && !geometry.index){
            const indices=new Uint32Array(count);
            let dst=0;
            for(const phase of [0,2,1,3])for(let i=phase*2;i<count;i+=8){
              indices[dst++]=i;indices[dst++]=i+1;
            }
            geometry.setIndex(new BufferAttribute(indices,1));
          }
          geometry.setDrawRange(0,detail===1?count:2*Math.ceil(count/(detail<.5?8:4)));
        }
      }
      if("uniforms" in material){
        const uniforms=(material as import("three").ShaderMaterial).uniforms;
        if(uniforms.relief && object.userData.layer)uniforms.relief.value=!!object.userData.layer.relief && appearance.style!=="Scientific";
      }
      if(material.userData.volume){
        Object.assign((material as import("three").ShaderMaterial).uniforms,depthUniforms);
        needsDepth=true;
      }
      if(object instanceof Mesh && !material.transparent && material.depthWrite && material.colorWrite)opaque=true;
      else hidden.add(material);
    });
    depthPass.prepare(needsDepth && opaque,hidden);
    for(const prepare of passes) prepare();
    gl.render(scene, camera);
    }finally{
      if(measuring)meter.end(scene);
      for(const [mesh,preview] of previews)if(preview.parent){scene.remove(preview);mesh.visible=true}
    }
    afterDraw?.(camera);
    if(appearance.diagnostics){
      if(!stats.parentNode)host.append(stats);
      const m=meter.stats;
      stats.textContent=screen.x+" × "+screen.y+" · "+gl.info.render.triangles.toLocaleString()+" triangles · "+m.cpuMs.toFixed(1)+" ms CPU · "+(m.gpuMs===null?"GPU n/a":m.gpuMs.toFixed(1)+" ms GPU")+" · "+m.calls+" calls · "+((m.geometryBytes+m.textureBytes)/1048576).toFixed(1)+" MiB data";
    }else stats.remove();
  };
  const quality=()=>{
    const base=Math.min(2,Math.max(1.35,devicePixelRatio),Math.sqrt(6000000/Math.max(1,host.clientWidth*host.clientHeight)));
    const ratio=moving?Math.min(1,base):pixelRatio(host.clientWidth,host.clientHeight,base);
    if(gl.getPixelRatio()!==ratio)gl.setPixelRatio(ratio);
    draw();
  };
  const navigate=(event:PointerEvent|WheelEvent)=>{
    if(appearance.quality!=="Automatic" || (event.type==="pointermove"&&!event.buttons))return;
    if(!moving && !previews.size && !objects.some(o=>o.geometry.attributes.position?.count>=150000))return;
    clearTimeout(settle);clearTimeout(finish);
    if(!moving){moving=true;detail=.35;quality()}
    settle=window.setTimeout(()=>{
      moving=false;detail=.75;quality();
      finish=window.setTimeout(()=>{detail=1;draw()},90);
    },100);
  };
  window.addEventListener("studio-render",quality);
  canvas.addEventListener("pointermove",navigate,true);
  canvas.addEventListener("wheel",navigate,true);
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const span = (0.69 * size) / Math.min(w, h);
    fitCamera(camera,size,w,h,span);
    gl.setSize(w, h);
    quality();
  };
  resize();
  const orbit = bindOrbit(rig, camera, gl, size, draw);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  function clear() {
    previews.clear();
    for (const object of objects) {
      object.geometry.dispose();
      object.material.dispose();
    }
    objects.length = 0;
    scene.clear();
  }
  let planes:Plane[]=[];
  let sphere:{center:Vec;radius:number}|undefined;
  const applyCuts=(object:ReturnType<typeof buildLayer>)=>{
    const m=object.material;
    if("uniforms" in m && m.uniforms.sectionCount){
      m.uniforms.sectionCount.value=planes.length;
      planes.forEach((plane,i)=>m.uniforms.sections.value[i].set(...plane.normal.toArray(),plane.constant));
      m.uniforms.clipBall.value.set(...(sphere?.center??[0,0,0] as Vec),sphere?.radius??0);
    }else if(!("uniforms" in m)){
      m.clippingPlanes=planes;
    }
  };
  const sections=(cuts:Plane[],ball?:{center:Vec;radius:number})=>{
    if(cuts.length>6||cuts.some(p=>!(p.normal.length()>0)||!Number.isFinite(p.constant+p.normal.length()))||
      (ball&&(!(ball.radius>0)||![...ball.center,ball.radius].every(Number.isFinite))))throw RangeError("Invalid clipping region");
    planes=cuts.map(p=>p.clone().normalize());sphere=ball;
    gl.localClippingEnabled=!!cuts.length;
    objects.forEach(applyCuts);draw();
  };
  return {
    sections,metrics:meter.stats, gl, canvas, camera, rig, scene, objects, orbit, draw, clear, passes, depthUniforms,
    add(layer: Layer | PackedLayer, domain: Vec) {
      const object = buildLayer(layer, domain, linear);
      object.userData.layer = layer;
      if(object instanceof Mesh && layer.type!=="volume" && (object.geometry.index?.count??object.geometry.attributes.position.count)>=30000)accelerate(object);
      applyCuts(object);
      if(object instanceof Mesh && layer.type==="indexed" && layer.indices.length>=600000 && (layer.opacity??1)===1){
        const preview=navigationPreview(object);
        if(preview)previews.set(object,preview);
      }
      objects.push(object);
      scene.add(object);
      return object;
    },
    /** Clip native mesh and line materials in world coordinates. */
    clip(normal?: Vec, offset=0) {
      if(normal && (!Number.isFinite(Math.hypot(...normal)) || !Math.hypot(...normal) || !Number.isFinite(offset)))
        throw RangeError("Invalid section plane");
      sections(normal?[new Plane(new Vector3(...normal).normalize(),-offset)]:[]);
    },
    dispose() {
      window.removeEventListener("studio-render",quality);
      canvas.removeEventListener("pointermove",navigate,true);
      canvas.removeEventListener("wheel",navigate,true);
      clearTimeout(settle);clearTimeout(finish);
      stats.remove();
      meter.dispose();
      depthPass.dispose();
      passes.clear();
      gl.localClippingEnabled=false;
      observer.disconnect();
      orbit.dispose();
      clear();
      canvas.remove();
      if (!options.rig) rig.dispose();
    },
  };
}
export { fraction } from "./scale";

/** Match tube rings to simulation samples even at nonuniform spatial intervals. */
class SampleCurve extends CatmullRomCurve3 {
  override getPointAt(u:number, target?:Vector3) { return this.getPoint(u,target); }
  override getTangentAt(u:number, target?:Vector3) { return this.getTangent(u,target); }
}

/** Use uniform arc-length rings for geometry or one ring per field sample. */
export function streamTube(points:Vec[], radius:number, sampling:"length"|"samples"="length"){
  if(points.length<2 || !(radius>0) || !Number.isFinite(radius) || points.some(point=>!point.every(Number.isFinite))) throw RangeError("Invalid stream tube");
  const Curve = sampling==="samples" ? SampleCurve : CatmullRomCurve3;
  const path=new Curve(points.map(point=>new Vector3(...point)));
  const geometry=new TubeGeometry(path,points.length-1,radius,6,false);
  return {path,geometry};
}

/** Linearly interpolate samples using the longitudinal UV reported by a tube hit. */
export function tubeValue(samples:readonly number[], u:number){
  if(!samples.length || !Number.isFinite(u)) throw RangeError("Invalid tube sample");
  const pos=Math.max(0,Math.min(1,u))*(samples.length-1);
  const index=Math.floor(pos);
  return samples[index]+(samples[Math.ceil(pos)]-samples[index])*(pos-index);
}

export {GridRenderer,type GridPlot,type GridField} from "./grid";


/** Midpoint integration in model coordinates. The adapter supplies a normalized
 * direction, physical magnitude and speed, or undefined outside its domain. */
export function traceStreamline(seed:Vec, step:number,
  directionAt:(position:Vec)=>{dir:number[];magnitude:number;norm:number}|undefined,
  travelTime?: (distance:number,speed:number)=>number, maxSteps=400) {
  if(!(step>0 && Number.isFinite(step)) || !Number.isSafeInteger(maxSteps) || maxSteps<1)
    throw RangeError("Invalid streamline integration step or budget");
  const trajectory:{points:Vec[];values:number[];seconds?:number[]}={points:[],values:[]};
  if(travelTime)trajectory.seconds=[0];
  for (const direction of travelTime ? [1] : [-1, 1]) {
    let pos = seed;
    let previous: number[] | undefined;
    for (let s = 0; s < maxSteps; s++) {
      const here = directionAt(pos);
      if (!here) break;
      if (travelTime || s || direction < 0) {
        trajectory.points.push(pos);
        trajectory.values.push(here.magnitude);
      }
      // Midpoint integration. Stop at unresolved reversals near stagnation points.
      const mid = directionAt(pos.map((x, k) => x + direction * step * 0.5 * here.dir[k]) as Vec);
      if (!mid || [here.dir, previous].some((d) => d && d.reduce((sum, v, k) => sum + v * mid.dir[k], 0) <= 0))
        break;
      if(travelTime && trajectory.seconds)
        trajectory.seconds.push(trajectory.seconds.at(-1)!+travelTime(step,mid.norm));
      previous = mid.dir;
      pos = pos.map((x, k) => x + direction * step * mid.dir[k]) as Vec;
    }
    if (direction < 0) {
      trajectory.points.reverse();
      trajectory.values.reverse();
    }
  }
  if(trajectory.seconds)trajectory.seconds.length=trajectory.points.length;
  return trajectory;
}

export * from "./optics";
export * from "./volume";
export * from "./fields";
export * from "./compute";
export * from "./presentation";

export * from "./transport";
export * from "./visualization";
export * from "./peeling";
export * from "./effects";
