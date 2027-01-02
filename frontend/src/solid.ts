import {fieldOrder} from "./fieldSystem";
import hardwareSpecs from "../../optifem_studio/hardware.json";
import {hardware, type Hardware} from "./hardware";
import { analysisDefaults, isRotating, machineModel, thermalControls, validateAnalysis, type Analysis } from "./physicsRegistry";
import studyLimits from "../../optifem_studio/limits.json";
import {exampleData, loadExample} from "./exampleData";
import { Project, Point } from "./model";

export type Vec = [number, number, number];

// Air domains derived from the OpenFOAM surface, ordered coarse to fine.
// Grid triples identify the offline meshes. Values are pressure spans in Pa.
export const motorBikeLevels: {grid: Vec; cells: number; value: number}[] = [
  { grid: [16, 6, 6], cells: 4884, value: 7.612171845165559e-08 },
  { grid: [20, 8, 8], cells: 10738, value: 7.64832296906099e-08 },
  { grid: [25, 10, 10], cells: 21861, value: 8.264710554569046e-08 },
];

// Finer wall meshes have no precomputed pressure reference.
const motorBikeMeshes: {grid: Vec; cells: number}[] = [
  ...motorBikeLevels,
  { grid: [32, 13, 13], cells: 29772 },
  { grid: [40, 17, 17], cells: 41700 },
];

export function defaultMeshView(p: Volume) {
  if (p.windTunnel || (p.physics === "fluid" && (fittedDomain(p)?.embeddedBody || (p.wallObjects && p.items.length)))) return "Object";
  if (p.items.length || (p.physics === "scattering" && p.fittedRegions?.length)) return "Solids";
  return "Full mesh";
}

// A fitted domain owns its geometry, boundary assignments and discrete grids.
// Inspectors use these capabilities regardless of the project or gallery name.
export function fittedDomain(p: Volume): {
  studies?: readonly string[];
  embeddedBody?: boolean;
  referenceScale?: number;
  shaft?: boolean;
  assembly?: string;
  blades?: boolean;
  title: string;
  faces: Partial<Record<string, string>>;
  levels: {grid: Vec; cells: number}[];
} | undefined {
  if (p.windTunnel) return {title: "Air domain", faces: {}, levels: motorBikeMeshes};
  if (!p.hardware) return;
  const design = hardware[p.hardware];
  const {title, faces} = design;
  const cells = "airCells" in design && p.physics !== "scattering"
    ? p.physics === "fluid" ? design.airCells : design.bodyCells
    : design.cells;
  const spec = hardwareSpecs[p.hardware as keyof typeof hardwareSpecs];
  const shaft = !!spec && "shaft" in spec && spec.shaft === true;
  const blades = !!spec && "bladeRoot" in spec;
  const assembly = spec && "assembly" in spec ? spec.assembly : undefined;
  const studies = p.bodyInstances ? ["fluid","scattering"] : spec && "studies" in spec ? spec.studies : undefined;
  const embeddedBody = "embeddedBody" in spec && spec.embeddedBody;
  const scales = [1, ...("referenceScale" in spec ? [spec.referenceScale] : []), ...(embeddedBody ? [10000] : [])];
  const referenceScale = scales.find(scale => p.size.every((x,i) => x >= spec.size[i]*scale/4 && x <= spec.size[i]*scale*4));
  return {title, faces, shaft, blades, assembly, studies, embeddedBody, referenceScale, levels: [8, 10, 13, 17, 22].map((n, i) => ({grid: [n,n,n], cells: cells[i]}))};
}

