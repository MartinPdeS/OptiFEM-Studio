import {fieldOrder} from "./fieldSystem";
import { validateAnalysis, type Analysis } from "./physicsRegistry";
import studyLimits from "../../optifem_studio/limits.json";
import { resolve } from "./parameters";
export type Point = [number, number];
export type Kind = "rectangle" | "ellipse" | "circle" | "polygon";
export type Tool = Kind | "select" | "pan";
export type View = "design" | "mesh" | "result";
export type Selection = number | "domain" | "physics" | "boundary" | "study" | "mesh" | "result" | "sweep";
export const auxiliaryDefaults={unit:"K",domain:"",k:1,capacity:2e6,reaction:1e10,source:0,drive:1e10,returnGain:0,indexGain:0,substeps:1,refine:false};
export const compositionDefaults={
  power:.01,bath:293.15,mechanics:false,motion:"fixed",clamp:"y_min",transfer:"conservative",
  heatRefine:false,solidRefine:false,method:"anderson",tolerance:1e-6,iterations:40,relaxation:1,retry:true,
  duration:0,steps:10,heatSteps:1,laws:[] as (typeof auxiliaryDefaults)[]
};
export type Material = {
  young?: number;
  poisson?: number;
  expansion?: number;
  conversion?: number;
  spectrum?: import("./spectra").Spectrum;
  alpha?: number;
  capacity?: number;
  model?: string;
  loss?: number;
  tensor?: number[][];
  n: number;
  k: number;
  dn: number;
  eps: number;
  sigma: number;
  r: number;
  q: number;
};
export type Shape = {
  folder?: string;
  refinement?: number;
  bind?: Partial<Record<"x" | "y" | "w" | "h", string>>;
  locked?: boolean;
  hidden?: boolean;
  group?: string;
  kind: Kind;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  points: Point[];
  mat: Material;
  op: "layer" | "union" | "subtract" | "intersect";
};
type Condition = { type: "fixed" | "flux" | "free" | "film"; value: number; ambient: number };
export const channelDefaults = {bodyForces:false,focusing:false,sampleRate:2,lowerSheath:3,upperSheath:3,wallHeating:false,wallFlux:10000,specificHeat:4180,fluidK:.6,eddyPr:.85,turbulence:"cess",depthSpread:0,diameterCV:0,forcing:"none",frequency:1,sound:1500,drivePressure:50,compressibility:.4,driveVoltage:1,contrast:.15,energy:1,gradient:1e14,factor:.3,relativeEps:78,closure:"newtonian",relaxation:10,index:.5,mixLength:2,wale:.5,smagorinsky:.15,wake:false,turbulent:false,frictionRe:550,depth:0,layers:4,diameter:0,particleDensity:1050,brownian:false,release:0,detector:75,speed:2,density:1000,viscosity:1,particles:13,spread:72,offset:0,steps:0,duration:320,transport:"none",diffusivity:0.143,inlet:295,wall:315};
export const studyDefaults = {
  kind: "measure", region: "", incident: 1, modeA: 1, modeB: 2,
  steps: 10, samples: 1, end: 1100, first: 70, last: 30, radius: 130,
  fill: 60, offset: 0, accuracy: 5, meshLimit: 5,
  axis: "", low: 0, high: 1, count: 5, goal: "min", target: 0,
  expression: "f1", unit: "", reduction: "mean", x: 0, y: 0, x2: 1, y2: 0,
  limit: "", ceiling: 0, observable: "", scope: "",
};
export type Recipe = typeof studyDefaults & {dualGrid?:boolean};
export type Project = {
  composition?:typeof compositionDefaults;
  analysis?: Analysis;
  workbench?: Recipe;
  flow?: typeof channelDefaults;
  name: string;
  parameters?: string;
  domainBindings?: Partial<Record<"w" | "h", string>>;
  guides?: Point[];
  format: 2;
  ramPercent?: number;
  feedback?: number;
  transient?: { duration: number; steps: number; initial: number; lumped?:boolean; profile: "uniform" | "pulses" };
  bend?: { radius: number; absorber: number };
  coupling?: { joule: boolean; thermal: boolean; pockels: boolean };
  qualityPasses?: number;
  adaptiveMesh?: boolean;
  adaptiveLevels?: number;
  adaptiveTarget?: number;
  adaptiveStrips?: [number[], number[]];
  featureResolution?: number;
  layerGrading?: { growth: number; layers: number };
  fieldSystem?: import("./fieldSystem").FieldSystem;
  equations?: import("./equations").Equation[];
  w: number;
  h: number;
  bg: Material;
  items: Shape[];
  physics: { optical: boolean; heat: boolean; electric: "off" | "current" | "static" };
  bc: { electric: Condition[]; heat: Condition[]; left: null | "magnetic"; bottom: null | "magnetic" };
  study: { wavelength: number; target: number; res: number; order: number; count: number };
};
export type SearchRow = {input:number;value:number;limit?:number;ok:boolean};
export type Result = {
  coupled?: {counts:Record<string,number>;opticalCells:number;retries:number;history:Record<string,number>[][];displacementNm?:Point[];steps:{timeNs:number;neff:number;peak:number;absorbed:number}[]};
  searchRows?:SearchRow[];
  reading?:[string,number];
  resolution?: number;
  scalarBudget?: {estimatedMiB:number;limitMiB:number;availableMiB:number;fallback:boolean;unknowns:number};
  triangleLimit?: number;
  layerMesh?: { shape: [number, number]; minNm: number; maxNm: number };
  opticalOrders?: number[];
  opticalBudget?: { method?: string; availableMiB: number; fallback: boolean; limitMiB: number; estimatedMiB: number; seconds?: number };
  volumeCounts?: {nodes:number; tetrahedra:number};
  channel?: {sheath?:[number,number,number][][];diameters?:number[];z?:number[][];release?:number[];detector?:number;events?:number[][];positions?:Point[][];stops?:(number|null)[];exits?:(number|null)[];frames:Result["fields"][];last:number;duration:number};
  tracking?: {confidence:number[]; degenerate:boolean[]};
  engine?: string;
  cells: [number, number, number][];
  labels: number[];
  points: Point[];
  fields: { planar?: Point[]; expression?: string; name: string; unit: string; values: number[] }[];
  metrics: [string, string][];
  observables: [string, number][];
  quality: number[];
  peakBytes?: number;
  profile?: import("./delivery").Profile;
  physicalChecks?: Record<string,{
    value:number; limit:number; unit:string; step?:number; locationUm?:number[];
    source?:number; stored?:number; thermostat?:number; powerUnit?:string; absoluteError?:number;
  }>;
  runtime?: Record<string,string>;
  verification?: import("./delivery").Evidence;
  refinement?: import("./Verification").Refinement;
  currentImbalance?: number;
  chargeImbalance?: number;
  heatImbalance?: number;
  temperatureDefects?: number[];
  boundaryError?: Record<string,number>;
  physicsPlan?: import("./fieldSystem").ExecutedPlan;
  scaledResidual?: Record<string,number>;
  timeline?: { harmonic?: boolean; duration: number; samples: number[][][]; ranges: [number, number][] };
  diagnostics?: { unknowns: number; residuals: number[] };
  phasors?: number[][][];
  seconds: number;
};
export type Curve = { field: string; caption: string; segments: number[][]; length: number; vertical: boolean };
export const faces = ["Left", "Right", "Bottom", "Top"];
export const color = (i: number) => ["#539fe4", "#f1a969", "#56cbb1", "#b195ed", "#e6798b", "#9ace7a"][i % 6];
export const materialColor = (index: number) =>
  index < 6 ? color(index) : `hsl(${Math.round(index * 137.508) % 360}, 64%, 63%)`;

