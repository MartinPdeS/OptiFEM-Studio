import { gridMap, packMesh } from "./lattice";
import { weightedSeeds } from "../vendor/scientific-renderer";
import routing from "./rover-routing.json";
import { StreamSeeds, type SeedOptions } from "./streamlines";
import { meshAppearance, shellOpacity } from "../vendor/scientific-studio";
import studyLimits from "../../optifem_studio/limits.json";
import { traceStreamline, type Layer, type Scale } from "../vendor/scientific-renderer";
import { formatQuantity } from "./quantities";
import { boxSection, type Crop, locate, section, meshFaces, meshEdges, DisplayField } from "./tetra";
import { palettes, companionVector, automaticPalette, crossing, levels, type Palette } from "./fieldScale";
import { extremePoint } from "./tetra";
import { color, geometryColors } from "./model";
import { defaultMeshView, Vec, Volume, VolumeResult } from "./solid";

import { curvedSurface, interpolate, roundLayers } from "./surfaces";
export const views = ["Solids", "Mesh", "Surface", "Slice", "Clip", "Isosurface", "Volume", "Streamlines", "Deformation", "Wavefield", "Far field"];
export function defaultMaximumMarker(view: string, fieldName: string) {
  return view === "Surface" && !/temperature/i.test(fieldName);
}

// Only the cut moves during a slice drag. Retain the immutable outer
// triangles with the result so playback does not traverse every tetrahedron.
const skins = new WeakMap<VolumeResult, { triangles: number[][]; exterior: number[][] }>();
// The result is immutable. Reuse connectivity across selections, and keep
// at most one full mesh representation per result in the run history.
const displayedMesh = new WeakMap<VolumeResult, {
  poor: number[][]; flaggedCells: number[]; kind: string; faces: number[][]; solid: number[][]; background: Vec[];
}>();
const shells = new WeakMap<VolumeResult, number[][]>();
// A single bounded map feeds both quadratures and subsequent component changes.
// Copy just the grid arrays so the WebAssembly heap can release its mesh.
const previewMaps = new WeakMap<VolumeResult, { key: string; owner: Uint32Array; weights: Float32Array }>();
const lattices = new WeakMap<VolumeResult, { values: number[]; corner?: DisplayField["corner"]; dimensions: Vec; samples: Float32Array }>();

// Intersect the actual tetrahedra. In the two-against-two case the
// crossings form a quad, ordered around its perimeter.
export function isosurface(
  points: Vec[],
  cells: number[][],
  values: number[],
  level: number,
  corner?: DisplayField["corner"],
) {
  const vertices: Vec[] = [],
    triangles: number[][] = [];
  cells.forEach((cell, index) => {
    const above: number[] = [],
      below: number[] = [];
    const samples = cell.map((n) => (corner ? corner(index, n) : values[n]));
    samples.forEach((value, i) => (value >= level ? above : below).push(i));
    if (!above.length || !below.length) return;
    const start = vertices.length;
    for (const a of above)
      for (const b of below) {
        const t = (level - samples[a]) / (samples[b] - samples[a]);
        const pt = points[cell[a]].map((v, k) => v + t * (points[cell[b]][k] - v)) as Vec;
        if (t !== 0 || !vertices.slice(start).some((v) => v.every((x, k) => x === pt[k]))) vertices.push(pt);
      }
    if (vertices.length - start < 3) {
      vertices.length = start;
      return;
    }
    triangles.push([start, start + 1, start + 2]);
    if (vertices.length === start + 4) triangles.push([start + 2, start + 1, start + 3]);
  });
  return { points: vertices, triangles };
}