export const transitionDefaults = {midpoint:320,width:10,latent_heat:2e7,hot_ratio:1.5,relaxation_time:50,relaxed_ratio:.9};
export type Medium = { transition?:typeof transitionDefaults; capacity?:number; thermalSlope?:number; alpha?:number; n: number; loss: number; eps: number; sigma: number; k: number; q: number };
export type Contact = "terminal" | "ground" | "sink";
export type NamedPlane = { body: string; bodyId?: string; plane: string };
export type Patch = { meshId: string; region?: number; faces: Vec[] };
export type BoundaryTarget = string | Patch | NamedPlane | { body: string; bodyId?: string; surface: true };
export type FaceMode = "surface" | "flat" | "triangles";
export type Body = {
  folder?: string;
  selectionId?: string;
  revolved?: boolean;
  originalY?:number;
  originalAngle?:number;
  lockAxes?: boolean;
  edgeLengths?: (number|null)[];
  edgeFeature?: {radius:number; rounded:boolean; mask?:number};
  centerBindings?: [string, string, string];
  bindings?: [string, string, string];
  angle?: number;
  medium?: string;
  name: string;
  kind: "box" | "cylinder" | "sphere" | "extrusion";
  meshSize?: number;
  center: Vec;
  size: Vec;
  points: Point[];
  mat: Medium;
  op: "layer" | "union" | "subtract" | "intersect";
};
export const planes = {x_min:"−X",x_max:"+X",y_min:"−Y",y_max:"+Y",z_min:"−Z",z_max:"+Z"};
export const closures = {sst:"k–ω SST · RANS",newtonian:"Laminar",mixing_length:"Mixing length",wale:"WALE · LES",smagorinsky:"Smagorinsky · LES"};
export type ArrayFeature = {
  seed:string; members:string[]; columns:number; rows:number;
  dx:number; dy:number; circular:boolean; cx:number; cy:number;
  mirror?: {axis:number;offset:number};
};
export type BodyInstance = {offset:Vec; angle:number; scale:number};
export type Volume = {
  bodyInstances?: BodyInstance[];
  hardware?: Hardware;
  turbofan?: {
    inlet:number; discharge:number; combustor:number; turbine:number; exhaust:number; coolant:number;
    airFilm:number; gasFilm:number; coolantFilm:number;
  };
  windTunnel?: "motorBike";
  wallObjects?: boolean;
  excludedObject?: Pick<Volume,"bodyInstances"|"hardware"|"windTunnel"|"fittedRegions"|"size"|"grid"|"physics"|"solid"|"analysis"|"savedDrive"|"airframeHeating">;
  patterns?:ArrayFeature[];
  analysis?: Analysis;
  savedDrive?: Analysis;
  driveHistory?: Partial<Record<Analysis["kind"],Analysis>>;
  thermalLoad?: {conductivity:number; power:number; reference:number; expansion:number};
  complianceLoad?:{face:string;flux:number};
  topology?:{fill:number;radius:number;iterations:number;face:string;flux:number};
  portFaces?: string[];
  portPatches?:Record<string,string>;
  fluid?: {timeTolerance?:number;buoyancy?:{capacity:number;conductivity:number;expansion:number;hot:number;cold:number;tolerance:number};inlet:string; outlet:string|null; model:keyof typeof closures; density:number; speed:number; viscosity:number; scale:number; drag:number; steps:number; duration:number};
  solid?: {order?:1|2;tangentSolver?:"direct"|"gmres";smooth?:boolean;stability?:boolean;continuation?:"auto"|"load"|"arc";freestanding?:boolean;airspeed?:number;drive?:{body:string;force:number;gauge?:string[]};acceleration?:number;density?:number;modalDensity?:number;clamp:string; face:string; stop:string|null; gap:number; penalty:number; traction:number; steps:number; young:number; poisson:number; contrast:number};
  format: 3;
  featureSizing?: boolean;
  wallLayers?: {face:string; first:number; count:number};
  adaptiveLevels?: number;
  adaptiveTarget?: number;
  hp?: boolean;
  deposition?:{shape:Vec;samples:number[];watts:number};
  bisections?: {mesh:string; cells:number[] | "all"; metric?:number[][]}[];
  ac?: {frequency:number; lossTangent:number};
  structural?: {regionExpansion?:number;pressure?:number; loadedFace?:string; young:number; poisson:number; expansion:number; clamp:string};
  transient?: { duration:number; steps:number; lumped?:boolean; initial:number };
  feedback?: number;
  irradiance?: number;
  particleForces?:boolean;
  opticalFeedback?: {moving?:boolean;slope:number; expansion?:number; strain?:number; young?:number; poisson?:number};
  parameters?: string;
  bindings?: [string, string, string];
  fieldSystem?: import("./fieldSystem").FieldSystem;
  equations?: import("./equations").Equation[];
  contacts?: Partial<Record<Contact, BoundaryTarget>>;
  background?: string;
  media?: { custom?: boolean; spectrum?: import("./spectra").Spectrum; id: string; name: string; mat: Medium; model?: string }[];
  name: string;
  size: Vec;
  grid: Vec;
  physics: "fluid" | "solid" | "heat" | "static" | "current" | "joule" | "wave" | "scattering";
  angles?: Vec;
  waveSteps?: number;
  airframeHeating?: number;
  ramPercent?: number;
  maxMinutes?: number;
  compute?: "schwarz" | "auto" | "direct" | "cpu" | "metal" | "cuda";
  workers?: number;
  linearSolver?: "auto" | "direct" | "iterative" | "fgmres" | "matrix_free" | "auxiliary";
  ellipticity?: number;
  shell?: number;
  order?: number;
  bg: Medium;
  fittedRegions?: { name: string; materialName?: string; mat: Medium; medium?: string }[];
  items: Body[];
  voltage: number;
  electrodes: string;
  sink: string;
  temperature: number;
  pml: number;
  twoPort?: boolean;
  guidedMode?: number;
  portSweep?: {stop:number;count:number};
  modeMix?: {mode:number; amplitude:number; phase:number};
  wavelength: number;
};
export type Scalar = {
  imaginaryVectors?: Vec[];
  imaginary?: {values:number[];cellValues:number[]};
  expression?: string;
  quadratic?: number[];
  name: string;
  unit: string;
  values: number[];
  cellValues?: number[];
  vectors?: Vec[];
};
export type VolumeResult = {
  principalMPa?: import("./bodyViews").StressSample[];
  physicalChecks?: import("./model").Result["physicalChecks"];
  spectrumReading?: {metric:string; estimate:string | {center:number; width:number; q:number; minimum:boolean}};
  optimization?:{second?:{parameter:string;unit:string;values:number[];columns:number};objective:string;goal:string;parameter:string;unit:string;robust:boolean;best:number;values:number[];settings:number[];scores:(number|null)[];ids:number[]};
  failedNewtonHistory?: VolumeResult["newtonHistory"];
  solidDofs?:number;
  newtonHistory?: {lowestStiffness?:number;peakMeters?:number;linearIterations?:number[];method:"load"|"arc";start:number;load:number;accepted:boolean;residuals:number[];damping:number[]}[];
  eigenmodes?: {frequency:number; shape:Vec[]}[];
  activeMode?: number;
  scanTilt?:number;
  driveFrequency?:number;
  assemblyResponse?:number[];
  rotor?: {motion?:"torque"|"prescribed"; startingTorque?:number; rpm:number; slowdown?:number; torque?:number; power?:number; thrust?:number; inertia:number; stall?:number; timeConstant?:number; swirl?:number; stator?:{cells:number;flux:number;moment:number;traces:{points:Vec[];seconds:number}[]}};
  displacementNm?: Vec[];
  timeline?: import("./model").Result["timeline"];
  engine?: string;
  points: Vec[];
  meshId: string;
  selections?: Partial<Record<Contact, Vec[]>>;
  refinement?: import("./Verification").Refinement;
  currentImbalance?: number;
  chargeImbalance?: number;
  heatImbalance?: number;
  temperatureDefects?: number[];
  boundaryError?: Record<string,number>;
  physicsPlan?: import("./fieldSystem").ExecutedPlan;
  scaledResidual?: Record<string,number>;
  linearSolve?: { method: string; iterations: number; warnings?: string[]; residualHistory?: number[] };
  sampleIds?: number[];
  tetrahedronLimit?: number;
  limitReason?: string;
  budgetMiB?: number;
  localTargets?: number[];
  primitiveBits?: number[];
  heatedVolume?: number;
  filmTemperatures?: Record<string,number>;
  hardwarePatches?: Record<string, Vec[]>;
  resources?: {
    availableMiB: number;
    budgetMiB: number;
    peakMiB: number;
    seconds: number;
    unknowns: number;
    method: string;
    warning: string | null;
    fallback: boolean;
    elapsedSeconds?: number;
  };
  planningMiB?: number;
  solverPlan?: string;
  modal?: {names?:string[];frequency:number; sweep?:import("./network").Spectrum;left:number; beta:number[]; incident:number[][]; outgoing:number[][]; matrix:number[][][]};
  networkCheck?: {reciprocity:number; excess:number; defect:number; lossless:boolean; reverseResidual?:number; passed:boolean};
  reusedThermalSystem?: boolean;
  peakBytes?: number;
  profile?: import("./delivery").Profile;
  runtime?: Record<string,string>;
  verification?: import("./delivery").Evidence;
  ratios: number[];
  cells: number[][];
  labels: number[];
  volumes: number[];
  quality: { minimum: number; median: number; p1?: number; p5?: number; mean?: number; aspect: number; histogram: number[]; total: number };
  fields: Scalar[];
  compute?: string;
  studySeconds?: number;
  thermalResidual?: number;
  couplingDefects?: number[];
  electricResidual?: number;
  metricSources?: Record<string,string>;
  metrics: [string, number][];
  farField?: [number, number, number, number, number][];
  ports?: Record<string, number[]>;
};
export const physics = {
  fluid: "3D fluid flow",
  solid: "Solid mechanics",
  heat: "Heat transfer",
  static: "Electrostatics",
  current: "DC conduction",
  joule: "Joule heating",
  wave: "Full-wave Maxwell",
  scattering: "Free-space scattering",
};
export const physicsChoices = { ...physics, electrothermal: "Electrothermal feedback" };
export type PhysicsChoice = keyof typeof physicsChoices;
export function activePhysics(model: Volume): PhysicsChoice {
  return model.physics === "joule" && model.feedback !== undefined ? "electrothermal" : model.physics;
}
export function selectPhysics(model: Volume, kind: PhysicsChoice) {
  const domain = fittedDomain(model);
  const target = kind === "electrothermal" ? "joule" : kind;
  if (domain?.studies) {
    if (model.bodyInstances && target!=="fluid" && target!=="scattering")
      throw Error("Reset fitted objects in Geometry before switching to a body-only study.");
    if (!domain.studies.includes(target)) throw Error("Incompatible physics for this fitted solid.");
    if (model.physics === "solid" && model.analysis) model.savedDrive = model.analysis;
    if (model.structural && model.solid) {
      model.solid.young = model.structural.young;
      model.solid.poisson = model.structural.poisson;
    }
    if (target !== "heat" && target !== "joule") {
      delete model.structural;
      delete model.transient;
    }
    if (target !== "joule") delete model.feedback;
    if (model.physics === "solid" && !domain.embeddedBody) {
      model.sink = model.solid?.clamp ?? "y_min";
      delete model.contacts;
    }
    if (domain.embeddedBody) {
      delete model.waveSteps;
      delete model.irradiance;
      delete model.opticalFeedback;
      delete model.deposition;
      if (target === "heat" && model.airframeHeating === undefined) {
        model.airframeHeating = 1e6 * (12000 / model.size[0]) ** 2;
        model.sink = "y_min";
      }
      if (model.physics === "heat") model.airframeHeating = model.bg.q;
      model.bg.q = target === "heat" ? model.airframeHeating ?? 0 : 0;
      if (target === "fluid") model.fluid ??= {inlet:"x_min",outlet:"x_max",speed:.01 * 12000 / model.size[0],density:1.225,viscosity:1.81e-5,model:"newtonian",scale:.1,steps:1,duration:0,drag:0};
      if (target === "solid") model.solid ??= {young:70,poisson:.33,contrast:1,freestanding:true,clamp:"y_min",face:"z_min",traction:.001,stop:null,gap:1,penalty:50,steps:2};
    }
    if (target === "solid" || target === "scattering" || target === "fluid") delete model.contacts;
    else if (target !== "heat" && !model.contacts)
      model.contacts = {terminal:"z_min", ground:"y_min"};
  }
  delete model.thermalLoad;
  delete model.analysis;
  if (domain?.studies && target === "solid" && model.savedDrive) {
    model.analysis = model.savedDrive;
    delete model.savedDrive;
  }
  delete model.topology;
  delete model.complianceLoad;
  model.physics = target;
  if (kind === "fluid" || kind === "solid") {
    delete model.transient;
    delete model.ac;
    delete model.feedback;
    delete model.structural;
    delete model.adaptiveTarget;
    model.compute = "direct";
    if (kind === "fluid") model.fluid ??= {inlet:"x_min",outlet:"x_max",speed:.05,density:1000,viscosity:.001,model:"newtonian",scale:.1,steps:1,duration:0,drag:0};
    else model.solid ??= {young:.001,poisson:.25,contrast:1,clamp:"x_min",face:"x_max",traction:.05,stop:null,gap:.02*model.size[0],penalty:50,steps:4};
  }
  if (kind === "electrothermal") model.feedback ??= 0.0039;
  else if (kind === "joule") delete model.feedback;
}
const volumes = exampleData.filter(entry => entry.kind === "volume");
export const volumeCatalog = volumes.map(entry => [entry.name, entry.category, entry.description] as const);
export const volumeAdditions = volumes.filter(entry => entry.new).map(entry => [entry.name, entry.category, entry.description] as const);
export const examples = volumeCatalog.map(([name]) => name);
export function body(kind: Body["kind"], size: Vec): Body {
  return {
    kind,
    name: kind[0].toUpperCase() + kind.slice(1),
    center: [0, 0, 0],
    size: kind === "sphere" ? [size[0], size[0], size[0]] : kind === "cylinder" ? [size[0], size[0], size[2]] : size,
    op: "layer",
    mat: { n: 1.5, loss: 0, k: 5, q: 0, eps: 8, sigma: 50 },
    points:
      kind === "extrusion"
        ? [
            [-0.5, -0.5],
            [0.5, -0.5],
            [0, 0.5],
          ]
        : [],
  };
}
export function preset(name: string): Volume {
  return loadExample(name, "volume") as Volume;
}
export function extrude(section: Project): Volume {
  if ([section.bg, ...section.items.map((s) => s.mat)].some((m) => m.tensor))
    throw Error("Extrusion requires scalar indices.");
  const p = preset("Blank volume");
  const extrudeEquation = (row:import("./equations").Equation):import("./equations").Equation => ({
      ...row,
      ...(row.gradients?{gradients:Object.fromEntries(Object.entries(row.gradients).map(([key,matrix])=>
        [key,[...matrix.map(axis=>[...axis,0]),[0,0,0]]]))}:{}),
      drift: [...row.drift, 0],
      faces: [...row.faces, { kind: "flux", value: 0 }, { kind: "flux", value: 0 }],
    });
  if(section.equations)p.equations=section.equations.map(extrudeEquation);
  if(section.fieldSystem)p.fieldSystem={...section.fieldSystem,stages:section.fieldSystem.stages.map(rows=>rows.map(extrudeEquation))};
  if (section.parameters) p.parameters = section.parameters;
  if (section.domainBindings) p.bindings = [section.domainBindings.w ?? "", section.domainBindings.h ?? "", ""];
  p.name = section.name + " · 3D";
  p.size = [section.w, section.h, Math.max(section.w, section.h)];
  p.grid = [18, 18, 6];
  p.physics =
    section.physics.electric === "current"
      ? section.physics.heat
        ? "joule"
        : "current"
      : section.physics.electric === "static"
        ? "static"
        : section.physics.heat
          ? "heat"
          : "wave";
  if (p.physics === "wave") p.grid = [10, 10, 16];
  p.wavelength = section.study.wavelength / 1000;
  p.bg = { ...section.bg, loss: section.bg.loss ?? 0 };
  p.items = section.items.map((s) => {
    const t = body(s.kind === "circle" ? "cylinder" : s.kind === "rectangle" ? "box" : "extrusion", [
      s.w,
      s.h,
      p.size[2] * (p.physics === "wave" ? 0.5 : 1),
    ]);
    t.center = [s.x, s.y, 0];
    if (s.bind) {
      t.centerBindings = [s.bind.x ?? "", s.bind.y ?? "", ""];
      t.bindings = [s.bind.w ?? "", s.kind === "circle" ? "" : s.bind.h ?? "", ""];
    }
    t.name = s.name;
    t.op = s.op;
    t.mat = { ...s.mat, loss: s.mat.loss ?? 0 };
    if (s.kind === "polygon") t.points = s.points;
    if (s.kind === "ellipse")
      t.points = Array.from({ length: 32 }, (_, i) => [
        Math.cos((i * Math.PI) / 16) / 2,
        Math.sin((i * Math.PI) / 16) / 2,
      ]);
    return t;
  });
  return p;
}
export function parseVolume(input: unknown): Volume {
  const legacy = input as Volume & { rotor?: Record<string, number> };
  let p: Volume = legacy;
  if (legacy.rotor !== undefined) {
    const {rotor, ...project} = legacy;
    if (!rotor || project.analysis || (rotor.swirl === undefined) === (rotor.vaneAngle === undefined))
      throw Error("Choose either guide vanes or an imposed inlet swirl.");
    const {density, ...options} = rotor;
    p = {...project, analysis: {
      kind: rotor.vaneAngle === undefined ? "swirlDrive" : "axialStage",
      options: {...options, rotorDensity:density, prescribeSpeed:Number(rotor.rpm !== undefined)},
    }};
  }
  if (p.bodyInstances!==undefined && (
      (!p.windTunnel && p.hardware!=="crm") || !["fluid","scattering"].includes(p.physics) ||
      !Array.isArray(p.bodyInstances) || !p.bodyInstances.length || p.bodyInstances.length>4 ||
      p.bodyInstances.some(item=>!item || !Array.isArray(item.offset) || item.offset.length!==3 ||
        !item.offset.every(Number.isFinite) || !Number.isFinite(item.angle) || Math.abs(item.angle)>360 ||
        !Number.isFinite(item.scale) || item.scale<0.1 || item.scale>3)))
    throw Error("Check fitted object transforms.");
  if (p.wallObjects!==undefined && typeof p.wallObjects!=="boolean") throw Error("Invalid wall setting.");
  if (p.excludedObject!==undefined) {
    const saved=p.excludedObject;
    if (!saved || typeof saved!=="object" || p.hardware || p.windTunnel ||
        !((saved.hardware==="crm" && !saved.windTunnel) ||
          (saved.windTunnel==="motorBike" && !saved.hardware && saved.physics==="fluid")))
      throw Error("Invalid excluded geometry.");
    parseVolume({...p,...saved,excludedObject:undefined,items:[],equations:undefined,contacts:undefined});
  }
  if(p.fieldSystem!==undefined)fieldOrder(p.fieldSystem);
  validateAnalysis(p.analysis, 3);
  validateAnalysis(p.savedDrive, 3);
  if(p.driveHistory!==undefined) {
    if(!p.driveHistory || typeof p.driveHistory!=="object" || Array.isArray(p.driveHistory)) throw Error("Invalid drive history.");
    for(const [kind,analysis] of Object.entries(p.driveHistory)) {
      validateAnalysis(analysis,3);
      if(analysis.kind!==kind || !isRotating(analysis)) throw Error("Invalid saved drive.");
    }
  }
  if (p.thermalLoad !== undefined) {
    const load = p.thermalLoad;
    if (!load || !isRotating(p.analysis) || thermalControls.some(([id,,,min,max])=>
      !Number.isFinite(load[id]) || load[id]<min || load[id]>max))
      throw Error("Invalid rotating thermal load.");
  }
  if (p.analysis && (isRotating(p.analysis) || machineModel(p.analysis))) {
    if (p.physics !== "solid" || !p.solid) throw Error("Machine loads require solid mechanics.");
    p = {...p, analysis:analysisDefaults(p.analysis.kind, p.analysis)};
  }
  if (p.portFaces !== undefined && (!p.guidedMode || p.portSweep || !Array.isArray(p.portFaces) || p.portFaces.length < 2 ||
      new Set(p.portFaces).size !== p.portFaces.length || p.portFaces.some(f=>!Object.hasOwn(planes,f)))) throw Error("Invalid guided port faces.");
  if(p.complianceLoad!==undefined && (!p.complianceLoad || !["heat","solid"].includes(p.physics) ||
    !Object.hasOwn(planes,p.complianceLoad.face) || !Number.isFinite(p.complianceLoad.flux) || p.complianceLoad.flux<=0))
    throw Error("Invalid compliance load.");
  if(p.topology!==undefined){
    const t=p.topology;
    if(!t||!["heat","solid"].includes(p.physics)||![t.fill,t.radius,t.iterations,t.flux].every(Number.isFinite)||
        !(t.fill>=1&&t.fill<=99&&t.radius>0&&Number.isInteger(t.iterations)&&t.iterations>=1&&t.iterations<=40&&Object.hasOwn(planes,t.face)))
      throw Error("Invalid material design controls.");
  }
  if(p.portPatches!==undefined&&(!p.portPatches||typeof p.portPatches!=="object"||Array.isArray(p.portPatches)||
    Object.entries(p.portPatches).some(([face,name])=>!p.portFaces?.includes(face)||typeof name!=="string"||!name)))
    throw Error("Invalid port patch.");
  const f=p.fluid, s=p.solid;
  if(f?.model==="sst" && (!f.duration || f.timeTolerance!==undefined || !(f.scale>0 && f.scale<=1)))
    throw Error("SST needs fixed transient steps and intensity in (0, 1].");
  if(f?.timeTolerance!==undefined&&(!f.duration||!Number.isFinite(f.timeTolerance)||f.timeTolerance<1e-8||f.timeTolerance>0.1))
    throw Error("Invalid adaptive time tolerance.");
  if(f?.buoyancy!==undefined){
    const t=f.buoyancy;
    if(!t||![t.capacity,t.conductivity,t.expansion,t.hot,t.cold,t.tolerance].every(Number.isFinite)||
        !(t.capacity>0&&t.conductivity>0&&t.hot>t.cold&&t.cold>0&&t.expansion>=0&&t.tolerance>0)||
        f.model!=="newtonian"||f.duration||f.outlet||f.drag)throw Error("Invalid buoyancy settings.");
  }
  if(s && ((s.order!==undefined && ![1,2].includes(s.order)) ||
      (s.tangentSolver!==undefined && !["direct","gmres"].includes(s.tangentSolver)) ||
      [s.smooth,s.stability].some(v=>v!==undefined && typeof v!=="boolean")))
    throw Error("Invalid solid solver settings.");
  if(s?.continuation!==undefined && !["auto","load","arc"].includes(s.continuation)) throw Error("Invalid continuation method.");
  if(s?.modalDensity!==undefined&&(!Number.isFinite(s.modalDensity)||s.modalDensity<=0||s.stop))throw Error("Invalid prestress settings.");
  if ((p.physics==="fluid" || f!==undefined) && (!f || !Object.hasOwn(closures,f.model) || !Object.hasOwn(planes,f.inlet) ||
      (f.outlet!==null && (!Object.hasOwn(planes,f.outlet) || f.outlet===f.inlet)) ||
      ![f.density,f.speed,f.viscosity,f.scale,f.steps,f.duration,f.drag].every(Number.isFinite) ||
      !Number.isInteger(f.steps) || f.steps<1 || f.steps>100 || f.duration<0 || f.drag<0 || Math.min(f.density,f.speed,f.viscosity)<=0))
    throw Error("Invalid flow settings.");
  if ((p.physics==="solid" || s!==undefined) && (!s || !Object.hasOwn(planes,s.clamp) || !Object.hasOwn(planes,s.face) || s.face===s.clamp ||
      (s.stop!==null && (!Object.hasOwn(planes,s.stop) || s.stop===s.clamp)) ||
      ![s.young,s.poisson,s.contrast,s.steps,s.traction,s.gap,s.penalty].every(Number.isFinite) ||
      !Number.isInteger(s.steps) || s.steps<1 || s.steps>100 || s.young<=0 || s.contrast<=0 || s.gap<0 || s.penalty<=0 || s.poisson<-.99 || s.poisson>.49))
    throw Error("Invalid solid settings.");
  if (s?.airspeed !== undefined && (!fittedDomain(p)?.embeddedBody || !s.freestanding ||
      !Number.isFinite(s.airspeed) || s.airspeed < 1e-10 || s.airspeed > 1e3))
    throw Error("Air loading requires a fitted air domain and a positive speed.");
  if (s && ((s.freestanding !== undefined && typeof s.freestanding !== "boolean") ||
      (s.freestanding && (s.stop || s.modalDensity !== undefined)) ||
      (s.drive && (!s.freestanding || typeof s.drive.body !== "string" || !Number.isFinite(s.drive.force) ||
        (s.drive.gauge && (!Array.isArray(s.drive.gauge) || s.drive.gauge.length !== 2 || !s.drive.gauge.every(n => typeof n === "string"))))) ||
      (s.acceleration !== undefined && (s.drive || !s.freestanding || !Number.isFinite(s.acceleration) || !Number.isFinite(s.density) || s.density! <= 0))))
    throw Error("Invalid freestanding load.");
  if (p.featureSizing !== undefined && typeof p.featureSizing !== "boolean") throw Error("Invalid feature sizing.");
  if (p.wallLayers !== undefined) {
    const wall = p.wallLayers;
    if (!wall || !["x_min","x_max","y_min","y_max","z_min","z_max"].includes(wall.face) ||
        !Number.isInteger(wall.count) || wall.count<1 || wall.count>12 ||
        !Number.isFinite(wall.first) || wall.first<1e-9 || wall.first>1e4) throw Error("Invalid wall layers.");
  }
  if (p.deposition!==undefined) {
    const d=p.deposition;
    if(!d||!Array.isArray(d.shape)||d.shape.length!==3||d.shape.some(n=>!Number.isInteger(n)||n<2||n>128)||
      !Array.isArray(d.samples)||d.samples.length>4096||d.samples.length!==d.shape.reduce((a,b)=>a*b,1)||
      !d.samples.every(x=>Number.isFinite(x)&&x>=0)||!d.samples.some(x=>x>0)||!Number.isFinite(d.watts)||d.watts<0||d.watts>1e9)
      throw Error("Invalid absorbed power map.");
  }
  if (p.adaptiveLevels !== undefined && (!Number.isInteger(p.adaptiveLevels) || p.adaptiveLevels < 3 || p.adaptiveLevels > studyLimits.refinementMax)) throw Error("Invalid refinement level count.");
  if (p.adaptiveTarget !== undefined && !(Number.isFinite(p.adaptiveTarget) && p.adaptiveTarget >= 0.001 && p.adaptiveTarget <= 25))
    throw Error("Invalid adaptive change target.");
  if (p.transient !== undefined) {
    const t = p.transient;
    if (!t || (t.lumped!==undefined && typeof t.lumped!=="boolean") || !["heat","joule"].includes(p.physics) || p.equations || !Number.isInteger(t.steps) || t.steps<1 || t.steps>200 ||
        !Number.isFinite(t.duration) || t.duration<1e-6 || t.duration>1e12 || !Number.isFinite(t.initial) || t.initial<0 || t.initial>1e6)
      throw Error("Invalid transient volume settings.");
  }
  const vector = (v: Vec) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const medium = (m: Medium) =>
    (m.transition===undefined || (!!m.transition && Object.keys(transitionDefaults).every(k=>Number.isFinite(m.transition![k as keyof typeof transitionDefaults])) &&
      m.transition.midpoint>=1 && m.transition.width>=.01 && m.transition.latent_heat>=0 && m.transition.hot_ratio>0 &&
      m.transition.relaxation_time>=0 && m.transition.relaxed_ratio>0 && (m.transition.relaxation_time>0 || m.transition.relaxed_ratio===1))) &&
    (m.capacity===undefined || (Number.isFinite(m.capacity) && m.capacity>=1 && m.capacity<=1e12)) &&
    (m.thermalSlope===undefined || (Number.isFinite(m.thermalSlope) && Math.abs(m.thermalSlope)<=1)) &&
    (m.alpha===undefined || (Number.isFinite(m.alpha) && Math.abs(m.alpha)<=1)) && Object.keys(preset("Blank volume").bg).every((key) => Number.isFinite(m[key as keyof Medium]));
  if (
    p.media !== undefined &&
    (!Array.isArray(p.media) ||
      p.media.some(
        (m) =>
          !m ||
          (m.model !== undefined && typeof m.model !== "string") ||
          typeof m.id !== "string" ||
          typeof m.name !== "string" ||
          !medium(m.mat),
      ) ||
      new Set(p.media.map((m) => m.id)).size !== p.media.length)
  )
    throw Error("Invalid material library.");
  if (p.opticalFeedback !== undefined) {
    const feedback = p.opticalFeedback;
    if (!feedback || p.irradiance === undefined || !Number.isFinite(feedback.slope) || Math.abs(feedback.slope) > 1e5 ||
        (feedback.expansion !== undefined && (!Number.isFinite(feedback.expansion) || Math.abs(feedback.expansion)>1e4 ||
        !Number.isFinite(feedback.strain) || Math.abs(feedback.strain!)>100 || !(feedback.young! >= 1e-6 && feedback.young! <= 1e5) ||
        !(feedback.poisson! >= -0.99 && feedback.poisson! <= 0.499)))) throw Error("Invalid optical feedback settings.");
  }
  if (p.irradiance !== undefined && (!Number.isFinite(p.irradiance) || p.irradiance < 0 || p.irradiance > 1e16))
    throw Error("Invalid irradiance.");
  if (p.bisections !== undefined && (!Array.isArray(p.bisections) || p.bisections.length>=studyLimits.refinementMax ||
      p.bisections.some(pass=> !pass || !/^[a-f0-9]{64}$/.test(pass.mesh) ||
      (pass.metric !== undefined && (pass.cells === "all" || !Array.isArray(pass.cells) || !Array.isArray(pass.metric) ||
        pass.metric.length !== pass.cells.length || pass.metric.some(row => !Array.isArray(row) || row.length !== 6 ||
          row.some(value => !Number.isFinite(value) || Math.abs(value)>16)))) ||
      (pass.cells!=="all" && (!Array.isArray(pass.cells) || !pass.cells.length || pass.cells.length>1500 ||
        pass.cells.some(i=>!Number.isSafeInteger(i) || i<0))))))
    throw Error("Invalid element refinement history.");
  if (p.turbofan !== undefined) {
    const t=p.turbofan;
    if (p.hardware!=="fanjet" || !t || ![t.inlet,t.discharge,t.combustor,t.turbine,t.exhaust,t.coolant].every(v=>Number.isFinite(v)&&v>=1&&v<=3000) ||
        ![t.airFilm,t.gasFilm,t.coolantFilm].every(v=>Number.isFinite(v)&&v>=0.1&&v<=1e5))
      throw Error("Invalid engine temperatures or film coefficients.");
  }
  if (p.structural !== undefined) {
    const s = p.structural;
    if (!s || (s.regionExpansion !== undefined && !Number.isFinite(s.regionExpansion)) || ![s.young,s.poisson,s.expansion].every(Number.isFinite) || s.young <= 0 ||
        s.poisson <= -1 || s.poisson >= 0.5 || !/^[xyz]_(min|max)$/.test(s.clamp))
      throw Error("Invalid thermal expansion settings.");
  }
  if (p.feedback !== undefined && (!Number.isFinite(p.feedback) || Math.abs(p.feedback) > 1))
    throw Error("Invalid feedback slope.");
  if (
    p.contacts !== undefined &&
    (!p.contacts ||
      typeof p.contacts !== "object" ||
      Object.values(p.contacts).some((t) =>
        typeof t === "string"
          ? !/^[xyz]_(min|max)$/.test(t)
          : t && typeof t === "object" && "body" in t
            ? typeof t.body !== "string" ||
              !t.body ||
              (t.bodyId !== undefined && (typeof t.bodyId !== "string" || !t.bodyId.trim())) ||
              "meshId" in t ||
              ("surface" in t ? t.surface !== true || "plane" in t : !/^[xyz]_(min|max)$/.test(t.plane))
            : !t ||
              typeof t.meshId !== "string" ||
              (t.region !== undefined && (!Number.isSafeInteger(t.region) || t.region < 0)) ||
              !Array.isArray(t.faces) ||
              !t.faces.length ||
              t.faces.some((face) => !vector(face) || face.some((v) => !Number.isInteger(v) || v < 0)),
      ))
  )
    throw Error("Invalid contacts.");
  if (
    p.format !== 3 ||
    (p.hardware !== undefined && !Object.hasOwn(hardware,p.hardware)) ||
    (p.windTunnel !== undefined && (p.windTunnel !== "motorBike" || p.physics !== "fluid")) ||
    !Object.hasOwn(physics, p.physics) ||
    typeof p.name !== "string" ||
    !vector(p.size) ||
    !vector(p.grid) ||
    (p.angles !== undefined && (!vector(p.angles) || p.angles.some((a) => Math.abs(a) > 360))) ||
    (p.ellipticity !== undefined && (!Number.isFinite(p.ellipticity) || Math.abs(p.ellipticity) > 45)) ||
    (p.compute !== undefined && !["schwarz", "auto", "direct", "cpu", "metal", "cuda"].includes(p.compute)) ||
    (p.workers !== undefined && (!Number.isInteger(p.workers) || p.workers < 1 || p.workers > 64)) ||
    (p.portSweep !== undefined && (!p.portSweep || !p.guidedMode || !Number.isSafeInteger(p.portSweep.count) ||
      p.portSweep.count<3 || p.portSweep.count>101 || !Number.isFinite(p.portSweep.stop) || p.portSweep.stop<=0 || p.portSweep.stop>1e5)) ||
    (p.guidedMode !== undefined && (!Number.isSafeInteger(p.guidedMode) || p.guidedMode < 1 || p.twoPort || p.pml)) ||
    (p.modeMix !== undefined && (!p.modeMix || !p.guidedMode || !Number.isSafeInteger(p.modeMix.mode) || p.modeMix.mode < 1 ||
      !Number.isFinite(p.modeMix.amplitude) || p.modeMix.amplitude < 0 || p.modeMix.amplitude > 100 ||
      !Number.isFinite(p.modeMix.phase) || Math.abs(p.modeMix.phase) > 360)) ||
    (p.twoPort !== undefined && typeof p.twoPort !== "boolean") ||
    (p.linearSolver !== undefined && !["auto", "direct", "iterative", "fgmres", "matrix_free", "auxiliary"].includes(p.linearSolver)) ||
    (p.ramPercent !== undefined && (!Number.isFinite(p.ramPercent) || p.ramPercent < 5 || p.ramPercent > 80)) ||
    (p.maxMinutes !== undefined && (!Number.isFinite(p.maxMinutes) || p.maxMinutes < 0 || p.maxMinutes > 1440)) ||
    (p.waveSteps !== undefined && (!Number.isFinite(p.waveSteps) || p.waveSteps < 2 || p.waveSteps > 24)) ||
    (p.order !== undefined && ![1, 2].includes(p.order)) ||
    (p.shell !== undefined && ![2, 3, 4, 5, 6].includes(p.shell)) ||
    !medium(p.bg) ||
    !Array.isArray(p.items) ||
    (p.fittedRegions !== undefined && (!p.hardware || p.items.length !== 0 || !Array.isArray(p.fittedRegions) ||
      !p.fittedRegions.length || p.fittedRegions.length > 24 ||
      p.fittedRegions.some(region => !region || typeof region.name !== "string" || (region.materialName !== undefined && typeof region.materialName !== "string") || !medium(region.mat)))) ||
    p.items.length > 24 ||
    ![p.voltage, p.temperature, p.pml, p.wavelength].every(Number.isFinite) ||
    !["x", "y", "z"].includes(p.electrodes) ||
    !["x_min", "x_max", "y_min", "y_max", "z_min", "z_max"].includes(p.sink)
  )
    throw Error("Choose a 3D Studio project.");
  for (const s of p.items)
    if (
      (s.folder !== undefined && typeof s.folder !== "string") ||
      (s.selectionId !== undefined && (typeof s.selectionId !== "string" || !s.selectionId.trim())) ||
      (s.meshSize !== undefined && (!Number.isFinite(s.meshSize) || s.meshSize < 0)) ||
      (s.angle !== undefined && (!Number.isFinite(s.angle) || Math.abs(s.angle) > 360)) ||
      !vector(s.center) ||
      !vector(s.size) ||
      !medium(s.mat) ||
      typeof s.name !== "string" ||
      !["box", "sphere", "cylinder", "extrusion"].includes(s.kind) ||
      !["layer", "union", "subtract", "intersect"].includes(s.op) ||
      !Array.isArray(s.points) ||
      (s.kind === "extrusion" && (s.points.length < 3 || s.points.length > 32)) ||
      s.points.some((pt) => !Array.isArray(pt) || pt.length !== 2 || !pt.every(Number.isFinite))
    )
      throw Error("Invalid solid.");
  return p;
}

