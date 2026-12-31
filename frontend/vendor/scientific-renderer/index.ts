import { Plane, Vector3, CatmullRomCurve3, TubeGeometry, Scene } from "three";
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
  const draw = () => {
    for(const prepare of passes) prepare();
    gl.render(scene, camera);
    afterDraw?.(camera);
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const span = (0.69 * size) / Math.min(w, h);
    fitCamera(camera,size,w,h,span);
    gl.setSize(w, h);
    draw();
  };
  resize();
  const orbit = bindOrbit(rig, camera, gl, size, draw);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  function clear() {
    for (const object of objects) {
      object.geometry.dispose();
      object.material.dispose();
    }
    objects.length = 0;
    scene.clear();
  }
  return {
    gl, canvas, camera, rig, scene, objects, orbit, draw, clear, passes,
    add(layer: Layer | PackedLayer, domain: Vec) {
      const object = buildLayer(layer, domain, linear);
      object.userData.layer = layer;
      objects.push(object);
      scene.add(object);
      return object;
    },
    /** Clip native mesh and line materials in world coordinates. */
    clip(normal?: Vec, offset=0) {
      if(normal && (!Number.isFinite(Math.hypot(...normal)) || !Math.hypot(...normal) || !Number.isFinite(offset)))
        throw RangeError("Invalid section plane");
      const planes=normal?[new Plane(new Vector3(...normal).normalize(),-offset)]:[];
      for(const object of objects){
        if(object.userData.layer.type==="volume") continue;
        object.material.clippingPlanes=planes;
      }
      gl.localClippingEnabled=!!normal;
      draw();
    },
    dispose() {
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
