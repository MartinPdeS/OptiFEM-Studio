import { ramp } from "../vendor/scientific-renderer/layers";
import { GeometryShell, type Shell } from "./geometryShell";
import { floorGridLayers, registerPicker, wheelInput } from "../vendor/scientific-studio";
import { displayRatio, observeFrame, frameVolume, positionRefinement } from "./framing";
import { displayRange, formatQuantity } from "./quantities";
import { sampleAt } from "./ResultTools";
import { useLayoutEffect, useRef } from "react";
import * as T from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { fraction, transparentShells, positionLabel, meshEdges, StudioCamera, mountViewport, type Layer } from "../vendor/scientific-renderer";
import type { Vec } from "./solid";
import { numeric } from "./model";

export type SceneData = {
  contextShell?: Shell;
  foregroundMesh?: number[];
  heightMap?: boolean;
  meshView?: boolean;
  meshEdges?: boolean;
  revealPoor?: boolean;
  deformationMesh?: { layer: number; endpoints: number[] };
  domain: Vec;
  data: Layer[];
  marks: { at: Vec; text: string; reading?:string; contour?:boolean }[];
  ink: string;
  grid: boolean;
};
type Pick = { x: number; y: number; z: number; data: { meta?: number; type: string } };
export function SceneView({
  fig,
  rig,
  click,
  perspective = false,
  comparison = false,
  meshAnchor,
  deformation,
  interaction,
}: {
  fig: SceneData;
  rig: StudioCamera;
  click?: (point: Pick) => void;
  perspective?: boolean;
  comparison?: boolean;
  meshAnchor?:Vec;
  deformation?: {vectors:Vec[]; factor:number; playing:boolean};
  interaction?: {
    region?:(point:Vec)=>string;
    draw?: (a: Vec, b: Vec, done: boolean) => void;
    move: (index: number, point: Vec) => void;
    outline?: Vec[];
    clipRegion?: boolean;
  };
}) {
  const anchor = useRef(meshAnchor);
  anchor.current=meshAnchor;
  const motion = useRef(deformation);
  motion.current = deformation;
  const host = useRef<HTMLDivElement>(null);
  const update = useRef<(fig: SceneData) => void>(() => {});
  const onPick = useRef(click);
  onPick.current = click;
  const actions = useRef(interaction);
  actions.current = interaction;
  const size = Math.max(...fig.domain);
  useLayoutEffect(() => {
    const root = host.current!;
    const tags: { at: T.Vector3; node: HTMLElement }[] = [];
    const guides = [0x132339, 0xffd273].map((color, index) => {
      const line = new Line2(
        new LineGeometry(),
        new LineMaterial({ color, linewidth: index ? 2 : 4, transparent: true, depthTest: false, depthWrite: false }),
      );
      line.renderOrder = 100 + index;
      return line;
    });
    const ray = new T.Raycaster();
    const tooltip = document.createElement("output");
    tooltip.className = "field-tip";
    tooltip.hidden = true;
    root.appendChild(tooltip);
    const positionTags = (camera: T.Camera) => {
      if(anchor.current){
        const at=new T.Vector3(...anchor.current).project(camera);
        positionRefinement(root,(at.x+1)*root.clientWidth/2,(1-at.y)*root.clientHeight/2-36);
      }
      const placed:T.Vector3[]=[];
      for (const { node, at } of tags) {
        const pos = at.clone().project(camera);
        if(node.classList.contains("iso-tag")){
          node.hidden=placed.some(p=>Math.abs(p.x-pos.x)*root.clientWidth<184 && Math.abs(p.y-pos.y)*root.clientHeight<48);
          if(node.hidden)continue;
        }
        node.hidden=false;
        node.style.opacity="";
        if(!node.classList.contains("iso-tag") && tags.length<=24)
          positionLabel(camera,at,node,viewport.objects,size);
        if(node.hidden)continue;
        placed.push(pos);
        node.style.left = 50 + 50 * pos.x + "%";
        node.style.top = 50 - 50 * pos.y + "%";
      }
    };
    const viewport = mountViewport(root, { rig, size, comparison, perspective, afterDraw: positionTags });
    const { gl, canvas, scene, camera, draw, objects } = viewport;
    // Bound fragment work during a drag on dense study surfaces. Keep the
    // scientific mesh and picking coordinates intact and restore export quality.
    let restoreResolution: ReturnType<typeof setTimeout> | undefined;
    let dense = false;
    const moving = () => {
      if (!dense) return;
      if (restoreResolution === undefined && gl.getPixelRatio() > 1) gl.setPixelRatio(1);
      clearTimeout(restoreResolution);
      restoreResolution = setTimeout(() => {
        restoreResolution = undefined;
        const ratio = displayRatio(root);
        if (gl.getPixelRatio() !== ratio) {
          gl.setPixelRatio(ratio);
          draw();
        }
      }, 140);
    };
    canvas.addEventListener("wheel", moving, { passive: true });
    const framing = new ResizeObserver(()=>{
      // Reserve space above the two rows of mesh controls.
      const dock = fig.meshView && root.clientWidth > 640 ? Math.min(42, root.clientHeight * .06) : 0;
      const ratio = displayRatio(root);
      if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
      frameVolume(root,camera,size,1,2*dock);
      draw();
    });
    observeFrame(root,framing);
    function clearTags() {
      for (const tag of tags) tag.node.remove();
      tags.length = 0;
    }
    let animation=0;
    let shell: GeometryShell | undefined;
    let previous: SceneData | undefined;
    let releaseShells:(()=>void)|undefined;
    const blendLevels=()=>{
      releaseShells?.();
      releaseShells=undefined;
      const surfaces=objects.flatMap(object=>{
        const layer=object.userData.layer as Layer;
        if(layer?.type!=="surface"||!layer.relief||!layer.scale||!layer.intensity?.length||(layer.opacity??1)>=1)return [];
        const value=layer.intensity[0];
        if(!layer.intensity.every(sample=>sample===value))return [];
        const {stops,min,max,log,scaleFactor}=layer.scale;
        const color="#"+ramp(stops,fraction(value,min,max,log,scaleFactor)).getHexString();
        return [{geometry:object.geometry,color,opacity:layer.opacity!,material:object.material}];
      });
      if(!surfaces.length)return;
      const release=transparentShells(viewport,surfaces);
      if(!release)return;
      for(const surface of surfaces)surface.material.visible=false;
      releaseShells=()=>{
        release();
        for(const surface of surfaces)surface.material.visible=true;
      };
    };
    const reblend=()=>{blendLevels();draw()};
    window.addEventListener("studio-render",reblend);
    update.current = (next) => {
      const spec = next.contextShell, prior = previous?.contextShell;
      if (spec?.triangles !== prior?.triangles || spec?.points !== prior?.points || spec?.light !== prior?.light) {
        shell?.dispose();
        shell = spec && new GeometryShell(spec);
        if (shell) scene.add(shell);
      }
      if (shell && spec) shell.fill.uniforms.alpha.value = spec.opacity;
      const outline = actions.current?.outline;
      for (const line of guides) {
        line.visible = !!outline?.length;
        if (!outline?.length) continue;
        line.geometry.dispose();
        line.geometry = new LineGeometry().setPositions(outline.flat());
      }
      if (previous === next && !motion.current) {
        draw();
        return;
      }
      cancelAnimationFrame(animation);
      const volume = next.data.find((l) => l.type === "volume"),
        old = previous?.data.find((l) => l.type === "volume");
      if (
        volume &&
        old &&
        old.samples === volume.samples &&
        previous &&
        previous.grid === next.grid &&
        previous.ink === next.ink &&
        JSON.stringify(previous.marks) === JSON.stringify(next.marks) &&
        previous.data.length === next.data.length &&
        JSON.stringify(old.scale) === JSON.stringify(volume.scale)
      ) {
        const material = objects[previous.data.indexOf(old)].material as T.ShaderMaterial;
        material.uniforms.threshold.value = volume.threshold;
        material.uniforms.transfer.value.set(...(volume.transfer??[0,.5,1] as const));
        material.uniforms.cutPlane.value.set(...(volume.plane??[0,0,0,1]));
        objects[previous.data.indexOf(old)].userData.layer = volume;
        previous = next;
        draw();
        return;
      }
      // Fixed-size scalar surfaces can stream new samples and positions
      // directly into the existing GPU buffers. Retain the grid and labels.
      if (!releaseShells && !motion.current && previous && JSON.stringify(previous.foregroundMesh)===JSON.stringify(next.foregroundMesh) && previous.meshEdges===next.meshEdges && previous.revealPoor===next.revealPoor && previous.grid===next.grid && previous.ink===next.ink &&
          next.domain.every((v,i)=>previous!.domain[i]===v) &&
          JSON.stringify(previous.marks)===JSON.stringify(next.marks) &&
          previous.data.length===next.data.length && next.data.every((layer,i)=>{
            const before=previous!.data[i];
            if (before===layer) return true;
            if (layer.type==="surface" && before.type==="surface" && !layer.scale && !before.scale)
              return layer.points===before.points && layer.triangles===before.triangles &&
                layer.facecolor===before.facecolor && layer.vertexcolor===before.vertexcolor &&
                layer.color===before.color && layer.opacity===before.opacity && layer.meta===before.meta;
            if (layer.type==="lines" && before.type==="lines" && !layer.directions && !before.directions &&
                typeof layer.line.color==="string" && layer.line.color===before.line.color &&
                layer.line.width===before.line.width && layer.opacity===before.opacity &&
                layer.points.length===before.points.length) {
              return layer.points.every((point,j)=>point.every((v,k)=>Object.is(v,before.points[j][k])));
            }
            return layer.type==="surface" && before.type==="surface" &&
              layer.opacity===before.opacity && layer.intensity && before.intensity && layer.scale && before.scale &&
              layer.triangles.length===before.triangles.length &&
              JSON.stringify(layer.scale.stops)===JSON.stringify(before.scale.stops);
          })) {
        next.data.forEach((layer,i)=>{
          if(layer.type!=="surface" || !layer.scale || !layer.intensity || previous!.data[i]===layer)return;
          const object=objects[i];
          const positions=object.geometry.getAttribute("position");
          const scalar=object.geometry.getAttribute("scalar");
          const prior=previous!.data[i];
          const moved=prior.type!=="surface" || prior.points!==layer.points || prior.triangles!==layer.triangles;
          const changed = moved || prior.type !== "surface" || prior.intensity !== layer.intensity || prior.perCell !== layer.perCell;
          if (changed) for(let t=0;t<layer.triangles.length;t++)for(let j=0;j<3;j++){
            const vertex=layer.triangles[t][j];
            if(moved)positions.setXYZ(3*t+j,...layer.points[vertex]);
            scalar.setX(3*t+j,layer.intensity[layer.perCell?t:vertex]);
          }
          if(moved){
            positions.needsUpdate=true;
            object.geometry.computeBoundingSphere();
          }
          if (changed) scalar.needsUpdate=true;
          const uniforms=(object.material as T.ShaderMaterial).uniforms;
          uniforms.low.value=layer.scale.min;
          uniforms.high.value=layer.scale.max;
          uniforms.logarithmic.value=layer.scale.log;
          uniforms.scaleFactor.value=layer.scale.scaleFactor??0;
          uniforms.relief.value=!!layer.relief;
          object.userData.layer=layer;
        });
        previous=next;
        draw();
        return;
      }
      previous = next;
      releaseShells?.();releaseShells=undefined;
      viewport.clear();
      clearTags();
      const layers = next.data;
      dense = !!root.closest(".study-builder") &&
        layers.reduce((n, layer) => n + (layer.type === "surface" ? layer.triangles.length : 0), 0) >= 50000;
      scene.add(...guides);
      if (shell) scene.add(shell);
      const foreground=next.foregroundMesh?.length ? new T.Group() : undefined;
      if(foreground){
        // Draw only the selected slice wire after the transparent shell depth pass.
        foreground.renderOrder=11;
        scene.add(foreground);
      }
      for (const [index,layer] of layers.entries()) {
        const object = viewport.add(layer, next.domain);
        if(foreground && next.foregroundMesh?.includes(index)){
          foreground.add(object);
          const material=object.material as T.Material;
          material.transparent=true;
          material.depthTest=material.depthWrite=false;
        }
        if(next.meshView && layer.type==="lines" && !layer.directions){
          object.material.userData.elementEdge=layer.opacity??1;
          object.material.transparent=true;
          object.material.depthWrite=false;
        }
        if (!next.meshEdges || layer.type !== "surface") continue;
        const material = object.material as T.Material;
        const poor = layer.name === "Low quality" && layer.meta === undefined;
        if (poor) {
          object.renderOrder = 2;
          material.depthTest = !next.revealPoor;
          material.depthWrite = false;
        }
        // The renderer expands faces to three consecutive vertices. Draw each
        // edge in the same depth-tested fragment as its face, with a pixel
        // footprint that tapers on subpixel triangles. No duplicate line pass.
        meshEdges(material,!layer.scale && !poor);
      }
      blendLevels();
      if (next.grid) {
        const light = document.documentElement.classList.contains("light");
        for (const layer of floorGridLayers(Math.max(...next.domain), next.domain[2], light)) {
          const lines = viewport.add(layer, next.domain);
          lines.raycast = () => {};
          const material = lines.material as T.Material;
          material.depthWrite = false;
          const direction = new T.Vector3();
          lines.onBeforeRender = (_, __, eye) => {
            const elevation = Math.abs(eye.getWorldDirection(direction).z);
            material.opacity = layer.opacity * T.MathUtils.smoothstep(elevation,.025,.32);
          };
        }
      }
      if (motion.current) {
        const index = layers.findIndex(layer=>layer.type==="surface" && layer.intensity);
        const layer = layers[index];
        if (layer?.type==="surface") {
          const geometry = objects[index].geometry;
          const position = geometry.getAttribute("position") as T.BufferAttribute;
          const rest = new Float32Array(position.array);
          const offsets = new Float32Array(rest.length);
          const vectors = motion.current.vectors;
          layer.triangles.forEach((face,i)=>{
            for(let k=0;k<3;k++) offsets.set(vectors[face[k]],9*i+3*k);
          });
          const buffers = [{geometry, position, rest, offsets}];
          // Mesh segments share the displacement of the surface nodes.
          if (next.deformationMesh) {
            const {layer, endpoints} = next.deformationMesh;
            const geometry = objects[layer].geometry;
            const position = geometry.getAttribute("position") as T.BufferAttribute;
            const offsets = new Float32Array(position.array.length);
            endpoints.forEach((node, i) => offsets.set(vectors[node], 3 * i));
            buffers.push({geometry, position, rest: new Float32Array(position.array), offsets});
          }
          // Physical coordinates and solver samples remain unchanged for export.
          const start=performance.now();
          const move=(time:number)=>{
            if (!motion.current) return;
            const {playing,factor}=motion.current;
            const scale=factor*0.001*(playing ? (1+Math.cos((time-start)*Math.PI/1500))/2 : 1);
            for (const {geometry, position, rest, offsets} of buffers) {
              for(let i=0;i<rest.length;i++) position.array[i]=rest[i]+offsets[i]*scale;
              position.needsUpdate=true;
              geometry.boundingSphere=null;
            }
            draw();
            if(playing)animation=requestAnimationFrame(move);
          };
          move(start);
        }
      }
      next.marks.forEach(({ at, text, reading, contour }) => {
        const node = document.createElement("span");
        node.className = "flow-pin annotation-text";
        node.textContent = reading ? text+" · "+reading : text;
        if(contour)node.className="iso-tag";
        else if (actions.current && /^\d+$/.test(text)) {
          node.dataset.pin = text;
          node.dataset.help = "Drag to move this probe on the visible field.";
        }
        root.appendChild(node);
        tags.push({ node, at: new T.Vector3(...at) });
      });
      draw();
    };
    const pick = (event: {clientX:number;clientY:number}) => {
      if(motion.current)return;
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          (2 * (event.clientX - rect.left)) / rect.width - 1,
          1 - (2 * (event.clientY - rect.top)) / rect.height,
        ),
        camera,
      );
      const hit = ray
        .intersectObjects(
          objects.filter((o) => o instanceof T.Mesh),
          false,
        )
        .find((h) => {
          const l = h.object.userData.layer as Layer;
          return l.type === "volume" || (l.type === "surface" && (!!l.intensity || l.meta !== undefined));
        });
      if (!hit) return;
      const layer = hit.object.userData.layer as Layer;
      if (layer.type === "lines") return;
      if (layer.type === "volume" && previous) {
        // Pick the first visible sample on the same ray as the fragment shader.
        const domain = previous.domain,
          direction = ray.ray.direction;
        const entry = hit.point.toArray();
        const length = Math.min(
          ...entry.map((p, k) => {
            const d = direction.getComponent(k);
            return Math.abs(d) < 1e-12 ? Infinity : (Math.sign(d) * domain[k] * 0.5 - p) / d;
          }),
        );
        const [nx, ny] = layer.dimensions;
        const linear = gl.extensions.has("OES_texture_float_linear");
        for (let i = 0; i < 128; i++) {
          const point = hit.point.clone().addScaledVector(direction, (length * (i + 0.5)) / 128);
          if(layer.plane && layer.plane[0]*point.x+layer.plane[1]*point.y+layer.plane[2]*point.z+layer.plane[3]<0)continue;
          const coords = point.toArray().map((p, k) => {
            const last = layer.dimensions[k] - 1;
            const t = Math.max(0, Math.min(last, last * (p / domain[k] + 0.5)));
            return linear ? t : Math.round(t);
          });
          let value = 0;
          for (let corner = 0; corner < 8; corner++) {
            let weight = 1;
            const [a, b, c] = coords.map((v, k) => {
              const f = v - Math.floor(v),
                right = (corner >> k) & 1;
              weight *= right ? f : 1 - f;
              return Math.min(layer.dimensions[k] - 1, Math.floor(v) + right);
            });
            value += weight * layer.samples[a + nx * (b + ny * c)];
          }
          if (value > layer.threshold)
            return {
              x: point.x,
              y: point.y,
              z: point.z,
              data: { type: layer.type },
              value, label: formatQuantity(value,layer.scale.unit,5),
            };
        }
        return;
      }
      if (layer.type !== "surface") return;
      const { x, y, z } = hit.point;
      let value:number|undefined;
      let label = layer.name ?? "";
      if (layer.intensity && hit.faceIndex != null && hit.barycoord) {
        const face = layer.triangles[hit.faceIndex];
        value = layer.perCell
          ? layer.intensity[hit.faceIndex]
          : hit.barycoord.toArray().reduce((s, w, k) => s + w * layer.intensity![face[k]], 0);
        label = formatQuantity(value,layer.scale?.unit ?? "",5);
      }
      return { x, y, z, data: { type: layer.type, meta: layer.meta }, value, label };
    };
    viewport.orbit.wheelInput=wheelInput;
    const unregister=registerPicker(canvas,{
      unit:"µm",
      project:point=>{
        const at=new T.Vector3(...point).project(camera);
        return [(at.x+1)*canvas.clientWidth/2,(1-at.y)*canvas.clientHeight/2];
      },
      pick:e=>{
        const sample=pick(e);
        if(sample)return {point:[sample.x,sample.y,sample.z],label:sample.label};
      }
    });
    canvas.ondblclick=e=>{
      const sample=pick(e);
      if(sample)rig.framePoint([sample.x,sample.y,sample.z],size,size/3);
    };
    // Capture on the persistent host so a redraw can replace the picked marker.
    let drag: { id: number; pin: number; origin: Vec; x: number; y: number } | undefined;
    const begin = (e: PointerEvent) => {
      if (!actions.current || e.button !== 0) return;
      const target = e.target as HTMLElement;
      const pin = Number(target.dataset.pin ?? 0) - 1;
      if (pin < 0 && (target !== canvas || !actions.current.draw)) return;
      const hit = pick(e);
      if (!hit && pin < 0) return;
      e.stopPropagation();
      root.setPointerCapture(e.pointerId);
      rig.stop();
      tooltip.hidden = true;
      drag = { id: e.pointerId, pin, origin: hit ? [hit.x, hit.y, hit.z] : [0, 0, 0], x: e.clientX, y: e.clientY };
    };
    const track = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      const done = e.type === "pointerup";
      let hit = pick(e);
      // A cursor-anchored zoom can leave the release point just outside
      // the slice. Intersect the drag with its boundary to subpixel accuracy.
      if (!hit && done && drag.pin < 0 && actions.current?.clipRegion) {
        const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
        let inside = 0, outside = 1;
        while ((outside-inside)*Math.hypot(dx,dy) > .25) {
          const t = (outside+inside)/2;
          const sample = pick({clientX:drag.x+t*dx,clientY:drag.y+t*dy});
          if (sample) {
            inside = t;
            hit = sample;
          } else outside = t;
        }
      }
      if (hit) {
        const point: Vec = [hit.x, hit.y, hit.z];
        if (drag.pin >= 0) {
          if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 2) actions.current?.move(drag.pin, point);
        } else actions.current?.draw?.(drag.origin, point, done);
      } else if (done && drag.pin < 0) actions.current?.draw?.(drag.origin, drag.origin, false);
      if (done) drag = undefined;
    };
    root.addEventListener("pointerdown", begin, true);
    root.onpointermove = track;
    root.onpointerup = track;
    root.onlostpointercapture = () => {
      drag = undefined;
    };
    let start = [Infinity, Infinity];
    canvas.onpointerdown = (e) => {
      start = [e.clientX, e.clientY];
      tooltip.hidden = true;
    };
    canvas.onclick = (e) => {
      if (Math.hypot(start[0] - e.clientX, start[1] - e.clientY) > 4) return;
      const hit = pick(e);
      if (hit) onPick.current?.(hit);
    };
    const scope=root.closest(".work3");
    const study = root.closest(".study-builder");
    const dot=document.createElement("span");
    dot.className="trace-dot";
    dot.hidden=true;
    root.appendChild(dot);
    const highlight=(event:Event)=>{
      const point=(event as CustomEvent).detail;
      dot.hidden=!point;
      if(point){
        const position=new T.Vector3(...point).project(camera);
        dot.style.left=50+50*position.x+"%";
        dot.style.top=50-50*position.y+"%";
      }
    };
    scope?.addEventListener("trace-point",highlight);
    // Raycasting a dense surface more than once per displayed frame wastes work.
    let pending = 0;
    const inspectPointer = (e: PointerEvent) => {
      pending = 0;
      const hit = pick(e);
      if(actions.current || comparison || study){
        if(!hit)sampleAt(root);
        else {
          const point:Vec=[hit.x,hit.y,hit.z];
          const region=actions.current?.region?.(point);
          sampleAt(root,[region,hit.label,point.map(n=>numeric(Math.abs(n)<size*1e-12?0:n,4)).join(", ")+" µm"].filter(Boolean).join(" · "),hit.value,point);
        }
        return;
      }
      tooltip.hidden = !hit;
      if (hit) {
        tooltip.textContent =
          hit.label +
          " · " +
          (previous?.heightMap ? [hit.x, hit.y] : [hit.x, hit.y, hit.z]).map((v) => numeric(v)).join(", ") +
          " µm";
        tooltip.style.left = Math.max(0, Math.min(e.offsetX + 12, root.clientWidth - tooltip.offsetWidth - 5)) + "px";
        tooltip.style.top = Math.max(0, e.offsetY - 35) + "px";
      }
    };
    canvas.onpointermove = e => {
      cancelAnimationFrame(pending);
      if (!e.buttons) pending = requestAnimationFrame(()=>inspectPointer(e));
      else moving();
    };
    canvas.onpointerleave = () => {cancelAnimationFrame(pending);tooltip.hidden=true;sampleAt(root)};
    return () => {
      cancelAnimationFrame(pending);
      root.removeEventListener("pointerdown", begin, true);
      root.onpointermove = root.onpointerup = root.onlostpointercapture = null;
      cancelAnimationFrame(animation);
      framing.disconnect();
      clearTimeout(restoreResolution);
      canvas.removeEventListener("wheel", moving);
      shell?.dispose();
      window.removeEventListener("studio-render",reblend);
      releaseShells?.();
      viewport.dispose();
      clearTags();
      for (const line of guides) {
        line.material.dispose();
        line.geometry.dispose();
      }
      scope?.removeEventListener("trace-point",highlight);
      dot.remove();
      tooltip.remove();
      unregister();
      canvas.ondblclick=null;
      canvas.onpointerdown = canvas.onclick = canvas.onpointermove = canvas.onpointerleave = null;
    };
  }, [rig, size, comparison, perspective, fig.meshView]);
  useLayoutEffect(() => update.current(fig), [rig, size, fig, comparison, perspective, interaction?.outline, deformation?.factor, deformation?.playing]);
  const scale = fig.data.find((l) => l.type !== "lines" && l.scale)?.scale;
  const ticks=scale && displayRange(scale.min,scale.max,scale.unit);
  return (
    <div ref={host} className="chart scene-view">
      {scale && ticks && (
        <div className="flow-scale colorbar" data-stops={JSON.stringify(scale.stops)}>
          <span>{numeric(ticks.low)}</span>
          <i
            style={{
              background:
                "linear-gradient(90deg," + scale.stops.map(([t, c]) => c + " " + 100 * t + "%").join(",") + ")",
            }}
          />
          <span>
            {numeric(ticks.high)} {ticks.unit}
            {scale.log ? " · log" : scale.scaleFactor ? " · asinh" : ""}
          </span>
        </div>
      )}
    </div>
  );
}
