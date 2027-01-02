import {checkLibrary,type WorkspaceLibrary} from "./workspaceLibrary";
import { validWaveSettings, type WaveSettings } from "./waveLayers";
import { validSeeds, type SeedOptions } from "./streamlines";
import { controls } from "./physicsRegistry";
import studyLimits from "../../optifem_studio/limits.json";
import type {Plan} from "./studyPlan";
import contract from "../../optifem_studio/archive.json";
import { palettes, contourIntervals } from "./fieldScale";
import { bindContacts, prepare } from "./project3";
import { parse, type Project, type Result, type Point, type View } from "./model";
import { parseVolume, type Volume, type Vec, type VolumeResult } from "./solid";
import type { Study } from "./presets";
import type { Reference, Palette } from "./analysis";
import type { Scan } from "./solver";
import type { Run } from "./project3";
import type { Series } from "./panels3";
import { checkEquations } from "./equations";

export type SectionState = {
  history?: {past:Project[];future:Project[]};
  plans?: Plan[];
  library?: WorkspaceLibrary;
  selected?: number;
  frame?: number;
  path?: Point[] | null;
  profile?: boolean;
  contours?: boolean;
  intervals?:number;
  meshStyle?: import("./MeshStyle").MeshStyle;
  smoothMap?: boolean;
  contourLabels?: boolean;
  scaleBar?: boolean;
  seeding?: SeedOptions;
  flowLines?: boolean;
  texture?: boolean;
  bounds?: [number, number] | null;
  runs: Reference[];
  jobs: Project[];
  logs: string[];
  scan: Scan | null;
  view: View;
  point: Point | null;
  pin: import("./model").Curve | null;
  vertical: boolean;
  paired: boolean;
  outlines: boolean;
  field: number;
  runId: number;
  palette: Palette | "Auto";
  reference: Reference | null;
  overlay: boolean;
  log: boolean;
  mesh: Result | null;
};
export type VolumeState = {
  history?: {past:Volume[];future:Volume[]};
  plans?: Plan[];
  library?: WorkspaceLibrary;
  jobs: Volume[];
  logs: string[];
  crop?: import("./tetra").Crop;
  timeIndex?:number;
  selected?: number;
  runs: Run[];
  runId: number;
  refId: number;
  keptId?: number;
  fieldIndex: number;
  view: string;
  axis: number;
  position: number;
  level: number;
  options: {
    overlay: boolean;
    cross: boolean;
    asinh?: boolean;
    sections?: number[];
    linked?: boolean;
    resultGrid?: boolean;
    isolines?: boolean;
    surfaceIntervals?:number;
    intervals?:number;
    contourLabels?:boolean;
    animate?: boolean;
    mobility?: number;
    transfer?: [number,number,number];
    opacityKnots?: [number,number][];
    volumeGradient?: number;
    density?: number;
    probeSeeds?: boolean;
    seeding?: SeedOptions;
    wavefield?: WaveSettings;
    comparison?: import("./project3").Comparison;
    floorPercent?: number;
    sliceFlow?: boolean;
    showMax?: boolean;
    arrows: number;
    ghost?: boolean;
    shellOpacity?: number;
    shellBehind?: boolean;
    meshOpacity?: number;
    meshColor?: string;
    nestedLevels?: boolean;
    grid: boolean;
    frame: boolean;
    paths: boolean;
    local: boolean;
    camera: string;
    palette: string;
    revision: number;
    normal?: Vec;
    pose?: object;
  };
  probes: Vec[];
  hidden: number[];
  quality: string;
  meshView: string;
  configs: { name: string; project: Volume; study: Series }[];
  study: Series;
  report: string[];
  mesh: VolumeResult | null;
  pair: boolean;
  relative?: boolean;
  sampling: string;
  manual: boolean;
  low: number;
  high: number;
  log: boolean;
};
export type Payload =
  | { kind: "section"; model: Project; state: SectionState }
  | { kind: "volume"; model: Volume; state: VolumeState }
  | { kind: "guided"; model: Study; state: import("./presets").GuidedState };
const limit = contract.archiveBytes;
export const runtime = () =>
  fetch("/api/runtime").then((r) => {
    if (!r.ok) throw Error("Runtime unavailable");
    return r.json();
  });
