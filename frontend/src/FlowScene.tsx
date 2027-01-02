import { fittedCopies } from "./fittedObject";
import { referenceBody, useMotorBike } from "./motorBike";
import { displayRatio, observeFrame, frameVolume } from "./framing";
import { useLayoutEffect, useRef, useState } from "react";
import * as T from "three";
import { Transport, type FlowLine, streamTube, tubeValue, bindOrbit, viewCamera, type StudioCamera } from "../vendor/scientific-renderer";
import type { volumeFigure } from "./volumeView";
import { GeometryShell } from "./geometryShell";
import { palettes, fraction } from "./fieldScale";
import type { Vec } from "./solid";
import { formatQuantity } from "./quantities";
import type { VolumeState } from "./archive";

export function FlowScene({
  rig, perspective, visual,
  figure, progress,
  options,
  size,
  unit,
  light,
  log,
  probes,
}: {
  visual:import("./Visualization").Visual;
  rig: StudioCamera; perspective:boolean;
  progress?: number;
  figure: ReturnType<typeof volumeFigure>;
  options: VolumeState["options"];
  size: Vec;
  unit: string;
  light: boolean;
  log: boolean;
  probes: Vec[];
}) {
  const [fitted,setFitted]=useState(false);
  const showBike = figure.reference === "motorBike" && !!figure.obstacle && !!figure.contextShell;
  const bike = useMotorBike(showBike && !fitted);
  const panel = useRef<HTMLDivElement>(null);
  const renderer = useRef<T.WebGLRenderer | null>(null);
  const playback = useRef(progress);
  useLayoutEffect(() => { playback.current = progress; }, [progress]);
  const colors = palettes[figure.palette];
  useLayoutEffect(() => {
    const gl=rig.attach(panel.current!,"Streamlines");
    renderer.current=gl;
    return ()=>gl.domElement.remove();
  }, [rig]);
  useLayoutEffect(() => {
    const root = panel.current!,
      gl = renderer.current!,
      scene = new T.Scene();
    const length = Math.max(...size);
    const cam = viewCamera(length,perspective);
    if (options.frame) {
      const box = new T.BoxGeometry(...size);
      scene.add(
        new T.LineSegments(
          new T.EdgesGeometry(box),
          new T.LineBasicMaterial({ color: 0x8298ab, opacity: 0.45, transparent: true }),
        ),
      );
      box.dispose();
    }
    if (options.resultGrid) {
      const grid = new T.GridHelper(length, 12, 0x8298ab, 0x8298ab);
      grid.rotation.x = Math.PI / 2;
      grid.position.z = -size[2] / 2;
      grid.material.transparent = true;
      grid.material.opacity = 0.22;
      scene.add(grid);
    }
    if (figure.obstacle && figure.contextShell) {
      scene.add(new T.HemisphereLight(0xffffff,0xb4bdc8,1.52));
      const key=new T.DirectionalLight(0xffffff,2.1);
      key.position.set(-2,-3,5);
      scene.add(key);
      if (bike.geometry) scene.add(...fittedCopies(referenceBody(bike.geometry, size[0]), figure.bodyInstances));
      else {
        const surface=new T.BufferGeometry();
        surface.setAttribute("position",new T.Float32BufferAttribute(figure.contextShell.points.flat(),3));
        surface.setIndex(figure.obstacle.flatMap(f=>f.slice(0,3)));
        surface.computeVertexNormals();
        scene.add(new T.Mesh(surface,new T.MeshStandardMaterial({color:0xbdbdbd,side:T.DoubleSide})));
      }
    } else if (figure.contextShell) scene.add(new GeometryShell(figure.contextShell));
    const ramp = colors.map((color) => new T.Color(color));
    const tracks: { path: T.CatmullRomCurve3; marker: T.Mesh; offset: number; seconds?:number[] }[] = [];
    const bead = new T.SphereGeometry(length * (figure.obstacle ? .003 : .007), 10, 8);
    const markerMaterial = new T.MeshBasicMaterial({ color: light ? 0x15273b : 0xffffff });
    const paint = new T.MeshBasicMaterial({ vertexColors: true });
    // Camera-space depth relative to the model centre stays stable while orbiting and zooming.
    const fade = options.seeding?.depthFade !== false;
    for (const material of [paint,markerMaterial]) {
      material.transparent=fade;
      material.depthWrite=!fade;
      material.onBeforeCompile=shader=>{
        // A contrasting rim keeps the darkest end of the palette visible.
        if (material===paint) {
          shader.vertexShader="varying float rim;\n"+shader.vertexShader.replace(
            "#include <project_vertex>", `#include <project_vertex>
            rim = 1.0 - abs(normalize(normalMatrix * normal).z);`);
          shader.fragmentShader="varying float rim;\n"+shader.fragmentShader.replace(
            "#include <opaque_fragment>", `outgoingLight = mix(outgoingLight, vec3(${light?"0.02":"0.62"}), 0.6 * rim * rim);
            #include <opaque_fragment>`);
        }
        if (fade) {
          shader.uniforms.domainSize={value:length};
          shader.vertexShader="uniform float domainSize; varying float lineDepth;\n"+shader.vertexShader.replace(
            "#include <project_vertex>", `#include <project_vertex>
            lineDepth = (viewMatrix[3].z - mvPosition.z) / domainSize;`);
          shader.fragmentShader="varying float lineDepth;\n"+shader.fragmentShader.replace(
            "#include <opaque_fragment>", `diffuseColor.a *= 1.0 - 0.75 * smoothstep(-0.25, 0.55, lineDepth);
            #include <opaque_fragment>`);
        }
      };
    }
    const lines:FlowLine[]=[];
    const tubes:T.Mesh[]=[];
    for (const { points, values, seconds, transit } of figure.trajectories) {
      if(visual.style!=="Traces"){
        const colors=values.map(value=>{
          const f=T.MathUtils.clamp(fraction(value,figure.bottom,figure.top,log,figure.scaleFactor),0,1)*(ramp.length-1);
          return ramp[Math.floor(f)].clone().lerp(ramp[Math.ceil(f)],f%1);
        });
        lines.push({points,colors,seconds:seconds??transit});
        continue;
      }
      const {path,geometry:tube}=streamTube(points,length*(figure.obstacle ? .001 : figure.trajectories.length>90 ? .0019 : .0027),"samples");
      const segments = points.length - 1;

      const rgb: number[] = [];
      for (let i = 0; i <= segments; i++) {
        const f = T.MathUtils.clamp(fraction(values[i], figure.bottom, figure.top, log,figure.scaleFactor), 0, 1) * (ramp.length - 1);
        const j = Math.floor(f),
          c = ramp[j].clone().lerp(ramp[Math.ceil(f)], f - j);
        for (let k = 0; k <= 6; k++) rgb.push(c.r, c.g, c.b);
      }
      tube.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
      const mesh=new T.Mesh(tube, paint);
      tubes.push(mesh);
      scene.add(mesh);
      if (options.animate || seconds) {
        const marker = new T.Mesh(bead, markerMaterial);
        tracks.push({ path, marker, seconds, offset: (tracks.length * 0.618) % 1 });
        scene.add(marker);
      }
    }
    const transport=visual.style!=="Traces" && lines.length
      ? new Transport(lines,visual.style,length,visual.density,visual.flowOpacity) : undefined;
    if(transport)scene.add(transport);
    const marks = probes.map((p, i) => {
      const tag = document.createElement("span");
      tag.className = "flow-pin";
      tag.textContent = String(i + 1);
      root.appendChild(tag);
      return { p: new T.Vector3(...p), tag };
    });
    const draw = () => {
      gl.render(scene, cam);
      for (const { p, tag } of marks) {
        const pos = p.clone().project(cam);
        tag.style.left = 50 + pos.x * 50 + "%";
        tag.style.top = 50 - pos.y * 50 + "%";
      }
    };
    const resize = () => {
      const w = root.clientWidth,
        h = root.clientHeight;
      if (!w || !h) return;
      if (gl.domElement.clientWidth !== w || gl.domElement.clientHeight !== h) gl.setSize(w, h);
      const ratio = displayRatio(root);
      if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
      frameVolume(root,cam,length);
    };
    resize();
    const orbit = bindOrbit(rig, cam, gl, length, draw);
    const observer = new ResizeObserver(() => {
      resize();
      draw();
    });
    observeFrame(root,observer);
    const pointer=new T.Vector2(),ray=new T.Raycaster();
    const label=document.createElement("output");
    label.className="field-tip";
    label.hidden=true;
    root.appendChild(label);
    let highlighted:T.Mesh|undefined;
    const accent=new T.MeshBasicMaterial({color:light?0x101833:0xffffff});
    const inspect=(event:PointerEvent)=>{
      if(highlighted) highlighted.material=paint;
      label.hidden=true;
      highlighted=undefined;
      if(event.type==="pointermove"&&!event.buttons){
        const bounds=gl.domElement.getBoundingClientRect();
        pointer.set((event.clientX-bounds.left)/bounds.width*2-1,1-(event.clientY-bounds.top)/bounds.height*2);
        ray.setFromCamera(pointer,cam);
        const hit=ray.intersectObjects(tubes,false)[0];
        if(hit){
          highlighted=hit.object as T.Mesh;
          highlighted.material=accent;
          const path=figure.trajectories[tubes.indexOf(highlighted)];
          const coordinate=hit.uv?.x ?? 0;
          label.textContent=formatQuantity(tubeValue(path.values,coordinate),unit,4)+(path.seconds?" · "+formatQuantity(tubeValue(path.seconds,coordinate),"s",4):"");
          label.style.left=event.offsetX+12+"px";
          label.style.top=event.offsetY+8+"px";
          label.hidden=false;
        }
      }
      if(!tracks.length) draw();
    };
    gl.domElement.addEventListener("pointermove",inspect);
    gl.domElement.addEventListener("pointerleave",inspect);
    const duration=figure.trajectories.reduce((max,t)=>Math.max(max,t.seconds?.at(-1)??0),0);
    const transitTime=lines.reduce((max,t)=>Math.max(max,t.seconds?.at(-1)??0),0);
    const movingTransport=transport && visual.style!=="Arrows" && (options.animate || duration>0);
    if (tracks.length || movingTransport)
      gl.setAnimationLoop((time) => {
        transport?.advance((playback.current ?? time/4000%1)*(transitTime||1));
        const elapsed=(playback.current ?? time/4000%1)*duration;
        for (const {path,marker,offset,seconds} of tracks) {
          if(!seconds){path.getPointAt(((playback.current ?? time/2800)+offset)%1,marker.position);continue;}
          const k=seconds.findIndex(t=>t>elapsed);
          marker.visible=k>0;
          if(k>0)path.getPoint((k-1+(elapsed-seconds[k-1])/(seconds[k]-seconds[k-1]))/(seconds.length-1),marker.position);
        }
        draw();
      });
    return () => {
      gl.setAnimationLoop(null);
      transport?.dispose();
      gl.domElement.removeEventListener("pointermove",inspect);
      gl.domElement.removeEventListener("pointerleave",inspect);
      label.remove();
      accent.dispose();
      observer.disconnect();
      orbit.dispose();
      marks.forEach(({ tag }) => tag.remove());
      scene.traverse((obj) => {
        if (obj instanceof T.Mesh || obj instanceof T.LineSegments) {
          obj.geometry.dispose();
          obj.material.dispose();
        }
      });
      bead.dispose();
      markerMaterial.dispose();
      paint.dispose();
    };
  }, [visual, bike.geometry, rig, perspective, figure, options, size, light, log, colors, probes, unit]);
  return (
    <div
      ref={panel}
      className="flow-scene" data-transport={visual.style} data-reference={showBike ? (bike.geometry?"ready":bike.failed?"failed":"mesh"):undefined} data-lines={figure.trajectories.length}
      data-help={options.seeding?.source==="plane"?"Shift-drag vertically to move the seed plane.":figure.trajectories[0]?.seconds?"Positive tracers drift from the selected seeds. Playback shares a common time scale and loops.":"Drag to orbit. Moving markers show direction only."}
    >
      {showBike && <button className="bike-surface" aria-label="Show solver boundary" aria-pressed={fitted}
        title="Switch between the original reference and the simplified no-slip boundary used for this solve"
        onClick={()=>setFitted(!fitted)} disabled={bike.failed}>
        {bike.geometry?"Reference geometry ⇄":bike.failed?"Flow boundary · reference unavailable":"Flow boundary ⇄"}
      </button>}
      {!figure.trajectories.length && <span className="flow-empty">No paths at these seeds. Check the source and minimum magnitude.</span>}
      <div className="flow-scale colorbar" data-palette={figure.palette}>
        <span>{formatQuantity(figure.bottom, unit, 4)}</span>
        <i style={{ background: "linear-gradient(90deg," + colors.join(",") + ")" }} />
        <span>
          {formatQuantity(figure.top, unit, 4)}
          {log ? " · log" : ""}
        </span>
      </div>
    </div>
  );
}
