import { Plane, Vector3, CatmullRomCurve3, TubeGeometry, OrthographicCamera, Scene } from "three";
import { StudioCamera, bindOrbit } from "./camera";
import { buildLayer, type Layer, type PackedLayer, type Vec } from "./layers";

export { StudioCamera, bindOrbit, captureScene, type Pose } from "./camera";
export { buildLayer, type Layer, type PackedLayer, type Scale, type Vec } from "./layers";

type Options = {
  size: number;
  rig?: StudioCamera;
  label?: string;
  comparison?: boolean;
  afterDraw?: (camera: OrthographicCamera) => void;
};

/** Mount an event-driven orthographic viewport. The host supplies its CSS dimensions. */
export function mountViewport(host: HTMLElement, options: Options) {
  const { size, rig = new StudioCamera("iso"), afterDraw } = options;
  if (!Number.isFinite(size) || size <= 0) throw RangeError("Expected a positive scene size");
  const gl = rig.attach(host, options.label ?? "3D field", options.comparison);
  const canvas = gl.domElement;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.001 * size, 30 * size);
  const objects: ReturnType<typeof buildLayer>[] = [];
  const linear = gl.extensions.has("OES_texture_float_linear");
  const draw = () => {
    gl.render(scene, camera);
    afterDraw?.(camera);
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const span = (0.69 * size) / Math.min(w, h);
    camera.left = -w * span;
    camera.right = w * span;
    camera.top = h * span;
    camera.bottom = -h * span;
    camera.updateProjectionMatrix();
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
    gl, canvas, camera, rig, scene, objects, orbit, draw, clear,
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
