import { MOUSE, Vector2, WebGLRenderer, Matrix4, OrthographicCamera, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

type Point = { x: number; y: number; z: number };
export type Pose = { eye: Point; center: Point; up: Point; projection: { type: "orthographic" } };
type Listener = (pose: Pose, final: boolean) => void;
const vector = (p: Point) => new Vector3(p.x, p.y, p.z);
const point = ({ x, y, z }: Vector3) => ({ x, y, z });
const radius = 2.4;

function preset(key: string): Pose {
  const reverse=key.startsWith("-");
  if(reverse)key=key.slice(1);
  const eye =
    key === "x"
      ? new Vector3(1, 0, 0)
      : key === "y"
        ? new Vector3(0, -1, 0)
        : key === "z"
          ? new Vector3(0, 0, 1)
          : new Vector3(1.42, -1.6, 1.1);
  return {
    eye: point(eye.setLength(reverse?-radius:radius)),
    center: { x: 0, y: 0, z: 0 },
    up: key === "z" ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 },
    projection: { type: "orthographic" },
  };
}

function orientation(p: Pose) {
  return new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(vector(p.eye), vector(p.center), vector(p.up)));
}

// Keep the camera outside the lifetime of a particular mesh, plot or React tab.
export class StudioCamera {
  private engines = new Map<boolean, WebGLRenderer>();
  attach(host: HTMLElement, label: string, comparison = false) {
    let renderer = this.engines.get(comparison);
    if (!renderer) {
      renderer = new WebGLRenderer({ antialias: true, stencil:true, alpha: true, preserveDrawingBuffer: true });
      this.engines.set(comparison, renderer);
    }
    renderer.shadowMap.enabled = false;
    const canvas = renderer.domElement;
    canvas.style.cursor = "grab";
    canvas.removeAttribute("aria-busy");
    canvas.setAttribute("aria-label", label);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    host.appendChild(canvas);
    return renderer;
  }
  dispose = () => {
    this.stop();
    for (const renderer of this.engines.values()) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
    this.engines.clear();
  };
  pose = preset("iso");
  private frame = 0;
  private listeners = new Set<Listener>();
  constructor(key: string, saved?: object) {
    this.restore(key, saved);
  }
  restore(key: string, saved?: object) {
    this.stop();
    const p = saved as Partial<Pose> | undefined;
    const valid = (v?: Point) => v && [v.x, v.y, v.z].every(Number.isFinite);
    this.pose =
      p?.eye && p.up && valid(p.eye) && valid(p.up) && (!p.center || valid(p.center))
        ? { ...preset(key), eye: p.eye, up: p.up, center: p.center ?? { x: 0, y: 0, z: 0 } }
        : preset(key);
    this.notify(true);
  }
  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  stop = () => {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  };
  private notify(final: boolean, source?: Listener) {
    for (const listener of this.listeners) if (listener !== source) listener(this.pose, final);
  }
  orbit(pose: Pose, source: Listener) {
    this.stop();
    this.pose = structuredClone(pose);
    this.notify(true, source);
  }
  framePoint(at:number[],size:number,span:number) {
    const center=new Vector3(...at).multiplyScalar(1.55/size);
    const zoom=Math.max(1,Math.min(40,.78*size/Math.max(span,size/100)));
    const eye=vector(this.pose.eye).sub(vector(this.pose.center)).setLength(radius/zoom).add(center);
    this.restore("iso",{...this.pose,center:point(center),eye:point(eye)});
  }
  focus(key: string) {
    this.stop();
    const start = this.pose,
      end = preset(key);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.pose = end;
      this.notify(true);
      return;
    }
    const from = orientation(start),
      to = orientation(end);
    const distance = vector(start.eye).distanceTo(vector(start.center));
    let first: number | undefined;
    const tick = (now: number) => {
      first ??= now;
      const t = Math.min(1, (now - first) / 270),
        f = t * t * (3 - 2 * t);
      const q = from.clone().slerp(to, f);
      const center = vector(start.center).multiplyScalar(1 - f);
      const eye = new Vector3(0, 0, distance ** (1 - f) * radius ** f).applyQuaternion(q).add(center);
      this.pose =
        t === 1
          ? end
          : {
              eye: point(eye),
              center: point(center),
              up: point(new Vector3(0, 1, 0).applyQuaternion(q)),
              projection: end.projection,
            };
      this.frame = t < 1 ? requestAnimationFrame(tick) : 0;
      this.notify(t === 1);
    };
    this.frame = requestAnimationFrame(tick);
  }
}

const viewports = new WeakMap<HTMLCanvasElement, { renderer: WebGLRenderer; draw: () => void }>();

// Resize only the drawing buffer. The CSS box, orthographic frustum and
// control target stay unchanged, even if encoding fails.
export function captureScene(canvas: HTMLCanvasElement, longEdge: number) {
  const viewport = viewports.get(canvas);
  if (!viewport) return canvas;
  if(Math.max(canvas.width,canvas.height)>=longEdge){viewport.draw();return canvas}
  const { renderer, draw } = viewport;
  const { x, y } = renderer.getSize(new Vector2());
  const scale = longEdge / Math.max(x, y);
  const ratio = renderer.getPixelRatio();
  const output = document.createElement("canvas");
  try {
    renderer.setDrawingBufferSize(x, y, scale);
    draw();
    output.width = canvas.width;
    output.height = canvas.height;
    output.getContext("2d")!.drawImage(canvas, 0, 0);
    return output;
  } finally {
    renderer.setDrawingBufferSize(x, y, ratio);
    draw();
  }
}