export type VolumeEdit = (change: (p: Volume) => void, id?: number) => void;
export type VolumeSelection = { p: Volume; edit: VolumeEdit; selected: number; select: (i: number) => void };

// Four vertical edges, converted to an editable normalized polygon.
export function cornerProfile(size: Vec, radius: number, rounded: boolean, mask=15): Point[] {
  if (!(radius > 0 && radius < Math.min(size[0], size[1])/2))
    throw Error("Corner size must be less than half the shorter side.");
  if(!Number.isInteger(mask)||mask<1||mask>15)throw Error("Choose at least one edge.");
  const steps = rounded ? 5 : 1;
  return Array.from({length: 4*(steps+1)}, (_, i):Point => {
    const corner = Math.floor(i/(steps+1));
    const angle = (corner + i%(steps+1)/steps)*Math.PI/2;
    if(!(mask & (1<<corner)))return [corner===0||corner===3?.5:-.5,corner<2?.5:-.5];
    const rx = radius/size[0], ry = radius/size[1];
    return [(corner===0 || corner===3 ? 1 : -1)*(.5-rx)+rx*Math.cos(angle),
            (corner<2 ? 1 : -1)*(.5-ry)+ry*Math.sin(angle)];
  }).filter((_,i)=>i%(steps+1)===0||!!(mask & (1<<Math.floor(i/(steps+1)))));
}