export function volumeFigure(
  p: Volume,
  r: VolumeResult,
  view: string,
  field: DisplayField | undefined,
  axis: number,
  position: number,
  level: number,
  light: boolean,
  selected: number,
  options: {
    grid: boolean;
    frame: boolean;
    palette: string;
    useSelectedPalette?: boolean;
    paths: boolean;
    sliceFlow?: boolean;
    isolines?: boolean;
    intervals?:number;
    surfaceIntervals?:number;
    contourLabels?:boolean;
    transfer?: [number,number,number];
    opacityKnots?: [number,number][];
    volumeGradient?: number;
    density?: number;
    probeSeeds?: boolean;
    seeding?: SeedOptions;
    mobility?: number;
    showMax?: boolean;
    local: boolean;
    revision: number;
    quality: string;
    latticeMinimum?: number;
    meshView?: string;
    revealPoor?: boolean;
    range?: number[];
    thresholdRange?: [number,number];
    log: boolean;
    asinh?:boolean;
    overlay: boolean;
    meshOpacity?: number;
    meshColor?: string;
    cross: boolean;
    sections?: number[];
    linked?: boolean;
    arrows: number;
    ghost?: boolean;
    shellOpacity?: number;
    shellBehind?: boolean;
    nestedLevels?: boolean;
    crop?: Crop;
    normal?: Vec;
  },
  probes: Vec[],
) {
  const data: Layer[] = [];
  let deformationMesh: { layer: number; endpoints: number[] } | undefined;
  const ink = meshAppearance(light).meshColor;

  const round = view === "Surface" && (field?.corner || options.overlay) ? [] : roundLayers(p);
  const surfaceView = view === "Surface";
  if (surfaceView && p.hardware==="rover") {
    const traces: Vec[]=[];
    for(const [x,y,u,v] of routing) traces.push([x,y,0],[u,v,0],[NaN,NaN,NaN]);
    data.push({type:"lines",points:traces,line:{width:1,color:ink},opacity:.35});
  }
  const size = Math.max(...p.size);
  const corners = Array.from({ length: 8 }, (_, i) => p.size.map((s, k) => s * (((i >> k) & 1) - 0.5)) as Vec);
  const edges: Vec[] = [];
  for (let i = 0; i < 8; i++)
    for (let d = 0; d < 3; d++) if (!(i & (1 << d))) edges.push(corners[i], corners[i | (1 << d)], [NaN, NaN, NaN]);
  const objectOnly = view === "Mesh" && defaultMeshView(p) === "Object" && options.meshView === "Object";
  if (options.frame && !objectOnly)
    data.push({
      type: "lines",
      points: edges,
      line: { color: ink, width: 1.5 },
      opacity: 0.32,
    });
  const { points, cells, labels } = r;
  const geometry = view === "Solids" || view === "Mesh" || !field;
  const values = field?.values ?? [];
  const [low, high] = field?.limits ?? [0, 1];
  const signed =
    (low < 0 && high > 0) ||
    !!field?.name.startsWith("Δ ") ||
    (!!options.range && options.range[0] < 0 && options.range[1] > 0);
  const limit = Math.max(Math.abs(low), Math.abs(high));
  const palette = signed && !options.useSelectedPalette
    ? automaticPalette(field?.name ?? "",true)
    : Object.hasOwn(palettes, options.palette)
      ? (options.palette as Palette)
      : automaticPalette(field?.name ?? "", false);
  const lut = palettes[palette];
  let cut: ReturnType<typeof section> | undefined;
  const labelsByValue=new Map<number,Vec>();
  let flowLayer:Layer|undefined;
  const trajectories: { points: Vec[]; values: number[]; seconds?:number[]; transit?:number[] }[] = [];
  const bottom = options.range?.[0] ?? (signed ? -limit : low),
    top = options.range?.[1] ?? (signed ? limit : high);
  const scale: Scale = {
    stops: lut.map((hex, i) => [i / (lut.length - 1), hex]),
    min: bottom,
    max: top,
    unit: field?.unit ?? "",
    log: options.log,
    scaleFactor:options.asinh && !options.log ? Math.max(Math.abs(bottom),Math.abs(top),1e-20)/100 : undefined,
  };
  const grid = p.grid;
  const normal = view === "Slice" || view === "Clip" || view === "Volume" ? options.normal : undefined;
  const plane =
    (normal ? normal.reduce((sum, n, i) => sum + Math.abs(n) * p.size[i], 0) : p.size[axis]) * (position - 0.5);
  const [base, ceiling] = options.thresholdRange ?? [low,high];
  const threshold = base + (ceiling - base) * level;
  const layers = p.items.filter((s) => s.op === "layer");
  const tints = view === "Solids" ? geometryColors(p) : undefined;
  const smooth = new Set(round.map((s) => layers.indexOf(s) + 1));
  // Fitted scatterers label the body directly, without primitive layers.
  // Keep the nodal indices of its skin instead of deforming the air box.
  const fittedBody = !!p.fittedRegions?.length && labels?.includes(0);
  const deformObjects = view === "Deformation" &&
    (fittedBody || (layers.length > 0 && p.structural?.regionExpansion === undefined));
  const showShell = view === "Wavefield" || (view === "Streamlines" ? options.ghost !== false :
    (view === "Slice" || view === "Isosurface") && options.ghost);
  let contextShell: import("./geometryShell").Shell | undefined;
  // The box and the inner no-slip wall are both exterior faces of the fluid.
  // Reverse the latter so normals point away from the obstacle.
  let obstacle: number[][] | undefined;
  if (defaultMeshView(p) === "Object") {
    const faces = shells.get(r) ?? meshFaces(r, () => 1);
    shells.set(r,faces);
    obstacle=faces.filter(face=>face.slice(0,3).every(i=>
      points[i].every((x,k)=>Math.abs(x)<p.size[k]/2-1e-6)
    )).map(([a,b,c,...rest])=>[a,c,b,...rest]);
    if (showShell) contextShell={points,triangles:obstacle,light,opacity:options.shellOpacity ?? .45};
  } else if (deformObjects || (showShell && labels?.length)) {
    let skin = skins.get(r);
    if (!skin) {
      const triangles = meshFaces(r, (i) => labels[i] ? (fittedBody ? 1 : labels[i]) : -1);
      skin = { triangles, exterior: triangles.filter(face => face[5] === undefined) };
      skins.set(r, skin);
    }
    if (showShell && skin.exterior.length) contextShell = {
      points, triangles:skin.exterior, light:view !== "Wavefield" && light,
      opacity:view === "Wavefield" ? .14 : options.shellOpacity ?? shellOpacity(view)
    };
  }
  if (view === "Solids" || surfaceView) {
    round.forEach((s, i) => {
      const { vertices, triangles, rimCount } = curvedSurface(s);
      const intensity = surfaceView ? vertices.map((pt) => interpolate(r, values, pt)) : [];
      const min = Math.min(...intensity),
        max = Math.max(...intensity);
      const symmetric = Math.max(Math.abs(min), Math.abs(max));
      const local =
        !options.range &&
        !options.log &&
        options.local &&
        layers.length === 1 &&
        max - min > 1e-10 * Math.max(1e-30, symmetric);
      const tint = p.items[selected] === s ? "#ffb35f" : tints?.[p.items.indexOf(s)] ?? color(layers.indexOf(s) * 2);
      const rgb = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
      // Shade only the design preview. Keep scalar colors independent of illumination.
      const paint = surfaceView
        ? {
            scale,
            intensity,
            ...(local ? { scale: { ...scale, min: signed ? -symmetric : min, max: signed ? symmetric : max } } : {}),
          }
        : {
            vertexcolor: vertices.map((pt, j) => {
              const normal = pt.map((v, k) => ((v - s.center[k]) * 2) / s.size[k]);
              if (s.kind === "cylinder") {
                if (j < rimCount) normal[2] = 0;
                else normal[0] = normal[1] = 0;
              }
              const [x, y, z] = normal;
              const key = Math.max(0, -0.17 * x - 0.74 * y + 0.65 * z);
              const fill = Math.max(0, 0.8 * x + 0.56 * y + 0.19 * z);
              const specular = Math.pow(Math.max(0, 0.16 * x - 0.843 * y + 0.51 * z), 28);
              const gain = 0.29 + 0.75 * key + 0.4 * fill;
              return (
                "rgb(" +
                rgb
                  .map((v, k) =>
                    Math.min(255, Math.round(v * gain + specular * 75 + key ** 4 * 30 + fill ** 4 * [12, 45, 68][k])),
                  )
                  .join(",") +
                ")"
              );
            }),
            opacity: 1,
          };
      data.push({
        type: "surface",
        points: vertices,
        triangles: triangles,
        ...paint,
        name: s.name,
        meta: p.items.indexOf(s),
      });
    });
  }
  const foregroundMesh:number[]=[];
  function addMesh(wire: Vec[]) {
    if(view==="Slice" && contextShell && options.shellBehind) foregroundMesh.push(data.length);
    data.push({ type: "lines", line: { width: 1, color: options.meshColor ?? ink }, opacity: options.meshOpacity ?? meshAppearance(light).meshOpacity, points: wire });
  }
  let flaggedCells: number[] = [];
  let shell: number[][] = [];
  const whole = view === "Mesh" && options.meshView !== "Section";
  const elements = options.quality === "wire";
  const partsOnly = whole && (objectOnly || options.meshView === "Solids");
  const kind = objectOnly ? "obstacle" : elements ? partsOnly ? "parts-only" : "parts" : partsOnly ? "solid" : "domain";
  let topology = whole ? displayedMesh.get(r) : undefined;
  if (whole && topology?.kind !== kind) {
    const faces = objectOnly ? obstacle! : meshFaces(r, c => elements ? labels[c] : kind === "solid" && !labels[c] ? -1 : 1);
    const solid = elements && !objectOnly ? faces.filter(f => f[3] !== 0) : faces;
    // The diagnostic layer is independent of the depth-writing part surfaces.
    const poor = elements && r.quality.minimum < studyLimits.poorQuality
      ? objectOnly ? faces.filter(face => r.ratios[face[4]] < studyLimits.poorQuality) : meshFaces(r, i => {
          if (r.ratios[i] >= studyLimits.poorQuality || (partsOnly && !labels[i])) return -1;
          flaggedCells.push(i);
          return 1;
        })
      : [];
    if (objectOnly) flaggedCells = [...new Set(poor.map(face => face[4]))];
    topology = {kind, faces, solid, poor, flaggedCells,
      background:elements && !partsOnly ? meshEdges(points,faces.filter(f => !f[3])) : []};
    displayedMesh.set(r,topology);
  }
  const faces = topology?.faces ?? [];
  if (view === "Deformation" && r.displacementNm && field) {
    // Match Surface view while retaining nodal indices for displacement.
    // A homogeneous solid has no labelled parts, so use its exterior.
    const objectFaces = deformObjects ? skins.get(r)?.triangles : undefined;
    const faces = objectFaces?.length ? objectFaces : shells.get(r) ?? meshFaces(r, () => 1);
    if (!objectFaces?.length) shells.set(r, faces);
    data.push({type:"surface", points, triangles:faces, intensity:values, scale});
    if (options.overlay) {
      deformationMesh = { layer: data.length, endpoints: [] };
      addMesh(meshEdges(points, faces, deformationMesh.endpoints));
    }
  } else if (view === "Clip") {
    if (!options.crop) {
      shell = shells.get(r) ?? meshFaces(r, () => 1);
      shells.set(r, shell);
    }
  } else if ((geometry && elements && (view !== "Mesh" || whole)) || surfaceView) {
    const surface = surfaceView && obstacle ? obstacle : topology
      ? topology.solid
      : meshFaces(r, (c) => {
          // Fitted scatterers have no primitive layers. Exclude the surrounding
          // air (label zero) while keeping internal material interfaces hidden.
          if (surfaceView && !layers.length) return fittedBody && labels[c] === 0 ? -1 : 1;
          const label = geometry || surfaceView ? labels[c] : 1;
          return !label || ((view === "Solids" || surfaceView) && smooth.has(label)) ? -1 : label;
        });
    if (surfaceView && options.overlay && surface.length) addMesh(meshEdges(points, surface));
    if (surfaceView && field?.corner && surface.length) {
      // Duplicate face vertices so adjacent elements can retain different values.
      const indices = surface.flatMap((f) => f.slice(0, 3));
      const corner = field.corner;
      data.push({
        type: "surface",
        points: indices.map((i) => points[i]),
        triangles: surface.map((_, i) => [3 * i, 3 * i + 1, 3 * i + 2]),
        intensity: indices.map((node, i) => corner(surface[Math.floor(i / 3)][4], node)),
        scale,
      });
    } else if (objectOnly && surface.length) {
      data.push({type:"surface",name:"Obstacle wall",points,triangles:surface,color:"#86b5d8"});
    } else if (geometry && surface.length) {
      // A material can contain several independently refinable primitives.
      // Compare both cells at the interface so even a removed bore is pickable.
      const bases = layers.map(layer => p.items.indexOf(layer));
      const parts = new Map<number, number[][]>();
      for (const face of surface) {
        const base = p.fittedRegions ? face[3] - 1 : bases[face[3] - 1];
        let item = base;
        if (r.primitiveBits && view === "Mesh") {
          const inside = r.primitiveBits[face[4]];
          const outside = r.primitiveBits[face[5]] ?? 0;
          for (let j = base + 1; j < p.items.length && p.items[j].op !== "layer"; j++) {
            const bit = 1 << j;
            const op = p.items[j].op;
            if (!((inside ^ outside) & bit)) continue;
            if (op === "intersect" && face[5] === undefined) continue;
            if (op === "subtract" ? outside & bit : inside & bit) item = j;
          }
        }
        if (!parts.has(item)) parts.set(item, []);
        parts.get(item)!.push(face);
      }
      for (const [item, part] of parts) {
        const nodes = [...new Set(part.flatMap((f) => f.slice(0, 3)))];
        const indices = new Map(nodes.map((n, j) => [n, j]));
        data.push({
          type: "surface",
          meta: item,
          name: (p.fittedRegions ?? p.items)[item].name,
          points: nodes.map((n) => points[n]),
          triangles: part.map((f) => f.slice(0, 3).map((n) => indices.get(n)!)),
          color: item === selected ? "#f6b95e" : tints?.[item] ?? color((part[0][3] - 1) * 2),
          opacity: whole ? 1 : 0.28,
        });
      }
    } else if (surface.length)
      data.push({
        type: "surface",
        points: points,
        triangles: surface,
        relief: r.heatedVolume !== undefined,
        scale,
        intensity: values,
      });
  }
  if (view === "Mesh" || view === "Clip" || view === "Slice") {
    const { triangles, vertices, intensity, wire, owners } = topology
      ? {
          triangles: faces,
          vertices: points,
          intensity: [],
          owners: elements ? [] : faces.map((f) => f[4]),
          wire: [],
        }
      : (cut = view === "Clip" && options.crop
          ? boxSection(r, values, options.crop, field?.corner)
          : section(r, values, axis, plane, position === 0, shell, field?.corner, normal));
    if (view === "Mesh") {
      if (!whole && elements && triangles.length) {
        // Preserve the actual section polygons. The diagonal used to fill a
        // four-sided intersection is not a tetrahedron edge.
        const bases = layers.map(layer => p.items.indexOf(layer));
        data.push({
          type: "surface", points: vertices, triangles,
          facecolor: owners.map(i => {
            if (r.ratios[i] < studyLimits.poorQuality) return "#ff4056";
            const label = labels[i];
            if (!label) return light ? "#e1e9f1" : "#889db2";
            return (p.fittedRegions ? label - 1 : bases[label-1]) === selected ? "#f6b95e" : color((label-1)*2);
          }),
        });
      }
      if (elements && r.quality.minimum < studyLimits.poorQuality) {
        // A section can intersect a tetrahedron in two triangles.
        flaggedCells = topology ? topology.flaggedCells : [...new Set(owners.filter(i => r.ratios[i] < studyLimits.poorQuality))];
        if (topology?.poor.length) data.push({
          type: "surface", points: vertices, triangles: topology.poor, color: "#ff4056", name: "Low quality",
        });
      }
      if (topology && elements && !partsOnly) {
        const domain = topology.background;
        if (domain.length)
          data.push({
            type: "lines",
            line: { width: 1.2, color: ink },
            opacity: topology.solid.length ? 0.075 : 0.65,
            points: domain,
          });
      }
      if (!elements) {
        const size = options.quality === "size";
        const metrics = size ? r.volumes.map((v) => Math.cbrt(v)) : r.ratios;
        if (triangles.length)
          data.push({
            type: "surface",
            points: vertices,
            triangles: triangles,
            intensity: owners.map((i) => metrics[i]),
            perCell: true,
            scale: {
              stops: size
                ? palettes.Viridis.map((c, i) => [i / (palettes.Viridis.length - 1), c])
                : [
                    [0, "#c32f4a"],
                    [0.1, "#e87f4c"],
                    [0.3, "#f6c875"],
                    [0.7, "#47c7b1"],
                    [1, "#2080b0"],
                  ],
              min: 0,
              max: size ? metrics.reduce((peak,value)=>Math.max(peak,value),0) : 1,
              unit: size ? "∛V · µm" : "Quality",
              log: false,
            },
          });
      }
      if (wire.length)
        data.push({
          type: "lines",
          line: { width: 1.3, color: elements ? "#102339" : ink },
          opacity: elements ? 0.82 : 0.35,
          points: wire,
        });
    } else {
      if (options.arrows && field?.vectors && view === "Slice") {
        const points:Vec[]=[], directions:Vec[]=[];
        const seen=new Set<string>();
        const peak=field.values.reduce((a,b)=>Math.max(a,b),0);
        const density=options.arrows;
        triangles.forEach((tri,i)=>{
          const vector=field.vectors![owners[i]],norm=Math.hypot(...vector);
          if(norm<=peak*1e-10)return;
          const center=[0,1,2].map(k=>tri.reduce((sum,node)=>sum+vertices[node][k]/3,0)) as Vec;
          const key=center.map((v,k)=>Math.floor((v/p.size[k]+.5)*density+1e-9)).join();
          if(seen.has(key))return;
          seen.add(key);
          points.push(center);
          directions.push(vector.map(v=>v/norm) as Vec);
        });
        if(points.length)data.push({type:"lines",points,directions,line:{color:"#ffffff",width:1}});
      }
      if (view === "Slice" && !normal && layers.length > smooth.size) {
        // Section triangles duplicate their vertices. Match endpoints in
        // physical coordinates to keep only interfaces between regions.
        // Joined pieces of one material have no physical interface at their seam.
        const media = layers.map((s,i) => !s.mat || smooth.has(i+1) ? i : JSON.stringify([s.medium,s.mat]));
        const regions = [0, ...media.map(m => media.indexOf(m)+1)];
        const edges = new Map<string, number>(),
          outline: Vec[] = [];
        const keys = vertices.map((pt) => pt.map((v, k) => Math.round((v / p.size[k]) * 1e10)).join(","));
        triangles.forEach((tri, i) => {
          const region = r.labels[owners[i]];
          const label = regions[region] ?? region;
          tri.forEach((a, j) => {
            const b = tri[(j + 1) % 3],
              key = [keys[a], keys[b]].sort().join("/");
            const previous = edges.get(key);
            if (previous === undefined) edges.set(key, label);
            else if (previous !== label && !smooth.has(label) && !smooth.has(previous))
              outline.push(vertices[a], vertices[b], [NaN, NaN, NaN]);
          });
        });
        if (outline.length)
          data.push({
            type: "lines",
            points: outline,
            line: { color: "#fff", width: 3 },
          });
      }
      if (options.overlay) addMesh(wire);
      if (view === "Slice" && !normal && options.cross)
        for (const d of [0, 1, 2].filter((k) => k !== axis)) {
          const cut = section(r, values, d, ((options.sections?.[d]??.5)-.5)*p.size[d], false, [], field?.corner);
          if (options.overlay) addMesh(cut.wire);
          data.push({
            type: "surface",
            points: cut.vertices,
            triangles: cut.triangles,
            intensity: cut.intensity,
            scale,
          });
        }
      data.push({
        type: "surface",
        points: vertices,
        triangles: triangles,
        intensity,
        scale,
      });
    }
  }
  const contourCount = view==="Slice" && options.isolines ? options.intervals??10
    : surfaceView || view==="Clip" ? options.surfaceIntervals : 0;
  if (contourCount && field) {
    const bands = levels(bottom, top, options.log, scale.scaleFactor, contourCount);
    const paths: Vec[] = [];
    for (const layer of data) {
      if (layer.type!=="surface" || !layer.intensity || layer.perCell) continue;
      for (const [a,b,c] of layer.triangles) {
        const samples = [layer.intensity[a],layer.intensity[b],layer.intensity[c]];
        const min = Math.min(...samples), max = Math.max(...samples);
        if (!(max>min)) continue;
        const vertices = [layer.points[a],layer.points[b],layer.points[c]];
        let offset: Vec | undefined;
        for (const iso of bands) {
          if (iso<=min) continue;
          if (iso>max) break;
          const line = crossing(vertices,samples,iso);
          if (line.length!==2) continue;
          if (view==="Slice" && options.contourLabels && !labelsByValue.has(iso) && bands.indexOf(iso)%2===0)
            labelsByValue.set(iso,line[0] as Vec);
          // Lift strokes along each face normal, including orthogonal cuts and curved skins.
          if (!offset) {
            const u=vertices[1].map((x,i)=>x-vertices[0][i]);
            const v=vertices[2].map((x,i)=>x-vertices[0][i]);
            const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
            const length=Math.hypot(...n);
            if (!length) break;
            offset=n.map(x=>x*size*0.0005/length) as Vec;
          }
          for (const sign of [-1,1]) {
            for (const pt of line) paths.push(pt.map((v,k)=>v+sign*offset![k]) as Vec);
            paths.push([NaN,NaN,NaN]);
          }
        }
      }
    }
    if (paths.length) data.push({type:"lines", points:paths, line:{color:"#f8fbff",width:2.4}, opacity:1});
  }
  if (view === "Slice" && !normal) {
    const u = (axis + 1) % 3,
      v = (axis + 2) % 3;
    for (const s of round) {
      const offset = plane - s.center[axis],
        radius = s.size[0] / 2;
      if (Math.abs(offset) >= s.size[axis] / 2) continue;
      const circle = s.kind === "cylinder" && axis === 2 ? radius : Math.sqrt(radius * radius - offset * offset);
      const outline =
        s.kind === "cylinder" && axis !== 2
          ? [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
              [-1, -1],
            ].map(([side, end]) => {
              const pt = [...s.center] as Vec;
              pt[axis] = plane;
              pt[1 - axis] += circle * side;
              pt[2] += (s.size[2] * end) / 2;
              return pt;
            })
          : Array.from({ length: 129 }, (_, i) => {
              const pt = [...s.center] as Vec;
              pt[axis] = plane;
              pt[u] += circle * Math.cos((i * Math.PI) / 64);
              pt[v] += circle * Math.sin((i * Math.PI) / 64);
              return pt;
            });
      data.push({
        type: "lines",
        points: outline,
        line: { color: "#ffffff", width: 3 },
      });
    }
  } else if (view === "Volume" || view === "Isosurface") {
    if (view === "Isosurface") {
      const step=Math.min(level,1-level,0.2)*(ceiling-base);
      const offsets=options.nestedLevels && step>0 ? [-1,0,1] : [0];
      for(const offset of offsets) {
        const value=threshold+offset*step;
        const surface=isosurface(points,cells,values,value,field?.corner);
        if(surface.triangles.length) data.push({type:"surface",...surface,relief:true,opacity:offsets.length===1?1:[0.18,0.42,1][offset+1],intensity:surface.points.map(()=>value),scale});
      }
    } else {
      const minimum=options.latticeMinimum??28;
      const dimensions=grid.map(n=>Math.max(minimum,n)+1) as Vec;
      let sampled = lattices.get(r);
      if (!sampled || sampled.values !== values || sampled.corner !== field?.corner || dimensions.some((n,k)=>sampled!.dimensions[k]!==n)) {
        const [nx, ny, nz] = dimensions;
        const samples = new Float32Array(nx * ny * nz);
        if (options.latticeMinimum && !field?.corner?.evaluate && samples.length <= 512 * 1024) {
          const key = [...dimensions, ...p.size].join(",");
          let map = previewMaps.get(r);
          if (!map || map.key !== key) {
            const grid = gridMap(packMesh(r), p.size, dimensions);
            map = {key, owner:grid.owner.slice(), weights:grid.weights.slice()};
            previewMaps.set(r, map);
          }
          for (let i=0; i<samples.length; i++) {
            const id = map.owner[i];
            if (id === 0xffffffff) {
              samples[i] = NaN;
              continue;
            }
            let value = 0;
            for (let k=0; k<4; k++) {
              const node = cells[id][k];
              value += map.weights[4*i+k] * (field?.corner ? field.corner(id,node) : values[node]);
            }
            samples[i] = value;
          }
        } else {
          for (let z = 0; z < nz; z++)
            for (let y = 0; y < ny; y++)
              for (let x = 0; x < nx; x++) {
                const pt = [x, y, z].map((v, k) => p.size[k] * (v / (dimensions[k] - 1) - 0.5)) as Vec;
                samples[x + nx * (y + ny * z)] = interpolate(r, values, pt, field?.corner);
              }
        }
        sampled = { values, corner:field?.corner, dimensions, samples };
        lattices.set(r, sampled);
      }
      data.push({ type: "volume", dimensions: sampled.dimensions, samples: sampled.samples, gradient:options.volumeGradient, transfer:options.transfer, threshold, scale, plane: normal ? [...normal,-plane] : undefined });
    }
  }
  const layeredFlow = field?.name !== "Displacement" && field?.name !== "Von Mises stress" && ((surfaceView && options.paths) || (view === "Slice" && options.sliceFlow));
  // A scalar can color streamlines without defining the path direction.
  const scalarLines = view==="Streamlines" && field && !field.vectors;
  const flux = layeredFlow || scalarLines
    ? (companionVector(
        r.fields.filter((f) => f.vectors),
        p.physics === "wave" ? "Power flow" : (field?.name ?? ""),
      ) ?? r.fields.find((f) => f.vectors))
    : field;
  if ((view === "Streamlines" || layeredFlow) && flux?.vectors) {
    const seedOptions: SeedOptions = {
      source: options.probeSeeds && probes.length ? "probes" : "domain",
      density: options.density,
      ...options.seeding,
      axis, position,
    };
    const seeds = new StreamSeeds<Vec>(p.size,seedOptions,probes);
    const vectors = flux.vectors;
    const lineValues = scalarLines ? values : flux.values;
    const peak = vectors.reduce((max, v) => Math.max(max, Math.hypot(...v)), 0);

    // Project cell vectors by volume before tracing the piecewise linear field.
    const velocity: Vec[] = points.map(() => [0, 0, 0]);
    const count = new Float64Array(points.length);

    cells.forEach((tet, i) =>
      tet.forEach((j) => {
        count[j] += r.volumes[i];
        for (let k = 0; k < 3; k++) velocity[j][k] += vectors[i][k] * r.volumes[i];
      }),
    );
    const step = Math.min(...p.size.map((s, i) => s / grid[i])) * (obstacle ? .08 : .35);
    const paths: Vec[] = [],
      colors: number[] = [];
    const cutoff = Math.max(1e-10,options.seeding?.minimum ?? 0)*peak;
    const directionAt = (point: Vec) => {
      const hit = locate(r, point);
      if (!hit) return;
      const delta: Vec = [0, 0, 0];
      let magnitude = 0;
      for (let m = 0; m < 4; m++) {
        const node = hit.nodes[m],
          weight = hit.weights[m];
        magnitude += weight * lineValues[node];
        for (let k = 0; k < 3; k++) delta[k] += (weight * velocity[node][k]) / count[node];
      }
      const norm = Math.hypot(...delta);
      if (norm > 0 && norm >= cutoff) return { dir: delta.map((d) => d / norm), magnitude, norm };
    };
    const maxSteps = Math.min(1200, Math.max(32, Math.ceil(2*Math.hypot(...p.size)/step)));
    let origins:Iterable<Vec>=seeds.origins();
    if(seedOptions.weighted && seedOptions.source!=="probes"){
      const density=seedOptions.density??6;
      if(seedOptions.source==="domain"){
        const indices=weightedSeeds(vectors.map((v,i)=>Math.hypot(...v)*r.volumes[i]),density**2);
        origins=indices.map(i=>[0,1,2].map(k=>cells[i].reduce((sum,j)=>sum+points[j][k],0)/4) as Vec);
      }else{
        const candidates=Array.from(new StreamSeeds<Vec>(p.size,{...seedOptions,density:9},probes).origins());
        const normal=seedOptions.source==="boundary"?Math.floor((seedOptions.face??0)/2):axis;
        const weights=candidates.map(pt=>{
          const v=directionAt(pt);
          return v?Math.abs(v.dir[normal])*v.norm:0;
        });
        origins=weightedSeeds(weights,density**2).map(i=>candidates[i]);
      }
    }
    for (const seed of peak > 0 ? origins : []) {
      const mobility = !scalarLines && view==="Streamlines" && flux.name==="Electric field" ? options.mobility : undefined;
      // Model distances are in µm and electric field is in V/m.
      const trajectory=traceStreamline(seed,step,directionAt,
        mobility ? (distance,norm)=>distance*1e-6/(mobility*norm) : undefined, maxSteps);
      if (trajectory.points.length > 1) {
        seeds.cover(trajectory.points);
        // Preserve bidirectional seeds. Compute elapsed time along the
        // ordered path only for actual SI velocity fields.
        let transit:number[]|undefined;
        if(p.physics==="fluid" && flux.unit==="m/s"){
          const times=[0];
          for(let j=1;j<trajectory.points.length;j++){
            const start=trajectory.points[j-1],end=trajectory.points[j];
            const mid=start.map((x,k)=>(x+end[k])*.5) as Vec;
            const speed=directionAt(mid)?.norm;
            if(!speed)break;
            const distance=Math.hypot(...start.map((x,k)=>end[k]-x))*1e-6;
            const next=times[j-1]+distance/speed;
            if(!Number.isFinite(next)||!(next>times[j-1]))break;
            times.push(next);
          }
          if(times.length===trajectory.points.length)transit=times;
        }
        trajectories.push({...trajectory,transit});
        paths.push(...trajectory.points, [NaN, NaN, NaN]);
        colors.push(...trajectory.values, low);
        if (trajectories.length >= 2*(seedOptions.density ?? 6)**2 && seedOptions.source !== "probes") break;
      }
    }
    flowLayer={
      type: "lines",
      points: paths,
      line: layeredFlow ? { width: 2, color: light ? "#34648e" : "#9fe4ff" } : { width: 4, color: colors },
      scale,
      opacity: layeredFlow ? 0.66 : 1,
    };
    data.push(flowLayer);
  }
  const marks: {at:Vec;text:string;contour?:boolean;reading?:string}[] = geometry || view==="Deformation" ? [] : probes.map((at, i) => {
    const value=field && i===probes.length-1 ? interpolate(r,field.values,at,field.corner) : undefined;
    return {at,text:String(i+1),reading:field && value!==undefined && Number.isFinite(value) ? formatQuantity(value,field.unit,5) : undefined};
  });
  if (field && !geometry && high > low && (options.showMax ?? defaultMaximumMarker(view, field.name))) {
    const peak = extremePoint(r, field, high);
    if (peak) marks.push({ at: peak, text: "Max · " + formatQuantity(high,field.unit,5) });
  }
  for(const [iso,at] of labelsByValue)marks.push({at,text:formatQuantity(iso,field?.unit??"",4),contour:true});
  return { flowLayer, bodyInstances:p.bodyInstances, reference: p.windTunnel, obstacle, opacityKnots:options.opacityKnots, data, foregroundMesh, meshView:view==="Mesh", meshEdges:whole, revealPoor:whole && options.revealPoor, lineSource:scalarLines ? flux?.name : undefined, contextShell, deformationMesh, marks, flaggedCells, domain: p.size, grid: options.grid, ink, cut, trajectories, scaleFactor:scale.scaleFactor, palette, bottom, top, plane };
}