// A region's heat source is a load. Imported properties can arrive in any key order.
export function materialKey(material: Material | import("./solid").Medium) {
  return JSON.stringify(material, (field, value) => {
    if (field === "q") return undefined;
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]]));
  });
}

// Material equality is visual only. Keep the original regions and editable records independent.
export function geometryColors(project: Project | import("./solid").Volume) {
  const media = new Map(project.format === 3 ? project.media?.map(m => [m.id, m]) : []);
  // Magnetic models assign permeability and conductors separately from the
  // generic optical material. Match the editor's region-by-name lookup.
  const regions = new Map(project.analysis?.regions?.map(region => [region.name, region]));
  const cores = new Map<string, string>();
  const groups = new Map<string, string>();
  let tint = color(0);
  return project.items.map(item => {
    // Boolean tools contribute to the preceding solid.
    if (item.op !== "layer") return tint;
    const region = regions.get(item.name);
    if (region) {
      // Copper shades distinguish stationary and moving windings. The sign
      // of the current is a load and must not change the conductor color.
      const key = JSON.stringify([region.mu, region.thermal, region.stator]);
      const steel = ["#527ca6", "#689eca", "#8292a8", "#488992", "#717fa0"];
      if (region.winding) tint = region.stator ? "#ffae58" : "#df8049";
      else if (region.mu === 1) tint = "#c4deed";
      else {
        if (!cores.has(key)) cores.set(key, steel[cores.size % steel.length]);
        tint = cores.get(key)!;
      }
      return tint;
    }
    const record = "medium" in item && item.medium ? media.get(item.medium) : undefined;
    const material = record ? { ...record.mat, model: record.model, spectrum: record.spectrum } : item.mat;
    const key = materialKey(material);
    if (!groups.has(key)) {
      const index = groups.size;
      groups.set(key, color(project.format === 3 ? [0, 2, 4, 3, 5, 1][index % 6] : index));
    }
    tint = groups.get(key)!;
    return tint;
  });
}

