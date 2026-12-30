import { floorGrid, handleColors, registerPicker, wheelInput } from "../vendor/scientific-studio";
import { frameVolume } from "./framing";
import { designSolid } from "./designSolid";
import { alignment, dimensions } from "./inspection";
import { dimensionInput, stretchFace } from "./geometry";
import { useLayoutEffect, useRef } from "react";
import * as T from "three";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import { bindOrbit, viewCamera, type StudioCamera } from "../vendor/scientific-renderer";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { BoundaryTarget, FaceMode, Volume, Body, VolumeResult, Vec, Contact } from "./solid";
import { namedPlanes, boundary, contacts, contactLayer, exterior } from "./project3";
import { color, geometryColors, numeric } from "./model";
import type { Mode } from "./modes";
export type Tool = "select" | "translate" | "scale" | "rotate";
type Props = {
  p: Volume;
  r: VolumeResult | null;
  mode: Mode;
  selected: number;
  hidden: number[];
  light: boolean;
  tool: Tool;
  snap: boolean;
  presentation: boolean;
  dimensionLabels:boolean;
  appearance: { direction:string;shade:boolean;inspectPart:boolean;spread: number; opacity: number; cut: number; paper: boolean };
  measuring: boolean;
  assign: (value: BoundaryTarget, x: number, y: number) => void;
  rig: StudioCamera;
  perspective?:boolean;
  comparison?:boolean;
  grid: boolean;
  frame: boolean;
  contact: Contact;
  scope: number;
  method: FaceMode | null;
  choose: (i: number, append: boolean, scale: boolean) => void;
  insert: (body: Body) => void;
  editContacts: (key: Contact) => void;
  preview: (i:number,body?:Body)=>void;
  commit: (i: number, s: Body) => void;
  mark?: (value: BoundaryTarget | Vec[], append: boolean) => void;
  menu: (i: number, x: number, y: number) => void;
};
const highlight = { terminal: 0xfaa954, ground: 0x44cbbc, sink: 0x599eff };
export function Cad(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<T.WebGLRenderer | null>(null);
  useLayoutEffect(() => {
    const renderer = props.rig.attach(host.current!, props.comparison ? "Second 3D model" : "3D model", props.comparison);
    engine.current = renderer;
    return () => {
      renderer.domElement.remove();
      engine.current = null;
    };
  }, [props.rig, props.comparison]);
  const refresh = useRef<() => void>(() => {});
  const feature=useRef<{item:number;name:string;supports:number[]} | undefined>(undefined);
  const selectedFace = useRef<{ item: number; name:string; axis: number; sign: number } | null>(null);
  const handlers = useRef(props);
  handlers.current = props;
  const { p, r, mode, selected, hidden, tool, snap, light, rig, grid, frame, contact, scope, method } = props;
  useLayoutEffect(() => {
    const root = host.current!;
    const renderer = engine.current!;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = renderer.domElement;
    const scene = new T.Scene(),
      size = Math.max(...p.size);
    const cam = viewCamera(size,props.perspective);
    const halfHeight = () => cam instanceof T.OrthographicCamera ? cam.top : 2.4*size*Math.tan(cam.fov*Math.PI/360);
    const body = p.items[selected];
    const { paper } = props.appearance;
    if (paper) scene.background = new T.Color("#ffffff");

    const badge = document.createElement("output");
    badge.className = "cad-size";
    badge.hidden = true;
    root.appendChild(badge);
    const tags: { el: HTMLSpanElement; at: T.Vector3 }[] = [];
    const tooltip = document.createElement("span");
    tooltip.className = "cad-hint";
    tooltip.hidden = true;
    root.appendChild(tooltip);
    const gridLines: T.GridHelper[] = [];
    // Only shade the geometry preview. The quantitative renderer never uses this pass.
    const occlusion =
      props.presentation && props.appearance.shade && renderer.extensions.has("EXT_color_buffer_float")
        ? new SSAOPass(scene, cam, 1, 1, 16)
        : null;
    if (occlusion) {
      occlusion.renderToScreen = true;
      occlusion.ssaoMaterial.defines.PERSPECTIVE_CAMERA = Number(!!props.perspective);
      occlusion.kernelRadius = size * 0.09;
      occlusion.minDistance = 0.00002;
      occlusion.maxDistance = 0.002;
    }
    const draw = () => {
      const detail = Math.min(3, Math.max(0, Math.floor(Math.log2(cam.zoom))));
      gridLines.forEach((lines, i) => (lines.visible = i === detail));
      for (const { el, at } of tags) {
        const location = at.clone().project(cam);
        el.style.left = (location.x + 1) * 50 + "%";
        el.style.top = (1 - location.y) * 50 + "%";
      }
      // SSAOPass multiplies the shaded color already on screen.
      renderer.render(scene,cam);
      if (occlusion && canvas.width && canvas.height && !handlers.current.appearance.inspectPart && handlers.current.appearance.opacity===1) {
        occlusion.setSize(canvas.width, canvas.height);
        // Screen output bypasses the composer buffers.
        occlusion.render(renderer, occlusion.ssaoRenderTarget, occlusion.blurRenderTarget, 0, false);
      }
    };
    const resize = new ResizeObserver(() => {
      const w = root.clientWidth,
        h = root.clientHeight;
      if (!w || !h) return;
      frameVolume(root,cam,size);
      renderer.setSize(w, h);
      draw();
    });
    resize.observe(root);
    scene.add(new T.HemisphereLight(0xe4f1ff, 0xb7bdcd, 1.55));
    const sun = new T.DirectionalLight(0xfff4e3, 2.1);
    sun.position
      .set(-1, -3, 5)
      .normalize()
      .multiplyScalar(size * 3);
    renderer.shadowMap.enabled = mode === "Geometry" && (props.presentation || grid);
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    sun.castShadow = renderer.shadowMap.enabled;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -size, right: size, bottom: -size, top: size, near: size, far: size * 5 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = size * 0.001;
    sun.shadow.bias = -0.00015;
    scene.add(sun);
    const rim = new T.DirectionalLight(0xbde3ff, 1.3);
    rim.position.set(1, 2, 1);
    scene.add(rim);
    const physics = mode === "Physics";
    const wave = p.physics === "wave" || p.physics === "scattering";
    const plane = physics && !!props.mark && !wave && scope === -1;
    const editing = mode === "Geometry" && !props.presentation && !props.measuring;
    const objects: T.Mesh[] = [];
    const layers = p.items.filter((s) => s.op === "layer");
    const domain = new T.BoxGeometry(...p.size);
    if (!props.presentation && (frame || physics || !p.items.length || (mode !== "Geometry" && selected === -1))) {
      const box = new T.LineSegments(
        new T.EdgesGeometry(domain),
        new T.LineBasicMaterial({
          color: light ? 0x557094 : 0x96bad9,
          transparent: true,
          opacity: physics ? 0.64 : 0.32,
        }),
      );
      scene.add(box);
    }
    if (editing && grid) {
      const shadow = new T.Mesh(
        new T.PlaneGeometry(size * 1.35, size * 1.35),
        new T.ShadowMaterial({ opacity: 0.22, depthWrite: false }),
      );
      shadow.position.z = -p.size[2] / 2 - size * 0.003;
      shadow.receiveShadow = true;
      scene.add(shadow);
    }
    if (grid)
      for (let i = 0; i < 4; i++) {
        const layout = floorGrid(size, light, 2 ** i);
        const floor = new T.GridHelper(layout.span, layout.divisions, layout.center, layout.line);
        floor.rotateX(Math.PI / 2);
        floor.position.z = -p.size[2] / 2 - layout.offset;
        floor.material.transparent = true;
        floor.material.opacity = layout.opacity;
        gridLines.push(floor);
        scene.add(floor);
      }
    function fitted(faces: Vec[]) {
      const g = new T.BufferGeometry();
      g.setAttribute(
        "position",
        new T.Float32BufferAttribute(
          faces.flatMap((face) => face.flatMap((i) => r!.points[i])),
          3,
        ),
      );
      g.computeVertexNormals();
      return g;
    }

    const tints = mode === "Geometry" || mode === "Study" ? geometryColors(p) : undefined;
    let copyOnMove = false;
    const transform = new TransformControls(cam, canvas);
    transform.setColors(...handleColors);
    let dragging = false,
      edited = false;
    p.items.forEach((s, i) => {
      const layer = layers.indexOf(s) + 1;
      const group = layer > 0 && p.items[i + 1] && p.items[i + 1].op !== "layer";
      const operand = layer === 0;
      if (hidden.includes(i) && mode === "Geometry") return;
      const manipulating = editing && selected === i && tool !== "select";
      if (operand && !(editing && selected === i)) return;
      const mid = p.media?.findIndex((m) => m.id === s.medium) ?? i;
      const active = mode === "Materials" ? selected === i : selected === i && (editing || physics);
      const tint = mode === "Materials" ? color(mid) : tints?.[i] ?? color(Math.max(layer - 1, 0) * 2);
      const fittedGroup = group && mode !== "Geometry" && r;
      const tools: Body[] = [];
      if (group && !fittedGroup) {
        for (let j = i + 1; j < p.items.length && p.items[j].op !== "layer"; j++) {
          if (mode !== "Geometry" || !hidden.includes(j)) tools.push(p.items[j]);
        }
      }
      const g = fittedGroup ? fitted(exterior(fittedGroup, layer)) : designSolid(s, tools);
      const ghost = operand || (physics && scope > 0 && method !== "surface") || (mode === "Materials" && !active && selected >= 0);
      // Bonded inserts can share coplanar skin. Match the solver's last-layer
      // precedence without moving the CAD vertices or their picking surfaces.
      const depthBias = p.physics === "solid" && !ghost ? 4 * (layers.length - layer) : 0;
      const material = new T.MeshStandardMaterial({
        color: active && editing ? 0xffbe66 : tint,
        roughness: 0.64,
        metalness: 0.04,
        side: T.DoubleSide,
        transparent: ghost,
        opacity: ghost ? 0.23 : 1,
        polygonOffset: operand || depthBias > 0,
        polygonOffsetFactor: operand ? -1 : 0,
        polygonOffsetUnits: operand ? -1 : depthBias,
        depthWrite: !ghost,
      });
      const solid = new T.Mesh(g, material);
      material.shadowSide = T.BackSide;
      solid.castShadow = solid.receiveShadow = mode === "Geometry" && !ghost;
      solid.userData.item = i;
      if (!fittedGroup) {
        solid.position.set(...s.center);
        solid.rotation.z = ((s.angle ?? 0) * Math.PI) / 180;
      }
      solid.userData.origin = solid.position.clone();
      // Back faces of the expanded shell leave a continuous silhouette even on smooth solids.
      if (active && !physics) {
        const shell=new T.Mesh(g,new T.MeshBasicMaterial({color:light?0x006cb0:0x85e4ff,side:T.BackSide,depthWrite:false}));
        const extent=new T.Box3().setFromBufferAttribute(g.getAttribute("position") as T.BufferAttribute).getSize(new T.Vector3());
        shell.scale.set(...extent.toArray().map(length=>1+Math.min(.15,.006*size/Math.max(1e-10,length))) as Vec);
        shell.raycast=()=>{};
        solid.add(shell);
      }
      solid.userData.layer = layer;
      scene.add(solid);
      objects.push(solid);
      if (!tools.length && (!props.presentation || paper) && s.kind !== "sphere")
        solid.add(
          new T.LineSegments(
            new T.EdgesGeometry(g, 22),
            new T.LineBasicMaterial({
              color: active ? 0xffe6be : 0x14283b,
              transparent: true,
              opacity: ghost ? 0.2 : active ? 0.7 : 0.45,
            }),
          ),
        );
      if (editing && selected === i && (tool === "scale" || props.dimensionLabels)) {
        const round = s.kind === "sphere" || s.kind === "cylinder" || s.revolved;
        for (let k = 0; k < 3; k++) {
          if (round && (k === 1 || (k === 2 && s.kind === "sphere"))) continue;
          const el = document.createElement("span");
          el.className = "cad-dimension";
          const prefix = round && k === 0 ? "Ø" : "XYZ"[k];
          el.textContent = prefix + " " + numeric(s.size[k]) + " µm";
          if (!s.bindings?.[k]) {
            el.dataset.help = "Double-click to type a dimension. Enter applies it. Escape cancels.";
            el.ondblclick = () => {
              if (el.querySelector("input")) return;
              const input = document.createElement("input");
              input.setAttribute("aria-label", "Edit " + prefix + " dimension");
              input.value = String(s.size[k]);
              input.oninput = () => input.setCustomValidity("");
              const original = el.textContent;
              el.replaceChildren(input, " µm");
              input.focus();
              input.select();
              input.onkeydown = (e) => {
                e.stopPropagation();
                if (e.key === "Escape") {
                  input.onblur = null;
                  el.textContent = original;
                }
                if (e.key === "Enter") {
                  try {
                    const { value } = dimensionInput(input.value, p.parameters);
                    if (value < 0.001 || value > 1e4) throw Error("Enter a size from 0.001 to 10000 µm.");
                    input.blur();
                  } catch (error) {
                    input.setCustomValidity((error as Error).message);
                    input.reportValidity();
                  }
                }
              };
              input.onblur = () => {
                el.textContent = original;
                let parsed;
                try { parsed = dimensionInput(input.value, p.parameters); } catch { return; }
                const { value, source } = parsed;
                if (value < 0.001 || value > 1e4 || (!source && value === s.size[k])) return;
                const next = structuredClone(s);
                if (source) (next.bindings ??= ["", "", ""])[k] = source;
                next.size[k] = value;
                if (round && k === 0) {
                  next.size[1] = value;
                  if (s.kind === "sphere") next.size[2] = value;
                }
                handlers.current.commit(i, next);
              };
            };
          }
          root.appendChild(el);
          const at = new T.Vector3()
            .setComponent(k, -s.size[k] / 2 - size * 0.06)
            .applyQuaternion(solid.quaternion)
            .add(solid.position);
          tags.push({ el, at });
        }
      }
      if (manipulating) {
        transform.setMode(tool);
        transform.setSpace(tool === "translate" ? "world" : "local");
        transform.setSize(0.68);
        transform.showX = transform.showY = tool !== "rotate";
        transform.showZ = true;
        const extent = dimensions(s);
        const guides = [0, 1, 2].map((k) => {
          const targets = [-p.size[k] / 2, 0, p.size[k] / 2];
          p.items.forEach((other, j) => {
            if (i === j || hidden.includes(j)) return;
            const half = dimensions(other)[k] / 2;
            targets.push(other.center[k] - half, other.center[k], other.center[k] + half);
          });
          const marker = new T.LineSegments(
            new T.EdgesGeometry(new T.BoxGeometry(...p.size.map((v, j) => (j === k ? 0 : v)))),
            new T.LineBasicMaterial({ color: 0x45e6de, depthTest: false, transparent: true }),
          );
          marker.visible = false;
          scene.add(marker);
          return { targets, marker };
        });
        transform.setRotationSnap(snap ? Math.PI / 12 : null);
        transform.setScaleSnap(snap ? 0.1 : null);
        transform.attach(solid);
        scene.add(transform.getHelper());
        const transformedBody = () => {
          const next = structuredClone(s);
          next.center = solid.position.toArray().map((v) => +v.toPrecision(8)) as Vec;
          next.size = s.size.map(
            (v, k) => +Math.max(0.001, v * Math.abs(solid.scale.getComponent(k))).toPrecision(8),
          ) as Vec;
          if (tool === "rotate") next.angle = +(((solid.rotation.z * 180) / Math.PI) % 360).toFixed(5);
          return next;
        };
        transform.addEventListener("objectChange", () => {
          edited = true;
          const a = transform.axis ?? "";
          if (tool === "translate" && snap) {
            guides.forEach(({ targets, marker }, k) => {
              if (!a.includes("XYZ"[k])) return;
              const value = solid.position.getComponent(k);
              const match = alignment(value, extent[k], targets, (7 * 2 * halfHeight()) / (cam.zoom * canvas.clientHeight));
              solid.position.setComponent(k, match?.position ?? (Math.round((value * 80) / size) * size) / 80);
              marker.visible = !!match;
              if (match) marker.position.setComponent(k, match.guide);
            });
          }
          if (s.kind === "sphere")
            solid.scale.setScalar(
              Math.max(0.01, a.startsWith("X") ? solid.scale.x : a.startsWith("Y") ? solid.scale.y : solid.scale.z),
            );
          if (s.kind === "cylinder" || s.revolved)
            solid.scale.x = solid.scale.y = Math.max(0.01, a.startsWith("Y") ? solid.scale.y : solid.scale.x);
          s.centerBindings?.forEach((source,k) => {
            if (source.trim()) solid.position.setComponent(k, s.center[k]);
          });
          s.bindings?.forEach((source,k) => {
            if (!source.trim()) return;
            solid.scale.setComponent(k, 1);
            if (k === 0 && s.kind === "sphere") solid.scale.setScalar(1);
            if (k === 0 && (s.kind === "cylinder" || s.revolved)) solid.scale.y = 1;
          });
          if (tool === "translate") {
            badge.hidden = false;
            badge.textContent = solid.position.toArray().map((value, k) =>
              "XYZ"[k] + " " + numeric(value - s.center[k], 4)).join("   ") + " µm";
          }
          if (tool === "scale") {
            badge.hidden = false;
            badge.textContent =
              s.size.map((v, k) => numeric(Math.abs(v * solid.scale.getComponent(k)), 5)).join(" × ") + " µm";
          }
          if (!copyOnMove) handlers.current.preview(i,transformedBody());
          if(operand&&!copyOnMove){
            let base=i-1;
            while(base>=0&&p.items[base].op!=="layer")base--;
            const parent=objects.find(o=>o.userData.item===base);
            if(parent){
              const operations:Body[]=[];
              for(let j=base+1;j<p.items.length&&p.items[j].op!=="layer";j++){
                if(!hidden.includes(j))operations.push(j===i?transformedBody():p.items[j]);
              }
              const preview=designSolid(p.items[base],operations);
              parent.geometry.dispose();
              parent.geometry=preview;
            }
          }
          // Operands keep their world positions when editing the base primitive.
          if (tools.length && !solid.scale.toArray().includes(0)) {
            const preview = designSolid(transformedBody(), tools);
            solid.geometry.dispose();
            solid.geometry = preview.scale(1 / solid.scale.x, 1 / solid.scale.y, 1 / solid.scale.z);
          }
          draw();
        });
        transform.addEventListener("dragging-changed", (e) => {
          dragging = !!e.value;
          orbit.enabled = !dragging;
          // A handle can cover another part. A press without motion is still a pick.
          if (dragging || !edited) return;
          handlers.current.preview(i);
          badge.hidden = true;
          const next = transformedBody();
          if (copyOnMove) {
            next.name += " copy";
            next.op = "layer";
            handlers.current.insert(next);
          } else handlers.current.commit(i, next);
        });
        transform.addEventListener("change", draw);
      }
    });
    const targets: T.Mesh[] = [];
    const contactTag = (key: Contact, at: T.Vector3) => {
      const el = document.createElement("span");
      el.className = "cad-contact";
      el.style.color = "#" + highlight[key].toString(16);
      el.textContent =
        key === "ground" ? "⏚  0 V" : key === "terminal" ? numeric(p.voltage) + " V" : numeric(p.temperature) + " K";
      root.appendChild(el);
      tags.push({ el, at });
    };
    const names = ["x_max", "x_min", "y_max", "y_min", "z_max", "z_min"];
    const faceSets = physics && method !== "surface" && scope >= 0 && r && !wave ? exterior(r, scope) : [];
    const fluid = p.physics==="fluid" ? p.fluid : undefined;
    const solid = p.physics==="solid" ? p.solid : undefined;
    const ports = p.physics==="wave" && p.guidedMode ? p.portFaces ?? ["z_min","z_max"] : undefined;
    if (physics || (mode==="Study" && (fluid || solid || ports))) {
      if (p.physics === "scattering") {
        const [a, e, t] = (p.angles ?? [0, 0, 0]).map((deg) => (deg * Math.PI) / 180);
        const direction = new T.Vector3(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e));
        const polarization = new T.Vector3(-Math.sin(a), Math.cos(a), 0).applyAxisAngle(direction, t);
        const start = direction.clone().multiplyScalar(-size * 0.52);
        scene.add(
          new T.ArrowHelper(direction, start, size * 0.28, 0xf5b35e),
          new T.ArrowHelper(polarization, start, size * 0.22, 0x52d5ef),
        );
      } else if (wave && p.pml) {
        const depth = (p.pml * p.size[2]) / p.grid[2];
        const layer = new T.Mesh(
          new T.BoxGeometry(p.size[0], p.size[1], depth),
          new T.MeshBasicMaterial({ color: 0x5aabdf, transparent: true, opacity: 0.18, depthWrite: false }),
        );
        layer.position.z = (p.size[2] + depth) / 2;
        scene.add(layer);
      }
      if (solid && (solid.drive || solid.acceleration !== undefined)) {
        const axis = "xyz".indexOf(solid.face[0]);
        const origin = p.items.find(s => s.name === solid.drive?.body)?.center ?? [0,0,0];
        const sign = Math.sign(solid.drive?.force ?? -solid.acceleration!) * (solid.face.endsWith("max") ? 1 : -1);
        if (sign) scene.add(new T.ArrowHelper(new T.Vector3().setComponent(axis,sign),
          new T.Vector3(...origin),size*.2,0xf1a855,size*.05,size*.04));
      }
      names.forEach((name, j) => {
        const axis = Math.floor(j / 2),
          sign = j % 2 ? -1 : 1;
        const assignedContacts = contacts(p).filter((k) => boundary(p, k) === name);
        const key = assignedContacts.includes(contact) ? contact : assignedContacts[0];
        const driven = name===ports?.[0] || (fluid?.buoyancy?name==="x_min":name===fluid?.inlet) || (name===solid?.face && !solid.drive && solid.acceleration === undefined);
        const active = ports ? ports.includes(name) : fluid ? driven || name===(fluid.buoyancy?"x_max":fluid.outlet) :
          solid ? driven || name===solid.clamp : p.physics === "scattering" ? false : wave ? axis === 2 : !!key;
        if (!plane && !active && name!==solid?.stop) return;
        const g = new T.PlaneGeometry(p.size[(axis + 1) % 3], p.size[(axis + 2) % 3]);
        if (axis === 0) {
          g.rotateZ(Math.PI / 2);
          g.rotateY(Math.PI / 2);
        }
        if (axis === 1) {
          g.rotateZ(Math.PI / 2);
          g.rotateX(-Math.PI / 2);
        }
        const side = new T.Mesh(
          g,
          new T.MeshBasicMaterial({
            color: driven ? 0xf1a855 : (ports || fluid || solid) ? 0x32b5ce : key ? highlight[key] : wave && axis === 2 ? (sign > 0 ? 0x32b5ce : 0xf1a855) : 0x91a6be,
            side: T.DoubleSide,
            transparent: true,
            depthWrite: false,
            // The boundary plane may coincide exactly with the outer plate.
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -4,
            opacity: active ? 0.29 : 0.025,
          }),
        );
        side.position.setComponent(axis, (sign * p.size[axis]) / 2);
        side.userData.name = name;
        side.userData.alpha = side.material.opacity;
        if (active || plane) scene.add(side);
        if (name===solid?.stop) {
          const wall=new T.Mesh(g,new T.MeshBasicMaterial({color:0xe88db0,side:T.DoubleSide,transparent:true,opacity:.35,depthWrite:false}));
          wall.position.copy(side.position).setComponent(axis,sign*(p.size[axis]/2+solid.gap));
          wall.add(new T.LineSegments(new T.EdgesGeometry(g),new T.LineBasicMaterial({color:0xe88db0})));
          scene.add(wall);
        }
        if (active && !fluid?.buoyancy && (ports || fluid || solid) && name!==solid?.clamp) {
          const direction = new T.Vector3().setComponent(axis,sign);
          if (driven && fluid && !fluid.outlet) direction.set(0,0,0).setComponent((axis+1)%3,1);
          else if (driven) direction.multiplyScalar(solid?Math.sign(solid.traction):-1);
          const length = size*.25;
          // Keep the entire traction arrow outside the solid. Compression
          // ends at the loaded face and tension starts there.
          const offset = solid ? (solid.traction < 0 ? -length : 0) : -length*.5;
          if(direction.lengthSq()) scene.add(new T.ArrowHelper(direction,side.position.clone().addScaledVector(direction,offset),length,
            driven ? 0xf1a855 : 0x32b5ce, length*.28, length*.18));
        }
        if (plane || (key && !props.mark)) targets.push(side);
        if (key) {
          side.userData.contact = key;
          contactTag(key, side.position.clone());
        }
      });
      if (p.physics === "wave" && !ports)
        scene.add(
          new T.ArrowHelper(
            new T.Vector3(0, 0, 1),
            new T.Vector3(0, 0, -p.size[2] * 0.7),
            size * 0.35,
            0xf5b35e,
            size * 0.08,
            size * 0.05,
          ),
        );
      if (faceSets.length) {
        const pick = new T.Mesh(
          fitted(faceSets),
          new T.MeshBasicMaterial({
            color: 0x76acd4,
            side: T.DoubleSide,
            transparent: true,
            opacity: 0.18,
            depthWrite: false,
          }),
        );
        pick.add(
          new T.LineSegments(
            new T.WireframeGeometry(pick.geometry),
            new T.LineBasicMaterial({ color: 0x7face2, transparent: true, opacity: 0.3 }),
          ),
        );
        scene.add(pick);
        if (props.mark) targets.push(pick);
      }
      for (const key of contacts(p)) {
        const patch = boundary(p, key);
        if (typeof patch === "string" || !r) continue;
        const layer = "body" in patch ? contactLayer(p, patch) : undefined;
        if ("body" in patch && !layer) continue;
        const assigned = "body" in patch ? r.selections?.[key] : patch.meshId === r.meshId ? patch.faces : undefined;
        if (!assigned || assigned.some((f) => f.some((i) => !r.points[i]))) continue;
        // A fitted FEM skin intersects curved CAD surfaces. Whole-body
        // assignments can use the visible solid itself for shading and picking.
        if ("surface" in patch && layer) {
          const index = p.items.indexOf(layer);
          const solid = objects.find((object) => object.userData.item === index);
          if (solid) {
            const previous = solid.userData.contact;
            const center = new T.Box3().setFromObject(solid).getCenter(new T.Vector3());
            if (previous) center.z += size * 0.075;
            contactTag(key, center);
            if (!previous || key === contact) {
              (solid.material as T.MeshStandardMaterial).color.setHex(highlight[key]);
              solid.userData.contact = key;
            }
            if (!previous && !props.mark) targets.push(solid);
            continue;
          }
        }
        const selection = new T.Mesh(
          fitted(assigned),
          new T.MeshStandardMaterial({
            color: highlight[key],
            side: T.DoubleSide,
            transparent: true,
            opacity: 0.9,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
        );
        selection.renderOrder = key === contact ? 2 : 1;
        scene.add(selection);
        selection.geometry.computeBoundingBox();
        contactTag(key, selection.geometry.boundingBox!.getCenter(new T.Vector3()));
        selection.userData.contact = key;
        if (!props.mark) targets.push(selection);
      }
    }
    canvas.setAttribute("aria-busy", String(!!props.mark && scope >= 0 && !faceSets.length));
    const ray = new T.Raycaster(),
      mouse = new T.Vector2();
    function hit(e: PointerEvent | MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      mouse.set((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height);
      ray.setFromCamera(mouse, cam);
      const intersection = ray.intersectObjects(physics ? targets : objects, false)[0];
      if (!intersection) return;
      const { object, faceIndex } = intersection;
      const source = mode === "Geometry" && faceIndex != null && object instanceof T.Mesh
        ? object.geometry.userData.faceSources?.[faceIndex]
        : undefined;
      const item = source ? p.items.indexOf(source) : -1;
      return { ...intersection, item: item >= 0 ? item : object.userData.item };
    }
    const hover =
      method === "triangles" && faceSets.length
        ? new T.Mesh(
            fitted([faceSets[0]]),
            new T.MeshBasicMaterial({
              color: 0xffffff,
              side: T.DoubleSide,
              transparent: true,
              opacity: 0.65,
              depthTest: false,
              depthWrite: false,
            }),
          )
        : null;
    if (hover) {
      hover.visible = false;
      hover.renderOrder = 3;
      scene.add(hover);
    }
    let down = [0, 0];
    // Only offer one-sided edits where moving the plane preserves the primitive.
    const faceEditing = editing && (tool === "select" || tool === "translate");
    function editableFace(hitInfo: ReturnType<typeof hit>) {
      if (!faceEditing || !hitInfo?.face || hitInfo.item !== hitInfo.object.userData.item) return null;
      const item = hitInfo.item;
      const part = p.items[item];
      const normal = hitInfo.face.normal.toArray();
      const axis = normal.findIndex(value => Math.abs(value) > 0.99999);
      if (axis < 0 || part.angle || part.op !== "layer" || part.kind === "sphere" ||
          (part.kind !== "box" && axis !== 2) || part.bindings?.[axis] || part.centerBindings?.[axis] ||
          (p.items[item + 1] && p.items[item + 1].op !== "layer")) return null;
      return { item, name:part.name, axis, sign: Math.sign(normal[axis]) };
    }
    // A box feature is determined by its signed support planes, independent of triangulation.
    function boxFeature(h:ReturnType<typeof hit>){
      if(!faceEditing||!h||h.item!==h.object.userData.item)return;
      const part=p.items[h.item];
      if(part.kind!=="box"||part.angle||part.op!=="layer"||p.items[h.item+1]&&p.items[h.item+1].op!=="layer")return;
      const tolerance=2*halfHeight()*8/(cam.zoom*canvas.clientHeight);
      const supports=part.size.map((extent,k)=>{
        const offset=h.point.getComponent(k)-part.center[k];
        return Math.abs(Math.abs(offset)-extent/2)<Math.min(tolerance,extent/4)?Math.sign(offset):0;
      });
      if(supports.filter(Boolean).length<2)return;
      return {item:h.item,name:part.name,supports};
    }
    type Face = typeof selectedFace.current;
    if(selectedFace.current){
      if(!faceEditing||hidden.includes(selected)||p.items[selected]?.name!==selectedFace.current.name||
         p.items[selected].op!=="layer"||p.items[selected].angle||p.items[selected].kind==="sphere"||
         (p.items[selected].kind!=="box"&&selectedFace.current.axis!==2)||
         (p.items[selected+1]&&p.items[selected+1].op!=="layer"))selectedFace.current=null;
      else selectedFace.current.item=selected;
    }
    // Reuse the actual cap triangles, including the outline of non-rectangular extrusions.
    function faceOverlay(color: number) {
      let previous: Face = null;
      const fill = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({
        color, transparent: true, opacity: 0.33, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      }));
      const outline = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color }));
      fill.add(outline);
      fill.visible = false;
      scene.add(fill);
      return (face: Face) => {
        fill.visible = !!face;
        if (!face || (previous?.item === face.item && previous.axis === face.axis && previous.sign === face.sign)) return;
        const solid = objects.find(object => object.userData.item === face.item);
        if (!solid) { fill.visible = false; return; }
        previous = face;
        const geometry = solid.geometry;
        const vertices = geometry.getAttribute("position");
        const plane = face.sign * p.items[face.item].size[face.axis] / 2;
        const coordinates: number[] = [];
        const point = new T.Vector3();
        for (let i = 0; i < (geometry.index?.count ?? vertices.count); i += 3) {
          const start = coordinates.length;
          for (let j = i; j < i + 3; j++) {
            point.fromBufferAttribute(vertices, geometry.index?.getX(j) ?? j);
            if (Math.abs(point.getComponent(face.axis) - plane) > Math.abs(plane) * 1e-5) {
              coordinates.length = start;
              break;
            }
            coordinates.push(point.x, point.y, point.z);
          }
        }
        fill.geometry.dispose();
        outline.geometry.dispose();
        fill.geometry = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(coordinates, 3));
        outline.geometry = new T.EdgesGeometry(fill.geometry);
        outline.position.setScalar(0).setComponent(face.axis, face.sign * size * 0.00002);
        solid.add(fill);
      };
    }
    const featureMark=new T.Line(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xffbc53,depthTest:false}));
    featureMark.renderOrder=12;
    const dot=new T.Mesh(new T.SphereGeometry(1,12,8),new T.MeshBasicMaterial({color:0xffbc53,depthTest:false}));
    dot.renderOrder=13;
    scene.add(featureMark,dot);
    function markFeature(value:typeof feature.current){
      dot.visible=featureMark.visible=false;
      if(!value||!faceEditing||hidden.includes(value.item))return;
      const part=p.items[value.item];
      if(!part||part.kind!=="box"||part.name!==value.name||part.angle)return;
      const free=value.supports.indexOf(0);
      const point=new T.Vector3(...part.center.map((v,k)=>v+value.supports[k]*part.size[k]/2));
      if(free<0){
        dot.position.copy(point);
        dot.scale.setScalar(10*halfHeight()/(cam.zoom*canvas.clientHeight));
        dot.visible=true;
        return "Vertex · "+point.toArray().map(v=>numeric(v,4)).join(", ")+" µm";
      }
      featureMark.geometry.dispose();
      featureMark.geometry=new T.BufferGeometry().setFromPoints([-1,1].map(sign=>point.clone().setComponent(free,part.center[free]+sign*part.size[free]/2)));
      featureMark.visible=true;
      return "Edge · "+numeric(part.size[free],5)+" µm";
    }
    if(feature.current&&p.items[selected]?.name===feature.current.name)feature.current.item=selected;
    else feature.current=undefined;
    markFeature(feature.current);
    const previewFace = faceOverlay(0x56e5ff);
    const pinFace = faceOverlay(0x24f5cd);
    pinFace(selectedFace.current);
    const sameFace = (face: Face) => face && selectedFace.current?.item === face.item &&
      selectedFace.current.axis === face.axis && selectedFace.current.sign === face.sign;
    function projectedDirection(axis: number, sign: number) {
      const normal = new T.Vector3().setComponent(axis, sign).transformDirection(cam.matrixWorldInverse);
      const pixels = (cam.zoom * canvas.clientHeight) / (2 * halfHeight());
      // A face seen head-on has no projected normal. Drag up to extend it.
      if (Math.hypot(normal.x, normal.y) < 0.1) return [0, -pixels];
      return [normal.x * pixels, -normal.y * pixels];
    }
    // Work in the projection of the face normal so the opposite face stays fixed.
    let pull:
      | {
          object: T.Mesh;
          axis: number;
          sign: number;
          pointer: number;
          dx: number;
          dy: number;
          x: number;
          y: number;
          sketch: boolean;
          extrude: boolean;
          from: T.Vector3;
          preview?: T.Mesh;
          next?: Body;
        }
      | undefined;
    const startFace = (e: PointerEvent) => {
      copyOnMove = e.altKey && tool === "translate" && p.items.length < 24;
      const direct = !e.shiftKey && !e.metaKey && !e.ctrlKey;
      if (direct && (!selectedFace.current || transform.axis || e.altKey)) return;
      if (
        !editing ||
        !body ||
        (tool !== "select" && tool !== "translate") ||
        e.button !== 0 ||
        !e.isPrimary ||
        body.angle ||
        body.op !== "layer" ||
        (p.items[selected + 1] && p.items[selected + 1].op !== "layer")
      )
        return;
      const h = hit(e);
      if (!h?.face || h.item !== selected) return;
      const normal = h.face.normal.toArray(),
        axis = normal.findIndex((v) => Math.abs(v) > 0.99999);
      const sketch = e.shiftKey && body.kind === "box" && p.items.length < 24;
      if (direct && !sameFace(editableFace(h))) return;
      if (
        axis < 0 ||
        (!sketch && (body.centerBindings?.[axis] || body.bindings?.[axis] || (body.kind !== "box" && (axis !== 2 || body.kind === "sphere"))))
      )
        return;
      const sign = Math.sign(normal[axis]);
      const [dx, dy] = projectedDirection(axis, sign);
      previewFace(null);
      e.stopImmediatePropagation();
      canvas.setPointerCapture(e.pointerId);
      down = [e.clientX, e.clientY];
      edited = false;
      pull = {
        object: h.object as T.Mesh,
        axis,
        sign,
        pointer: e.pointerId,
        dx,
        dy,
        x: e.clientX,
        y: e.clientY,
        sketch,
        extrude: sketch && (e.ctrlKey || e.metaKey),
        from: h.point.clone(),
      };
    };
    const finishFace = (e: PointerEvent) => {
      if (!pull || pull.pointer !== e.pointerId) return;
      handlers.current.preview(selected);
      const { object, next, sketch, preview } = pull;
      pull = undefined;
      if (preview) {
        scene.remove(preview);
        preview.geometry.dispose();
        (preview.material as T.Material).dispose();
      }
      object.scale.setScalar(1);
      object.position.set(...body.center);
      badge.hidden = true;
      draw();
      if (next && e.type === "pointerup") {
        if (sketch) handlers.current.insert(next);
        else handlers.current.commit(selected, next);
      }
    };
    canvas.addEventListener("pointerdown", startFace, true);
    canvas.addEventListener("pointerup", finishFace, true);
    canvas.addEventListener("pointercancel", finishFace, true);
    const unregister=registerPicker(canvas,{
      unit:"µm",
      project:point=>{
        const at=new T.Vector3(...point).project(cam);
        return [(at.x+1)*canvas.clientWidth/2,(1-at.y)*canvas.clientHeight/2];
      },
      pick:e=>{
        const sample=hit(e);
        if(sample)return {point:sample.point.toArray()};
      }
    });
    canvas.ondblclick = (e) => {
      if (physics) {
        openSurface(e);
        return;
      }
      if (!editing || !body || hit(e)?.item !== selected) return;
      rig.framePoint(body.center,size,Math.max(...body.size));
      const input = root
        .closest(".work3")
        ?.querySelector<HTMLInputElement>(
          '.v-left input[aria-label^="Size "],.v-left input[aria-label="Diameter"],.v-left input[aria-label="Depth"]',
        );
      input?.focus();
      input?.select();
    };

    canvas.onpointerdown = (e) => {
      down = [e.clientX, e.clientY];
      edited = false;
    };
    canvas.onpointermove = (e) => {
      if (props.presentation) return;
      if (pull && e.pointerId === pull.pointer) {
        const { axis, sign, x, y, dx, dy, object, from } = pull;
        if (!edited && Math.hypot(e.clientX - x, e.clientY - y) < 3) return;
        edited = true;
        const quantize = (v: number) =>
          snap && !e.altKey ? (Math.round((v * 80) / size) * size) / 80 : +v.toPrecision(5);
        const next = structuredClone(body);
        const available = (p.size[axis] - body.size[axis]) / 2 - sign * body.center[axis];
        if (pull.sketch) {
          if (available < 0.001) return;
          hit(e);
          const normal = new T.Vector3().setComponent(axis, sign);
          const end = ray.ray.intersectPlane(
            new T.Plane().setFromNormalAndCoplanarPoint(normal, from),
            new T.Vector3(),
          );
          if (!end && !pull.extrude) return;
          next.name = "Pad " + (p.items.length + 1);
          next.mat.q = 0;
          delete next.bindings;
          delete next.centerBindings;
          // Ray hits use float32 vertices. Anchor to the exact model face to avoid tiny gaps.
          next.size[axis] = Math.min(available, Math.max(0.001, +Math.min(available / 2, size / 12).toPrecision(4)));
          if(pull.extrude){
            const depth=quantize(((e.clientX-x)*dx+(e.clientY-y)*dy)/(dx*dx+dy*dy));
            next.size[axis]=Math.min(available,Math.max(0,depth));
          }
          next.center[axis] = body.center[axis] + (sign * (body.size[axis] + next.size[axis])) / 2;
          for (const k of [0, 1, 2]) {
            if (k === axis || pull.extrude) continue;
            const a =
              body.center[k] +
              T.MathUtils.clamp(quantize(from.getComponent(k) - body.center[k]), -body.size[k] / 2, body.size[k] / 2);
            const b =
              body.center[k] +
              T.MathUtils.clamp(quantize(end!.getComponent(k) - body.center[k]), -body.size[k] / 2, body.size[k] / 2);
            next.size[k] = Math.abs(b - a);
            next.center[k] = (a + b) / 2;
          }
          if (!pull.preview) {
            pull.preview = new T.Mesh(
              new T.BoxGeometry(),
              new T.MeshStandardMaterial({ color: 0x5adcff, transparent: true, opacity: 0.85 }),
            );
            scene.add(pull.preview);
          }
          pull.preview.visible = next.size.every((v) => v >= 0.001);
          pull.preview.position.set(...next.center);
          pull.preview.scale.set(...next.size);
          if (!pull.preview.visible) {
            pull.next = undefined;
            draw();
            return;
          }
        } else {
          const travel = quantize(((e.clientX - x) * dx + (e.clientY - y) * dy) / (dx * dx + dy * dy));
          const stretched = stretchFace(body.center[axis], body.size[axis], sign, travel, p.size[axis], 0.001);
          next.size[axis] = stretched.size;
          next.center[axis] = stretched.center;
          object.scale.setComponent(axis, next.size[axis] / body.size[axis]);
          object.position.set(...next.center);
        }
        next.size = next.size.map((v) => +v.toPrecision(12)) as Vec;
        next.center = next.center.map((v) => +v.toPrecision(12)) as Vec;
        badge.hidden = false;
        tooltip.hidden = true;
        badge.textContent = pull.sketch ? next.size.map((n) => numeric(n, 5)).join(" × ") + " µm"
          : (sign > 0 ? "+" : "−") + "XYZ"[axis] + " · " + numeric(next.size[axis], 5) + " µm";
        if(!pull.sketch)handlers.current.preview(selected,next);
        pull.next = next;
        draw();
        return;
      }
      if (dragging || e.buttons) {
        previewFace(null);
        tooltip.hidden = true;
        return;
      }
      const intersection = hit(e);
      const obj = intersection?.object;
      const hovered=boxFeature(intersection);
      const detail=markFeature(hovered??feature.current);
      const face = hovered?null:editableFace(intersection);
      const direct = sameFace(face) && !transform.axis;
      previewFace(sameFace(face) ? null : face);
      const item = intersection && p.items[intersection.item];
      tooltip.hidden = !item;
      if (item) {
        const rect = canvas.getBoundingClientRect();
        tooltip.textContent =
          item.name + (hovered&&detail?" · "+detail:"") +
          (direct && face ? " · " + (face.sign > 0 ? "+" : "−") + "XYZ"[face.axis] + " · " + numeric(item.size[face.axis]) + " µm" : "") +
          (mode === "Materials" ? " · " + (p.media?.find((m) => m.id === item.medium)?.name ?? "Custom") : "");
        tooltip.style.left = Math.max(0, Math.min(rect.width - tooltip.offsetWidth, e.clientX - rect.left + 14)) + "px";
        tooltip.style.top = Math.max(0, e.clientY - rect.top - 34) + "px";
      }
      if (hover && r) {
        const index = intersection?.faceIndex;
        hover.visible = index != null;
        if (index != null) {
          const positions = hover.geometry.getAttribute("position");
          faceSets[index].forEach((node, i) => positions.setXYZ(i, ...r.points[node]));
          positions.needsUpdate = true;
          hover.geometry.computeBoundingSphere();
        }
      }
      if (direct && face) {
        const [dx, dy] = projectedDirection(face.axis, face.sign);
        const angle = Math.round(Math.atan2(dy, dx) * 4 / Math.PI);
        canvas.style.cursor = ["ew", "nwse", "ns", "nesw"][(angle + 4) % 4] + "-resize";
      } else canvas.style.cursor = obj ? "pointer" : props.mark && scope >= 0 && !r ? "progress" : "grab";
      for (const o of targets)
        if (o.userData.name) (o.material as T.MeshBasicMaterial).opacity = o === obj ? 0.5 : o.userData.alpha;
      for (const o of objects) (o.material as T.MeshStandardMaterial).emissive.setHex(o === obj ? 0x182737 : 0);
      draw();
    };
    const measuringPoints: T.Vector3[] = [];
    const ruler = new T.Line(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({ color: 0xffbc53, transparent: true, depthTest: false }),
    );
    scene.add(ruler);
    ruler.visible = props.measuring;
    if (props.measuring) {
      ruler.renderOrder = 10;
      badge.hidden = false;
      badge.textContent = "Pick two points on solids";
      canvas.style.cursor = "crosshair";
    }
    canvas.onclick = (e) => {
      if (edited || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const h = hit(e);
      if (props.measuring) {
        if (!h) return;
        if (measuringPoints.length === 3) measuringPoints.length = 0;
        const point = h.point.clone();
        const item = p.items[h.item];
        if (snap && !item.angle && item.kind === "box") {
          for (let k = 0; k < 3; k++) {
            const mid = item.center[k],
              half = item.size[k] / 2;
            const match = alignment(
              point.getComponent(k),
              0,
              [mid - half, mid, mid + half],
              (10 * 2 * halfHeight()) / (cam.zoom * canvas.clientHeight),
            );
            if (match) point.setComponent(k, match.position);
          }
        }
        measuringPoints.push(point);
        const [a, b, c] = measuringPoints;
        ruler.geometry.dispose();
        ruler.geometry = new T.BufferGeometry().setFromPoints(c ? [a, b, c, a] : measuringPoints);
        badge.textContent = b ? numeric(a.distanceTo(b), 5) + " µm" : "Pick the second point";
        if (c) {
          const u = a.clone().sub(b),
            v = c.clone().sub(b);
          badge.textContent +=
            " · " +
            (u.length() && v.length() ? numeric((u.angleTo(v) * 180) / Math.PI, 4) + "° · " : "") +
            numeric(u.cross(v).length() / 2, 5) +
            " µm²";
        }
        draw();
        return;
      }
      if (!physics) {
        if (editing) {
          feature.current=e.shiftKey||e.ctrlKey||e.metaKey?undefined:boxFeature(h);
          markFeature(feature.current);
          selectedFace.current = feature.current || e.shiftKey || e.ctrlKey || e.metaKey ? null : editableFace(h);
          previewFace(null);
          pinFace(selectedFace.current);
          draw();
        }
        if (editing || mode === "Materials")
          handlers.current.choose(h?.item ?? -1, e.shiftKey, e.metaKey || e.ctrlKey);
        return;
      }
      // The first click can enter surface picking. Do not assign a face
      // on the second click before the double-click menu opens.
      if (e.detail > 1) return;
      if (h?.object.userData.contact && !handlers.current.mark) {
        handlers.current.editContacts(h.object.userData.contact);
        return;
      }
      if (!h || wave || !handlers.current.mark) return;
      if (plane) return handlers.current.mark(h.object.userData.name, false);
      if (!r || h.faceIndex == null) return;
      const face = faceSets[h.faceIndex];
      const normal = h.face!.normal;
      const layer = p.items.filter((s) => s.op === "layer")[scope - 1];
      if (method === "flat" && layer) {
        const planes = Object.keys(namedPlanes(layer));
        if (planes.length) {
          const side = planes.find((key) => {
            const axis = "xyz".indexOf(key[0]);
            const location = layer.center[axis] + (key.endsWith("min") ? -0.5 : 0.5) * layer.size[axis];
            return face.every((i) => Math.abs(r.points[i][axis] - location) < layer.size[axis] * 1e-8);
          });
          if (!side) return;
          if (layer.name && p.items.filter((s) => s.op === "layer" && s.name === layer.name).length === 1)
            return handlers.current.mark({ body: layer.name, plane: side }, false);
        }
      }
      const coplanar =
        method === "triangles"
          ? [face]
          : faceSets.filter((f) =>
              f.every((j) => Math.abs(normal.dot(new T.Vector3(...r.points[j]).sub(h.point))) < size * 1e-6),
            );
      handlers.current.mark(coplanar, e.shiftKey);
    };
    function openSurface(e: MouseEvent) {
      e.preventDefault();
      const h = hit(e);
      if (physics && !wave && !p.equations && contacts(p).length) {
        const solid = ray.intersectObjects(objects, false)[0];
        let value: BoundaryTarget;
        if (solid) {
          const item = p.items[solid.object.userData.item];
          if (item.op !== "layer" || layers.filter((l) => l.name === item.name).length !== 1) return;
          const side = Object.keys(namedPlanes(item)).find((name) => {
            const axis = "xyz".indexOf(name[0]);
            return (
              Math.abs(
                solid.point.getComponent(axis) -
                  item.center[axis] -
                  ((name.endsWith("max") ? 1 : -1) * item.size[axis]) / 2,
              ) <
              size * 1e-6
            );
          });
          value = side ? { body: item.name, plane: side } : { body: item.name, surface: true };
        } else {
          const half = new T.Vector3(...p.size).multiplyScalar(0.5);
          const point = ray.ray.intersectBox(new T.Box3(half.clone().negate(), half), new T.Vector3());
          if (!point) return;
          const axis = p.size.findIndex(
            (length, k) => Math.abs(Math.abs(point.getComponent(k)) - length / 2) < size * 1e-6,
          );
          if (axis < 0) return;
          value = "xyz"[axis] + (point.getComponent(axis) > 0 ? "_max" : "_min");
        }
        handlers.current.assign(value, e.clientX, e.clientY);
      }
      if (editing && h) handlers.current.menu(h.item, e.clientX, e.clientY);
    }
    canvas.oncontextmenu = openSurface;
    canvas.onpointerleave = () => {
      markFeature(feature.current);
      previewFace(null);
      tooltip.hidden = true;
      if (hover) hover.visible = false;
      for (const o of objects) (o.material as T.MeshStandardMaterial).emissive.setHex(0);
      for (const o of targets) if (o.userData.name) (o.material as T.MeshBasicMaterial).opacity = o.userData.alpha;
      draw();
    };
    refresh.current = () => {
      if (!handlers.current.presentation) return;
      const { spread, opacity, cut, direction, inspectPart } = handlers.current.appearance;
      renderer.clippingPlanes = cut < 1 ? [new T.Plane(new T.Vector3(0, 0, -1), p.size[2] * (cut - 0.5))] : [];
      const center=new T.Vector3();
      for(const obj of objects)center.add(obj.userData.origin);
      center.divideScalar(Math.max(1,objects.length));
      for (const [rank,obj] of objects.entries()) {
        const material = obj.material as T.MeshStandardMaterial;
        obj.position.copy(obj.userData.origin);
        const radial=obj.position.clone().sub(center);
        const distance=objects.length>1?spread*size*(rank/(objects.length-1)-.5):0;
        if(direction==="Radial" && radial.lengthSq()>1e-20) obj.position.addScaledVector(radial.normalize(),spread*size*.4);
        else obj.position.setComponent(direction==="Radial"?2:"XYZ".indexOf(direction),obj.position.getComponent(direction==="Radial"?2:"XYZ".indexOf(direction))+distance);
        material.opacity = inspectPart && selected>=0 ? obj.userData.item===selected?1:Math.min(.14,opacity) : opacity;
        material.transparent = material.opacity < 1;
        material.depthWrite = !material.transparent;
        obj.castShadow=!material.transparent;
      }
      draw();
    };
    const orbit = bindOrbit(rig, cam, renderer, size, draw);
    orbit.wheelInput=wheelInput;
    const workspace = root.closest(".work3");
    const previewMaterial = (event: Event) => {
      const ids = (event as CustomEvent<number[]>).detail;
      for (const solid of objects) {
        const index = solid.userData.item;
        const emphasized = ids.length ? ids.includes(index) : selected === index;
        const ghost = !emphasized && (ids.length > 0 || selected >= 0);
        const material = solid.material as T.MeshStandardMaterial;
        material.emissive.setHex(ids.length && emphasized ? 0x333333 : 0);
        material.opacity = ghost ? 0.23 : 1;
        material.transparent = ghost;
        material.depthWrite = !ghost;
      }
      draw();
    };
    if (mode === "Materials") workspace?.addEventListener("material-preview",previewMaterial);
    refresh.current();
    return () => {
      workspace?.removeEventListener("material-preview",previewMaterial);
      renderer.clippingPlanes = [];
      badge.remove();
      tooltip.remove();
      tags.forEach(({ el }) => el.remove());
      canvas.removeEventListener("pointerdown", startFace, true);
      canvas.removeEventListener("pointerup", finishFace, true);
      canvas.removeEventListener("pointercancel", finishFace, true);
      unregister();
      canvas.ondblclick = null;
      resize.disconnect();
      transform.removeEventListener("change", draw);
      transform.detach();
      transform.dispose();
      orbit.dispose();
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line) {
          o.geometry.dispose();
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
        }
      });
      occlusion?.ssaoMaterial.dispose();
      occlusion?.noiseTexture.dispose();
      occlusion?.dispose();
      sun.shadow.dispose();
      domain.dispose();
      canvas.onpointerleave =
        canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onclick =
        canvas.oncontextmenu =
          null;
    };
  }, [
    p,
    r,
    mode,
    selected,
    hidden,
    tool,
    snap,
    light,
    rig,
    grid,
    frame,
    contact,
    scope,
    method,
    props.perspective,
    props.presentation,
    props.measuring,
    props.appearance.paper,
    props.appearance.shade,
    props.dimensionLabels,
    !!props.mark,
  ]);
  useLayoutEffect(() => refresh.current(), [props.appearance]);
  return <div ref={host} className="cad" />;
}