export function validProfile(points: Point[]) {
  if (points.length<3 || points.length>32 || points.some(p=>p.length!==2 ||
      p.some(v=>!Number.isFinite(v) || Math.abs(v)>.5))) return false;
  const cross = (a:Point,b:Point,c:Point) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  let area = 0;
  for (let i=0;i<points.length;i++) {
    const a=points[i], b=points[(i+1)%points.length], prev=points[(i+points.length-1)%points.length];
    if (Math.hypot(a[0]-b[0],a[1]-b[1])<1e-8) return false;
    if (Math.abs(cross(prev,a,b))<1e-12 && (prev[0]-a[0])*(b[0]-a[0])+(prev[1]-a[1])*(b[1]-a[1])>0) return false;
    area+=a[0]*b[1]-a[1]*b[0];
    for (let j=i+2;j<points.length;j++) {
      if (!i && j===points.length-1) continue;
      const c=points[j],d=points[(j+1)%points.length];
      if ([0,1].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k]) || Math.max(c[k],d[k])<Math.min(a[k],b[k]))) continue;
      if (cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0) return false;
    }
  }
  return Math.abs(area)>1e-10;
}

export function extendEnd(solid: Body, distance:number, sign:-1|1) {
  if (solid.kind==="sphere" || solid.bindings?.[2] || solid.centerBindings?.[2] ||
      !Number.isFinite(distance) || distance<=0 || solid.size[2]+distance>studyLimits.maxLengthUm)
    throw Error("Choose a positive extension on a solid with unbound depth and Z center.");
  solid.center[2]+=sign*distance/2;
  solid.size[2]+=distance;
}