export function downloadBlob(data: Blob, name: string) {
  const url = URL.createObjectURL(data),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function saveArchive(payload: Payload, name: string) {
  downloadBlob(await archiveBlob(payload), (name || "project") + ".ofem");
}
export async function archiveBlob(payload:Payload){
  const meta = await runtime();
  if (new Blob([JSON.stringify(payload.model)]).size > contract.modelBytes)
    throw Error("Inputs exceed 128 KiB. Reduce selections before saving.");
  const raw = new Blob([
    JSON.stringify({ schema: contract.schema, saved: new Date().toISOString(), runtime: meta, ...payload }),
  ]);
  if (raw.size > limit) throw Error("Project exceeds 256 MiB. Remove runs before saving.");
  const compressed = await new Response(raw.stream().pipeThrough(new CompressionStream("gzip"))).blob();
  return compressed;
}
export async function openArchive(file: File): Promise<Payload> {
  if (file.size > limit || !file.name.toLowerCase().endsWith(".ofem"))
    throw Error("Choose a compressed .ofem project.");
  const stream = file.stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const chunks: BlobPart[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await stream.cancel();
      throw Error("Project exceeds 256 MiB.");
    }
    chunks.push(value);
  }
  const project = JSON.parse(await new Blob(chunks).text());
  if (
    project?.schema !== contract.schema ||
    typeof project.saved !== "string" ||
    typeof project.runtime?.studio !== "string" ||
    !project.runtime.studio ||
    !project.runtime.engine ||
    !project.model || !project.state || typeof project.state !== "object" || Array.isArray(project.state) ||
    new Blob([JSON.stringify(project.model)]).size > contract.modelBytes ||
    typeof project.runtime?.engine !== "string" ||
    !["guided", "section", "volume"].includes(project.kind)
  )
    throw Error("Unsupported or damaged project. Open an " + contract.schema + " archive.");
  const payload = project as Payload;
  if (payload.kind === "guided") {
    const { options, output } = payload.state;
    if (
      !options ||
      !Array.isArray(options.overlays) ||
      !Number.isInteger(options.mode) ||
      !payload.model?.settings ||
      payload.model.optifem !== contract.guided
    )
      throw Error("Invalid guided study.");
    if (output) {
      if (!Array.isArray(output.field?.z)) throw Error("Missing guided field samples.");
      const {x, y, z, bounds} = output.field;
      if (!Array.isArray(x) || !Array.isArray(y) || !x.length || !y.length ||
          !Array.isArray(bounds) || bounds.length !== 2 ||
          bounds.some(point => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) ||
          z.length !== y.length || z.some(row => !Array.isArray(row) || row.length !== x.length) ||
          !Array.isArray(output.profile?.curves) || !Array.isArray(output.metrics) ||
          output.profile.curves.some(curve => !Array.isArray(curve.x) || !Array.isArray(curve.y) || curve.x.length !== curve.y.length))
        throw Error("Invalid guided samples.");
    }
    return payload;
  }
  const dimension = contract.dimensions[payload.kind];
  if (!Array.isArray(payload.state.runs) || !Array.isArray(payload.state.jobs) ||
      (payload.kind === "volume" && !Array.isArray(payload.state.configs)))
    throw Error("Invalid study history.");
  if(payload.state.library!==undefined) checkLibrary(payload.state.library,payload.model);
  if(payload.state.plans!==undefined){
    const {readPlan}=await import("./studyPlan");
    if(!Array.isArray(payload.state.plans)||payload.state.plans.length>12)throw Error("Invalid saved studies.");
    payload.state.plans=payload.state.plans.map(plan=>{
      if(plan.source.format!==dimension)throw Error("Study dimension does not match project.");
      return readPlan(JSON.stringify(plan));
    });
  }
  const models = [payload.model, ...payload.state.runs.map((r) => r.project)];
  const history=payload.state.history;
  if(history!==undefined){
    if(!history||!Array.isArray(history.past)||!Array.isArray(history.future))throw Error("Invalid edit history.");
    for(const entry of history.past)models.push(entry);
    for(const entry of history.future)models.push(entry);
  }
  if (payload.kind === "volume") {
    const {jobs,logs}=payload.state;
    if(!Array.isArray(jobs)||!Array.isArray(logs)||logs.some(line=>typeof line!=="string"))throw Error("Invalid solver activity.");
    models.push(...payload.state.configs.map((c) => c.project), ...jobs);
  }
  else models.push(...payload.state.jobs, ...(payload.state.reference ? [payload.state.reference.project] : []));
  for (const model of models) {
    if (model.format !== dimension || new Blob([JSON.stringify(model)]).size > contract.modelBytes) throw Error("Invalid model.");
    if (model.format === 2) parse(model);
    else prepare(parseVolume(model));
    if (model.equations) checkEquations(model.equations, dimension);
    model.fieldSystem?.stages.forEach(rows=>checkEquations(rows,dimension));
  }
  const state = payload.state;
  if (!Number.isSafeInteger(state.runId) || state.runId < 0 || !Array.isArray(state.runs))
    throw Error("Invalid study history.");
  const selectable = payload.kind === "volume" ? payload.model.fittedRegions ?? payload.model.items : payload.model.items;
  if (state.selected !== undefined && (!Number.isInteger(state.selected) || state.selected < -1 || state.selected >= selectable.length))
    throw Error("Invalid selection.");
  const ids = state.runs.map((r) => ("id" in r ? r.id : r.run));
  if (new Set(ids).size !== ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1))
    throw Error("Invalid run IDs.");
  if (payload.kind === "volume") {
    const s = payload.state;
    const groups = s.library?.plots.filter(plot=>plot.format===3) ?? [];
    const settings = [s,...groups.map(plot=>({...s,...plot}))];
    for (const s of settings) {
      if (
        !["Solids", "Mesh", "Surface", "Slice", "Clip", "Isosurface", "Volume", "Streamlines", "Deformation", "Wavefield", "Far field"].includes(s.view) ||
        ![0, 1, 2].includes(s.axis) ||
        (s.relative !== undefined && typeof s.relative !== "boolean") ||
        !s.options ||
        (s.options.comparison!==undefined && !["diff","absolute","aligned","pointwise","ratio"].includes(s.options.comparison)) ||
        (s.options.floorPercent!==undefined && !(Number.isFinite(s.options.floorPercent) && s.options.floorPercent>0 && s.options.floorPercent<=100)) ||
        (s.options.wavefield !== undefined && !validWaveSettings(s.options.wavefield)) ||
        (s.options.seeding !== undefined && !validSeeds(s.options.seeding,3)) ||
        (s.crop !== undefined && (!Array.isArray(s.crop) || s.crop.length !== 2 ||
          s.crop.some(row => !Array.isArray(row) || row.length !== 3 || row.some(x => !Number.isFinite(x) || Math.abs(x) > 0.5)) ||
          s.crop[0].some((x, i) => x >= s.crop![1][i]))) ||
        (s.options.palette!=="Auto" && !Object.hasOwn(palettes,s.options.palette)) ||
        (s.options.sections!==undefined && (!Array.isArray(s.options.sections)||s.options.sections.length!==3||s.options.sections.some(v=>!Number.isFinite(v)||v<0||v>1))) ||
        (s.options.meshColor !== undefined && !/^#[0-9a-f]{6}$/i.test(s.options.meshColor)) ||
        (s.options.shellBehind!==undefined && typeof s.options.shellBehind!=="boolean") ||
        [s.options.shellOpacity, s.options.meshOpacity].some(v => v !== undefined && (!Number.isFinite(v) || v < 0 || v > 1)) ||
        (s.options.mobility !== undefined && (!Number.isFinite(s.options.mobility) || s.options.mobility<1e-12 || s.options.mobility>1e4)) ||
        (s.options.intervals!==undefined && !contourIntervals.includes(s.options.intervals)) ||
        (s.options.surfaceIntervals!==undefined && ![0,...contourIntervals].includes(s.options.surfaceIntervals)) ||
        [s.options.isolines,s.options.contourLabels,s.options.animate,s.options.linked,s.options.resultGrid,s.options.nestedLevels,s.options.showMax,s.options.sliceFlow,s.options.probeSeeds].some(v=>v!==undefined && typeof v!=="boolean") ||
        (s.options.asinh!==undefined && typeof s.options.asinh!=="boolean") ||
        (s.options.volumeGradient!==undefined && (!Number.isFinite(s.options.volumeGradient)||s.options.volumeGradient<0||s.options.volumeGradient>1)) ||
        (s.options.opacityKnots!==undefined && (!Array.isArray(s.options.opacityKnots) ||
          s.options.opacityKnots.length<2 || s.options.opacityKnots.length>1001 ||
          s.options.opacityKnots.some((k,i,all)=>!Array.isArray(k)||k.length!==2||
            k.some(v=>!Number.isFinite(v)||v<0||v>1) || (i===0?k[0]!==0:k[0]<=all[i-1][0])) ||
          s.options.opacityKnots.at(-1)![0]!==1)) ||
        (s.options.transfer!==undefined && (!Array.isArray(s.options.transfer)||s.options.transfer.length!==3||s.options.transfer.some(v=>!Number.isFinite(v)||v<0||v>1))) ||
        (s.options.density!==undefined && ![4,6,9].includes(s.options.density)) ||
        !Array.isArray(s.probes) ||
        !Array.isArray(s.hidden) ||
        typeof s.quality !== "string" ||
        typeof s.meshView !== "string" ||
        !Array.isArray(s.configs) ||
        !Array.isArray(s.report) ||
        !s.study ||
        !Number.isInteger(s.study.count) ||
        s.study.count < 2 ||
        s.study.count > studyLimits.sweepMax ||
        ![s.position, s.level, s.low, s.high].every(Number.isFinite) ||
        (s.options.normal && (s.options.normal.length !== 3 || Math.abs(Math.hypot(...s.options.normal) - 1) > 1e-8))
      )
        throw Error("Invalid volume settings.");
    }
    // Batch inputs can reference contacts by name. A fresh ID per snapshot
    // would mark the solution stale immediately after reopening the file.
    if (Object.values(payload.model.contacts ?? {}).some(t => typeof t !== "string" && "body" in t && !t.bodyId)) {
      const snapshot = JSON.stringify(payload.model);
      payload.model = bindContacts(payload.model);
      for (const run of s.runs) {
        if (JSON.stringify(run.project) === snapshot) run.project = structuredClone(payload.model);
      }
    }
    const run = s.runs.find((r) => r.id === s.runId);
    if(s.view==="Deformation" && !run?.data.displacementNm) throw Error("Missing displacement field.");
    if(s.timeIndex !== undefined && (!Number.isInteger(s.timeIndex) || s.timeIndex<0 || s.timeIndex>= (run?.data.timeline?.samples[0].length??1))) throw Error("Invalid time frame.");
    if (s.runId && (!run || !run.data.fields[s.fieldIndex])) throw Error("Missing volume solution.");
  } else {
    const s = payload.state;
    if (
      s.path != null &&
      (!Array.isArray(s.path) ||
        s.path.length > 256 ||
        s.path.some(
          (pt, i) =>
            !Array.isArray(pt) ||
            pt.length !== 2 ||
            !pt.every(Number.isFinite) ||
            Math.abs(pt[0]) > payload.model.w / 2 ||
            Math.abs(pt[1]) > payload.model.h / 2 ||
            (i > 0 && pt[0] === s.path![i - 1][0] && pt[1] === s.path![i - 1][1]),
        ))
    )
      throw Error("Invalid profile path.");
    if (
      s.bounds != null &&
      (!Array.isArray(s.bounds) ||
        s.bounds.length !== 2 ||
        !s.bounds.every(Number.isFinite) ||
        s.bounds[1] <= s.bounds[0])
    )
      throw Error("Invalid color range.");
    const style = s.meshStyle;
    if (style !== undefined && (!style || typeof style !== "object" || Object.keys(style).some(k=>!["meshWidth","meshColor","meshOpacity"].includes(k)) ||
      (style.meshColor!==undefined && !/^#[0-9a-f]{6}$/i.test(style.meshColor)) ||
      (style.meshWidth!==undefined && !(Number.isFinite(style.meshWidth) && style.meshWidth>=.2 && style.meshWidth<=3)) ||
      (style.meshOpacity!==undefined && !(Number.isFinite(style.meshOpacity) && style.meshOpacity>=0 && style.meshOpacity<=1)))) throw Error("Invalid mesh style.");
    if(s.palette!=="Auto" && !Object.hasOwn(palettes,s.palette)) throw Error("Invalid palette.");
    if (s.seeding !== undefined && !validSeeds(s.seeding,2)) throw Error("Invalid streamline settings.");
    if(s.intervals!==undefined && !contourIntervals.includes(s.intervals)) throw Error("Invalid contour intervals.");
    if ([s.flowLines, s.texture, s.profile, s.contours, s.scaleBar, s.smoothMap, s.contourLabels].some((value) => value !== undefined && typeof value !== "boolean"))
      throw Error("Invalid display option.");
    if (!["design", "mesh", "result"].includes(s.view) || !Array.isArray(s.logs) || !Array.isArray(s.jobs))
      throw Error("Invalid section settings.");
    if (s.frame !== undefined && (!Number.isSafeInteger(s.frame) || s.frame < 0)) throw Error("Invalid frame.");
    if (s.view === "result" && !(s.mesh ?? s.runs.find((r) => r.run === s.runId)?.data)?.fields[s.field])
      throw Error("Missing section solution.");
  }
  const results: (Result | VolumeResult)[] = payload.state.runs.map((r) => r.data);
  if (payload.state.mesh) results.push(payload.state.mesh);
  if (payload.kind === "section" && payload.state.reference) results.push(payload.state.reference.data);
  for (const r of results) {
    if("searchRows" in r && (!Array.isArray(r.searchRows) || r.searchRows.length>25 ||
        r.searchRows.some(row=>!row || !Number.isFinite(row.input) || !Number.isFinite(row.value) ||
          typeof row.ok!=="boolean" || (row.limit!==undefined && !Number.isFinite(row.limit)))))
      throw Error("Invalid parameter search.");
    if("reading" in r && (!Array.isArray(r.reading) || r.reading.length!==2 ||
        typeof r.reading[0]!=="string" || !Number.isFinite(r.reading[1])))
      throw Error("Invalid measurement.");
    const study = r.refinement;
    if (study !== undefined && (!study || typeof study.quantity !== "string" || typeof study.reason !== "string" ||
        (study.sourceRun !== undefined && (!Number.isSafeInteger(study.sourceRun) || study.sourceRun < 1)) ||
        (study.temporal !== undefined && (!Array.isArray(study.temporal) || study.temporal.some(row => !row ||
          !Number.isSafeInteger(row.steps) || row.steps < 1 || !Number.isFinite(row.value) || !Number.isFinite(row.change)))) ||
        !Number.isFinite(study.tolerance) || !Array.isArray(study.history) || !study.history.length || study.history.length > studyLimits.refinementMax ||
        (study.estimate !== undefined && (!study.estimate || typeof study.estimate.reason !== "string" ||
          (study.estimate.limit != null && !Number.isFinite(study.estimate.limit)) ||
          (study.estimate.gciPercent !== undefined && !Number.isFinite(study.estimate.gciPercent)) ||
          (study.estimate.orders !== undefined && (!Array.isArray(study.estimate.orders) || !study.estimate.orders.every(Number.isFinite))))) ||
        study.history.some(row => !row || (row.dofs !== undefined && (!Number.isSafeInteger(row.dofs) || row.dofs < 1)) ||
          !Number.isInteger(row.elements) || !Number.isFinite(row.value) ||
          (row.residual !== undefined && !Number.isFinite(row.residual)) ||
          (row.changes !== undefined && (!row.changes || typeof row.changes !== "object" || Array.isArray(row.changes) ||
            !Object.values(row.changes).every(value => Number.isFinite(value) && value >= 0))) ||
          typeof row.step !== "string" || !(row.change === null || Number.isFinite(row.change)))))
      throw Error("Invalid refinement history.");
    for (const history of [r.temperatureDefects, "couplingDefects" in r ? r.couplingDefects : undefined])
      if (history !== undefined && (!Array.isArray(history) || history.some(value=>!Number.isFinite(value))))
        throw Error("Invalid feedback history.");
    for (const balance of [r.chargeImbalance,r.currentImbalance,r.heatImbalance])
      if (balance !== undefined && !Number.isFinite(balance)) throw Error("Invalid balance.");
    if ("timeline" in r && r.timeline !== undefined) {
      const t = r.timeline;
      if (!Number.isFinite(t.duration) || t.duration <= 0 || !Array.isArray(t.samples) || (r.physicsPlan?.time ? t.samples.length!==r.fields.length || !t.samples.length || t.samples[0]?.length!==r.physicsPlan.time.steps+1 : dimension===3 ? !t.samples.length : t.samples.length!==("coupled" in r ? 1 : 2)) ||
          t.samples[0].length < 2 || t.samples[0].length > 201 || t.samples.length > r.fields.length ||
          t.samples.some(series => !Array.isArray(series) || series.length !== t.samples[0].length ||
            series.some(values => !Array.isArray(values) || values.length !== (dimension===3?r.points.length:r.cells.length) || !values.every(Number.isFinite))) ||
          !Array.isArray(t.ranges) || t.ranges.length !== t.samples.length ||
          t.ranges.some(pair => !Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isFinite) || pair[0] > pair[1]))
        throw Error("Invalid time history.");
    }
    if (
      dimension === 3 &&
      (!("volumes" in r) ||
        r.volumes.length !== r.cells.length ||
        r.volumes.some(value => !Number.isFinite(value) || value <= 0) ||
        r.ratios.length !== r.cells.length ||
        r.ratios.some(value => !Number.isFinite(value) || value <= 0) ||
        (r.primitiveBits !== undefined && (!Array.isArray(r.primitiveBits) || r.primitiveBits.length !== r.cells.length ||
          r.primitiveBits.some(mask => !Number.isInteger(mask) || mask < 0 || mask >= 2 ** 24))) ||
        !r.quality ||
        !Array.isArray(r.quality.histogram) ||
        [r.quality.mean, r.quality.p1, r.quality.p5].some(value => value !== undefined && !Number.isFinite(value)) ||
        (r.selections !== undefined && Object.values(r.selections).some(faces =>
          !Array.isArray(faces) || !faces.length || faces.some(face => !Array.isArray(face) ||
            face.length !== 3 || new Set(face).size !== 3 ||
            face.some(i => !Number.isInteger(i) || i < 0 || i >= r.points.length)))))
    )
      throw Error("Invalid tetrahedral mesh.");
    if (
      dimension === 2 &&
      (!("observables" in r) || !Array.isArray(r.observables) || r.quality.length !== r.cells.length ||
        r.quality.some(value => !Number.isFinite(value) || value <= 0))
    )
      throw Error("Invalid triangular mesh.");
    if (
      ("eigenmodes" in r && r.eigenmodes!==undefined &&
        (!Array.isArray(r.eigenmodes) || !r.eigenmodes.length || r.eigenmodes.length>controls.modeCount[4] ||
          !Number.isInteger(r.activeMode) || r.activeMode!<1 || r.activeMode!>r.eigenmodes.length ||
          r.eigenmodes.some(m=>!m || !Number.isFinite(m.frequency) || m.frequency<=0 ||
            !Array.isArray(m.shape) || m.shape.length!==r.points.length ||
            m.shape.some(v=>!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))))) ||
      ("displacementNm" in r && r.displacementNm!==undefined &&
        (!Array.isArray(r.displacementNm) || r.displacementNm.length!==r.points.length ||
          r.displacementNm.some(v=>!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite)))) ||
      !r.points.length ||
      !r.cells.length ||
      r.points.some((p) => p.length !== dimension || !p.every(Number.isFinite)) ||
      r.cells.some(
        (c) => c.length !== dimension + 1 || !c.every((i, j) => Number.isInteger(i) && i >= 0 && i < r.points.length && c.indexOf(i) === j),
      ) ||
      r.labels.length !== r.cells.length ||
      !Array.isArray(r.metrics) ||
      r.fields.some(
        (f) =>
          typeof f.name !== "string" ||
          typeof f.unit !== "string" ||
          f.values.length !== (dimension === 2 ? r.cells.length : r.points.length) ||
          ("imaginary" in f && f.imaginary!==undefined &&
            (!f.imaginary || !Array.isArray(f.imaginary.cellValues) || !Array.isArray(f.imaginary.values) ||
              f.imaginary.cellValues.length!==r.cells.length || f.imaginary.values.length!==r.points.length ||
              !f.imaginary.cellValues.every(Number.isFinite) || !f.imaginary.values.every(Number.isFinite))) ||
          ("planar" in f &&
            f.planar !== undefined &&
            (!Array.isArray(f.planar) ||
              f.planar.length !== r.cells.length ||
              f.planar.some((v) => !Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)))) ||
          !f.values.every(Number.isFinite),
      )
    )
      throw Error("Invalid result arrays.");
  }
  return payload;
}