export const numeric = (v: number, places = 5) => String(+v.toPrecision(places));
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
export const title = (v: string) => v[0].toUpperCase() + v.slice(1);
export function download(data: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([data], {
      type: name.endsWith(".yaml") ? "application/yaml" : name.endsWith(".html") ? "text/html;charset=utf-8" : (name.endsWith(".json") || name.endsWith(".ofstudy"))
        ? "application/json"
        : name.endsWith(".py")
          ? "text/x-python"
          : name.endsWith(".svg")
            ? "image/svg+xml"
            : "text/csv",
    }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
}
export function csv(data: Result) {
  const rows = ["cell,region,x_um,y_um," + data.fields.map((f) => f.name + " (" + f.unit + ")").join(",")];
  data.cells.forEach((v, i) => {
    const center = [0, 1].map((d) => v.reduce((sum, j) => sum + data.points[j][d], 0) / 3);
    rows.push([i, data.labels[i], ...center, ...data.fields.map((f) => f.values[i])].join(","));
  });
  return rows.join("\n");
}
const material = (n = 1.44) => ({ n, k: 1.4, dn: 0, eps: 3.9, sigma: 5, r: 0, q: 0 });
export function blank(): Project {
  const free = (): Condition => ({ type: "free", value: 0, ambient: 293.15 });
  const electric = faces.map(free),
    heat = faces.map(free);
  electric[0] = { ...free(), type: "fixed", value: 2 };
  electric[1].type = "fixed";
  heat[2] = { ...free(), type: "fixed", value: 293.15 };
  return {
    format: 2,
    name: "Untitled project",
    w: 4,
    h: 3,
    bg: material(),
    items: [],
    physics: { optical: true, heat: false, electric: "off" },
    bc: { electric, heat, left: null, bottom: null },
    study: { res: 24, order: 1, count: 1, wavelength: 1550, target: 0 },
  };
}
export function item(p: Project, kind: Kind, x: number, y: number, w: number, h: number, points: Point[] = []): Shape {
  let number = p.items.length + 1;
  while (p.items.some((s) => s.name === title(kind) + " " + number)) number++;
  return {
    kind,
    x,
    y,
    w,
    h,
    points,
    op: "layer",
    name: title(kind) + " " + number,
    mat: { ...material(3.48), k: 5, dn: 0.00018, sigma: 25, eps: 12 },
  };
}
export function tidyShape(p: Project, s: Shape) {
  // Avoid exposing pointer-coordinate roundoff in the dimension editor.
  for (const key of ["x", "y", "w", "h"] as const) s[key] = +numeric(s[key], 7);
  s.x = clamp(s.x, (s.w - p.w) / 2, (p.w - s.w) / 2);
  s.y = clamp(s.y, (s.h - p.h) / 2, (p.h - s.h) / 2);
  return s;
}
export function example(name: string): Project {
  const doc = blank(),
    fiber = name === "Step-index fiber",
    pair = name === "Directional coupler",
    heated = name === "Heated strip",
    pockels = name === "Pockels strip";
  doc.name = name;
  doc.w = fiber ? 50 : pair ? 2.8 : pockels ? 2.4 : 2.1;
  doc.h = fiber ? 50 : pockels ? 1.8 : 1.62;
  doc.items = (pair ? [-0.35, 0.35] : [0]).map((x, i) => {
    const s = item(
      doc,
      fiber ? "circle" : "rectangle",
      x,
      0,
      fiber ? 8.2 : pockels ? 0.8 : 0.5,
      fiber ? 8.2 : pockels ? 0.4 : 0.22,
    );
    s.name = fiber ? "Core" : pair ? "Rail " + (i + 1) : "Strip";
    if (fiber) s.mat.n = 1.4507;
    if (pockels) Object.assign(s.mat, { n: 2.2, eps: 28, r: 30 });
    return s;
  });
  if (fiber) doc.bg.n = 1.444;
  if (pockels) doc.bc.electric[0].value = 5;
  doc.physics = { optical: true, heat: heated, electric: heated ? "current" : pockels ? "static" : "off" };
  Object.assign(doc.study, { order: 2, count: pair ? 2 : 1, target: fiber ? 1.4475 : pockels ? 1.95 : 2.5 });
  return doc;
}
function validate(obj: unknown, template: unknown) {
  if (template === null) {
    if (obj !== null && obj !== "magnetic") throw Error();
    return;
  }
  if (typeof obj !== typeof template) throw Error();
  if (typeof obj === "number" && !Number.isFinite(obj)) throw Error();
  if (typeof obj === "string" && obj.length > 100) throw Error();
  if (Array.isArray(template)) {
    if (!Array.isArray(obj)) throw Error();
    if (template.length) {
      if (obj.length !== template.length) throw Error();
      obj.forEach((v, i) => validate(v, template[i]));
    }
  } else if (typeof template === "object") {
    if (!obj || typeof obj !== "object" || Object.keys(template).length !== Object.keys(obj).length) throw Error();
    for (const [key, value] of Object.entries(template)) validate((obj as Record<string, unknown>)[key], value);
  }
}
export function supportsTime(p: Project) {
  return !p.equations && p.physics.heat && !p.physics.optical && p.physics.electric === "off";
}
export function parse(doc: Project) {
  const scalar = (m: Material) => {
    const { model, loss, tensor, capacity, spectrum, alpha, young,poisson,expansion,conversion,...plain } = m;
    for(const v of [young,poisson,expansion,conversion]) if(v!==undefined) validate(v,0);
    if (spectrum !== undefined && (!spectrum || model || tensor)) throw Error("Choose one optical model.");
    if (alpha !== undefined && (!Number.isFinite(alpha) || Math.abs(alpha)>1)) throw Error("Invalid resistivity slope.");
    if (capacity !== undefined && (!Number.isFinite(capacity) || capacity < 1)) throw Error("Invalid heat capacity.");
    if (model !== undefined) validate(model, "");
    if (loss !== undefined) validate(loss, 0);
    if (tensor !== undefined)
      validate(tensor, [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ]);
    return plain;
  };
  if (doc.workbench !== undefined) {
    const {dualGrid,...recipe}=doc.workbench;
    if(dualGrid!==undefined)validate(dualGrid,false);
    validate(recipe, studyDefaults);
    const plan = doc.workbench;
    if (!["measure","search","ports"].includes(plan.kind) ||
        !["min","max","match"].includes(plan.goal) ||
        !["mean","min","max","integral","probe","line","observable"].includes(plan.reduction) ||
        !Number.isInteger(plan.count) || plan.count < 2 || plan.count > 25)
      throw Error("Invalid workbench study.");
  }
  validateAnalysis(doc.analysis, 2);
  const { fieldSystem, composition, analysis, workbench, ramPercent, parameters, domainBindings, guides, equations, feedback, coupling, bend, qualityPasses, adaptiveMesh, adaptiveLevels, adaptiveTarget, adaptiveStrips, featureResolution, layerGrading, transient, flow, ...base } = doc;
  if(fieldSystem!==undefined)fieldOrder(fieldSystem);
  if(composition!==undefined) {
    validate(composition,compositionDefaults);
    if(composition.laws.length>4 || !["fixed","move","remesh"].includes(composition.motion) ||
       !["conservative","interpolate"].includes(composition.transfer) ||
       !["anderson","segregated","newton_krylov"].includes(composition.method)) throw Error("Invalid coupled solver.");
    for(const law of composition.laws) {
      validate(law,auxiliaryDefaults);
      if(law.unit!=="K") throw Error("Invalid auxiliary field unit.");
    }
  }
  if (layerGrading !== undefined) {
    validate(layerGrading, {growth: 1, layers: 1});
    if (layerGrading.growth < 1 || layerGrading.growth > 2 || !Number.isInteger(layerGrading.layers) ||
        layerGrading.layers < 1 || layerGrading.layers > 8) throw Error("Invalid layer grading.");
  }
  if (ramPercent !== undefined && (!Number.isFinite(ramPercent) || ramPercent < 5 || ramPercent > 80))
    throw Error("Choose a RAM share from 5 to 80%.");
  if (qualityPasses !== undefined && (!Number.isInteger(qualityPasses) || qualityPasses < 0 || qualityPasses > 8))
    throw Error("Invalid mesh quality pass count.");
  if (adaptiveLevels !== undefined && (!Number.isInteger(adaptiveLevels) || adaptiveLevels < 3 || adaptiveLevels > studyLimits.refinementMax)) throw Error("Invalid refinement level count.");
  if (adaptiveTarget !== undefined && !(Number.isFinite(adaptiveTarget) && adaptiveTarget >= 0.001 && adaptiveTarget <= 25)) throw Error("Invalid adaptive target.");
  if (adaptiveStrips !== undefined && (!Array.isArray(adaptiveStrips) || adaptiveStrips.length !== 2 ||
      adaptiveStrips.some(axis => !Array.isArray(axis) || axis.length > 256 || axis.some(x => !Number.isFinite(x) || Math.abs(x) > 0.5)))) throw Error("Invalid adaptive strips.");
  if(adaptiveMesh !== undefined && typeof adaptiveMesh !== "boolean") throw Error("Invalid mesh mode.");
  if(flow!==undefined) {
    validate({...channelDefaults,...flow},channelDefaults);
    if(equations || transient || doc.physics.optical || doc.physics.heat || doc.physics.electric!=="off" || !["none","dye","heat"].includes(flow.transport))
      throw Error("Invalid channel configuration.");
  }
  if (transient !== undefined) {
    const {lumped,...thermalSettings}=transient;
    if(lumped!==undefined)validate(lumped,false);
    validate(thermalSettings, { duration: 0, steps: 0, initial: 0, profile: "" });
    if (!supportsTime(doc) || !["uniform", "pulses"].includes(transient.profile) || transient.initial < 0 ||
        transient.duration < 1e-6 || transient.duration > 1e12 || !Number.isInteger(transient.steps) ||
        transient.steps < 1 || transient.steps > 200) throw Error("Invalid transient heat study.");
  }
  if (coupling !== undefined) validate(coupling, { joule: true, thermal: true, pockels: true });
  if (bend !== undefined) {
    validate(bend, { radius: 1, absorber: 1 });
    if (bend.radius <= 0 || bend.absorber <= 0) throw Error("Invalid bend radius or PML.");
  }
  if (feedback !== undefined && (!Number.isFinite(feedback) || Math.abs(feedback) > 1))
    throw Error("Invalid feedback slope.");
  if (featureResolution !== undefined && ![1, 2, 3].includes(featureResolution))
    throw Error("Invalid feature resolution.");
  if (parameters !== undefined && (typeof parameters !== "string" || parameters.length > 4096)) throw Error();
  if (domainBindings !== undefined && (!domainBindings || typeof domainBindings !== "object" || Array.isArray(domainBindings) ||
      Object.entries(domainBindings).some(([key, value]) => !["w", "h"].includes(key) || typeof value !== "string")))
    throw Error("Invalid domain bindings.");
  if (guides !== undefined) {
    if (!Array.isArray(guides) || guides.length > 50) throw Error();
    guides.forEach((v) => validate(v, [0, 0]));
  }
  validate({ ...base, bg: scalar(doc.bg) }, blank());
  if (
    doc.format !== 2 ||
    doc.w < 0.001 ||
    doc.h < 0.001 ||
    doc.w > studyLimits.maxLengthUm ||
    doc.h > studyLimits.maxLengthUm ||
    doc.items.length > 24 ||
    !["off", "static", "current"].includes(doc.physics.electric)
  )
    throw Error();
  doc.items.forEach((s, i) => {
    const { locked, hidden, bind, group, refinement, folder, ...shape } = s;
    if (folder !== undefined) validate(folder, "");
    if (refinement !== undefined && ![1, 2, 3, 4].includes(refinement)) throw Error("Invalid local refinement.");
    if (locked !== undefined) validate(locked, false);
    if (hidden !== undefined) validate(hidden, false);
    if (group !== undefined) validate(group, "");
    if (bind !== undefined) Object.values(bind).forEach((v) => validate(v, ""));
    validate({ ...shape, mat: scalar(s.mat) }, item(doc, "rectangle", 0, 0, 1, 1));
    if (
      !["rectangle", "circle", "ellipse", "polygon"].includes(s.kind) ||
      !["layer", "union", "subtract", "intersect"].includes(s.op) ||
      (!i && s.op !== "layer") ||
      s.w <= 0 ||
      s.h <= 0 ||
      s.points.length > 16
    )
      throw Error();
    if (s.kind === "polygon" && s.points.length < 3) throw Error();
    s.points.forEach((v) => validate(v, [0, 0]));
  });
  return resolve(doc);
}
export function sample(
  modelData: Result,
  p: Project,
  fieldIndex: number,
  vertical: boolean,
  point: Point | null,
): Curve {
  const field = modelData.fields[fieldIndex],
    along = vertical ? 1 : 0,
    cross = 1 - along;
  const length = along ? p.h : p.w,
    span = along ? p.w : p.h;
  const coordinate = Math.min(point?.[cross] ?? 0, span * (0.5 - 1e-10));
  const segments: number[][] = [];
  modelData.cells.forEach((cell, index) => {
    const positions = [];
    for (let i = 0; i < 3; i++) {
      const a = modelData.points[cell[i]],
        b = modelData.points[cell[(i + 1) % 3]];
      if (a[cross] > coordinate === b[cross] > coordinate) continue;
      positions.push(a[along] + ((coordinate - a[cross]) * (b[along] - a[along])) / (b[cross] - a[cross]));
    }
    // A vertex touch has zero length and would introduce a vertical spike.
    if (positions.length === 2 && Math.abs(positions[1] - positions[0]) > Number.EPSILON * length * 8)
      segments.push([Math.min(...positions), Math.max(...positions), field.values[index]]);
  });
  segments.sort((a, b) => a[0] - b[0]);
  return {
    segments,
    field: field.name,
    vertical,
    length,
    caption: (vertical ? "x" : "y") + " = " + numeric(coordinate) + " µm",
  };
}

// Project every triangle into the local coordinates of each path segment.
// Keep the original piecewise constant cell values even across interfaces.
export function pathSample(data: Result, field: number, path: Point[]): Curve {
  const segments: number[][] = [];
  let length = 0;
  for (let j = 1; j < path.length; j++) {
    const [x, y] = path[j - 1],
      dx = path[j][0] - x,
      dy = path[j][1] - y;
    const span = Math.hypot(dx, dy);
    if (!span) continue;
    const points = data.points.map(([a, b]) => [
      ((a - x) * dx + (b - y) * dy) / span,
      ((b - y) * dx - (a - x) * dy) / span,
    ]);
    const start = segments.length;
    for (const sign of [1, -1]) {
      data.cells.forEach((cell, i) => {
        const hits: number[] = [];
        for (let k = 0; k < 3; k++) {
          const [a, u] = points[cell[k]],
            [b, v] = points[cell[(k + 1) % 3]];
          if (u * sign > 0 !== v * sign > 0) hits.push(a + ((b - a) * u) / (u - v));
        }
        const left = Math.max(0, Math.min(...hits)),
          right = Math.min(span, Math.max(...hits));
        if (right > left + span * 1e-12) segments.push([length + left, length + right, data.fields[field].values[i]]);
      });
      if (segments.length > start) break;
    }
    length += span;
  }
  segments.sort((a, b) => a[0] - b[0]);
  return {
    segments: segments.map(([a, b, v]) => [a - length / 2, b - length / 2, v]),
    length,
    caption: numeric(length, 5) + " µm",
    field: data.fields[field].name,
    vertical: false,
  };
}
export function onPath(path: Point[], distance: number): Point {
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i - 1],
      dx = path[i][0] - x,
      dy = path[i][1] - y,
      length = Math.hypot(dx, dy);
    if (length && distance <= length) return [x + (dx * distance) / length, y + (dy * distance) / length];
    distance -= length;
  }
  return path.at(-1)!;
}