// Project dimensional edge constraints in physical sketch coordinates, retaining
// the dragged vertex where possible. Reject incompatible boxes and constraints.
export function constrainProfile(body:Body, fixed=-1){
  const lengths=body.edgeLengths;
  if(!lengths)return;
  if(!Array.isArray(lengths)||lengths.length!==body.points.length||lengths.some(v=>v!==null&&(!Number.isFinite(v)||v<=0)))throw Error("Check sketch dimensions.");
  const [width,height]=body.revolved?[body.size[0]/2,body.size[2]]:body.size;
  if(lengths.every(v=>v!==null)){
    const perimeter=lengths.reduce((sum,v)=>sum+v,0);
    if(Math.max(...lengths)*2>=perimeter)throw Error("Sketch dimensions conflict. The longest edge must be shorter than the other edges combined.");
  }
  if(body.lockAxes&&body.points.length===4&&body.points.every(([x,y],i)=>{
    const [u,v]=body.points[(i+1)%4];return x===u||y===v;
  }))for(const i of [0,1]){
    const a=lengths[i],b=lengths[i+2];
    if(a&&b&&Math.abs(a-b)>1e-9*Math.max(a,b))throw Error("Sketch dimensions conflict. Opposite edges "+(i+1)+" and "+(i+3)+" must be equal.");
  }
  const points=body.points.map(([x,y])=>[x*width,y*height]);
  const tolerance=1e-9*Math.min(width,height);
  for(let pass=0;pass<150;pass++){
    let error=0;
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length;
      const a=points[i],b=points[j],target=lengths[i];
      const dx=b[0]-a[0],dy=b[1]-a[1],distance=Math.hypot(dx,dy);
      if(!distance)throw Error("Separate coincident vertices.");
      for(const axis of [0,1]){
        const align=body.lockAxes && Math.abs(body.points[i][axis]-body.points[j][axis])<1e-8;
        const diff=align?b[axis]-a[axis]:target?(b[axis]-a[axis])*(1-target/distance):0;
        error=Math.max(error,Math.abs(diff));
        if(i!==fixed)a[axis]+=diff*(j===fixed?1:.5);
        if(j!==fixed)b[axis]-=diff*(i===fixed?1:.5);
      }
    }
    for(const point of points)for(const axis of [0,1]){
      const half=(axis?height:width)/2;
      error=Math.max(error,Math.abs(point[axis])-half);
      point[axis]=Math.min(half,Math.max(-half,point[axis]));
    }
    if(error<tolerance){
      const solved=points.map(([x,y])=>[x/width,y/height] as Point);
      if(validProfile(solved)){body.points=solved;return}
      break;
    }
  }
  throw Error("Sketch dimensions conflict. Release a length or enlarge the profile.");
}


