import { fittedCopies } from "./fittedObject";
import studyLimits from "../../optifem_studio/limits.json";
import {AssemblyScene, hasAssemblyScene} from "./AssemblyScene";
import { machineModel, controls, analyses, gasOptions } from "./physicsRegistry";
import { Stator } from "./Stator";
import { opaqueDepthPass, transparentShells, appearance as rendering, positionLabel } from "../vendor/scientific-renderer";
import referenceDimensions from "../../optifem_studio/hardware.json";
import { boundaryButton, linkBoundaries } from "./boundaryTools";
import { bindMaterialDrop } from "./materials/drag";
import routing from "./rover-routing.json";
import {useState} from "react";
import {coolingModel, useHardware} from "./hardware";
import { referenceBody, useMotorBike } from "./motorBike";
import { formatQuantity, floorGrid, handleColors, registerPicker, wheelInput } from "../vendor/scientific-studio";
import { displayRatio, observeFrame, frameVolume } from "./framing";
import { designSolid } from "./designSolid";
import { alignment, dimensions } from "./inspection";
import { dimensionInput, stretchFace } from "./geometry";
import { useLayoutEffect, useRef } from "react";
import * as T from "three";
import { meshFaces } from "./tetra";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import { bindOrbit, viewCamera, type StudioCamera } from "../vendor/scientific-renderer";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { BoundaryTarget, FaceMode, Volume, Body, VolumeResult, Vec, Contact } from "./solid";
import { namedPlanes, boundary, contacts, contactLayer, exterior } from "./project3";
import { color, materialColor, geometryColors, numeric } from "./model";
import type { Mode } from "./modes";
export type Tool = "select" | "translate" | "scale" | "rotate";
type Props = {
  materialMesh?: boolean;
  isolated?: boolean;
  dropMaterial?: (from:number,to:number)=>void;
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
  revealPhysics?: () => void;
  editContacts: (key: Contact) => void;
  preview: (i:number,body?:Body)=>void;
  drive?: (value:number)=>void;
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
  // Keep only display geometry while a property edit invalidates the solve.
  const fittedSkin = useRef<{key: string; positions: Float32Array; indices: number[][]} | null>(null);
  const [revision,rebuild]=useState(0);
  useLayoutEffect(()=>{
    const update=()=>rebuild(n=>n+1);
    window.addEventListener("studio-render",update);
    return ()=>window.removeEventListener("studio-render",update);
  },[]);
  const [showMedium,setShowMedium]=useState(false);
  const surface=useHardware(props.p.hardware,showMedium);
  const bike = useMotorBike(!!props.p.windTunnel);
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
    const tags: { el: HTMLElement; at: T.Vector3 }[] = [];
    const tooltip = document.createElement("span");
    tooltip.className = "cad-hint";
    tooltip.hidden = true;
    root.appendChild(tooltip);
    const gridLines: T.GridHelper[] = [];
    // Only shade the geometry preview. The quantitative renderer never uses this pass.
    const occlusion =
      rendering.ao && rendering.style!=="Scientific" && (mode==="Materials" || mode === "Geometry" &&
        (props.presentation ? props.appearance.shade : !!p.hardware || rendering.style==="Presentation")) && renderer.extensions.has("EXT_color_buffer_float")
        ? new SSAOPass(scene, cam, 1, 1, 16)
        : null;
    if (occlusion) {
      occlusion.renderToScreen = true;
      // Imported triangles may have mixed winding. Match the two-sided CAD
      // surface so the depth pass never sees the far wall through a front face.
      occlusion.normalMaterial.side = T.DoubleSide;
      occlusion.ssaoMaterial.defines.PERSPECTIVE_CAMERA = Number(!!props.perspective);
      occlusion.kernelRadius = size * 0.048;
      occlusion.minDistance = 0.00002;
      occlusion.maxDistance = 0.002;
    }
    const objects: T.Mesh[] = [];
    const passes=new Set<()=>void>();
    const depth=opaqueDepthPass(renderer,scene,cam);
    const pipeline={gl:renderer,scene,camera:cam,passes,depthUniforms:depth.depthUniforms};
    let ghosts:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
    let releaseBlend:(()=>void)|undefined;
    const diagnostics=document.createElement("output");
    diagnostics.style.cssText="position:absolute;bottom:40px;left:12px;background:#101721df;color:#dbe8ff;padding:5px;font:11px monospace;pointer-events:none";
    if(rendering.diagnostics)root.append(diagnostics);
    const draw = () => {
      const start=performance.now();
      const detail = Math.min(3, Math.max(0, Math.floor(Math.log2(cam.zoom))));
      const elevation = Math.abs(cam.getWorldDirection(new T.Vector3()).z);
      gridLines.forEach((lines, i) => {
        lines.visible = i === detail && elevation > .025;
        lines.material.opacity = lines.userData.opacity * T.MathUtils.smoothstep(elevation,.025,.32);
      });
      const placed: {x:number;y:number;width:number}[] = [];
      for (const { el, at } of tags) {
        el.hidden=false;
        el.style.opacity="";
        if(!renderer.clippingPlanes.length && tags.length<=24)positionLabel(cam,at,el,objects,size);
        if(el.hidden)continue;
        const location = at.clone().project(cam);
        if (el.classList.contains("boundary-symbol")) {
          const width = el.offsetWidth;
          const right = root.clientWidth - Math.max(0,2*(cam.view?.offsetX ?? 0));
          const anchorX=(location.x+1)*root.clientWidth/2;
          const anchorY=(1-location.y)*root.clientHeight/2;
          const leader=el.querySelector<HTMLElement>(".patch-leader");
          const offset=leader ? (location.x<0 ? -1 : 1)*(width/2+32) : 0;
          const x = T.MathUtils.clamp(anchorX+offset,width/2+6,right-width/2-6);
          const base = T.MathUtils.clamp(anchorY+(leader ? (location.y>0 ? -32 : 32) : 0),70,root.clientHeight-32);
          let y = base;
          for (let n=1; n<=placed.length*2 && placed.some(prev =>
            Math.abs(prev.x-x)<(prev.width+width)/2+4 && Math.abs(prev.y-y)<31); n++) {
            y = T.MathUtils.clamp(base + (n%2?1:-1)*Math.ceil(n/2)*33,70,root.clientHeight-32);
          }
          if(leader){
            const dx=anchorX-x, dy=anchorY-y;
            const length=Math.hypot(dx,dy);
            const edge=Math.min(width/2/Math.abs(dx),el.offsetHeight/2/Math.abs(dy));
            leader.style.width=Math.max(0,length*(1-edge))+"px";
            leader.style.transform="translate("+dx+"px,"+dy+"px) rotate("+Math.atan2(-dy,-dx)+"rad)";
            leader.hidden=edge>=1;
          }
          placed.push({x,y,width});
          el.style.left = x+"px";
          el.style.top = y+"px";
          continue;
        }
        el.style.left = (location.x + 1) * 50 + "%";
        el.style.top = (1 - location.y) * 50 + "%";
      }
      const transparent=renderer.clippingPlanes.length || rendering.transparency==="Standard" ? [] :
        objects.filter((o):o is T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>=>o.visible &&
          o.material instanceof T.MeshStandardMaterial && o.material.transparent && o.material.opacity>0);
      if(transparent.length!==ghosts.length || transparent.some((o,i)=>ghosts[i]!==o)){
        releaseBlend?.();
        ghosts=transparent;
        releaseBlend=ghosts.length>1 ? transparentShells(pipeline,ghosts.map(source=>({
          source,geometry:source.geometry,color:"#"+source.material.color.getHexString(),opacity:source.material.opacity
        }))) : undefined;
      }
      if(releaseBlend){
        const hidden=new Set<T.Material>();
        scene.traverseVisible(o=>{
          const material=(o as T.Mesh).material;
          if(!material)return;
          for(const m of Array.isArray(material)?material:[material]){
            if(m.visible && (!(o instanceof T.Mesh)||!m.depthWrite||m.transparent))hidden.add(m);
          }
        });
        depth.prepare(true,hidden);
        for(const pass of passes)pass();
        try{
          for(const ghost of ghosts)ghost.material.visible=false;
          renderer.render(scene,cam);
        }finally{
          for(const ghost of ghosts)ghost.material.visible=true;
        }
      }else renderer.render(scene,cam);
      if(rendering.diagnostics)diagnostics.textContent=canvas.width+" × "+canvas.height+" · "+renderer.info.render.triangles.toLocaleString()+" triangles · "+(performance.now()-start).toFixed(1)+" ms CPU";
      if (occlusion && !renderer.clippingPlanes.length && !objects.some(o=>(o.material as T.Material).transparent) && canvas.width && canvas.height && !handlers.current.appearance.inspectPart && handlers.current.appearance.opacity===1) {
        occlusion.setSize(canvas.width, canvas.height);
        // Screen output bypasses the composer buffers.
        occlusion.render(renderer, occlusion.ssaoRenderTarget, occlusion.blurRenderTarget, 0, false);
      }
    };
    // The fitted camera frames the part closely. Leave space for the source
    // plane and polarization vector without changing the saved model pose.
    const fittedExcitation = mode === "Physics" && p.hardware && (p.physics === "scattering" || p.physics === "fluid");
    const resize = new ResizeObserver(() => {
      const w = root.clientWidth,
        h = root.clientHeight;
      if (!w || !h) return;
      const ratio = displayRatio(root);
      if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
      frameVolume(root,cam,size,fittedExcitation ? 1.8 : 1);
      renderer.setSize(w, h);
      draw();
    });
    observeFrame(root,resize);
    scene.add(new T.HemisphereLight(0xe4f1ff, 0xb7bdcd, 1.55));
    const sun = new T.DirectionalLight(0xfff4e3, rendering.style==="Scientific"?1.4:2.1);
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
    // Bias along the light for double-sided hardware. Its vertex normals can
    // point either way, so a normal offset can push faces into their own shadow.
    sun.shadow.normalBias = p.hardware ? 0 : size * 0.00065;
    sun.shadow.radius = 3;
    sun.shadow.bias = p.hardware ? -0.00032 : -0.00015;
    scene.add(sun);
    const rim = new T.DirectionalLight(0xbde3ff, rendering.style==="Presentation"?1.8:1.3);
    rim.position.set(1, 2, 1);
    scene.add(rim);
    const physics = mode === "Physics";
    const wave = p.physics === "wave" || p.physics === "scattering";
    const plane = physics && !!props.mark && !wave && scope === -1;
    const editing = mode === "Geometry" && !props.presentation && !props.measuring;

    const arrows: T.ArrowHelper[] = [];
    const vector = (arrow:T.ArrowHelper, field:string) => {
      arrow.userData.field = field;
      arrows.push(arrow);
      scene.add(arrow);
    };
    const conditions: {button: HTMLButtonElement; fields: string[]; material?: T.MeshBasicMaterial | T.MeshStandardMaterial; color?: T.Color; opacity?: number}[] = [];
    const symbol = (text:string, at:T.Vector3, fields:string[], material?:T.MeshBasicMaterial | T.MeshStandardMaterial, contact?:Contact) => {
      const button = boundaryButton(text, fields[0], () => {
        if (contact) handlers.current.editContacts(contact);
        else handlers.current.revealPhysics?.();
      });
      if (contact) {
        button.setAttribute("aria-label", "Inspect " + contact);
        button.style.color = "#" + highlight[contact].toString(16);
      }
      conditions.push({button, fields, material, color:material?.color.clone(), opacity:material?.opacity});
      root.appendChild(button);
      tags.push({el:button,at});
      return button;
    };
    const hideObject = mode === "Geometry" && hidden.includes(-1);
    if (bike.geometry && !hideObject) {
      scene.add(...fittedCopies(referenceBody(bike.geometry, p.size[0]), p.bodyInstances));
    }
    let surfaceToggle: HTMLButtonElement | undefined;
    delete root.dataset.patches;
    delete root.dataset.regions;
    delete root.dataset.materialMesh;
    const targets: T.Mesh[] = [];
    let fittedSolid:T.MeshStandardMaterial|undefined;
    const inspectable=new Set<T.Material>();
    const gas=gasOptions(p.analysis);
    const assembly=machineModel(p.analysis);
    const analysisSpec=p.analysis && analyses[p.analysis.kind];
    const drive=analysisSpec && "loadInput" in analysisSpec ? analysisSpec.loadInput : undefined;
    const driveControl=drive && p.analysis ? controls[drive] : undefined;
    const loadLabel=analysisSpec && "surfaceLoad" in analysisSpec ? analysisSpec.surfaceLoad : undefined;
    if(mode==="Geometry" && props.presentation && p.hardware && hasAssemblyScene(assembly)) scene.add(new AssemblyScene(assembly,p.size[0]));
    if(gas?.vaneAngle!==undefined && (mode==="Geometry" || mode==="Physics")) scene.add(new Stator(p.size,gas.vaneAngle));
    if (p.hardware && !hideObject) {
      const cooling = coolingModel(p.hardware);
      const key = [p.hardware, p.physics, ...p.size, ...p.grid, JSON.stringify(p.bodyInstances), p.fittedRegions?.length].join("/");
      if (fittedSkin.current?.key !== key) fittedSkin.current = null;
      if (mode === "Materials" && p.physics !== "fluid" && p.fittedRegions && r && !fittedSkin.current) {
        fittedSkin.current = {
          key, positions: new Float32Array(r.points.flat()),
          indices: p.fittedRegions.map((_, i) => exterior(r, i + 1).flat()),
        };
      }
      const skin = fittedSkin.current;
      if (mode === "Materials" && p.physics !== "fluid" && p.fittedRegions && skin) {
        const positions = new T.BufferAttribute(skin.positions, 3);
        for (const [index, region] of p.fittedRegions.entries()) {
          const active = index === (selected < 0 ? 0 : selected);
          if (props.isolated && !active) continue;
          const geometry = new T.BufferGeometry();
          geometry.setAttribute("position", positions);
          geometry.setIndex(skin.indices[index]);
          const tint = new T.Color(materialColor(p.media!.findIndex(m => m.id === region.medium)));
          const material = new T.MeshStandardMaterial({
            color: tint.multiplyScalar(active ? 1.15 : .76),
            side: T.DoubleSide, roughness: .72, flatShading: true,
            polygonOffset: props.materialMesh, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
          });
          const part = new T.Mesh(geometry, material);
          if(rendering.edges && geometry.index && geometry.index.count<600000){
            const boundary=new T.LineSegments(new T.EdgesGeometry(geometry,32),
              new T.LineBasicMaterial({color:light?0x173447:0x102336,transparent:true,opacity:active ? .72 : .48,depthWrite:false}));
            boundary.raycast=()=>{};
            part.add(boundary);
          }
          if (props.materialMesh) {
            part.add(new T.Mesh(geometry, new T.MeshBasicMaterial({
              wireframe: true, color: 0x101a28, transparent: true,
              opacity: active ? .43 : .23, depthWrite: false,
            })));
          }
          part.userData = {item: index, ghost: false, origin: part.position.clone()};
          objects.push(part);
          scene.add(part);
        }
        root.dataset.regions = String(objects.length);
        root.dataset.materialMesh = String(!!props.materialMesh);
        root.dataset.reference = "ready";
      } else if (physics && r && !fittedExcitation) {
        // The exterior of a scattering mesh is air. Those models use the
        // reference CAD below and the free-space excitation controls.
        const geometry = new T.BufferGeometry();
        geometry.setAttribute("position", new T.Float32BufferAttribute(r.points.flat(), 3));
        geometry.setIndex(meshFaces(r,()=>1).flatMap(face=>face.slice(0,3)));
        const skin = toCreasedNormals(geometry, Math.PI/4);
        const baseMaterial = new T.MeshStandardMaterial({
          color: 0xbfc4c9, side: T.DoubleSide, roughness: .72,
          ...(p.physics === "static" ? {transparent:true,opacity:.08,depthWrite:false} : {}),
        });
        scene.add(new T.Mesh(skin,baseMaterial));
        if(p.physics==="solid")fittedSolid=baseMaterial;
        root.dataset.reference = "ready";
        const sink = numeric(p.temperature) + " K";
        const films: Record<string, [string,string[],number]> = {
          stage1:["Compressor 1",["Air inlet","Compressor"],0xd48b46],
          stage2:["Compressor 2",["Compressor exit","Air inlet","Compressor"],0xe89240],
          stage3:["Compressor 3",["Compressor exit","Compressor"],0xf69336],
          liner:["Combustor",["Combustor gas","Hot gas"],0xff5926],
          stage4:["Turbine 1",["Turbine inlet","Hot gas"],0xff7025],
          stage5:["Turbine 2",["Turbine exit","Hot gas"],0xf68b32],
          coolant:["28 passages",["Blade coolant","Passages"],0x2388ef],
        };
        const transport = "studies" in referenceDimensions[p.hardware] && p.physics !== "solid";
        for (const [face, facets] of Object.entries(r.hardwarePatches ?? {})) {
          if (!facets.length || (p.physics==="solid" && (p.analysis?.kind==="rotation" || p.analysis?.kind==="modes" || p.solid?.airspeed!==undefined) && face===p.solid?.face)) continue;
          const assigned = contacts(p).filter(k=>boundary(p,k)===face);
          const fixed = p.structural?.clamp === face;
          if (transport && !assigned.length && !fixed) continue;
          const film = r.filmTemperatures?.[face] !== undefined ? films[face] : undefined;
          const patch = new T.BufferGeometry();
          patch.setAttribute("position", geometry.getAttribute("position"));
          patch.setIndex(facets.flat());
          const PatchMaterial = film && face.startsWith("stage") ? T.MeshStandardMaterial : T.MeshBasicMaterial;
          const loaded=p.physics==="solid" && face===p.solid?.face;
          const structuralColor=loaded ? 0xf39b41 : 0x327dcc;
          const patchMaterial = new PatchMaterial({
            color: transport ? ({terminal:0xfaa954, ground:0x44cbbc, sink:0x599eff}[assigned[0]] ?? 0x327dcc)
              : p.physics === "static" ? (face === "x_min" ? 0xfaa954 : 0x44cbbc) : film?.[2] ?? (fittedSolid ? structuralColor : cooling ? 0x3479cd : 0x374756), side: T.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
          });
          const region = new T.Mesh(patch, patchMaterial);
          if(fittedSolid || transport)inspectable.add(patchMaterial);
          if (patchMaterial instanceof T.MeshStandardMaterial) patchMaterial.flatShading=true;
          if (p.turbofan && (face==="coolant" || face==="z_max" || face==="liner")) {
            patchMaterial.depthTest = patchMaterial.depthWrite = false;
            patchMaterial.transparent = true;
            patchMaterial.opacity = face==="liner" ? .68 : .86;
            region.renderOrder = face==="liner" ? 1 : 2;
          }
          scene.add(region);
          // The violin clamp spans two disconnected edges. Label each at its own position.
          const groups = p.hardware === "violin"
            ? [-1, 1].map(sign => facets.filter(([i]) => sign * r.points[i][0] > 0))
            : [facets];
          for (const group of groups) {
            if (!group.length) continue;
            const at = new T.Vector3();
            for (const i of group.flat()) at.add(new T.Vector3(...r.points[i]));
            at.divideScalar(group.length * 3);
            if (cooling || p.solid || p.structural) {
              // Disconnected bands can have their centroid in empty space.
              const nearest = new T.Vector3(), point = new T.Vector3();
              let distance = Infinity;
              for (const facet of group) for (const index of facet) {
                point.fromArray(r.points[index]);
                if (point.distanceToSquared(at) < distance) {
                  nearest.copy(point);
                  distance = point.distanceToSquared(at);
                }
              }
              at.copy(nearest);
            }
            if (film) {
              const [name,fields] = film;
              // Spread the labels along the exposed blade tips in the default cutaway view.
              const side = face==="stage1" || face==="stage3" || face==="stage5" || face==="liner" ? -1 : 1;
              let extreme = -Infinity;
              for (const facet of group) for (const index of facet) {
                const point=r.points[index];
                if (side*point[0] > extreme) {
                  extreme=side*point[0];
                  at.fromArray(point);
                }
              }
              const el=symbol(name+" · "+numeric(r.filmTemperatures![face])+" K",at,fields,patchMaterial);
              el.classList.add("cad-contact");
              el.dataset.face=face;
              el.style.color=face==="coolant" ? "#69baff" : "#ffad68";
              region.userData.symbol=el;
              targets.push(region);
              continue;
            }
            const key = transport ? assigned[0] : (p.hardware === "rover" || p.physics === "static") ? (face === "x_min" ? "terminal" : "ground") :
              cooling || p.structural?.clamp === face ? "sink" : undefined;
            const field = key ?? (p.physics === "solid" && face === p.solid?.face ? (driveControl?.[0]??"Traction") : "Clamp");
            const fields = transport ? [...assigned, ...(fixed ? ["Fixed face"] : [])] : p.hardware === "rover" && key === "terminal" ? [field,"sink"] :
              p.structural?.clamp === face ? [field,"Fixed face"] : [field];
            if(p.thermalLoad && !loaded) fields.push("Reference temperature");
            if(loaded)fields.push("Loaded face",...(loadLabel ? ["surface-load"] : []));
            const el = symbol("",at,fields,patchMaterial,key);
            if(fittedSolid){
              el.style.color=loaded ? (light?"#a14b00":"#f5a449") : (light?"#1256ae":"#62aeff");
              if(loaded && loadLabel)el.dataset.condition="surface-load";
            }
            el.classList.add("cad-contact");
            el.dataset.face = face;
            if (!region.userData.symbol) {
              region.userData.symbol = el;
              targets.push(region);
            }
            if (p.physics === "solid" && face === p.solid?.face) {
              const load = loadLabel ? 0 : p.solid!.traction * 1000;
              el.textContent = loadLabel ?? numeric(load) + " kPa";
              if (load) {
                const direction = new T.Vector3(0, 0, -Math.sign(load));
                const length = size * .14;
                const arrow = new T.ArrowHelper(direction, at, length, 0x263344);
                for (const part of [arrow.line, arrow.cone]) {
                  const material = part.material as T.Material;
                  material.depthTest = material.depthWrite = false;
                  part.renderOrder = 12;
                }
                vector(arrow,field);
                at.addScaledVector(direction, length * 1.6);
              }
            } else if (transport) {
              el.textContent = [
                ...assigned.map(k=>k==="sink" ? sink : k==="ground" ? "0 V" : formatQuantity(p.voltage,"V")),
                ...(fixed ? ["Fixed"] : []),
              ].join(" · ");
            } else if (p.physics === "static") {
              el.textContent = face === "x_min" ? formatQuantity(p.voltage,"V") : "0 V";
            } else if (p.hardware === "rover") {
              el.textContent = face === "x_min" ? numeric(p.voltage * 1000) + " mV · " + sink : "0 V";
            } else if (p.turbofan) {
              el.textContent = "Fixed shaft · " + sink;
              at.z = -p.size[2]*.36;
            } else if (cooling) el.textContent = "Sink · " + sink;
            else if (p.thermalLoad && face===p.solid?.clamp) el.textContent="Fixed · "+numeric(p.thermalLoad.reference)+" K";
            else el.textContent = p.structural?.clamp === face ? "Fixed · " + sink : "Fixed";
            if(fittedSolid && (loadLabel || !loaded)){
              const leader=document.createElement("span");
              leader.className="patch-leader";
              leader.setAttribute("aria-hidden","true");
              el.append(leader);
            }
          }
        }
        root.dataset.patches = String(tags.length);
        if (!tags.length) {
          badge.hidden = false;
          badge.textContent = "Solve again to display boundary conditions";
        }
      } else {
        root.dataset.reference=surface?.points?"ready":surface?"failed":"loading";
        if(surface?.points){
          const geometry=new T.BufferGeometry();
          geometry.setAttribute("position",new T.BufferAttribute(surface.points,3));
          if (surface.points.length <= 900000) toCreasedNormals(geometry,Math.PI/4);
          else geometry.computeVertexNormals();
          const layers = !surface.fitted && cooling?.layers;
          const material = {side:T.DoubleSide,roughness:.72};
          let start = 0;
          const materials = layers && layers.reduce((n,[count])=>n+9*count,0)===surface.points.length
            ? layers.map(([count,color],index)=>{
                geometry.addGroup(start,3*count,index);
                start+=3*count;
                return new T.MeshStandardMaterial({...material,color});
              })
            : new T.MeshStandardMaterial({...material,color:0xbfc4c9});
          const object=new T.Mesh(geometry,materials);
          const original = referenceDimensions[p.hardware].size;
          object.scale.set(p.size[0]/original[0],p.size[1]/original[1],p.size[2]/original[2]);
          object.castShadow=object.receiveShadow=true;
          scene.add(...fittedCopies(object,p.bodyInstances));
          if(p.hardware==="rover"){
            const context=new T.BufferGeometry();
            context.setAttribute("position",new T.Float32BufferAttribute(routing.flatMap(([x,y,u,v])=>[x,y,0,u,v,0]),3));
            context.scale(object.scale.x,object.scale.y,object.scale.z);
            const routes=new T.LineSegments(context,new T.LineBasicMaterial({color:light?0x626568:0xbfc4c9,transparent:true,opacity:.4}));
            scene.add(routes);
          }
          if((p.hardware==="ada" || p.structural || cooling) && mode==="Geometry"){
            const toggle=document.createElement("button");
            toggle.className="bike-surface";
            toggle.textContent=showMedium?"Medium mesh ⇄":"Reference geometry ⇄";
            toggle.setAttribute("aria-label","Show medium solver surface");
            toggle.setAttribute("aria-pressed",String(showMedium));
            toggle.onclick=()=>setShowMedium(!showMedium);
            root.appendChild(toggle);
            surfaceToggle=toggle;
          }
        }else{
          badge.hidden=false;
          badge.textContent=surface?"Reference surface unavailable":"Loading design…";
        }
      }
    } else if (p.windTunnel) {
      root.dataset.reference = bike.geometry ? "ready" : bike.failed ? "failed" : "loading";
      if (!bike.geometry) {
        badge.hidden=false;
        badge.textContent=bike.failed ? "Reference surface unavailable" : "Loading motorcycle…";
      }
    } else delete root.dataset.reference;
    const layers = p.items.filter((s) => s.op === "layer");
    const domain = new T.BoxGeometry(...p.size);
    if ((!p.hardware || hideObject) && !props.presentation && (frame || physics || !p.items.length || (mode !== "Geometry" && selected === -1))) {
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
        new T.ShadowMaterial({ opacity: 0.28, depthWrite: false }),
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
        floor.userData.opacity = floor.material.opacity = layout.opacity;
        floor.material.depthWrite = false;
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
    // Only overlapping solids with a shared plane need a depth tie-break.
    // Rank the stack locally so unrelated parts cannot bias a thin layer.
    const priority = new Uint32Array(layers.length);
    for (let i=layers.length-2; i>=0; i--) {
      const a=layers[i];
      for (let j=i+1; j<layers.length; j++) {
        const b=layers[j];
        const rotated = a.angle || b.angle;
        if (!rotated && a.center.some((v,k) =>
          Math.abs(v-b.center[k]) > (a.size[k]+b.size[k])/2 + size*1e-9)) continue;
        if (a.center.some((v,k) => (k===2 || !rotated) &&
          Math.abs(Math.abs(v-b.center[k])-Math.abs(a.size[k]-b.size[k])/2) <= size*1e-9))
          priority[i]=Math.max(priority[i],priority[j]+1);
      }
    }
    p.items.forEach((s, i) => {
      const layer = layers.indexOf(s) + 1;
      const group = layer > 0 && p.items[i + 1] && p.items[i + 1].op !== "layer";
      const operand = layer === 0;
      if (hidden.includes(i) && mode === "Geometry") return;
      const manipulating = editing && selected === i && tool !== "select";
      if (operand && !(editing && selected === i)) return;
      const mid = p.media?.findIndex((m) => m.id === s.medium) ?? i;
      const active = mode === "Materials" ? selected === i : selected === i && (editing || physics);
      const tint = mode === "Materials" ? materialColor(mid) : tints?.[i] ?? color(Math.max(layer - 1, 0) * 2);
      const fittedGroup = group && mode !== "Geometry" && r;
      const tools: Body[] = [];
      if (group && !fittedGroup) {
        for (let j = i + 1; j < p.items.length && p.items[j].op !== "layer"; j++) {
          if (mode !== "Geometry" || !hidden.includes(j)) tools.push(p.items[j]);
        }
      }
      // Keep closed primitives when transforming or exploding an assembly.
      const inserts = s.kind === "cylinder" && !operand && !group && mode === "Geometry" &&
        tool === "select" && !props.presentation
        ? p.items.filter((item,j) => j > i && item.op === "layer" && !hidden.includes(j) &&
            (!p.items[j+1] || p.items[j+1].op === "layer"))
        : [];
      const g = fittedGroup ? fitted(exterior(fittedGroup, layer)) : designSolid(s, tools, inserts);
      const ghost = operand || (physics && scope > 0 && method !== "surface") || (mode === "Materials" && !active && selected >= 0);
      // Bonded inserts can share coplanar skin. Match the solver's last-layer
      // precedence without moving the CAD vertices or their picking surfaces.
      const depthBias = !operand && !fittedGroup ? 8 * priority[layer - 1] : 0;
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
      solid.userData.ghost = ghost;
      if (!fittedGroup) {
        solid.position.set(...s.center);
        solid.rotation.z = ((s.angle ?? 0) * Math.PI) / 180;
      }
      solid.userData.origin = solid.position.clone();
      // Back faces of the expanded shell leave a continuous silhouette even on smooth solids.
      if (active && !physics && rendering.silhouette) {
        const shell=new T.Mesh(g,new T.MeshBasicMaterial({color:light?0x006cb0:0x85e4ff,side:T.BackSide,depthWrite:false}));
        const extent=new T.Box3().setFromBufferAttribute(g.getAttribute("position") as T.BufferAttribute).getSize(new T.Vector3());
        shell.scale.set(...extent.toArray().map(length=>1+Math.min(.15,.006*size/Math.max(1e-10,length))) as Vec);
        shell.raycast=()=>{};
        solid.add(shell);
      }
      solid.userData.layer = layer;
      scene.add(solid);
      objects.push(solid);
      if (rendering.edges && !tools.length && (!props.presentation || paper || rendering.style==="Engineering") && s.kind !== "sphere")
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
            const commitDimension = (value: number, source = "") => {
              if (value < 0.001 || value > studyLimits.maxLengthUm || (!source && value === s.size[k])) return;
              const next = structuredClone(s);
              if (source) (next.bindings ??= ["", "", ""])[k] = source;
              next.size[k] = value;
              if (round && k === 0) {
                next.size[1] = value;
                if (s.kind === "sphere") next.size[2] = value;
              }
              handlers.current.commit(i, next);
            };
            el.dataset.help = "Drag horizontally to resize. Double-click to enter a dimension. Escape cancels.";
            el.onpointerdown = (event) => {
              if (event.button !== 0 || !event.isPrimary || el.querySelector("input")) return;
              const original = el.textContent;
              const start = event.clientX;
              let value = s.size[k];
              el.setPointerCapture(event.pointerId);
              const cancel = () => {
                el.textContent = original;
                el.onpointermove = el.onpointerup = el.onlostpointercapture = null;
                window.removeEventListener("keydown", escape);
                if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
              };
              const escape = (key: KeyboardEvent) => {
                if (key.key === "Escape") cancel();
              };
              window.addEventListener("keydown", escape);
              el.onlostpointercapture = cancel;
              el.onpointermove = (move) => {
                const dx = move.clientX - start;
                value = Math.abs(dx) < 3 ? s.size[k] : Math.max(0.001, Math.min(studyLimits.maxLengthUm, s.size[k] * Math.exp(dx / 180)));
                el.textContent = prefix + " " + numeric(value) + " µm";
              };
              el.onpointerup = () => {
                cancel();
                commitDimension(value);
              };
            };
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
                    if (value < 0.001 || value > studyLimits.maxLengthUm) throw Error("Enter a size from 1 nm to 2 km.");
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
                commitDimension(parsed.value, parsed.source);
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
    const contactTag = (key: Contact, at: T.Vector3, material:T.MeshBasicMaterial | T.MeshStandardMaterial) => {
      const text = key === "ground" ? "⏚  0 V" : key === "terminal" ? numeric(p.voltage) + " V" : numeric(p.temperature) + " K";
      symbol(text,at,[key],material,key).classList.add("cad-contact");
    };
    const names = ["x_max", "x_min", "y_max", "y_min", "z_max", "z_min"];
    const faceSets = physics && method !== "surface" && scope >= 0 && r && !wave ? exterior(r, scope) : [];
    const fluid = p.physics==="fluid" && !p.analysis ? p.fluid : undefined;
    const solid = p.physics==="solid" ? p.solid : undefined;
    const ports = p.physics==="wave" && p.guidedMode ? p.portFaces ?? ["z_min","z_max"] : undefined;
    if ((!p.hardware || fittedExcitation) && !p.equations && p.analysis?.kind !== "piezo" && (physics || (mode==="Study" && (fluid || solid || ports)))) {
      if (p.physics === "scattering") {
        const [a, e, t] = (p.angles ?? [0, 0, 0]).map((deg) => (deg * Math.PI) / 180);
        const direction = new T.Vector3(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e));
        const polarization = new T.Vector3(-Math.sin(a), Math.cos(a), 0).applyAxisAngle(direction, t);
        const start = direction.clone().multiplyScalar(-size * 0.52);
        if (physics) {
          const incident = new T.Mesh(new T.PlaneGeometry(size*.38,size*.38),
            new T.MeshBasicMaterial({color:0xf5b35e,opacity:.18,transparent:true,side:T.DoubleSide,depthWrite:false}));
          incident.position.copy(start);
          incident.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),direction);
          scene.add(incident);
          symbol("Incident wave",start,["Azimuth","Elevation","Polarization","Ellipticity","Vacuum wavelength"],incident.material);
          const absorber = new T.Mesh(new T.BoxGeometry(...p.size),
            new T.MeshBasicMaterial({color:0x5aabdf,opacity:.06,transparent:true,side:T.BackSide,depthWrite:false}));
          scene.add(absorber);
          symbol("PML",new T.Vector3(...p.size).multiplyScalar(.5),["PML per side"],absorber.material);
        }
        vector(new T.ArrowHelper(direction, start, size * (fittedExcitation ? .17 : .28), 0xf5b35e),"Azimuth");
        vector(new T.ArrowHelper(polarization, start, size * 0.22, 0x52d5ef),"Polarization");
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
        const base=new T.Vector3(...origin);
        const direction=new T.Vector3().setComponent(axis,sign || 1);
        const length=size*.2;
        const arrow=new T.ArrowHelper(direction,base,length,0xf1a855,size*.05,size*.04);
        arrow.visible=!!sign;
        vector(arrow,solid.drive ? "Drive force" : "Acceleration");
        if (physics) {
          const field = solid.drive ? "Drive force" : "Acceleration";
          symbol(solid.drive ? numeric(solid.drive.force)+" mN" : numeric(solid.acceleration!)+" m/s²",
            base.clone().addScaledVector(direction,length*1.6),[field,"Direction","Driven body"],arrow.cone.material as T.MeshBasicMaterial);
        }
        if (solid.drive && physics && props.drive && sign) {
          // The load originates inside the part, so keep its direction visible through the body.
          for(const part of [arrow.line,arrow.cone]){
            const material=part.material as T.Material;
            material.transparent=true;
            material.depthWrite=material.depthTest=false;
            part.renderOrder=12;
          }
          const force=solid.drive.force;
          const tip=base.clone().addScaledVector(direction,length);
          const handle=document.createElement("button");
          handle.className="drive-tip";
          handle.title="Drag along the arrow to scale the force or past its base to reverse it";
          handle.setAttribute("aria-label","Adjust drive force (mN)");
          handle.setAttribute("aria-description","Arrow keys change the drive force by five percent.");
          root.appendChild(handle);
          tags.push({el:handle,at:tip});
          handle.onkeydown=event=>{
            if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            handlers.current.drive?.(+(force+Math.abs(force)*(["ArrowLeft","ArrowDown"].includes(event.key)?-.05:.05)).toPrecision(8));
          };
          handle.onpointerdown=event=>{
            if(event.button!==0 || !event.isPrimary || !handlers.current.drive)return;
            handle.focus({preventScroll:true});
            event.stopPropagation();
            const axis=tip.clone().project(cam).sub(base.clone().project(cam));
            let x=axis.x*canvas.clientWidth/2, y=-axis.y*canvas.clientHeight/2;
            if(Math.hypot(x,y)<16){x=0;y=-80}
            let next=force;
            handle.setPointerCapture(event.pointerId);
            handle.onpointermove=e=>{
              const ratio=1+((e.clientX-event.clientX)*x+(e.clientY-event.clientY)*y)/(x*x+y*y);
              next=ratio===1?force:+(force*ratio).toPrecision(6);
              tip.copy(base).addScaledVector(direction,length*ratio);
              arrow.setDirection(direction.clone().multiplyScalar(ratio<0?-1:1));
              arrow.setLength(length*Math.abs(ratio));
              badge.hidden=false;
              badge.textContent=numeric(next,6)+" mN";
              draw();
            };
            const cancel=(e:KeyboardEvent)=>{
              if(e.key==="Escape" && handle.hasPointerCapture(event.pointerId)) {
                e.stopPropagation();
                handle.releasePointerCapture(event.pointerId);
              }
            };
            handle.addEventListener("keydown",cancel);
            handle.onlostpointercapture=()=>{
              handle.removeEventListener("keydown",cancel);
              handle.onpointermove=handle.onpointerup=null;
              tip.copy(base).addScaledVector(direction,length);
              arrow.setDirection(direction);
              arrow.setLength(length);
              badge.hidden=true;
              draw();
            };
            handle.onpointerup=()=>{
              if(next!==force && Number.isFinite(next)) handlers.current.drive?.(next);
            };
          };
        }
      }
      names.forEach((name, j) => {
        const axis = Math.floor(j / 2),
          sign = j % 2 ? -1 : 1;
        const assignedContacts = contacts(p).filter((k) => boundary(p, k) === name);
        const key = assignedContacts.includes(contact) ? contact : assignedContacts[0];
        const heated = p.physics==="heat" && name===p.complianceLoad?.face;
        const driven = heated || name===ports?.[0] || (fluid?.buoyancy?name==="x_min":name===fluid?.inlet) || (name===solid?.face && !solid.modalDensity && !["modes","piezo","rotation"].includes(p.analysis?.kind ?? "") && !solid.drive && solid.acceleration === undefined);
        const active = ports ? ports.includes(name) : fluid ? driven || name===(fluid.buoyancy?"x_max":fluid.outlet) :
          solid ? driven || name===solid.clamp : p.physics === "scattering" ? false : wave ? axis === 2 : heated || !!key;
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
        if (heated && p.complianceLoad) {
          const direction = new T.Vector3().setComponent(axis,-sign);
          const length = size*.14;
          for (const f of [-.3,0,.3]) {
            const origin = side.position.clone().setComponent((axis+1)%3,p.size[(axis+1)%3]*f).addScaledVector(direction,-length);
            vector(new T.ArrowHelper(direction,origin,length,0xf1a855),"Inward heat flux");
          }
          side.userData.symbol = symbol(numeric(p.complianceLoad.flux)+" W/m²",
            side.position.clone().addScaledVector(direction,-length),["Inward heat flux","Heated face"],side.material);
          targets.push(side);
        }
        if (active && !driveControl && !fluid?.buoyancy && (ports || fluid || solid) && name!==solid?.clamp) {
          const direction = new T.Vector3().setComponent(axis,sign);
          if (driven && fluid && !fluid.outlet) direction.set(0,0,0).setComponent((axis+1)%3,1);
          else if (driven) direction.multiplyScalar(solid?Math.sign(solid.traction):-1);
          const length = size*.25;
          // Keep the entire traction arrow outside the solid. Compression
          // ends at the loaded face and tension starts there.
          const offset = solid ? (solid.traction < 0 ? -length : 0) : -length*.5;
          if(direction.lengthSq()) vector(new T.ArrowHelper(direction,side.position.clone().addScaledVector(direction,offset),length,
            driven ? 0xf1a855 : 0x32b5ce, length*.28, length*.18),
            solid ? "Traction" : fluid ? driven ? "Drive speed" : "Outlet" : driven ? "Input mode" : p.portFaces ? "Output "+ports?.indexOf(name) : "Choose port faces");
        }
        if (physics && active && !key) {
          const at = side.position.clone();
          const fields: string[] = [];
          let text = "";
          if (fluid) {
            if (fluid.buoyancy) {
              fields.push(driven ? "Hot wall" : "Cold wall");
              text = numeric(driven ? fluid.buoyancy.hot : fluid.buoyancy.cold)+" K";
            } else if (driven) {
              fields.push("Drive speed",fluid.outlet ? "Inlet" : "Moving wall","Drive");
              text = (fluid.outlet ? "Inlet " : "Lid ")+numeric(fluid.speed)+" m/s";
              if (fluid.outlet) {
                const direction = new T.Vector3().setComponent(axis,-sign);
                const cross = (axis+1)%3;
                for (const fraction of [-.8,-.4,.4,.8]) {
                  const length = size*.25*(1-fraction*fraction);
                  const origin = at.clone().setComponent(cross,p.size[cross]*fraction*.5).addScaledVector(direction,-length*.5);
                  vector(new T.ArrowHelper(direction,origin,length,0xf1a855,length*.28,length*.18),"Drive speed");
                }
              }
            } else {
              fields.push("Outlet");
              text = "Outlet";
            }
          } else if (solid) {
            if (!driven) {
              fields.push("Clamp");
              if(p.thermalLoad) fields.push("Reference temperature");
              text = p.thermalLoad ? "Fixed · "+numeric(p.thermalLoad.reference)+" K" : "Fixed support";
            } else if (!["modes","piezo","rotation"].includes(p.analysis?.kind ?? "")) {
              fields.push(driveControl?.[0]??"Traction","Loaded face");
              if(loadLabel)fields.push("surface-load");
              text = loadLabel ?? numeric(solid.traction)+" MPa";
            }
          } else if (wave) {
            const launch = ports ? driven : sign < 0;
            if (ports) fields.push(launch ? "Input mode" : p.portFaces ? "Output "+ports.indexOf(name) : "Choose port faces");
            else fields.push(launch ? "Vacuum wavelength" : p.twoPort ? "Ports" : "Output");
            if (launch) fields.push("Launch face","Ports");
            text = launch ? "Excitation" : !ports && p.pml ? "PML · "+p.pml : "Output";
          }
          if (fields.length) {
            at.setComponent((axis+2)%3,p.size[(axis+2)%3]*.28);
            side.userData.symbol = symbol(text,at,fields,side.material);
            targets.push(side);
          }
        }
        if (plane || (key && !props.mark)) targets.push(side);
        if (key) {
          side.userData.contact = key;
          assignedContacts.forEach((condition,index) => {
            const at = side.position.clone().setComponent((axis+1)%3,p.size[(axis+1)%3]*.32*(index-(assignedContacts.length-1)/2));
            contactTag(condition,at,side.material);
          });
        }
      });
      if (p.physics === "wave" && !ports)
        vector(
          new T.ArrowHelper(
            new T.Vector3(0, 0, 1),
            new T.Vector3(0, 0, -p.size[2] * 0.7),
            size * 0.35,
            0xf5b35e,
            size * 0.08,
            size * 0.05,
          ), "Vacuum wavelength",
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
            contactTag(key, center, solid.material as T.MeshStandardMaterial);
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
            depthWrite:false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
        );
        selection.renderOrder = key === contact ? 2 : 1;
        scene.add(selection);
        selection.geometry.computeBoundingBox();
        contactTag(key, selection.geometry.boundingBox!.getCenter(new T.Vector3()),selection.material);
        selection.userData.contact = key;
        if (!props.mark) targets.push(selection);
      }
    }
    if (physics && (p.physics==="current" || p.physics==="joule") && p.voltage && !p.ac) {
      // Conventional DC polarity at the contacts, independent of the solved field.
      const drive = tags.find(({el})=>el.dataset.condition==="terminal");
      const ground = tags.find(({el})=>el.dataset.condition==="ground");
      if (drive && ground) {
        const direction = ground.at.clone().sub(drive.at).normalize().multiplyScalar(Math.sign(p.voltage));
        if (direction.lengthSq()) for (const tag of [drive,ground]) {
          const length = size*.16;
          const enters = (tag === drive) === (p.voltage > 0);
          const origin = tag.at.clone().addScaledVector(direction,enters ? -length : 0);
          vector(new T.ArrowHelper(direction,origin,length,tag===drive?0xf1a855:0x32b5ce),tag.el.dataset.condition!);
        }
      }
    }
    canvas.setAttribute("aria-busy", String(!!props.mark && scope >= 0 && !faceSets.length));
    const ray = new T.Raycaster(),
      mouse = new T.Vector2();
    function nearest(meshes: T.Object3D[]) {
      const hits = ray.intersectObjects(meshes, false);
      if (!hits.length) return;
      const limit = hits[0].distance + size * 1e-8;
      let first = hits[0];
      for (const hit of hits) {
        if (hit.distance > limit) break;
        if (hit.object.userData.layer > first.object.userData.layer) first = hit;
      }
      return first;
    }
    function hit(e: PointerEvent | MouseEvent) {
      const rect = canvas.getBoundingClientRect();
      mouse.set((2 * (e.clientX - rect.left)) / rect.width - 1, 1 - (2 * (e.clientY - rect.top)) / rect.height);
      ray.setFromCamera(mouse, cam);
      const intersection = nearest(physics ? targets : objects);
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
    const unbindDrop = mode==="Materials" ? bindMaterialDrop(canvas,event=>{
      const index=hit(event)?.item;
      return p.fittedRegions?.[index] || p.items[index]?.op==="layer" ? index : undefined;
    }, (from,to)=>handlers.current.dropMaterial?.(from,to)) : undefined;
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
      const primitive = intersection && p.items[intersection.item];
      const item = primitive ?? (intersection && p.fittedRegions?.[intersection.item]);
      tooltip.hidden = !item;
      if (item) {
        const rect = canvas.getBoundingClientRect();
        tooltip.textContent =
          item.name + (hovered&&detail?" · "+detail:"") +
          (direct && face && primitive ? " · " + (face.sign > 0 ? "+" : "−") + "XYZ"[face.axis] + " · " + numeric(primitive.size[face.axis]) + " µm" : "") +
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
      if (!props.mark && arrows.length) {
        ray.params.Line.threshold = 9*halfHeight()/(cam.zoom*canvas.clientHeight);
        const arrow = ray.intersectObjects(arrows.filter(item=>item.visible),true)[0]?.object.parent;
        const target = arrow && conditions.find(entry => entry.fields.includes(arrow.userData.field));
        if (target) return target.button.click();
      }
      if (h?.object.userData.symbol) return h.object.userData.symbol.click();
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
        const solid = nearest(objects);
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
    // Parity of the retained triangles fills only the inside of a closed body.
    // Use a separate stencil interval for each part so holes and exploded views survive.
    const caps=new Map<T.Mesh,{mask:T.Mesh;face:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>}>();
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
        let cap=caps.get(obj);
        if(!cap && cut<1 && renderer.getContext().getContextAttributes()?.stencil){
          const mask=new T.Mesh(obj.geometry,new T.MeshBasicMaterial({
            side:T.DoubleSide,depthTest:false,depthWrite:false,colorWrite:false,stencilWrite:true,
            stencilFunc:T.AlwaysStencilFunc,stencilZPass:T.InvertStencilOp
          }));
          mask.matrixAutoUpdate=false;
          const face=new T.Mesh(new T.PlaneGeometry(size*5,size*5),new T.MeshBasicMaterial({
            color:material.color,side:T.DoubleSide,stencilWrite:true,stencilFunc:T.NotEqualStencilFunc,
            stencilRef:0,stencilFail:T.ZeroStencilOp,stencilZFail:T.ZeroStencilOp,stencilZPass:T.ZeroStencilOp
          }));
          mask.renderOrder=100+rank*2;
          face.renderOrder=mask.renderOrder+1;
          mask.raycast=face.raycast=()=>{};
          face.onAfterRender=gl=>gl.clearStencil();
          scene.add(mask,face);
          cap={mask,face};
          caps.set(obj,cap);
        }
        if(cap){
          cap.mask.visible=cap.face.visible=cut<1 && obj.visible && !material.transparent;
          obj.updateWorldMatrix(true,false);
          cap.mask.matrix.copy(obj.matrixWorld);
          cap.mask.matrixWorldNeedsUpdate=true;
          cap.face.position.set(0,0,p.size[2]*(cut-.5)-size*1e-6);
          cap.face.material.color.copy(material.color).lerp(new T.Color(0xffffff),.15);
        }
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
        const ghost = ids.length && !p.fittedRegions ? !emphasized : solid.userData.ghost;
        const material = solid.material as T.MeshStandardMaterial;
        material.emissive.setHex(ids.length && emphasized ? 0x333333 : 0);
        material.opacity = ghost ? 0.23 : 1;
        material.transparent = ghost;
        material.depthWrite = !ghost;
      }
      draw();
    };
    const unlink = physics && linkBoundaries(root, field => {
      if(fittedSolid)fittedSolid.emissive.setHex(field==="body-load" ? 0x855216 : 0);
      for (const entry of conditions) {
        entry.button.toggleAttribute("data-highlight",entry.fields.includes(field));
        if (entry.material && entry.color) {
          if(inspectable.has(entry.material)){
            // Reveal the exact assigned facets even when the camera faces the opposite side.
            const active=entry.fields.includes(field);
            entry.material.depthTest=entry.material.depthWrite=!active;
            entry.material.transparent=active;
          }
          entry.material.color.copy(entry.color);
          entry.material.opacity = entry.opacity!;
        }
      }
      for (const {fields,material} of conditions) {
        if (!material || !fields.includes(field)) continue;
        if(inspectable.has(material)){
          material.color.setHex(fields.includes("Clamp") ? 0x29baff : 0xff7814);
          material.opacity=.78;
        }else{
          material.color.setHex(0xffad48);
          material.opacity = Math.max(.68,material.opacity);
        }
      }
      draw();
    });
    if (mode === "Materials" || physics) workspace?.addEventListener("material-preview",previewMaterial);
    refresh.current();
    return () => {
      if (unlink) unlink();
      workspace?.removeEventListener("material-preview",previewMaterial);
      renderer.clippingPlanes = [];
      releaseBlend?.();
      depth.dispose();
      diagnostics.remove();
      badge.remove();
      tooltip.remove();
      tags.forEach(({ el }) => el.remove());
      canvas.removeEventListener("pointerdown", startFace, true);
      canvas.removeEventListener("pointerup", finishFace, true);
      canvas.removeEventListener("pointercancel", finishFace, true);
      unregister();
      unbindDrop?.();
      canvas.ondblclick = null;
      resize.disconnect();
      transform.removeEventListener("change", draw);
      transform.detach();
      surfaceToggle?.remove();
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
    revision, surface, bike.geometry, bike.failed,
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
    props.materialMesh, props.isolated,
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
