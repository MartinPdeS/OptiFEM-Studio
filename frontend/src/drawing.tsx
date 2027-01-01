import { boundaryButton, linkBoundaries } from "./boundaryTools";
import { bindMaterialDrop } from "./materials/drag";
import { paintPart, tunnelProfile } from "./windTunnel";
import { streamlineColors, type SeedOptions } from "./streamlines";
import { drawerInset, observeFrame, inspectorInset, positionRefinement } from "./framing";
import studyLimits from "../../optifem_studio/limits.json";
import { polygonTarget, type PolygonTarget } from "./polygonSnap";
import { polygonBounds, stretchFace } from "./geometry";
import { displayRange, formatQuantity } from "./quantities";
import { sampleAt } from "./ResultTools";
import { FieldRaster } from "./fieldRaster";
import { companionVector, recoverCorners, crossing, levels, fraction } from "./fieldScale";
import { Palette, palettes, cellAt } from "./analysis";
import { useLayoutEffect, useRef, useMemo } from "react";
import {
  Project,
  Shape,
  Selection,
  Point,
  Tool,
  View,
  Result,
  Kind,
  item,
  tidyShape,
  clamp,
  numeric,
  color,
  geometryColors,
} from "./model";

type Props = {
  dropMaterial?: (from:number,to:number)=>void;
  embedded?: boolean;
  channelFrame?:number;
  streamlines:boolean;
  seeding?:SeedOptions;
  texture?:boolean;
  revealPhysics?: () => void;
  selectRegion:(index:number)=>void;
  selectedCell: number;
  meshRegion?: number;
  integralLabel?: number;
  path: Point[] | null;
  drawPath: (points: Point[]) => void;
  profile: boolean;
  contours: boolean;
  smoothMap: boolean;
  mapLayers?: {interfaces:number; contours:number; contoursFirst:boolean; intervals:number};
  contourLabels: boolean;
  scaleBar: boolean;
  materialsOnly: boolean;
  context?: (x:number,y:number)=>void;
  ids: number[];
  pick: (ids: number[], append: boolean) => void;
  edge: (index: number) => void;
  inspect: (index: number) => void;
  measure: boolean;
  distance: (s: string) => void;
  editDimension: (key: "w" | "h", x: number, y: number) => void;
  face: number;
  reference: boolean;
  paired: boolean;
  palette: Palette;
  low: number;
  high: number;
  log: boolean;
  labels: boolean;
  grid: boolean;
  outlines: boolean;
  vectors: boolean;
  zoomTo: (v: number) => void;
  project: Project;
  selected: Selection;
  tool: Tool;
  view: View;
  data: Result | null;
  fieldIndex: number;
  point: Point | null;
  vertical: boolean;
  showMesh: boolean;
  meshOpacity?: number;
  meshColor?: string;
  meshWidth?: number;
  snap: boolean;
  zoom: number;
  active: boolean;
  busy: boolean;
  light: boolean;
  preview: (draft?:Project)=>void;
  commit: (p: Project, index: number | "boundary" | "physics") => void;
  select: (key: Selection) => void;
  placingProbe: boolean;
  probe: (point: Point) => void;
  message: (text: string) => void;
  cancel: () => void;
};
type Edge = {axis: "x" | "y"; sign: number; x: number; y: number};
type Drag = {
  edge?: Edge;
  handles?: number[];
  dimension?: "w" | "h";
  x: number;
  y: number;
  pan?: boolean;
  kind?: Kind;
  original?: Shape;
  corner?: Point;
  draft?: Shape;
};
type ResultLayer = {
  key: unknown[];
  image: HTMLCanvasElement;
  arrows?: Path2D;
};