export type ViewCamera = OrthographicCamera | PerspectiveCamera;

// Match both projections at the orbit target. Keep the eye outside the
// domain when magnifying a field, including during volume ray marching.
const eyeDistance = 2.4;
export function viewCamera(size:number, perspective=false): ViewCamera {
  return perspective ? new PerspectiveCamera(35,1,size*.001,size*100)
    : new OrthographicCamera(-1,1,1,-1,size*.001,size*100);
}
export function fitCamera(camera:ViewCamera,size:number,w:number,h:number,unit:number,inset=0) {
  if(camera instanceof PerspectiveCamera) {
    camera.fov=360/Math.PI*Math.atan(h*unit/(size*eyeDistance));
  } else {
    camera.left=-w*unit;
    camera.right=w*unit;
    camera.top=h*unit;
    camera.bottom=-h*unit;
  }
  camera.setViewOffset(w,h,inset/2,0,w,h);
}

export function bindOrbit(
  rig: StudioCamera,
  camera: ViewCamera,
  renderer: WebGLRenderer,
  size: number,
  draw: () => void,
) {
  const canvas = renderer.domElement;
  viewports.set(canvas, { renderer, draw });
  const sceneUnit = size / 1.55;
  const distance=(camera instanceof PerspectiveCamera ? eyeDistance : 5)*size;
  let orbit: OrbitControls;
  const apply: Listener = (pose, final) => {
    const target = vector(pose.center).multiplyScalar(sceneUnit);
    const direction = vector(pose.eye).sub(vector(pose.center));
    camera.zoom = radius / direction.length();
    camera.position.copy(direction.setLength(distance)).add(target);
    camera.up.copy(vector(pose.up));
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (final) {
      // OrbitControls fixes the up axis in its constructor.
      const enabled = orbit?.enabled ?? true;
      orbit?.dispose();
      orbit = new OrbitControls(camera, canvas);
      orbit.enabled = enabled;
      orbit.mouseButtons.MIDDLE=MOUSE.PAN;
      orbit.minZoom = 0.12;
      orbit.maxZoom = 80;
      orbit.addEventListener("start", rig.stop);
    }
    orbit.target.copy(target);
    if (final) {
      orbit.update();
      orbit.addEventListener("change", record);
    }
    draw();
  };
  function record() {
    if(camera instanceof PerspectiveCamera) {
      // Convert OrbitControls dolly to the same zoom used by linked views.
      const offset=camera.position.clone().sub(orbit.target);
      camera.zoom=Math.max(.12,Math.min(80,camera.zoom*distance/offset.length()));
      camera.position.copy(offset.setLength(distance)).add(orbit.target);
      camera.updateProjectionMatrix();
    }
    const center = orbit.target.clone().divideScalar(sceneUnit);
    const eye = camera.position
      .clone()
      .sub(orbit.target)
      .setLength(radius / camera.zoom)
      .add(center);
    rig.orbit(
      { eye: point(eye), center: point(center), up: point(camera.up), projection: { type: "orthographic" } },
      apply,
    );
    draw();
  }
  // Translate parallel to the image plane so a picked point keeps its
  // eye-space depth. Over empty space, anchor on the orbit target plane.
  let wheelInput:((e:WheelEvent)=>{factor:number;point?:number[]})|undefined;
  const wheel=(e:WheelEvent)=>{
    if(!orbit.enabled)return;
    e.preventDefault();
    e.stopImmediatePropagation();
    rig.stop();
    const rect=canvas.getBoundingClientRect();
    const input=wheelInput?.(e);
    const depth=(input?.point?new Vector3(...input.point):orbit.target.clone()).project(camera).z;
    const anchor=new Vector3(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height,depth).unproject(camera);
    const factor=input?.factor??Math.exp(-e.deltaY*.001);
    const next=Math.max(.12,Math.min(80,camera.zoom*factor));
    const forward=camera.getWorldDirection(new Vector3());
    const delta=anchor.sub(orbit.target).projectOnPlane(forward).multiplyScalar(1-camera.zoom/next);
    orbit.target.add(delta);
    camera.position.add(delta);
    camera.zoom=next;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    record();
  };
  canvas.addEventListener("wheel",wheel,{passive:false,capture:true});
  apply(rig.pose, true);
  const unsubscribe = rig.subscribe(apply);
  return {
    set wheelInput(value: (e:WheelEvent)=>{factor:number;point?:number[]}) {wheelInput=value},
    set enabled(value: boolean) {
      orbit.enabled = value;
    },
    dispose() {
      canvas.removeEventListener('wheel',wheel,true);
      viewports.delete(canvas);
      unsubscribe();
      orbit.dispose();
    },
  };
}