// Replace a selected vertex in physical coordinates to keep fillets circular on unequal axes.
export function finishVertex(points:Point[],size:Vec,index:number,distance:number,round:boolean):Point[]{
  if(!(distance>0&&Number.isFinite(distance))||!points[index]) throw Error("Choose a vertex and a positive corner size.");
  const origin=points[index];
  const [a,b]=[-1,1].map(offset=>{
    const point=points[(index+offset+points.length)%points.length];
    const x=(point[0]-origin[0])*size[0],y=(point[1]-origin[1])*size[1],length=Math.hypot(x,y);
    return {x:x/length,y:y/length,length};
  });
  const angle=Math.acos(Math.max(-1,Math.min(1,a.x*b.x+a.y*b.y)));
  if(Math.abs(Math.sin(angle))<1e-7)throw Error("Choose a non-collinear corner.");
  const setback=round?distance/Math.tan(angle/2):distance;
  if(setback>=Math.min(a.length,b.length))throw Error("Reduce the corner size to fit both adjoining edges.");
  const local=(x:number,y:number):Point=>[origin[0]+x/size[0],origin[1]+y/size[1]];
  let replacement=[local(a.x*setback,a.y*setback),local(b.x*setback,b.y*setback)];
  if(round){
    const scale=distance/Math.sin(angle);
    const cx=(a.x+b.x)*scale,cy=(a.y+b.y)*scale;
    const start=Math.atan2(a.y*setback-cy,a.x*setback-cx);
    const turn=Math.sign(a.y*b.x-a.x*b.y)*(Math.PI-angle);
    replacement=Array.from({length:6},(_,i)=>local(cx+distance*Math.cos(start+turn*i/5),cy+distance*Math.sin(start+turn*i/5)));
    for(const point of replacement)for(const axis of [0,1])if(Math.abs(Math.abs(point[axis])-.5)<1e-12)point[axis]=Math.sign(point[axis])*.5;
  }
  const next=[...points.slice(0,index),...replacement,...points.slice(index+1)];
  if(!validProfile(next))throw Error("Keep the profile simple and inside its bounds with at most 32 points.");
  return next;
}