export function Drawing(props: Props) {
  const movingProbe=useRef<number | null>(null);
  const pointer=useRef<HTMLSpanElement>(null);
  const flowCanvas=useRef<HTMLCanvasElement>(null);
  const transform=useRef({cx:0,cy:0,scale:1,width:0,height:0});
  const data=props.data;
  const integralLabel = props.integralLabel;
  const boundary = useMemo(() => {
    if (!data || integralLabel === undefined || integralLabel < 0) return;
    // Internal edges occur twice. Keep only the perimeter of the integrated cells.
    const edges = new Set<number>();
    const count = data.points.length;
    data.cells.forEach((cell, i) => {
      if (data.labels[i] !== integralLabel) return;
      cell.forEach((a, k) => {
        const b = cell[(k + 1) % 3];
        const key = Math.min(a,b) * count + Math.max(a,b);
        if (!edges.delete(key)) edges.add(key);
      });
    });
    return edges;
  }, [data?.points, data?.cells, data?.labels, integralLabel]);
  const values=props.active && props.view==="result" && props.smoothMap && data?.fields[props.fieldIndex]?.values;
  const recovered=useMemo(()=>data && values ? recoverCorners(data,values):undefined,[data,values]);
  const vectors=data && props.view==="result" && props.streamlines &&
    companionVector(data.fields.filter(f=>f.planar),data.fields[props.fieldIndex]?.name)?.planar;
  useLayoutEffect(()=>{
    if(!props.active||!vectors||!data)return;
    const target=flowCanvas.current!,ctx=target.getContext("2d")!;
    const worker=new Worker("/assets/flowWorker.js");
    const animate=props.seeding?.animate ?? !matchMedia("(prefers-reduced-motion: reduce)").matches;
    delete target.dataset.lines;
    let frame=0;
    worker.onmessage=({data:lines}:{data:{lines:Point[][];magnitudes:number[][];peak:number}|{pixels:Uint8ClampedArray;width:number;height:number}})=>{
      if("pixels" in lines){
        const image=document.createElement("canvas");
        image.width=lines.width;image.height=lines.height;
        image.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(lines.pixels),lines.width,lines.height),0,0);
        let last:typeof transform.current|undefined;
        const paint=()=>{
          frame=requestAnimationFrame(paint);
          if(last===transform.current)return;
          last=transform.current;
          const {cx,cy,scale,width,height}=last;
          const ratio=window.devicePixelRatio||1;
          target.width=Math.round(width*ratio);target.height=Math.round(height*ratio);
          ctx.setTransform(scale*ratio,0,0,-scale*ratio,cx*ratio,cy*ratio);
          ctx.drawImage(image,-props.project.w/2,-props.project.h/2,props.project.w,props.project.h);
        };
        paint();
        return;
      }
      target.dataset.lines=String(lines.lines.length);
      const path=new Path2D();
      const colors=streamlineColors.map(()=>new Path2D());
      lines.lines.forEach((line,j)=>{
        path.moveTo(...line[0]);
        for(let i=1;i<line.length;i++){
          path.lineTo(...line[i]);
          const band=Math.round(lines.magnitudes[j][i]/lines.peak*(colors.length-1));
          colors[band].moveTo(...line[i-1]);
          colors[band].lineTo(...line[i]);
        }
      });
      let last=-Infinity, previous:typeof transform.current|undefined;
      const paint=(time:number)=>{
        frame=requestAnimationFrame(paint);
        if(time-last<32 || !target.clientWidth || (!animate && previous===transform.current))return;
        last=time;
        previous=transform.current;
        const {cx,cy,scale,width,height}=previous;
        const ratio=window.devicePixelRatio||1;
        if(target.width!==Math.round(width*ratio))target.width=Math.round(width*ratio);
        if(target.height!==Math.round(height*ratio))target.height=Math.round(height*ratio);
        ctx.setTransform(ratio,0,0,ratio,0,0);
        ctx.clearRect(0,0,width,height);
        ctx.translate(cx,cy);
        ctx.scale(scale,-scale);
        ctx.lineCap="round";
        ctx.lineWidth=3.1/scale;
        ctx.strokeStyle="rgba(10,20,36,.65)";
        ctx.stroke(path);
        ctx.lineWidth=1.6/scale;
        colors.forEach((segments,i)=>{
          ctx.strokeStyle=streamlineColors[i];
          ctx.stroke(segments);
        });
        // Arrowheads follow increasing sample indices, including for static figures.
        ctx.fillStyle="white";
        ctx.strokeStyle="rgba(10,20,36,.8)";
        ctx.lineWidth=1/scale;
        ctx.beginPath();
        lines.lines.forEach((line,i)=>{
          const progress=animate ? (time/4200+i*.618)%1 : .55;
          const index=progress*(line.length-1), a=line[Math.floor(index)], b=line[Math.floor(index)+1];
          const dx=b[0]-a[0],dy=b[1]-a[1], length=Math.hypot(dx,dy)*scale;
          if (!length) return;
          const x=a[0]+(index%1)*dx, y=a[1]+(index%1)*dy, u=dx/length,v=dy/length;
          ctx.moveTo(x+5*u,y+5*v);
          ctx.lineTo(x-4*u+3*v,y-4*v-3*u);
          ctx.lineTo(x-4*u-3*v,y-4*v+3*u);
          ctx.closePath();
        });
        ctx.fill();
        ctx.stroke();
      };
      frame=requestAnimationFrame(paint);
    };
    worker.postMessage({texture:props.texture,mesh:{points:data.points,cells:data.cells},vectors,w:props.project.w,h:props.project.h,
      settings:props.seeding,probe:props.seeding?.source==="probes" ? props.point : null});
    return ()=>{worker.terminate();cancelAnimationFrame(frame);ctx.resetTransform();ctx.clearRect(0,0,target.width,target.height)};
  },[props.active,props.texture,vectors,data?.points,data?.cells,props.project.w,props.project.h,props.seeding,
    props.seeding?.source==="probes" ? props.point : null]);
  const resultLayer = useRef<ResultLayer | null>(null);
  const raster = useRef<FieldRaster | null>(null);
  useLayoutEffect(() => () => {raster.current?.dispose(); raster.current=null;}, []);
  const node = useRef<HTMLCanvasElement>(null),
    coords = useRef<HTMLSpanElement>(null);
  const pan = useRef<Point>([0, 0]),
    polygon = useRef<Point[]>([]);
  useLayoutEffect(() => {
    if (!props.active) {
      resultLayer.current = null;
      return;
    }
    const canvas = node.current!,
      ctx = canvas.getContext("2d")!;
    const {
      tool,
      view,
      data: modelData,
      fieldIndex,
      point,
      vertical,
      showMesh,
      snap,
      zoom,
      busy,
      probe,
      message,
    } = props;
    // Pointer moves edit a private draft. Commit just one undo entry on release.
    const p = structuredClone(props.project);
    let selected = props.selected;
    let boxStart: Point | null = null,
      end: Point | null = null,
      rotation = false,
      align: Point | null = null;
    let moving: number[] = [],
      hover = -1;
    const hit = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      return p.items.findLastIndex(
        (s) =>
          !s.hidden &&
          ctx.isPointInPath(path(s), (e.clientX - r.left) * devicePixelRatio, (e.clientY - r.top) * devicePixelRatio),
      );
    };
    const group = (id: number) =>
      p.items.flatMap((s, i) => (i === id || (s.group && s.group === p.items[id]?.group) ? [i] : []));

    if (tool !== "polygon") polygon.current = [];
    const vertices = polygon.current;
    let [panX, panY] = pan.current;
    let copyOnMove = false;
    let drag: Drag | null = null,
      width = 0,
      height = 0,
      scale = 1,
      cx = 0,
      cy = 0;
    const copy = structuredClone,
      round = (v: number) => +v.toFixed(7);
    const inDomain = ([x, y]: Point) => Math.abs(x) <= p.w / 2 && Math.abs(y) <= p.h / 2;
    const shape = () => (typeof selected === "number" ? p.items[selected] : undefined);
    function add(s: Shape) {
      if (p.items.length >= 24) return message("Use up to 24 shapes.");
      p.items.push(tidyShape(p, s));
      vertices.length = 0;
      props.commit(p, p.items.length - 1);
    }
    const px = (x: number) => cx + x * scale,
      py = (y: number) => cy - y * scale;
    let target: PolygonTarget | undefined;
    let pointerPosition: Point | undefined;
    function previewVertex(pos: Point, alt: boolean) {
      pointerPosition = pos;
      target = polygonTarget(p, vertices, pos, scale, snap && !alt ? gridStep()/5 : 0);
      coords.current!.textContent = target.point.map(v => v.toFixed(3)).join(", ") + " µm";
      return target.point;
    }
    function position(e: PointerEvent): Point {
      const bounds = canvas.getBoundingClientRect();
      const pos: Point = [(e.clientX - bounds.left - cx) / scale, (cy - e.clientY + bounds.top) / scale];
      if (tool === "polygon" && view === "design" && !drag) return previewVertex(pos, e.altKey);
      if (!snap || e.altKey || view !== "design" || (!drag && tool === "select")) return pos;
      const spacing = gridStep() / 5;
      return pos.map((x) => Math.round(x / spacing) * spacing) as Point;
    }
    function gridStep() {
      const step0 = 72 / scale,
        unit = 10 ** Math.floor(Math.log10(step0));
      return [1, 2, 5, 10].find((a) => a * unit >= step0)! * unit;
    }
    function path(s: Shape) {
      const g = new Path2D(),
        x = px(s.x),
        y = py(s.y),
        w = s.w * scale,
        h = s.h * scale;
      if (s.kind === "rectangle") g.rect(x - w / 2, y - h / 2, w, h);
      else if (s.kind === "polygon") {
        for (const [a, b] of s.points) g.lineTo(x + a * w, y - b * h);
        g.closePath();
      } else g.ellipse(x, y, w / 2, h / 2, 0, 0, 2 * Math.PI);
      return g;
    }
    function corners(s: Shape): Point[] {
      return [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => [s.x + (a * s.w) / 2, s.y + (b * s.h) / 2]);
    }
    let hoveredOutline:number[]|undefined;
    let hoveredEdge: Edge | undefined;
    function handles(s: Shape) {
      const edges: Edge[] = [];
      if (tool !== "select" || !props.context || props.measure || props.ids.length > 1 || s.locked || s.hidden) return edges;
      for (const sign of [-1, 1]) {
        const fixedDiameter = s.kind === "circle" && (s.bind?.w || s.bind?.h);
        if (!fixedDiameter && !s.bind?.w && !s.bind?.x && s.w * scale > 22)
          edges.push({ axis: "x", sign, x: s.x + sign * s.w / 2, y: s.y });
        if (!fixedDiameter && !s.bind?.h && !s.bind?.y && s.h * scale > 22)
          edges.push({ axis: "y", sign, x: s.x, y: s.y + sign * s.h / 2 });
      }
      return edges;
    }
    function outlineAt([x,y]:Point){
      const s=shape();
      if(!s||s.kind!=="polygon"||s.hidden||s.locked)return;
      const points=s.points.map(([u,v])=>[s.x+u*s.w,s.y+v*s.h]);
      const nearest=points.findIndex(([a,b])=>Math.hypot(x-a,y-b)*scale<8);
      if(nearest>=0)return [nearest];
      for(let i=0;i<points.length;i++){
        const [a,b]=points[i],j=(i+1)%points.length,[c,d]=points[j];
        const t=((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2);
        if(t>0&&t<1&&Math.hypot(a+t*(c-a)-x,b+t*(d-b)-y)*scale<5)return [i,j];
      }
    }
    function edgeAt([x, y]: Point) {
      const s = shape();
      if (!s) return;
      return handles(s).find(edge => {
        const dx = Math.abs(x - edge.x) * scale, dy = Math.abs(y - edge.y) * scale;
        if (Math.hypot(dx, dy) <= 7) return true;
        if (s.kind !== "rectangle") return false;
        return edge.axis === "x" ? dx < 4 && dy < s.h * scale / 2 - 9 : dy < 4 && dx < s.w * scale / 2 - 9;
      });
    }
    function segment(x: number, y: number, u: number, v: number) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      ctx.stroke();
    }
    const tints = view === "design" && !props.materialsOnly ? geometryColors(p) : undefined;
    const illustrated = p.flow?.bodyForces && !props.materialsOnly ? tunnelProfile(p.items) : undefined;
    function paintLayers() {
      // Paint each additive path through its subsequent cuts. Later unions
      // start a new contribution, so an earlier cut cannot eat a later union.
      let layer = 0;
      for (const [i, shape] of p.items.entries()) {
        if (shape.op === "layer") layer = i;
        if (p.items[layer].hidden || shape.hidden || (shape.op !== "layer" && shape.op !== "union")) continue;
        ctx.save();
        for (let j=i+1;j<p.items.length && p.items[j].op!=="layer";j++) {
          const tool=p.items[j];
          if (tool.hidden || tool.op==="union") continue;
          const clip=path(tool);
          if (tool.op==="subtract") {
            clip.rect(0,0,width,height);
            ctx.clip(clip,"evenodd");
          } else ctx.clip(clip);
        }
        ctx.fillStyle = tints?.[layer] ?? color(layer);
        const part = path(shape);
        ctx.fill(part);
        if (illustrated) {
          ctx.save();
          ctx.clip(part);
          ctx.translate(px(shape.x - shape.w / 2), py(shape.y + shape.h / 2));
          ctx.scale(shape.w * scale / 100, shape.h * scale / 100);
          paintPart(ctx, illustrated, shape.name);
          ctx.restore();
        }
        if (view === "design" && props.outlines) {
          // Stroke in paint order. Later solids occlude the underlying edges.
          // Keep the stroke in screen units and fade it on subpixel features.
          const span = Math.min(shape.w, shape.h) * scale;
          ctx.lineJoin = "round";
          ctx.lineWidth = Math.min(1.35, span * .17);
          ctx.strokeStyle = "rgba(10,26,44,.84)";
          ctx.stroke(part);
          // A cut edge belongs only to the material it actually removes.
          ctx.clip(part);
          for (let j=i+1;j<p.items.length && p.items[j].op!=="layer";j++) {
            const tool=p.items[j];
            if (!tool.hidden && tool.op!=="union") {
              ctx.lineWidth = Math.min(2.7, span * .34);
              ctx.stroke(path(tool));
            }
          }
        }
        ctx.restore();
      }
    }
    const colors = palettes[props.palette];
    const { low, high, log } = props;
    const floor = log ? Math.max(low, high * 1e-6) : low;
    const normalize = (v: number) => fraction(v,low,high,log);
    function shade(t: number) {
      const u = clamp(t, 0, 1) * (colors.length - 1),
        i = Math.min(Math.floor(u), colors.length - 2);
      return (
        "rgb(" +
        [1, 3, 5]
          .map((k) =>
            Math.round(
              parseInt(colors[i].slice(k, k + 2), 16) * (1 - u + i) +
                parseInt(colors[i + 1].slice(k, k + 2), 16) * (u - i),
            ),
          )
          .join(",") +
        ")"
      );
    }
    const field = view === "result" ? modelData?.fields[fieldIndex] : undefined;
    const vector = field && modelData && companionVector(modelData.fields.filter(f => f.planar), field.name);

    function paintMesh() {
      if (!modelData) return;
      const points = modelData.points.map(([x, y]): Point => [px(x), py(y)]);
      let corners: number[][] | undefined;
      if (field && recovered) {
        try {
          raster.current ??= new FieldRaster();
          corners = recovered;
          raster.current.draw(ctx,width,height,points,modelData.cells,corners,props.palette,low,high,log);
        } catch {
          corners = undefined;
          props.message("Smooth maps require WebGL 2. Showing raw elements.");
        }
      }
      ctx.lineWidth = field && showMesh ? props.meshWidth ?? .6 : .6;
      const meshColor = field ? (props.meshColor ?? "#b5d4ed") + Math.round(255*(props.meshOpacity ?? .6)).toString(16).padStart(2,"0") : "rgba(181,212,237,.45)";
      if (!corners || showMesh) modelData.cells.forEach(([a, b, c], i) => {
        const id = modelData.labels[i];
        ctx.fillStyle = field
          ? shade(normalize(field.values[i]))
          : id ? color(id - 1) : "#283b50";
        ctx.strokeStyle = field && !showMesh ? ctx.fillStyle : meshColor;
        ctx.beginPath();
        ctx.moveTo(...points[a]);
        ctx.lineTo(...points[b]);
        ctx.lineTo(...points[c]);
        ctx.closePath();
        if (!corners) ctx.fill();
        ctx.stroke();
      });
      if (view === "mesh") {
        // Draw last so the wireframe cannot cover subpixel slivers.
        ctx.beginPath();
        modelData.quality.forEach((value, i) => {
          if (value >= studyLimits.poorQuality) return;
          const [a, b, c] = modelData.cells[i];
          ctx.moveTo(...points[a]);
          ctx.lineTo(...points[b]);
          ctx.lineTo(...points[c]);
          ctx.closePath();
        });
        ctx.fillStyle = ctx.strokeStyle = "#ff4056";
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
      if (view === "mesh" && modelData.cells[props.selectedCell]) {
        const [a, b, c] = modelData.cells[props.selectedCell];
        ctx.beginPath();
        ctx.moveTo(...points[a]);
        ctx.lineTo(...points[b]);
        ctx.lineTo(...points[c]);
        ctx.closePath();
        ctx.fillStyle = "#ffbb55";
        ctx.fill();
        ctx.strokeStyle = "#142536";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      if (field) {
        const paintContours=()=>{
          if (props.contours && corners && high > low) {
            const values = levels(low, high, log, undefined, props.mapLayers?.intervals);
            const labels = new Map<number,Point>();
            ctx.beginPath();
            modelData.cells.forEach((tri,i)=>{
              const v = corners![i], min = Math.min(...v), max = Math.max(...v);
              const coordinates = tri.map(n=>points[n]);
              for (const iso of values) {
                if (min >= iso || max < iso) continue;
                const [a,b] = crossing(coordinates,v,iso);
                if (!b) continue;
                if (props.contourLabels && values.indexOf(iso)%2===0 && !labels.has(iso) && a[0]>56 && a[0]<width-56 && a[1]>32 && a[1]<height-90 &&
                    [...labels.values()].every(([x,y])=>Math.abs(a[0]-x)>83 || Math.abs(a[1]-y)>32)) {
                  labels.set(iso,[a[0],a[1]]);
                }
                ctx.moveTo(a[0],a[1]);
                ctx.lineTo(b[0],b[1]);
              }
            });
            ctx.strokeStyle="rgba(10,18,38,.48)";
            ctx.lineWidth=2;
            ctx.stroke();
            ctx.strokeStyle="rgba(255,255,255,.82)";
            ctx.lineWidth=.85;
            ctx.stroke();
            ctx.save();
            ctx.font="11px system-ui";
            ctx.textAlign="center";
            for(const [iso,[x,y]] of labels) {
              const text=formatQuantity(iso,field.unit,4);
              const w=ctx.measureText(text).width+10;
              ctx.fillStyle="#101826dd";
              ctx.beginPath();ctx.roundRect(x-w/2,y-9,w,18,4);ctx.fill();
              ctx.fillStyle="#fff";ctx.fillText(text,x,y+4);
            }
            ctx.restore();
          } else if (props.contours && high > low) {
            const edges = new Map<number, number>();
            ctx.strokeStyle = "rgba(16,24,39,.63)";
            ctx.lineWidth = 1;
            modelData.cells.forEach((cell, i) => {
              const band = Math.floor(clamp(normalize(field.values[i]), 0, 0.999999) * (props.mapLayers?.intervals??10));
              cell.forEach((a, k) => {
                const b = cell[(k + 1) % 3],
                  id = Math.min(a, b) * points.length + Math.max(a, b);
                if (edges.has(id) && edges.get(id) !== band) segment(...points[a], ...points[b]);
                edges.set(id, band);
              });
            });
          }
        };
        const paintInterfaces=()=>{
          if (props.outlines) {
            ctx.strokeStyle = "rgba(255,255,255,.58)";
            ctx.lineWidth = 1.15;
            const edges = new Map<number, number>();
            modelData.cells.forEach((cell, i) =>
              cell.forEach((a, k) => {
                const b = cell[(k + 1) % 3],
                  key = Math.min(a, b) * points.length + Math.max(a, b);
                if (edges.has(key) && edges.get(key) !== modelData.labels[i]) segment(...points[a], ...points[b]);
                edges.set(key, modelData.labels[i]);
              }),
            );
          }
        };
        const order=props.mapLayers?.contoursFirst===false ? ["interfaces","contours"] as const : ["contours","interfaces"] as const;
        for(const name of order){
          ctx.save();
          ctx.globalAlpha=props.mapLayers?.[name]??1;
          if(name==="interfaces") paintInterfaces();
          else paintContours();
          ctx.restore();
        }
      }
    }

    function paintAnnotations(layer: ResultLayer | null) {
      if (field) {
        ctx.strokeStyle = "rgba(255,255,255,.7)";
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 5]);
        const x = px(point?.[0] ?? 0),
          y = py(point?.[1] ?? 0);
        if (props.path) {
          ctx.setLineDash([]);
          ctx.lineWidth = 2;
          ctx.strokeStyle = "white";
          ctx.fillStyle = "#10223a";
          props.path.forEach(([a, b], i) => {
            if (i) segment(px(props.path![i - 1][0]), py(props.path![i - 1][1]), px(a), py(b));
            ctx.beginPath();
            ctx.arc(px(a), py(b), 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });
        } else if (props.profile && vertical) segment(x, py(-p.h / 2), x, py(p.h / 2));
        else if (props.profile) segment(px(-p.w / 2), y, px(p.w / 2), y);
        ctx.setLineDash([]);
      }
      if (props.vectors && vector?.planar && modelData) {
        const arrows = layer?.arrows ?? new Path2D();
        if (!layer?.arrows) {
          const maximum = vector.planar.reduce((peak,[x,y])=>Math.max(peak,Math.hypot(x,y)),0);
          const occupied = new Set<string>();
          const spacing = clamp(Math.sqrt(width*height/850),22,38);
          vector.planar.forEach(([u, v], i) => {
            const magnitude = Math.hypot(u, v);
            const length = (19 * magnitude) / maximum;
            if (!(length > 1) || !Number.isFinite(length)) return;
            const [a, b, c] = modelData.cells[i];
            const points = modelData.points;
            const x = (px(points[a][0]) + px(points[b][0]) + px(points[c][0])) / 3;
            const y = (py(points[a][1]) + py(points[b][1]) + py(points[c][1])) / 3;
            if(x < -12 || x > width+12 || y < -12 || y > height+12)return;
            const key = Math.floor(x / spacing) + "," + Math.floor(y / spacing);
            if (occupied.has(key)) return;
            occupied.add(key);
            // Canvas y increases downwards. Rotate the shaft and both wings in screen space.
            const dx = u / magnitude, dy = -v / magnitude;
            const endX = x + dx * length / 2, endY = y + dy * length / 2;
            const tip = Math.min(4.5, length * 0.55);
            arrows.moveTo(endX - dx * length, endY - dy * length);
            arrows.lineTo(endX, endY);
            for (const side of [-0.6, 0.6]) {
              arrows.moveTo(endX - tip * (dx + side * dy), endY - tip * (dy - side * dx));
              arrows.lineTo(endX, endY);
            }
          });
          if (layer) layer.arrows = arrows;
        }
        ctx.save();
        ctx.strokeStyle = "#fff";
        ctx.shadowColor = "#102335";
        ctx.shadowBlur = 2;
        ctx.lineWidth = 1.35;
        ctx.stroke(arrows);
        ctx.restore();
      }
      if (point && field && modelData) {
        ctx.save();
        const x=px(point[0]), y=py(point[1]);
        const cell=cellAt(modelData,point);
        if (cell>=0 && x>=0 && x<=width && y>=0 && y<=height) {
          const label=formatQuantity(field.values[cell],field.unit,5);
          ctx.font="500 12px system-ui";
          const w=ctx.measureText(label).width+16;
          const left=Math.max(0,Math.min(width-w,x+w+12>width?x-w-12:x+12));
          const top=Math.max(0,Math.min(height-24,y-12));
          ctx.fillStyle="rgba(20,22,26,.9)";
          ctx.beginPath();
          ctx.roundRect(left,top,w,24,5);
          ctx.fill();
          ctx.textAlign="left";
          ctx.textBaseline="middle";
          ctx.fillStyle="white";
          ctx.fillText(label,left+8,top+12);
        }
        ctx.shadowColor="#161821";
        ctx.shadowBlur=3;
        ctx.strokeStyle = "white";
        ctx.lineWidth = 1.5;
        segment(px(point[0]) - 8, py(point[1]), px(point[0]) + 8, py(point[1]));
        segment(px(point[0]), py(point[1]) - 8, px(point[0]), py(point[1]) + 8);
        ctx.restore();
      }
    }
    let highlighted: number[] = [];
    const markers = new Map<string, HTMLButtonElement>();
    let previewBoundary = "";
    const showConditions = view === "design" && (selected === "boundary" || selected === "physics");
    const fluxHandles: {x:number;y:number;edge:number;key:"heat"|"electric"}[]=[];
    let fluxDrag: {edge:number;key:"heat"|"electric";value:number;x:number;y:number;pointer:number}|undefined;
    function draw() {
      const ratio = Math.max(window.devicePixelRatio || 1, Number(canvas.dataset.captureRatio)||0);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (width < 1 || height < 1) return;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const css = getComputedStyle(canvas);
      const ink = (token: string) => css.getPropertyValue("--" + token).trim();
      const results = view === "result";
      if (props.paired) {
        pan.current = [0, 0];
        panX = 0;
        panY = 0;
      }
      const thumbnail = results && canvas.dataset.thumbnailColorbar !== undefined;
      const colorbar = !thumbnail || canvas.dataset.thumbnailColorbar === "true";
      const reserve = thumbnail ? 0 : inspectorInset(canvas);
      const side=canvas.closest(".swapped") ? -1 : 1;
      cx = (width + side*reserve) / 2 + 6 + panX;
      const bottomInset = thumbnail ? 0 : drawerInset(canvas);
      cy = (height-bottomInset) / 2 - (thumbnail ? (colorbar ? 27 : 6) : 15) + panY;
      // Keep fit bounds stable across tabs and clear of the desktop tool dock.
      const verticalInset = thumbnail ? (colorbar ? 128 : 86) : props.embedded ? 94 : 238;
      scale = Math.min((width - reserve - 86) / p.w, Math.max(64,height - bottomInset - verticalInset) / p.h) * zoom;
      scale = Math.max(0.0001, scale);
      const left = px(-p.w / 2),
        top = py(p.h / 2),
        w = p.w * scale,
        h = p.h * scale;
      const region = props.meshRegion === undefined ? undefined : p.items[props.meshRegion];
      if(region) positionRefinement(canvas,px(region.x),py(region.y+region.h/2)-14);
      transform.current={cx,cy,scale,width,height};
      const step = gridStep();
      // Keep one display-sized snapshot below the interactive overlays. Bypass
      // the cache during drags and high-resolution capture (32 MiB RGBA limit).
      const cacheable = vector?.planar && !drag && !canvas.dataset.captureRatio &&
        canvas.width * canvas.height <= 8 * 1024 * 1024;
      const key = [modelData, illustrated, fieldIndex, low, high, log, props.palette, props.smoothMap,
        showMesh, props.meshOpacity, props.meshColor, props.meshWidth, props.contours, props.contourLabels, props.mapLayers, props.outlines, props.grid,
        css.backgroundColor, ink("grid"), ink("axis"), width, height, ratio, cx, cy, scale, p.w, p.h];
      const previous = resultLayer.current;
      let layer = cacheable && previous && key.every((value, i) => previous.key[i] === value)
        ? previous : null;
      if (layer) {
        ctx.save();
        ctx.resetTransform();
        ctx.drawImage(layer.image, 0, 0);
        ctx.restore();
      } else {
        ctx.fillStyle = css.backgroundColor;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.font = "11px ui-monospace, Menlo, monospace";
      ctx.fillStyle = ink("mute");
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, w, h);
      ctx.clip();
      ctx.beginPath();
      ctx.rect(0, 0, width, height - (results && colorbar ? 42 : 0));
      ctx.clip();
      ctx.strokeStyle = ink("grid");
      ctx.lineWidth = 0.6;
      if (props.grid && !layer) {
        for (let i = -Math.floor((w / (2 * step * scale)) * 5); i <= Math.floor((w / (2 * step * scale)) * 5); i++) {
          const x = px((i * step) / 5);
          ctx.globalAlpha = i % 5 === 0 ? 1 : 0.46;
          segment(x, top, x, top + h);
        }
        for (let i = -Math.floor((h / (2 * step * scale)) * 5); i <= Math.floor((h / (2 * step * scale)) * 5); i++) {
          const y = py((i * step) / 5);
          ctx.globalAlpha = i % 5 === 0 ? 1 : 0.46;
          segment(left, y, left + w, y);
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = ink("axis");
        ctx.setLineDash([5, 4]);
        segment(cx, top, cx, top + h);
        segment(left, cy, left + w, cy);
        ctx.setLineDash([]);
      }
      if (view === "design" || (view === "mesh" && !modelData)) {
        paintLayers();
        if (props.labels) {
          ctx.font = "500 12px -apple-system,Arial,sans-serif";
          ctx.textAlign = "center";
          const used: number[][] = [];
          for (const [i, s] of p.items.entries()) {
            if (s.hidden || i === selected || s.op !== "layer") continue;
            const size = ctx.measureText(s.name).width + 16,
              x = px(s.x),
              y = py(s.y + s.h / 2) - 21;
            if (
              y - 12 < top ||
              x - size / 2 < left ||
              x + size / 2 > left + w ||
              used.some(([a, b, c]) => Math.abs(a - x) < (size + c) / 2 + 4 && Math.abs(b - y) < 25)
            )
              continue;
            used.push([x, y, size]);
            ctx.fillStyle = ink("panel");
            ctx.beginPath();
            ctx.roundRect(x - size / 2, y - 11, size, 22, 4);
            ctx.fill();
            ctx.fillStyle = ink("mute");
            ctx.fillText(s.name, x, y + 4);
          }
          ctx.font = "11px ui-monospace,Menlo,monospace";
        }
      } else if (!layer) {
        if (results && illustrated && modelData) paintLayers();
        paintMesh();
        if (cacheable) {
          const image = previous?.image ?? document.createElement("canvas");
          image.width = canvas.width;
          image.height = canvas.height;
          image.getContext("2d")!.drawImage(canvas, 0, 0);
          layer = { key, image };
        }
      }
      resultLayer.current = layer;
      if (field) paintAnnotations(layer);
      if (field && modelData && boundary && !thumbnail) {
        const points = modelData.points;
        ctx.save();
        ctx.beginPath();
        for (const edge of boundary) {
          const [ax,ay] = points[Math.floor(edge / points.length)];
          const [bx,by] = points[edge % points.length];
          ctx.moveTo(px(ax),py(ay));
          ctx.lineTo(px(bx),py(by));
        }
        ctx.lineCap = "round";
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "#101820";
        ctx.stroke();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
        ctx.restore();
      }
      const positions=modelData?.channel?.positions;
      if(field && positions){
        const index=Math.min(props.channelFrame??positions.length-1,positions.length-1);
        ctx.save();
        const detector=modelData?.channel?.detector;
        if(detector!==undefined){
          ctx.strokeStyle="#ffbd58";
          ctx.setLineDash([5,4]);
          ctx.lineWidth=1.5;
          segment(px(detector),top,px(detector),top+h);
          ctx.setLineDash([]);
        }
        const left = Math.floor(index);
        const ratio = index - left;
        const sheath = modelData?.channel?.sheath;
        if(sheath){
          ctx.strokeStyle="#2de4d8";
          ctx.fillStyle="#86fff4";
          ctx.lineWidth=1.5;
          for(const [i,[x,y]] of sheath[left].entries()){
            ctx.beginPath();
            for(let t=0;t<=left;t++) ctx.lineTo(px(sheath[t][i][0]),py(sheath[t][i][1]));
            ctx.stroke();
            if(Math.abs(x-p.w/2)<p.w*1e-8)continue;
            ctx.beginPath();
            ctx.arc(px(x),py(y),2.6,0,Math.PI*2);
            ctx.fill();
          }
        }
        for(const [i,position] of positions[left].entries()){
          const next = positions[Math.ceil(index)][i];
          const x = position[0] + ratio * (next[0] - position[0]);
          const y = position[1] + ratio * (next[1] - position[1]);
          if(index<(modelData?.channel?.release?.[i]??0))continue;
          ctx.beginPath();
          for(let t=0;t<=index;t++){
            const [u,v]=positions[t][i];
            ctx.lineTo(px(u),py(v));
          }
          if (ratio) ctx.lineTo(px(x),py(y));
          ctx.lineWidth=1.2;
          ctx.strokeStyle=p.flow?.focusing?"#ffbb51":"rgba(255,255,255,.62)";
          ctx.stroke();
          if(Math.abs(x-p.w/2)<p.w*1e-8)continue;
          ctx.beginPath();
          ctx.arc(px(x),py(y),3.7,0,Math.PI*2);
          ctx.fillStyle="#fff";
          ctx.fill();
          ctx.lineWidth=1.5;
          ctx.strokeStyle="#091728";
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
      ctx.strokeStyle = ink("axis");
      ctx.lineWidth = 1;
      ctx.strokeRect(left, top, w, h);
      ctx.textAlign = "center";
      for (let i = -Math.floor(p.w / 2 / step); i <= Math.floor(p.w / 2 / step); i++)
        ctx.fillText(numeric(i * step), px(i * step), top + h + 17);
      ctx.textAlign = "right";
      for (let i = -Math.floor(p.h / 2 / step); i <= Math.floor(p.h / 2 / step); i++)
        ctx.fillText(numeric(i * step), left - 7, py(i * step) + 4);
      ctx.textAlign = "center";
      ctx.fillText("x (µm)", cx, top + h + 34);
      ctx.textAlign = "left";
      const dimensions = p.w + " × " + p.h + " µm";
      const fits = ctx.measureText("y (µm)").width + ctx.measureText(dimensions).width + 10 <= w;
      ctx.fillText("y (µm)", left, top - 12);
      ctx.textAlign = "right";
      ctx.fillText(dimensions, left + w, top - (fits ? 12 : 29));
      if (view === "design") {
        if (hover >= 0 && p.items[hover] && !drag && !boxStart) {
          ctx.strokeStyle = ink("ink");
          ctx.lineWidth = 1.5;
          ctx.stroke(path(p.items[hover]));
        }
        ctx.lineWidth = 1;
        ctx.strokeStyle = ink("blue");
        for (const i of props.ids) if (p.items[i] && !p.items[i].hidden) ctx.stroke(path(p.items[i]));
        if (highlighted.length) {
          ctx.save();
          ctx.lineWidth = 3;
          ctx.strokeStyle = ink("ink");
          for (const i of highlighted) {
            if (i === -1) ctx.strokeRect(left, top, w, h);
            else if (p.items[i] && !p.items[i].hidden) ctx.stroke(path(p.items[i]));
          }
          ctx.restore();
        }
        ctx.setLineDash([4, 4]);
        for (const [x, y] of [...(p.guides ?? []), ...(align ? [align] : [])]) {
          if (Number.isFinite(x)) segment(px(x), top, px(x), top + h);
          if (Number.isFinite(y)) segment(left, py(y), left + w, py(y));
        }
        ctx.setLineDash([]);
        if (boxStart && end) {
          const [x, y] = boxStart,
            [a, b] = end;
          if (props.measure) {
            segment(px(x), py(y), px(a), py(b));
            ctx.fillStyle = ink("blue");
            ctx.fillText(numeric(Math.hypot(a - x, b - y)) + " µm", px(a), py(b) - 10);
          } else {
            ctx.fillStyle = "#63b5ff24";
            ctx.fillRect(px(x), py(y), px(a) - px(x), py(b) - py(y));
            ctx.strokeRect(px(x), py(y), px(a) - px(x), py(b) - py(y));
          }
        }
        if (selected === "boundary" && props.face >= 0) {
          ctx.lineWidth = 4;
          ctx.strokeStyle = "#f2ae50";
          const f = props.face;
          if (f < 2) segment(left + f * w, top, left + f * w, top + h);
          else segment(left, top + (3 - f) * h, left + w, top + (3 - f) * h);
        }
      }
      if (tool !== "polygon" && !props.materialsOnly && view === "design" && shape() && !shape()?.hidden && !shape()?.locked) {
        const s = shape()!;
        ctx.strokeStyle = ink("blue");
        ctx.lineWidth = 1.5;
        ctx.stroke(path(s));
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        ctx.strokeRect(px(s.x - s.w / 2), py(s.y + s.h / 2), s.w * scale, s.h * scale);
        ctx.setLineDash([]);
        if (s.kind !== "circle") {
          const x = px(s.x),
            y = py(s.y + s.h / 2) - 42;
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.strokeStyle = ink("blue");
          ctx.stroke();
        }
        const highlighted=drag?.handles??hoveredOutline;
        if(s.kind==="polygon"&&highlighted&&highlighted.every(i=>i<s.points.length)){
          const [[a,b],second]=highlighted.map(i=>[s.x+s.w*s.points[i][0],s.y+s.h*s.points[i][1]]);
          ctx.save();
          if(second){
            ctx.lineWidth=3;
            segment(px(a),py(b),px(second[0]),py(second[1]));
          }
          const text=(second?numeric(Math.hypot(second[0]-a,second[1]-b),5):numeric(a,4)+", "+numeric(b,4))+" µm";
          ctx.font="12px system-ui";
          const width=ctx.measureText(text).width;
          const x=px(second?(a+second[0])/2:a)-width/2,y=py(second?(b+second[1])/2:b)-15;
          ctx.fillStyle=ink("panel");ctx.fillRect(x-5,y-14,width+10,20);
          ctx.fillStyle=ink("blue");ctx.textAlign="left";ctx.fillText(text,x,y);
          ctx.restore();
        }
        if(s.kind==="polygon")s.points.forEach(([u,v],i)=>{
          ctx.fillStyle=ink(highlighted?.includes(i)?"blue":"panel");
          ctx.beginPath();
          ctx.arc(px(s.x+u*s.w),py(s.y+v*s.h),4,0,Math.PI*2);
          ctx.fill();ctx.stroke();
        });
        const activeEdge = drag?.edge ?? hoveredEdge;
        for (const edge of handles(s)) {
          const active = edge.axis === activeEdge?.axis && edge.sign === activeEdge.sign;
          const horizontal = edge.axis === "x";
          const x = px(edge.x), y = py(edge.y);
          ctx.lineWidth = active ? 3 : 1.5;
          if (active && s.kind === "rectangle") {
            if (horizontal) segment(x, py(s.y - s.h / 2), x, py(s.y + s.h / 2));
            else segment(px(s.x - s.w / 2), y, px(s.x + s.w / 2), y);
          }
          ctx.fillStyle = ink(active ? "blue" : "panel");
          ctx.beginPath();
          ctx.roundRect(x - (horizontal ? 3 : 6), y - (horizontal ? 6 : 3), horizontal ? 6 : 12, horizontal ? 12 : 6, 3);
          ctx.fill();
          ctx.stroke();
        }
        ctx.lineWidth = 1;
        for (const [x, y] of corners(s)) {
          ctx.fillStyle = ink("panel");
          ctx.fillRect(px(x) - 4, py(y) - 4, 8, 8);
          ctx.strokeRect(px(x) - 4, py(y) - 4, 8, 8);
        }
      }
      if (view === "design" && drag?.draft) {
        ctx.fillStyle = "#5aa9f577";
        ctx.fill(path(drag.draft));
        ctx.strokeStyle = ink("blue");
        ctx.stroke(path(drag.draft));
      }
      if (tool === "polygon" && view === "design") {
        ctx.save();
        ctx.lineWidth = 2;
        ctx.strokeStyle = ctx.fillStyle = ink("blue");
        ctx.beginPath();
        for (const [x,y] of vertices) ctx.lineTo(px(x),py(y));
        ctx.stroke();
        for (const [x,y] of vertices) ctx.fillRect(px(x)-3, py(y)-3, 6, 6);
        if (vertices.length >= 3) {
          ctx.beginPath();
          ctx.arc(px(vertices[0][0]), py(vertices[0][1]), 7, 0, 2*Math.PI);
          ctx.stroke();
        }
        if (target && inDomain(target.point)) {
          const x = px(target.point[0]), y = py(target.point[1]);
          const last = vertices.at(-1);
          if (last) {
            ctx.setLineDash([5,4]);
            segment(px(last[0]),py(last[1]),x,y);
            ctx.setLineDash([]);
          }
          const accent = target.kind === "close" ? "#32d7a0" : "#ffb14e";
          ctx.strokeStyle = accent;
          ctx.lineWidth = target.kind === "guide" ? 1.5 : 3;
          if (target.kind === "guide") ctx.setLineDash([5,4]);
          for (const [a,b] of target.lines ?? []) segment(px(a[0]),py(a[1]),px(b[0]),py(b[1]));
          if (target.rim) ctx.stroke(path(target.rim));
          ctx.setLineDash([]);
          if (target.kind === "edge") {
            const markers: Point[] = [];
            for (const [a,b] of target.lines ?? []) markers.push(a, [(a[0]+b[0])/2,(a[1]+b[1])/2], b);
            if (target.rim) {
              const {x,y,w,h} = target.rim;
              markers.push([x,y], [x-w/2,y], [x+w/2,y], [x,y-h/2], [x,y+h/2]);
            }
            ctx.lineWidth = 1.5;
            ctx.fillStyle = ink("area");
            for (const [a,b] of markers) {
              ctx.fillRect(px(a)-3,py(b)-3,6,6);
              ctx.strokeRect(px(a)-3,py(b)-3,6,6);
            }
          }
          const precise = target.kind !== "grid" && target.kind !== "free";
          ctx.beginPath();
          ctx.arc(x,y,precise ? 7 : 4,0,2*Math.PI);
          ctx.fillStyle = ink("area");
          ctx.fill();
          ctx.strokeStyle = precise ? accent : ink("blue");
          ctx.lineWidth = 2;
          ctx.stroke();
          if (precise) {
            ctx.fillStyle = accent;
            ctx.fillRect(x-2,y-2,4,4);
          }
        }
        ctx.restore();
      }
      if (results && modelData && !props.embedded) {
        const field = modelData.fields[fieldIndex],
          lo = floor,
          hi = high;
        if (props.scaleBar && width>255) {
          const target = Math.min(width*.22,110)/scale;
          const decade = 10 ** Math.floor(Math.log10(target));
          const length = (target/decade >= 5 ? 5 : target/decade >= 2 ? 2 : 1)*decade;
          const start = width-48-length*scale;
          const barY = height - (colorbar ? 49 : 14);
          ctx.save();
          ctx.strokeStyle = ctx.fillStyle = ink("ink");
          ctx.lineWidth=1.5;
          segment(start,barY,width-48,barY);
          for (const x of [start,width-48]) segment(x,barY-4,x,barY+4);
          ctx.textAlign="right";
          ctx.fillText(numeric(length)+" µm",start-7,barY+4);
          ctx.restore();
        }
        if (colorbar) {
          // Keep the exported legend within the width covered by the live controls.
          const legendWidth=width-reserve;
          ctx.save();
          if(side>0)ctx.translate(reserve,0);
          const grad = ctx.createLinearGradient(46, 0, legendWidth - 46, 0);
          colors.forEach((v, i) => grad.addColorStop(i / (colors.length - 1), v));
          ctx.fillStyle = lo === hi ? shade(0.5) : grad;
          ctx.fillRect(46, height - 31, legendWidth - 92, 8);
          ctx.fillStyle = ink("mute");
          ctx.textAlign = "left";
          const ticks = displayRange(lo,hi,field.unit);
          ctx.fillText((floor > low || field.values.some(v=>v<lo) ? "≤" : "") + numeric(ticks.low), 46, height - 6);
          ctx.textAlign = "right";
          ctx.fillText((field.values.some(v=>v>hi) ? "≥" : "") + numeric(ticks.high), legendWidth - 46, height - 6);
          ctx.textAlign = "center";
          ctx.fillText((log ? "log · " : "") + ticks.unit, legendWidth / 2, height - 6);
          ctx.restore();
        }
      }
      fluxHandles.length=0;
      if (showConditions) {
        const edges = [
          [left, top, left, top + h],
          [left + w, top, left + w, top + h],
          [left, top + h, left + w, top + h],
          [left, top, left + w, top],
        ];
        ctx.font = "11px ui-monospace,Menlo,monospace";
        edges.forEach(([a, b, c, d], i) => {
          const labels: [string, string][] = [];
          const kind = p.analysis?.kind;
          if (kind === "acoustic" || kind === "ultrasound" || kind === "resonance") {
            if (i === 0 && kind !== "resonance") labels.push(["Drive pressure", "≋  " + numeric(p.analysis!.options.pressure ?? 1) + " Pa"]);
            if (i === 1 && kind === "acoustic") labels.push(["Radiating outlet", p.analysis!.options.radiating ? "Radiation →" : "Rigid wall"]);
            if (kind === "resonance" && i === 3) labels.push(["Frequency","Rigid cavity"]);
          } else if (p.flow) {
            if (i === 0) {
              const flow = p.flow;
              labels.push(flow.focusing ? ["Sample flow","Sample →"] : flow.turbulent ? ["Friction Re","Mean flow →"] :
                ["Left inlet",formatQuantity(flow.speed,"mm/s",5)]);
              if (!flow.turbulent && !flow.focusing) {
                ctx.strokeStyle = ink("blue");
                ctx.lineWidth = 1.8;
                for (let j = 1; j < 8; j++) {
                  const f = j / 8, y = b + (d-b)*f, tip = a + Math.min(w*.2,55)*4*f*(1-f);
                  segment(a,y,tip,y);
                  segment(tip-4,y-3,tip,y);
                  segment(tip-4,y+3,tip,y);
                }
              }
            } else if (i === 1 && !p.flow.turbulent) labels.push(["Right outlet","Outlet →"]);
            else if (p.flow.focusing && i > 1) labels.push(i === 2 ? ["Lower sheath","↑ Lower sheath"] : ["Upper sheath","↓ Upper sheath"]);
          }
          let missing = false;
          for (const key of ["electric", "heat"] as const) {
            if (key === "heat" ? !p.physics.heat : p.physics.electric === "off") continue;
            const condition = p.bc[key][i];
            if (!(key === "heat" && p.transient) && !p.bc[key].some((b) => b.type === "fixed" || (key === "heat" && b.type === "film" && b.value > 0))) {
              missing = true;
              if (condition.type === "free") labels.push([key+"-"+i, key === "heat" ? "Set sink" : "Set voltage"]);
            }
            if (key === "electric" && p.physics.electric === "current" && condition.type === "fixed") {
              const opposite = p.bc.electric[i ^ 1];
              if (opposite.type === "fixed" && opposite.value !== condition.value &&
                  p.bc.electric.filter(bc=>bc.type!=="free").length===2) {
                // Indicate DC polarity at opposed terminals, without predicting local current density.
                ctx.save();
                ctx.strokeStyle = ink("blue");
                ctx.lineWidth = 1.8;
                ctx.translate(a+(c-a)*.22,b+(d-b)*.22);
                ctx.rotate([0,Math.PI,-Math.PI/2,Math.PI/2][i]+(condition.value<opposite.value?Math.PI:0));
                segment(-12,0,12,0);
                segment(6,-4,12,0);
                segment(6,4,12,0);
                ctx.restore();
              }
            }
            if (condition.type === "flux") {
              const direction = Math.sign(condition.value);
              ctx.strokeStyle = "#ffb467";
              ctx.lineWidth = 1.6;
              const shared=p.physics.heat && p.physics.electric!=="off" &&
                p.bc.electric[i].type==="flux" && p.bc.heat[i].type==="flux";
              for (const fraction of shared ? [key==="heat"?.24:.76] : [.24,.76]) {
                ctx.save();
                const x=a+(c-a)*fraction, y=b+(d-b)*fraction;
                fluxHandles.push({x,y,key,edge:i});
                ctx.translate(x,y);
                ctx.beginPath();ctx.arc(0,0,4,0,2*Math.PI);ctx.fillStyle="#ffb467";ctx.fill();
                if(!direction){ctx.restore();continue}
                ctx.rotate([0, Math.PI, -Math.PI / 2, Math.PI / 2][i] + (direction < 0 ? Math.PI : 0));
                segment(-12, 0, 12, 0);
                segment(7, -4, 12, 0);
                segment(7, 4, 12, 0);
                ctx.restore();
              }
            }
            const field = key+"-"+i;
            if (condition.type === "fixed") labels.push([field, numeric(condition.value) + (key === "heat" ? " K" : " V")]);
            else if (condition.type === "film") labels.push([field,"h " + numeric(condition.value) + " · " + numeric(condition.ambient) + " K"]);
            else if (condition.type === "flux") labels.push([field,numeric(condition.value) + (key === "heat" ? " W/m²" : p.physics.electric === "static" ? " C/m²" : " A/m²")]);
            else if (!missing && key === "heat") labels.push([field,"Insulated"]);
          }
          if (p.physics.optical && (i === 0 || i === 2))
            labels.push([i === 0 ? "Left" : "Bottom",(i === 0 ? p.bc.left : p.bc.bottom) === "magnetic" ? "PMC" : "PEC"]);
          const hot = previewBoundary !== "" && (labels.some(([key]) => key === previewBoundary) ||
            previewBoundary === "electric-"+i || previewBoundary === "heat-"+i);
          if (!labels.length && !hot && !p.physics.optical) return;
          const color = hot ? "#ffac58" : missing ? "#ff7169" : i === props.face ? "#e29435" : ink("blue");
          ctx.strokeStyle = color;
          ctx.lineWidth = hot ? 6 : 2;
          segment(a,b,c,d);
          if (!labels.length && p.physics.optical) {
            ctx.fillStyle = ink("mute");
            ctx.textAlign = "center";
            ctx.fillText("PEC", (a+c)/2 - (i===1 ? 18 : 0), (b+d)/2 + (i===3 ? 15 : 0));
          }
          labels.forEach(([field,text], index) => {
            let marker = markers.get(field);
            if (!marker) {
              marker = boundaryButton(text, field, () => {
                props.revealPhysics?.();
                if (!p.analysis && !p.flow) props.edge(i);
              });
              marker.setAttribute("aria-label", "Inspect " + (field.startsWith("electric-") || field.startsWith("heat-")
                ? field.split("-")[0]+" on "+["left","right","bottom","top"][i] : field));
              marker.dataset.help = marker.getAttribute("aria-label")!;
              canvas.parentElement!.appendChild(marker);
              markers.set(field, marker);
            }
            marker.textContent = text;
            marker.toggleAttribute("data-highlight",field===previewBoundary);
            marker.style.color = color;
            const offset = (index-(labels.length-1)/2);
            const x = (a+c)/2 + (i<2 ? (i===0?1:-1)*(marker.offsetWidth/2+7) : offset*108);
            const y = (b+d)/2 + (i<2 ? offset*32 : i===2 ? -20 : 20);
            marker.style.left = canvas.offsetLeft + x + "px";
            marker.style.top = canvas.offsetTop + y + "px";
            marker.hidden = x<0 || x>width || y<0 || y>height;
          });
        });
      }
      if (tool !== "polygon" && !props.materialsOnly && view === "design" && ((shape() && !shape()?.hidden) || drag?.draft)) {
        const obj = (drag?.draft ?? shape())!;
        const y = py(obj.y + obj.h / 2) - 14;
        const x = px(obj.x),
          half = (obj.w * scale) / 2;
        ctx.textAlign = "center";
        ctx.font = "11px ui-monospace,Menlo,monospace";
        ctx.fillStyle = ctx.strokeStyle = ink("blue");
        ctx.lineWidth = 1;
        if (half > 21 && y > 20) {
          segment(x - half, y, x + half, y);
          segment(x - half, y - 4, x - half, y + 4);
          segment(x + half, y - 4, x + half, y + 4);
          ctx.fillText(numeric(obj.w) + " µm", x, y - 6);
        }
        if (obj.h * scale > 24 && x + half + 57 < width) {
          ctx.textAlign = "left";
          const text = numeric(obj.h) + " µm";
          const tx = x + half + 10,
            ty = py(obj.y);
          ctx.fillStyle = ink("area");
          ctx.fillRect(tx - 3, ty - 8, ctx.measureText(text).width + 6, 16);
          ctx.fillStyle = ink("blue");
          ctx.fillText(text, tx, ty + 4);
        }
      }
      canvas.style.cursor = tool === "pan" ? "grab" :
        view === "result" ? (props.placingProbe || props.path ? "crosshair" : "default") :
        tool === "select" && view === "design" ? "default" : "crosshair";
    }
    function finishPolygon() {
      if (vertices.length < 3) return message("Place at least three vertices.");
      const bounds=polygonBounds(vertices);
      if(!bounds)return message("Use a convex polygon in perimeter order. Backspace removes a vertex.");
      add(item(p,"polygon",bounds.x,bounds.y,bounds.w,bounds.h,bounds.points));
    }
    canvas.oncontextmenu = (e) => {
      e.preventDefault();
      const i = hit(e);
      if (view === "design" && i >= 0 && !busy && props.context) {
        if (!props.ids.includes(i)) props.pick([i], false);
        props.context(e.clientX, e.clientY);
      }
    };
    const unbindDrop = props.materialsOnly && props.dropMaterial ? bindMaterialDrop(canvas,event=>{
      const index=hit(event);
      return p.items[index]?.op==="layer" && !p.items[index].locked ? index : undefined;
    },props.dropMaterial) : undefined;
    canvas.ondblclick = (e) => {
      if (tool !== "select" || props.materialsOnly || view !== "design" || !shape() || shape()!.locked) return;
      const r = canvas.getBoundingClientRect(),
        s = shape()!;
      const key = e.clientY - r.top < py(s.y + s.h / 2) || s.kind === "circle" ? "w" : "h";
      if (s.bind?.[key]) return message("Edit the bound parameter to change this dimension.");
      props.editDimension(key, e.clientX, e.clientY);
    };
    canvas.onpointerdown = (e) => {
      copyOnMove = false;
      if (!props.paired && (tool === "pan" || (zoom > 1 && (e.button === 1 || (e.shiftKey && view !== "design"))))) {
        canvas.setPointerCapture(e.pointerId);
        drag = { pan: true, x: e.clientX - panX, y: e.clientY - panY };
        return;
      }
      if (e.button !== 0 || busy) return;
      const [x, y] = position(e);
      if (view === "result") {
        if (inDomain([x, y])) {
          if (point && !props.reference && !props.path && Math.hypot(x-point[0],y-point[1])*scale<=12) {
            movingProbe.current=e.pointerId;
            canvas.setPointerCapture(e.pointerId);
          } else if (props.placingProbe) {
            probe([x, y]);
          } else if (props.path) {
            if (props.path.length >= 256) return message("Profile limit reached. Restart the path to draw another.");
            const last = props.path.at(-1);
            if (!last || Math.hypot(last[0] - x, last[1] - y) * scale >= 2) props.drawPath([...props.path, [x, y]]);
          } else if(modelData && !props.reference){
            const cell=cellAt(modelData,[x,y]);
            if(cell>=0)props.selectRegion(modelData.labels[cell]);
          }
        }
        return;
      }
      if (view === "mesh" && modelData) {
        props.inspect(cellAt(modelData, [x, y]));
        return;
      }
      if (view !== "design" || tool === "pan") return;
      const handle=fluxHandles.find(h=>Math.hypot(px(x)-h.x,py(y)-h.y)<14);
      if(handle){
        canvas.setPointerCapture(e.pointerId);
        fluxDrag={...handle,x:e.clientX,y:e.clientY,value:p.bc[handle.key][handle.edge].value,pointer:e.pointerId};
        return;
      }
      if (props.materialsOnly) {
        const index = hit(e);
        props.pick(index < 0 ? [] : [index], e.shiftKey);
        return;
      }
      if (tool === "select") {
        const handles=outlineAt([x,y]);
        if(handles&&!props.measure&&!e.shiftKey&&!e.altKey&&!e.metaKey&&!e.ctrlKey){
          const original=copy(shape()!);
          if(Object.values(original.bind??{}).some(Boolean))return message("Release the polygon dimensions before changing its outline.");
          moving=[];copyOnMove=false;
          canvas.setPointerCapture(e.pointerId);
          drag={x,y,handles,original};
          return;
        }
        const edge = edgeAt([x, y]);
        if (edge && !e.shiftKey && !e.altKey) {
          canvas.setPointerCapture(e.pointerId);
          moving = [];
          drag = { edge, x, y, original: copy(shape()!) };
          return;
        }
        const d = [Math.abs(x + p.w / 2), Math.abs(x - p.w / 2), Math.abs(y + p.h / 2), Math.abs(y - p.h / 2)];
        if (
          !props.measure &&
          Math.min(...d) * scale < 7 &&
          Math.abs(x) <= p.w / 2 + 7 / scale &&
          Math.abs(y) <= p.h / 2 + 7 / scale
        ) {
          props.edge(d.indexOf(Math.min(...d)));
          return;
        }
        if (props.measure) {
          canvas.setPointerCapture(e.pointerId);
          boxStart = [x, y];
          return;
        }
      }
      if (selected === "physics" || selected === "boundary") return;
      if (tool === "polygon") {
        if (!inDomain([x, y])) return;
        if (target?.kind === "close") return finishPolygon();
        if (vertices.some(([u,v]) => u === round(x) && v === round(y))) return;
        vertices.push([round(x), round(y)]);
        target = undefined;
        if (vertices.length === 16) finishPolygon();
        draw();
        return;
      }
      if (tool !== "select" && !inDomain([x, y])) return;
      canvas.setPointerCapture(e.pointerId);
      if (tool !== "select") {
        drag = { x, y, kind: tool };
        return;
      }
      if (shape() && !shape()!.locked && !shape()!.hidden) {
        const s = shape()!;
        const dimension =
          s.w * scale > 42 &&
          Math.abs(x - s.x) * scale < Math.min(40, (s.w * scale) / 2) &&
          Math.abs((y - s.y - s.h / 2) * scale - 20) < 9
            ? "w"
            : s.h * scale > 24 && Math.abs(y - s.y) * scale < 11 && Math.abs((x - s.x - s.w / 2) * scale - 35) < 24
              ? "h"
              : null;
        if (dimension) {
          if (s.bind?.[dimension] || (s.kind === "circle" && s.bind?.w))
            return message("Edit the bound parameter to change this dimension.");
          drag = { dimension, x, y, original: copy(s) };
          return;
        }
        if (s.kind !== "circle" && Math.hypot((s.x - x) * scale, (s.y + s.h / 2 - y) * scale + 42) < 10) {
          rotation = true;
          drag = { x, y, original: copy(s) };
          return;
        }
        const v = corners(shape()!),
          index = v.findIndex(([a, b]) => Math.hypot(a - x, b - y) * scale < 11);
        if (index !== -1 && (e.metaKey || e.ctrlKey)) {
          drag = { x, y, corner: v[(index + 2) % 4], original: copy(shape()) };
          return;
        }
      }
      const index = hit(e);
      if (index < 0) {
        if (
          shape() &&
          (Math.abs((y - shape()!.y - shape()!.h / 2) * scale - 20) < 11 ||
            (Math.abs((x - shape()!.x - shape()!.w / 2) * scale - 32) < 28 && Math.abs(y - shape()!.y) * scale < 12))
        )
          return;
        boxStart = [x, y];
        return;
      }
      if (e.shiftKey) {
        props.pick(group(index), true);
        return;
      }
      copyOnMove = e.altKey && p.items[index].op === "layer";
      selected = index;
      moving = props.ids.includes(index) ? props.ids : group(index);
      if (moving.some((i) => p.items[i].locked)) {
        props.pick(moving, false);
        return;
      }
      if (shape()) {
        const grid = gridStep() / 5;
        drag = {
          x: snap && !e.altKey ? Math.round(x / grid) * grid : x,
          y: snap && !e.altKey ? Math.round(y / grid) * grid : y,
          original: copy(shape()),
        };
      }
    };
    function box(a: number, b: number, x: number, y: number, kind: Kind) {
      let w = Math.abs(x - a),
        h = Math.abs(y - b);
      if (kind === "circle") w = h = Math.min(w, h);
      return { x: a + (Math.sign(x - a) * w) / 2, y: b + (Math.sign(y - b) * h) / 2, w, h };
    }
    let previewFrame = 0;
    canvas.onlostpointercapture = () => { movingProbe.current=null };
    canvas.onpointermove = (e) => {
      const location = position(e);
      if (fluxDrag?.pointer===e.pointerId) {
        const {edge,key,x,y,value}=fluxDrag;
        const inward=[e.clientX-x,x-e.clientX,y-e.clientY,e.clientY-y][edge];
        const next=value+(Math.abs(value)||1)*inward/60;
        if(Number.isFinite(next))p.bc[key][edge].value=inward===0?value:+next.toPrecision(6);
        canvas.style.cursor="grabbing";
        draw();
        return;
      }
      if (fluxHandles.some(h=>Math.hypot(px(location[0])-h.x,py(location[1])-h.y)<14)){
        canvas.style.cursor="grab";
        return;
      }
      if (movingProbe.current===e.pointerId) {
        if (view==="result" && !busy && modelData && inDomain(location) && cellAt(modelData,location)>=0) probe(location);
        canvas.style.cursor="grabbing";
        return;
      }
      if (view==="result" && point && !props.reference && !props.path &&
          Math.hypot(location[0]-point[0],location[1]-point[1])*scale<=12) {
        canvas.style.cursor="grab";
        return;
      }
      if (view==="result" && !drag) canvas.style.cursor=props.placingProbe || props.path ? "crosshair" : "default";
      if (tool === "polygon" && !drag && view === "design") {
        if (!previewFrame) previewFrame = requestAnimationFrame(() => {
          previewFrame = 0;
          draw();
        });
        return;
      }
      if (boxStart) {
        end = location;
        draw();
        return;
      }
      if (!drag && view === "design" && tool === "select") {
        const i = hit(e),
          s = p.items[i];
        canvas.style.cursor = props.measure ? "crosshair" : s ? (s.locked ? "not-allowed" : "move") : "default";
        canvas.title = s
          ? s.name + " · " + s.w + " × " + s.h + " µm · " + (s.mat.tensor ? "tensor" : "n " + numeric(s.mat.n))
          : "";
        const outline=e.shiftKey||e.altKey||props.measure?undefined:outlineAt(location);
        if(String(outline)!==String(hoveredOutline)){
          hoveredOutline=outline;
          draw();
        }
        if(outline){
          canvas.style.cursor="grab";
          canvas.title=outline.length===1?"Drag vertex":"Drag polygon edge";
        }
        const edge = outline||e.shiftKey || e.altKey ? undefined : edgeAt(location);
        if (i !== hover || edge?.axis !== hoveredEdge?.axis || edge?.sign !== hoveredEdge?.sign) {
          hoveredEdge = edge;
          hover = i;
          draw();
          canvas.style.cursor = s ? (s.locked ? "not-allowed" : "move") : "default";
        }
        if (edge) {
          canvas.style.cursor = edge.axis === "x" ? "ew-resize" : "ns-resize";
          canvas.title = "Drag this edge to resize. The opposite edge stays fixed.";
        }
      }
      coords.current!.textContent = location.map((v) => v.toFixed(3)).join(", ") + " µm";
      if (field && modelData) {
        const i=!drag && inDomain(location)?cellAt(modelData,location):-1;
        const coordsText=coords.current!.textContent;
        coords.current!.textContent="";
        if(i<0)sampleAt(canvas);
        else {
          const label=p.items[modelData.labels[i]-1]?.name??"Background";
          const readout=[field,...(vector && vector!==field?[vector]:[])].map(f=>f.name+" "+formatQuantity(f.values[i],f.unit,5));
          sampleAt(canvas,[label,...readout,coordsText].join(" · "),field.values[i],location);
        }
      }
      if (!drag) return;
      if (drag.pan) {
        panX = clamp(e.clientX - drag.x, (-p.w * scale) / 2, (p.w * scale) / 2);
        panY = clamp(e.clientY - drag.y, (-p.h * scale) / 2, (p.h * scale) / 2);
        draw();
        return;
      }
      const x = clamp(location[0], -p.w / 2, p.w / 2),
        y = clamp(location[1], -p.h / 2, p.h / 2);
      if (drag.kind) {
        drag.draft = { ...item(p, drag.kind, 0, 0, 1, 1), ...box(drag.x, drag.y, x, y, drag.kind) };
      } else {
        const s = drag.original!;
        if(drag.handles){
          const step=snap&&!e.altKey?gridStep()/5:0;
          const quantize=(v:number)=>step?Math.round(v/step)*step:v;
          const dx=quantize(x-drag.x),dy=quantize(y-drag.y);
          const points=s.points.map(([u,v],i)=>{
            const move=drag!.handles!.includes(i);
            return [s.x+s.w*u+(move?dx:0),s.y+s.h*v+(move?dy:0)] as Point;
          });
          const bounds=polygonBounds(points);
          if(!bounds||!points.every(inDomain)){canvas.style.cursor="not-allowed";return}
          Object.assign(shape()!,bounds);
          canvas.style.cursor="grabbing";
        } else if (drag.edge) {
          const { axis, sign } = drag.edge;
          const length = axis === "x" ? "w" : "h";
          const perpendicular = axis === "x" ? p.h - 2 * Math.abs(s.y) : p.w - 2 * Math.abs(s.x);
          const travel = sign * ((axis === "x" ? x : y) - drag.edge[axis]);
          const next = stretchFace(s[axis], s[length], sign, travel, p[length], 4 / scale,
            s.kind === "circle" ? perpendicular : Infinity);
          shape()![length] = round(next.size);
          shape()![axis] = round(next.center);
          if (s.kind === "circle") shape()!.w = shape()!.h = round(next.size);
        } else if (drag.dimension) {
          const key = drag.dimension;
          const horizontal = key === "w";
          const limitX = p.w - 2 * Math.abs(s.x),
            limitY = p.h - 2 * Math.abs(s.y);
          const maximum = s.kind === "circle" ? Math.min(limitX, limitY) : horizontal ? limitX : limitY;
          const length = clamp(
            s[key] + (horizontal ? location[0] - drag.x : location[1] - drag.y),
            Math.min(3 / scale, maximum),
            maximum,
          );
          shape()![key] = round(length);
          if (s.kind === "circle") shape()!.w = shape()!.h = round(length);
        } else if (rotation) {
          const theta = Math.atan2(y - s.y, x - s.x) - Math.PI / 2,
            cs = Math.cos(theta),
            sn = Math.sin(theta);
          const pts: Point[] =
            s.kind === "polygon"
              ? s.points
              : s.kind === "ellipse"
                ? Array.from({ length: 16 }, (_, i) => [
                    Math.cos((i * Math.PI) / 8) / 2,
                    Math.sin((i * Math.PI) / 8) / 2,
                  ])
                : [
                    [-0.5, -0.5],
                    [0.5, -0.5],
                    [0.5, 0.5],
                    [-0.5, 0.5],
                  ];
          const rotated = pts.map(([a, b]) => [a * s.w * cs - b * s.h * sn, a * s.w * sn + b * s.h * cs]);
          const w = 2 * Math.max(...rotated.map(([a]) => Math.abs(a))),
            h = 2 * Math.max(...rotated.map(([, b]) => Math.abs(b)));
          if (w + 2 * Math.abs(s.x) <= p.w && h + 2 * Math.abs(s.y) <= p.h)
            Object.assign(shape()!, { kind: "polygon", w, h, points: rotated.map(([a, b]) => [a / w, b / h]) });
        } else if (drag.corner) {
          const dimensions = box(...drag.corner, x, y, s.kind);
          if (Math.min(dimensions.w, dimensions.h) * scale >= 4) Object.assign(shape()!, dimensions);
        } else {
          const shift: Point = [x - drag.x, y - drag.y];
          const fixedAxis = e.shiftKey ? (Math.abs(shift[0]) >= Math.abs(shift[1]) ? 1 : 0) : -1;
          align = [NaN, NaN];
          for (const [k, axis] of (["x", "y"] as const).entries()) {
            const len = k ? "h" : "w";
            const rest = p.items.filter((r, i) => !moving.includes(i) && !r.hidden);
            const targets = [
              0,
              ...rest.flatMap((r) => [r[axis], r[axis] - r[len] / 2, r[axis] + r[len] / 2]),
              ...(p.guides ?? []).map((g) => g[k]),
            ];
            if (fixedAxis === k || moving.some(i => props.project.items[i].bind?.[axis])) shift[k] = 0;
            else if (snap && !e.altKey) {
              let limit = 5 / scale,
                delta = 0;
              for (const target of targets)
                for (const edge of [0, -s[len] / 2, s[len] / 2]) {
                  const diff = target - (s[axis] + shift[k] + edge);
                  if (Math.abs(diff) < limit) {
                    delta = diff;
                    limit = Math.abs(diff);
                    align[k] = target;
                  }
                }
              shift[k] += delta;
            }
            for (const i of moving) {
              const a = props.project.items[i];
              shift[k] = clamp(shift[k], (a[len] - p[len]) / 2 - a[axis], (p[len] - a[len]) / 2 - a[axis]);
            }
            for (const i of moving) p.items[i][axis] = props.project.items[i][axis] + shift[k];
          }
        }
      }
      draw();
      if (drag.original && !copyOnMove) props.preview(p);
      if (drag.edge) canvas.style.cursor = drag.edge.axis === "x" ? "ew-resize" : "ns-resize";
      else if (moving.length && drag.original) canvas.style.cursor = "grabbing";
    };
    canvas.onpointerup = (e) => {
      if(fluxDrag?.pointer===e.pointerId && (selected==="boundary" || selected==="physics")){
        const {key,edge,value}=fluxDrag;
        fluxDrag=undefined;
        if(p.bc[key][edge].value!==value)props.commit(p,selected);
        else markers.get(key+"-"+edge)?.click();
        return;
      }
      if (boxStart) {
        const [x, y] = boxStart,
          [a, b] = end ?? boxStart;
        boxStart = end = null;
        if (props.measure) {
          props.distance(
            numeric(Math.hypot(a - x, b - y), 7) +
              " µm · " +
              numeric((Math.atan2(b - y, a - x) * 180) / Math.PI, 4) +
              "°",
          );
          draw();
          return;
        }
        props.pick(
          p.items.flatMap((s, i) =>
            !s.hidden &&
            s.x - s.w / 2 >= Math.min(x, a) &&
            s.x + s.w / 2 <= Math.max(x, a) &&
            s.y - s.h / 2 >= Math.min(y, b) &&
            s.y + s.h / 2 <= Math.max(y, b)
              ? [i]
              : [],
          ),
          e.shiftKey,
        );
        draw();
        return;
      }
      rotation = false;
      align = null;
      if (!drag) return;
      props.preview();
      const movement = drag;
      drag = null;
      if (movement.pan) {
        pan.current = [panX, panY];
        return;
      }
      if (movement.kind) {
        let s = movement.draft;
        if (!s || Math.min(s.w, s.h) * scale < 3) {
          const w = Math.min(p.w, p.h) * 0.22,
            h = movement.kind === "circle" ? w : w * 0.55;
          s = {
            ...item(p, movement.kind, 0, 0, 1, 1),
            x: clamp(movement.x, (w - p.w) / 2, (p.w - w) / 2),
            y: clamp(movement.y, (h - p.h) / 2, (p.h - h) / 2),
            w,
            h,
          };
        }
        add(item(p, movement.kind, s.x, s.y, s.w, s.h));
      } else if (typeof selected === "number") {
        if (JSON.stringify(movement.original) !== JSON.stringify(shape())) {
          p.items[selected] = tidyShape(p, shape()!);
          if (copyOnMove && moving.length === 1) {
            const duplicate = copy(p.items[selected]);
            p.items[selected] = copy(props.project.items[selected]);
            duplicate.name += " copy";
            delete duplicate.group;
            delete duplicate.bind;
            add(duplicate);
          } else props.commit(p, selected);
        } else props.pick(moving.length ? moving : [selected], false);
      }
    };
    canvas.onpointercancel = () => {
      if(fluxDrag){
        p.bc[fluxDrag.key][fluxDrag.edge].value=fluxDrag.value;
        fluxDrag=undefined;
      }
      props.preview();
      p.items = copy(props.project.items);
      rotation = false;
      align = null;
      boxStart = end = null;
      drag = null;
      draw();
    };
    const toggleSnap = (e: KeyboardEvent) => {
      if (e.key === "Alt" && pointerPosition && !e.repeat) {
        previewVertex(pointerPosition, e.altKey);
        draw();
      }
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches("input,textarea,select")) return;
      toggleSnap(e);
      if (e.key === "Escape") {
        if(fluxDrag){
          p.bc[fluxDrag.key][fluxDrag.edge].value=fluxDrag.value;
          fluxDrag=undefined;
          draw();
          return;
        }
        target = undefined;
        vertices.length = 0;
        props.cancel();
        draw();
      }
      if (tool === "polygon" && vertices.length) {
        if (e.key === "Enter") {
          e.preventDefault();
          finishPolygon();
        }
        if (e.key === "Backspace") {
          e.preventDefault();
          vertices.pop();
          if (pointerPosition) previewVertex(pointerPosition,e.altKey);
          draw();
        }
      }
    };
    const wheel = (e: WheelEvent) => {
      if (drag || e.ctrlKey) return;
      e.preventDefault();
      props.zoomTo(clamp(zoom * Math.exp(-e.deltaY * 0.0015), 0.5, 6));
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.onpointerleave = () => {
      if (!drag && (hover >= 0 || hoveredEdge || pointerPosition)) {
        pointerPosition = undefined;
        target = undefined;
        hoveredOutline=undefined;
        hoveredEdge = undefined;
        hover = -1;
        draw();
      }
      if(field)sampleAt(canvas);
      if (coords.current) coords.current.textContent = "";
    };
    // observe() also reports the initial size, already painted synchronously below.
    const scope=canvas.closest(".work2");
    const unlink = showConditions && linkBoundaries(canvas, field => {
      previewBoundary = field;
      draw();
    });
    const highlight=(event:Event)=>{
      const point=(event as CustomEvent).detail;
      const dot=pointer.current!;
      dot.hidden=!point;
      if(point){dot.style.left=px(point[0])+"px";dot.style.top=py(point[1])+"px"}
    };
    const previewMaterial = (event: Event) => {
      highlighted = (event as CustomEvent<number[]>).detail;
      draw();
    };
    if (view==="design") scope?.addEventListener("material-preview", previewMaterial);
    if(field)scope?.addEventListener("trace-point",highlight);
    const observer = new ResizeObserver(() => {
      draw();
    });
    observeFrame(canvas,observer);
    canvas.addEventListener("capture-resolution",draw);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", toggleSnap);
    draw();
    return () => {
      if (unlink) unlink();
      markers.forEach(marker => marker.remove());
      scope?.removeEventListener("trace-point",highlight);
      scope?.removeEventListener("material-preview",previewMaterial);
      if(pointer.current)pointer.current.hidden=true;
      cancelAnimationFrame(previewFrame);
      observer.disconnect();
      canvas.removeEventListener("capture-resolution",draw);
      canvas.removeEventListener("wheel", wheel);
      canvas.onlostpointercapture = null;
      canvas.onpointerleave = null;
      canvas.oncontextmenu = null;
      unbindDrop?.();
      canvas.ondblclick = null;
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", toggleSnap);
      canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = canvas.onpointercancel = null;
    };
  }, [props]);
  return (
    <>
      <canvas
        ref={node}
        aria-label="Cross section in micrometers"
        id={!props.embedded && props.active && !props.reference ? "canvas" : undefined}
        tabIndex={0}
      />
      {vectors && <>
        <canvas className="stream-overlay" aria-hidden="true" ref={flowCanvas}/>
        {!props.texture && <span className="flow-empty" role="status">No paths at these seeds. Check the source and minimum magnitude.</span>}
      </>}
      <span ref={pointer} hidden className="trace-dot"/>
      <span ref={coords} className="coords" />
    </>
  );
}