export function triangleArea(data: Result, cell: number) {
  const [a, b, c] = data.cells[cell].map((i) => data.points[i]);
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
}

// Compare cell-centered fields at the current triangle centroids. A uniform
// spatial index avoids scanning every reference cell for every sample.
export function referenceSamples(mesh: Result, reference: Result, values: number[]) {
  const count = Math.ceil(Math.sqrt(reference.cells.length / 4));
  const bounds = [0,1].map(k => {
    const coords = reference.points.map(p=>p[k]);
    return [Math.min(...coords),Math.max(...coords)];
  });
  const bin = (v:number,k:number) => clamp(Math.floor(count*(v-bounds[k][0])/(bounds[k][1]-bounds[k][0])),0,count-1);
  const bins: number[][] = Array.from({length:count*count},()=>[]);
  reference.cells.forEach((tri,i)=>{
    const x = tri.map(n=>bin(reference.points[n][0],0)), y=tri.map(n=>bin(reference.points[n][1],1));
    for(let v=Math.min(...y);v<=Math.max(...y);v++)
      for(let u=Math.min(...x);u<=Math.max(...x);u++) bins[v*count+u].push(i);
  });
  return mesh.cells.map(nodes=>{
    const [x,y]=[0,1].map(k=>nodes.reduce((sum,n)=>sum+mesh.points[n][k]/3,0));
    const i=bins[bin(y,1)*count+bin(x,0)].find(id=>{
      const [a,b,c]=reference.cells[id].map(n=>reference.points[n]);
      const cross=(u:Point,v:Point)=>(v[0]-u[0])*(y-u[1])-(v[1]-u[1])*(x-u[0]);
      const sides=[cross(a,b),cross(b,c),cross(c,a)];
      return Math.min(...sides)>=0 || Math.max(...sides)<=0;
    });
    if (i===undefined) throw Error("The reference mesh does not cover this domain.");
    return values[i];
  });
}

export function adaptiveQuantity(p: Project) {
  if(p.workbench?.kind==="ports")return "";
  if (p.equations?.length) return "Mean " + p.equations[0].name + " (" + p.equations[0].unit + ")";
  if (p.flow) return p.flow.bodyForces ? "Drag (µN/m)" : "Pressure drop (Pa)";
  if (p.transient) return "Final peak temperature (K)";
  if (p.physics.optical) return "Mode 1 Re(neff)";
  if (p.physics.electric === "static") return "Stored energy (J/m)";
  if (p.physics.electric === "current") return "Joule power (W/m)";
  return p.physics.heat ? "Peak temperature (K)" : "";
}
