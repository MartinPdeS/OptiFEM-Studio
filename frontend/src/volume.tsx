import { displayQuantity } from "./quantities";
import { embeddedName, detachObject } from "./fittedObject";
import { FarPattern } from "./results/FarPattern";
import {emptyLibrary,type WorkspaceLibrary} from "./workspaceLibrary";
import {physicsPlot,physicsKey,metallicScattering} from "./physicsPlots";
import {initialVisual,validateVisual} from "./Visualization";
import { MotionClock, clipSeconds, drivenShaft } from "./motion";
import { defaultMeshView, fittedDomain } from "./solid";
import { WavePlayback } from "./Wavefield";
import { ResultsDock } from "./ResultsPanel";
import {hardwarePose} from "./hardware";
import { motorcyclePose } from "./motorBike";
import { samples as opticalSamples, projectField as opticalProjection } from "./results/electromagnetics";
import { describeFailure, focusSetting, type Guidance } from "./diagnostics";
import { waveComponents, temReference } from "./waveLayers";
import { fieldDefaults, viewportDefaults } from "../vendor/scientific-studio";
import { HistoryButtons, ScientificViewport, type MeshMetric } from "../vendor/scientific-studio/components";
import { useStudioLight } from "../vendor/scientific-studio/components";
import {SaveExample} from "./PersonalExamples";
import {attachedStudies,defaultPlot} from "./exampleData";
import {ModelTree} from "./ModelTree";
import {StudyEntry,useStudyBook} from "./StudyEntry";
import {useEM} from "./results/EMControls";
import {Application,readApplication,type MiniApp} from "./experiment";
import { useRunList, useSolverJob, useProbePlacement } from "./useSimulation";
import { VolumeGeometry } from "./VolumeGeometry";
import { VolumePhysics } from "./VolumePhysics";
import { VolumeMeshingStudy, Configurations } from "./VolumeMeshingStudy";
import { VolumeResults } from "./VolumeResults";
import { VolumeTools } from "./VolumeTools";
import { VolumeCanvas, VolumeScale } from "./VolumeCanvas";
import { VolumeAnalysis } from "./VolumeAnalysis";
import { type DraftListener } from "./LiveDesign";
import { resonance } from "./engineering";
import { frameAtTime, sampleSeries } from "./results/playback";
import { ParameterDialog } from "./bindings";
import { EditHistory, restoredSelection } from "./geometry";
import { assignmentCommands, assignVolume } from "./materials/library";
import { PhysicsReview } from "./PhysicsReview";
import { StudioInspector, usePanelState } from "./StudioInspector";
import { sampledOptimum } from "./designStudy";
import { useFieldPhase } from "./results/useFieldPhase";
import { Assembly } from "./Assembly";
import { volumeAbove } from "./threshold";
import { importLayout } from "./layoutImport";
import { solveTiming, SweepQueue, volumeSolver } from "./solver";
import { locate, displayField } from "./tetra";
import { checks, type Finding } from "./checks";
import { budgetGuide, previewRefinement } from "./meshPreview";
import { recoverVolume, saveDraft } from "./recovery";
import { Vector3 } from "three";
import {
  Eye, EyeOff, Box,
  CircleDot, Cylinder, Triangle,
} from "lucide-react";
import { PatternDialog, Commands } from "./ViewportTools";
import { regionStats, sliceIntegral, probeTriangle } from "./inspection";
import { fieldRange, companionVector } from "./fieldScale";
import { StudioCamera } from "../vendor/scientific-renderer";
import type { Crop } from "./tetra";
import { Inspector, useVerificationDock, type InspectorPage } from "./inspector";
import { saveArchive, openArchive, type VolumeState } from "./archive";
import { Dock, useActivityQueue } from "./studies";
import { StudioBar } from "./StudioBar";
import { StudioFooter, SolveAction, Modes, Mode, modes } from "./modes";
import { Tool } from "./cad";
import {
  Run, contacts, contactNames, boundary, bindContacts, contactLayer, prepare, validate, difference, meshLimit,
  meshCandidates,
} from "./project3";
import { Series, variants, parameters } from "./panels3";
import {
  Contact, FaceMode, BoundaryTarget, Vec, Volume, Body, body, examples,
  preset, activePhysics, VolumeResult, extrude,
} from "./solid";
import { useLayoutEffect, useEffect, useRef, useState, useMemo, useDeferredValue } from "react";
import { geometryColors, numeric, parse } from "./model";
import { roundLayers } from "./surfaces";
import { volumeFigure } from "./volumeView";
import "./volume.css";

function meshDisplay(saved?: string): MeshMetric {
  if (saved === "poor") return "quality";
  return saved === "size" || saved === "quality" ? saved : "wire";
}

const axes = ["x", "y", "z"];
const kinds = { box: "Box", cylinder: "Cylinder", sphere: "Sphere", extrusion: "Extrusion" };
function hasMeshContacts(model:Volume){
  return Object.values(model.contacts??{}).some(c=>typeof c==="object"&&"meshId" in c);
}

function refinementMetric(model:Volume){
  if(hasMeshContacts(model))return "";
  if(model.equations?.length)return "Mean "+model.equations[0].name+" ("+model.equations[0].unit+")";
  if(model.transient)return "Final peak temperature (K)";
  if(model.structural)return "Peak displacement (nm)";
  return {heat:"Peak above sink (K)",joule:"Joule power (W)",static:"Stored energy (J)",
          fluid:"Pressure span (Pa)",solid:"Peak displacement (nm)",current:"Joule power (W)",wave:"Transmission",scattering:"Scattering (µm²)"}[model.physics];
}

export function useVolumeWorkspace({ initial }: { initial?: { model: Volume; state?: VolumeState } }) {
  const [sensitivity,check]=useState(false);
  const designListener=useRef<DraftListener>(null);
  const session = initial?.state;
  const [draft, set] = useState<Volume>(
    () =>
      initial?.model ? bindContacts(initial.model) :
      prepare(
        (() => {
          try {
            const params = new URLSearchParams(location.search);
            const example = examples.find((name) => name === params.get("example"));
            if (example) {
              const model = preset(example);
              if (example === "Mie sphere" && params.has("heating")) model.irradiance = 1e9;
              return model;
            }
            const key = params.get("extrude");
            if (key && /^[a-f0-9-]+$/.test(key)) {
              const value = localStorage.getItem("extrude-" + key);
              if (value) {
                localStorage.removeItem("extrude-" + key);
                return extrude(parse(JSON.parse(value)));
              }
            }
            return recoverVolume() ?? preset(examples[0]);
          } catch {}
          return preset(examples[0]);
        })(),
      ),
  );
  const [shelf,saveShelf]=useState<WorkspaceLibrary>(session?.library ?? emptyLibrary);
  const book=useStudyBook(session?.plans ?? (()=>attachedStudies(draft)));
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.has("example")) {
      url.searchParams.delete("example");
      url.searchParams.delete("heating");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  const [selected, select] = useState(session?.selected ?? -1),
    [mesh, setResult] = useState<VolumeResult | null>(session?.mesh ?? null),
    [problem, fail] = useState<string|Guidance>(""),
    [backgroundProblem, reportFailure] = useState<string|Guidance>(""),
    [stage, setStage] = useState(""),
    [view, show] = useState(session?.view ?? "Solids"),
    [fieldIndex, pick] = useState(session?.fieldIndex ?? 0),
    [axis, orient] = useState(session?.axis ?? 2),
    [position, move] = useState(session?.position ?? 0.5),
    [level, threshold] = useState(session?.level ?? 0.45),
    light = useStudioLight();
  const [drawer,openDrawer]=useState("");
  const [swipe,split]=useState(false);
  const [probes, setProbes] = useState<Vec[]>(session?.probes ?? []);
  const [areaTool,selectArea]=useState(false);
  const [rectangle,outline]=useState<[Vec,Vec]|null>(null);
  const [segment,traceSegment]=useState<Vec[]>([]);
  function inspect(point: Vec | null) {
    if(point)openDrawer("Probes");
    setPlacingProbe(false);
    setProbes((old) => (point ? [...old, point].slice(-12) : []));
  }
  const [mode, workspace] = useState<Mode>(session?.runId ? "Results" : session?.view === "Mesh" ? "Mesh" : "Geometry");
  const [presentation, present] = useState(false);
  const [measuring,measure]=useState(false);
  const [parameterDialog, showParameters] = useState(false);
  const [assembly,showAssembly]=useState(false);
  const [arrayOpen,openArray]=useState(false);
  const [displayStyle,setDisplayStyle]=useState("Presentation");
  const [spread,separate]=useState(0),[opacity,fade]=useState(1),[cut,clip]=useState(1);
  const [dimensionLabels,setDimensionLabels]=useState(false);
  const [direction,setDirection]=useState("Z"),[shade,setShade]=useState(true),[inspectPart,setInspectPart]=useState(false);
  const appearance=useMemo(()=>presentation&&mode==="Geometry"?{spread,opacity,cut,direction,shade,inspectPart,paper:displayStyle==="Publication"}:{spread:0,opacity:1,cut:1,paper:false,direction:"Z",shade:false,inspectPart:false},[presentation,mode,spread,opacity,cut,displayStyle,direction,shade,inspectPart]);
  const [surfaceMenu,assignSurface]=useState<{target:BoundaryTarget;x:number;y:number}|null>(null);
  useEffect(()=>{present(false);measure(false);assignSurface(null);if(mode!=="Geometry")check(false);},[mode]);
  const [tool, changeTool] = useState<Tool>("select");
  const [hidden, hide] = useState<number[]>(session?.hidden ?? []);
  const [snap, snapping] = useState(false);
  const [extension,setExtension] = useState<number>();
  const [cornerSize, setCornerSize] = useState<number>();
  const [adding, addMenu] = useState(false);
  const [multi, second] = useState(-1);
  const [context, menu] = useState<[number, number] | null>(null);
  const [keymap, commands] = useState(false);
  const [editingFaces, setEditingFaces] = useState(false);
  const [contact, chooseContact] = useState<Contact>("sink");
  const [configs, saveConfigs] = useState<{ name: string; project: Volume; study: Series }[]>(session?.configs ?? []);
  const [configName, titleConfig] = useState("");
  const [picking, setPicking] = useState<{ scope: number; method: FaceMode | null } | null>(null);
  const {runs, set: store, keptId, publish, pin, reset} = useRunList<Run>(session?.runs ?? [], session?.keptId);
  const [runId, setRunId] = useState(session?.runId ?? 0),
    [refId, compareTo] = useState(session?.refId ?? 0);
  const inspector = useRef<(page: InspectorPage) => void>(null);
  const serial = useRef(Math.max(0, ...runs.map((r) => r.id)));
  const [study, setStudy] = useState<Series>(session?.study ?? { kind: "single", key: "", start: 0, end: 1, count: 4 });
  // Archived mesh comparisons and incompatible port sweeps must never
  // become hidden batch actions when the user presses Solve in Study.
  useEffect(() => {
    if (study.kind === "convergence" || (study.kind === "pml" && (draft.physics !== "wave" || draft.guidedMode || draft.twoPort))) {
      setStudy({...study, kind:"single", second:undefined});
    }
  }, [study, draft.physics, draft.guidedMode, draft.twoPort]);
  const [sweepQueue] = useState(()=>new SweepQueue<VolumeResult>());
  const sweepKey = useMemo(()=>JSON.stringify([draft,study]),[draft,study]);
  const [report, summary] = useState<string[]>(session?.report ?? []);
  const [meshView, setMeshView] = useState(session?.meshView ?? defaultMeshView(draft));
  const [revealPoor, setRevealPoor] = useState(false);
  const [quality, qualityMode] = useState(meshDisplay(session?.quality));
  const [manual, range] = useState(session?.manual ?? false),
    [low, lower] = useState(session?.low ?? 0),
    [high, upper] = useState(session?.high ?? 1);
  const [pair, paired] = useState(session?.pair ?? false);
  const [log, logarithm] = useState(session?.log ?? false);
  const run = mode === "Results" ? (runs.find((r) => r.id === runId) ?? runs[0]) : undefined;
  const reference = runs.find((r) => r.id === refId);
  const p = run?.project ?? draft;
  const [timeIndex,seek] = useState(session?.timeIndex ?? Infinity);
  const timeline = view !== "Streamlines" && run?.data.timeline?.samples[fieldIndex] ? run.data.timeline : undefined;
  const lastFrame = (timeline?.samples[0].length ?? 1)-1;
  const [exportIndex, setExportIndex] = useState<number | null>(null);
  const [exportCount, setExportCount] = useState(30);
  const exportPhase = exportIndex !== null && !timeline ? exportIndex * 360 / exportCount : undefined;
  const optics = useEM(run?.data,p,fieldIndex,pick,mode==="Results",probes.at(-1),reference,exportPhase);
  const frame = exportIndex !== null && timeline && exportCount > 1
    ? Math.round(exportIndex * lastFrame / (exportCount - 1)) : Math.min(timeIndex,lastFrame);
  useEffect(() => setExportIndex(null), [runId, mode, view, fieldIndex, refId]);
  const activeField = run?.data.fields[fieldIndex];
  const refIndex = reference?.data.fields.findIndex(f=>f.name===activeField?.name && f.unit===activeField.unit) ?? -1;
  const refTimeline = reference?.data.timeline?.samples[refIndex] ? reference.data.timeline : undefined;
  const refTime = timeline && refTimeline ? Math.min(timeline.duration * frame / lastFrame, refTimeline.duration) : undefined;
  // Keep the mesh identity stable so time playback reuses surface and spatial indices.
  const result = run?.data ?? mesh;
  useEffect(() => {
    if (mode === "Mesh" && meshView === "Solids" && result && !result.labels.some(Boolean)) setMeshView("Full mesh");
  }, [mode, meshView, result]);
  const earlierFrame = !!timeline && frame !== lastFrame;
  const trace = useMemo(()=>{
    if(!timeline || !run)return;
    const point = probes.at(-1) ?? [0,0,0];
    const hit = locate(run.data,point);
    if(!hit)return;
    return timeline.samples[fieldIndex].map(values=>[hit.nodes.reduce((v,j,k)=>v+hit.weights[k]*values[j],0)]);
  },[timeline,run,probes,fieldIndex]);
  const findings = useMemo(() => checks(draft, mesh), [draft, mesh]);
  const issues = findings.filter((item) => item.severity === "Error");
  const displayedFindings = useMemo(() => run ? checks(run.project, run.data) : findings, [run, findings]);
  const [checkingSize, setCheckingSize] = useState(false);
  const [sizingNotice, setSizingNotice] = useState<{ region?: number; message: string; limited: boolean; limit?: string } | null>(null);
  const [tab,panel]=useState("");
  const activity=useActivityQueue(session, async (model:Volume,signal,report)=>{
    const issue=validate(model)[0];
    if(issue)throw Error(issue.message);
    const metric=refinementMetric(model);
    if(metric && model.adaptiveTarget)return volumeSolver.refine(model,metric,model.adaptiveTarget,signal,report);
    return {model,data:await volumeSolver.run(model,"solve",signal,report)};
  },(_,output,append)=>{
    const entry={id:++serial.current,project:output.model,data:output.data,time:new Date().toLocaleTimeString()};
    publish([entry],append);
    activity.log("Run "+entry.id+" · "+entry.project.name+" · "+entry.data.cells.length+" tetrahedra");
  });
  const error=typeof problem==="string" ? problem : problem.detail;
  const backgroundError=typeof backgroundProblem==="string" ? backgroundProblem : backgroundProblem.detail;
  const blocked = checkingSize || !!(issues.length || meshLimit(error)) || !!activity.stage;
  const warning = error || backgroundError || (mode !== "Results" && mode !== "Geometry" && !stage && mesh?.resources?.warning) || "";
  const problemReport=problem || backgroundProblem;
  const guidance=typeof problemReport!=="string" ? problemReport :
    warning ? describeFailure(draft,"edit",warning) : undefined;

  const cad = mode !== "Results" && mode !== "Mesh";
  const activeContact = contacts(p).includes(contact) ? contact : (contacts(p)[0] ?? "terminal");
  const assignment = boundary(p, activeContact);
  const layers = p.items.filter((s) => s.op === "layer");
  const selectedRegion =
    picking?.scope ??
    (typeof assignment === "string"
      ? 0
      : "body" in assignment
        ? layers.findIndex(layer => layer === contactLayer(p, assignment)) + 1
        : (assignment.region ?? 0));
  const scope = layers[selectedRegion - 1] ? selectedRegion : 0;
  const faceMode: FaceMode | null = picking
    ? picking.method
    : typeof assignment === "string"
      ? "flat"
      : "body" in assignment
        ? "surface" in assignment
          ? "surface"
          : "flat"
        : "triangles";
  const runLabels = useMemo(() => {
    const snapshot = JSON.stringify(draft);
    return runs.map((r) => ({
      title: "#" + r.id + " · " + r.project.name + " · " + r.time,
      stale: r.project !== draft && JSON.stringify(r.project) !== snapshot,
    }));
  }, [runs, draft]);
  const stale = run && runLabels[runs.indexOf(run)].stale;
  const [savedRegion, changeSavedRegion] = useState({run:0, region:0});
  const region=savedRegion.run===runId?savedRegion.region:-1;
  const [edits] = useState(() => {
    const history=new EditHistory<Volume>(Infinity);
    history.past=session?.history?.past.slice()??[];
    history.future=session?.history?.future.slice()??[];
    return history;
  });
  const [options, configure] = useState<VolumeState["options"]>(
    session?.options ?? {
      ...fieldDefaults,
      overlay: true,
      animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      arrows: 0,
      grid: viewportDefaults.grid,
      frame: viewportDefaults.frame,
      paths: true,
      local: true,
      camera: "iso",
      revision: 0,
    },
  );
  const [rig] = useState(()=>new StudioCamera(options.camera, options.pose ?? (draft.hardware ? hardwarePose(draft.hardware) : draft.windTunnel ? motorcyclePose : undefined)));
  useEffect(()=>rig.dispose,[rig]);
  const [left, toggleLeft] = usePanelState("3d",mode);
  const expanded = !left;
  // An in-flight solve owns its input snapshot. Navigation and edits release
  // its claim on the viewport, while the finished run stays in history.
  const background = useRef(false);
  const [solving, setSolving] = useState(false);
  const preview = useRef<number | undefined>(undefined);
  const active = useSolverJob(),
    input = useRef<HTMLInputElement>(null);
  const [derived,setDerived]=useState<{base:typeof activeField;field:import("./solid").Scalar}>();
  const canDerive=!!activeField&&!reference&&!timeline&&!optics.field&&["Surface","Clip","Slice","Volume","Isosurface"].includes(view);
  const calculated=canDerive && derived?.base===activeField?derived?.field:undefined;
  const sourceField = useMemo<import("./solid").Scalar|undefined>(()=>{
    if(calculated)return calculated;
    const native = run?.data.fields[fieldIndex];
    const selected = optics.field && optics.field.name !== native?.name ? optics.field : native;
    if(!selected || !timeline || !earlierFrame) return selected;
    return {...selected,vectors:undefined,cellValues:undefined,values:timeline.samples[fieldIndex][frame]};
  },[run,fieldIndex,timeline,earlierFrame,frame,optics.field,calculated]);
  const inspectorData = useMemo(() => {
    if (!result || !sourceField || sourceField === result.fields[fieldIndex]) return result;
    const fields = result.fields.map((item, index) => {
      if (index === fieldIndex) return sourceField;
      const values = timeline?.samples[index]?.[frame];
      return values ? {...item, values, vectors:undefined, cellValues:undefined} : item;
    });
    return { ...result, fields };
  }, [result, sourceField, fieldIndex, timeline, frame]);
  const imaginary = !optics.temporal && !reference && ["Slice","Clip","Surface"].includes(view) && sourceField?.name.startsWith("Re ")
    ? sourceField.imaginary ?? run?.data.fields.find(f=>f.name==="Im "+sourceField.name.slice(3)) : undefined;
  const [visual,setVisual]=useState(initialVisual);
  useEffect(()=>setVisual(initialVisual),[runId,mode]);
  const [cycling,cycle]=useState(false);
  const [clock]=useState(()=>new MotionClock());
  const [rate,setRate]=useState(1);
  const playback={clock,rate,setRate,cycling,cycle,exporting:exportIndex!==null};
  const sceneTrack=mode==="Results" && visual.sequence && !["Wavefield","Streamlines","Far field"].includes(view);
  const clockActive=mode==="Results" && (view==="Deformation" || sceneTrack) && !timeline;
  useEffect(()=>{if(!clockActive && mode==="Results" && view!=="Deformation")cycle(false)},[clockActive,mode,view]);
  // Preview cycles loop exactly. Solved rotation keeps its physical rate
  // over a fixed recording window, even at a fractional revolution.
  const cycleExport=clockActive && (view!=="Deformation" || !result?.rotor);
  useLayoutEffect(()=>{
    if(!clockActive)return;
    if(exportIndex!==null){
      clock.sample(clipSeconds*(cycleExport?1:rate)*exportIndex/exportCount);
      return;
    }
    clock.sample(clock.time);
    if(cycling)return clock.play(rate);
  },[clock,clockActive,cycling,rate,cycleExport,exportIndex,exportCount]);
  useEffect(()=>{
    clock.seek(0);
    setRate(1);
  },[mode,runId,view,clock]);
  const [stageRows,setStageRows]=useState("both");
  const [heldAngle,setHeldAngle]=useState<number>();
  const [assemblyContext,setAssemblyContext]=useState(false);
  useEffect(()=>{setStageRows("both");setHeldAngle(undefined);setAssemblyContext(false)},[runId]);
  const [airflow,setAirflow]=useState(true);
  const rotor=result?.rotor;
  const spin=drivenShaft(rotor) && heldAngle===undefined && !(rotor?.stator && stageRows==="stator");
  const movingAir=airflow && !!rotor?.stator?.traces.length && stageRows!=="rotor" && !visual.spread;
  const modeFrequency=result?.driveFrequency ?? result?.eigenmodes?.[(result.activeMode??1)-1]?.frequency;
  const modalPlayback=!!modeFrequency && modeFrequency>0 && Number.isFinite(modeFrequency);
  const rotorPlayback=spin || movingAir || sceneTrack;
  useEffect(()=>{
    if(mode==="Results" && view==="Deformation" && rotor && !rotorPlayback)cycle(false);
  },[mode,view,rotor,rotorPlayback]);
  const [trueScale,actual]=useState(false);
  const pulse = run?.project.analysis?.kind==="impact" ? timeline : undefined;
  const wall = run?.project.analysis?.kind==="modalWall" ? timeline : undefined;
  const motion=useMemo(()=> {
    if(wall?.samples[2] && earlierFrame)
      return wall.samples[2][frame].map((z):Vec=>[0,0,z]);
    const final=run?.data.displacementNm;
    if(!pulse || pulse.samples.length<4 || !earlierFrame) return final;
    const [,x,y,z]=pulse.samples;
    return x[frame].map((v,i):Vec=>[v,y[frame][i],z[frame][i]]);
  },[run,pulse,wall,earlierFrame,frame]);
  const peak=useMemo(()=>{
    const wallPeak=wall?.ranges[2] && Math.max(...wall.ranges[2].map(Math.abs));
    return wallPeak ?? pulse?.ranges[0]?.[1] ?? motion?.reduce((max,v)=>Math.max(max,Math.hypot(...v)),0);
  },[motion,pulse,wall]);
  const shapeClock=useMemo(()=>mode==="Results" && view==="Deformation" && peak && !reference &&
    !timeline && !modalPlayback ? new MotionClock() : undefined,
    [mode,view,peak,reference,timeline,modalPlayback,runId]);
  const amplification=useMemo(()=>{
    if (!peak) return 1;
    const scale=run && defaultPlot(run.project)?.deformation_scale;
    return scale ?? Math.max(1,0.12*Math.min(...p.size)*1000/peak);
  },[peak,p.size,run]);
  useEffect(()=>{cycle(false);actual(false);},[runId,mode,view]);
  useEffect(()=>{if(view==="Deformation" && (!motion || reference))show("Slice");},[view,motion,reference]);
  const { phase, setPhase, playingPhase, playPhase, rawField, amplitude } =
    useFieldPhase(sourceField, imaginary, runId, fieldIndex, view, refId, mode,
      optics.temporal ? undefined : exportPhase);
  const [relative, percent] = useState(session?.relative ?? false);
  const referenceField = useMemo(() => {
    if (!run || !reference || !rawField || run.project.size.some((size,i) => size !== reference.project.size[i])) return;
    if(optics.field)return optics.previous;
    const other = reference.data.fields.find(f => f.name === rawField.name && f.unit === rawField.unit);
    if (!other || !refTimeline || refTime === undefined) return other;
    const series = refTimeline.samples[refIndex];
    const values = sampleSeries(series, frameAtTime(refTime, refTimeline.duration, series.length - 1));
    return { ...other, vectors:undefined, cellValues:undefined, values };
  }, [run, reference, rawField, refTimeline, refTime,refIndex,optics.field,optics.previous]);
  const delta = useMemo(
    () => (!pair && run && reference && rawField && referenceField ? difference(run, reference, rawField, relative, referenceField, options.comparison, options.floorPercent) : undefined),
    [run, reference, rawField, referenceField, relative, pair, options.comparison, options.floorPercent],
  );
  const [bounds, setBounds] = useState<Crop | undefined>(session?.crop);
  const boxed = view === "Clip" && !!bounds;
  const deferredBounds = useDeferredValue(bounds);
  const crop = useMemo(() => view === "Clip" && deferredBounds
    ? deferredBounds.map(corner => corner.map((value, i) => value * p.size[i])) as Crop
    : undefined, [deferredBounds, p.size, view]);
  const [sampling, setSampling] = useState(session?.sampling ?? "quadratic");
  const supportsSampling = view === "Slice" || view === "Clip" || view === "Surface";
  const quadratic = view === "Slice" && !!rawField?.quadratic;
  const diagnostic = rawField?.name === "Flux jump indicator" || rawField?.name === "Traction jump indicator" || rawField?.unit === "rad";
  const method = diagnostic && supportsSampling ? "raw" : !supportsSampling ? "nodal" : sampling === "quadratic" && !quadratic ? "material" : sampling;
  const source = pair ? rawField : (delta ?? rawField);
  const field = useMemo(
    () => (run && source ? displayField(run.data, source, method) : undefined),
    [run, source, method],
  );
  // A fixed color range can be shared by components, but never across units.
  const rangeUnit=useRef(field?.unit);
  useEffect(()=>{
    if (!field) return;
    if (rangeUnit.current!==undefined && rangeUnit.current!==field.unit) range(false);
    rangeUnit.current=field.unit;
  },[field?.unit]);
  const companion = useMemo(() => pair && reference && referenceField
    ? displayField(reference.data, referenceField, method) : undefined, [pair, reference, referenceField, method]);
  const extent = useMemo<[number,number] | undefined>(() => {
    if (manual && high > low) return [low, high];
    if (timeline && (!delta || pair)) {
      const [min, max] = timeline.ranges[fieldIndex];
      const other = refTimeline?.ranges[refIndex] ?? companion?.limits;
      if (companion && other) return [Math.min(min, other[0]), Math.max(max, other[1])];
      if (max > min) return timeline.ranges[fieldIndex];
    }
    if(amplitude) return [-amplitude,amplitude];
    if(optics.field && (!delta || pair)){
      const radius=Math.max(optics.field.extent,pair ? optics.previous?.extent??0 : 0);
      if(radius)return [-radius,radius];
      if(optics.field.signed && field){
        const peak=Math.max(...field.limits.map(Math.abs),...(companion?.limits??[]).map(Math.abs));
        if(peak)return [-peak,peak];
      }
    }
    if (!companion || !field) return;
    const min=Math.min(field.limits[0],companion.limits[0]), max=Math.max(field.limits[1],companion.limits[1]);
    const peak=Math.max(Math.abs(min),Math.abs(max));
    return min<0 && max>0 ? [-peak,peak] : [min,max];
  }, [manual, high, low, field, companion, amplitude,timeline,fieldIndex,refTimeline,refIndex,delta,pair,optics.field,optics.previous]);
  const balance = result?.ports
    ? [result.ports.S11, result.ports.S21]
        .flat()
        .reduce((sum, v) => sum + v * v, 0)
    : 0;
  const [placingProbe, setPlacingProbe] = useProbePlacement([mode, view, runId, fieldIndex, drawer]);
  useEffect(() => {selectArea(false);outline(null);traceSegment([])}, [mode, view, runId, fieldIndex]);
  useEffect(()=>outline(null),[axis,position,options.normal,options.cross]);
  const current = p.items[selected];
  const round = current?.kind === "sphere" || current?.kind === "cylinder";
  const viewing = !!field && view !== "Solids" && view !== "Mesh";
  const curved = roundLayers(p);
  const surface = curved.length > 0;
  const vectors = earlierFrame ? [] : result?.fields.filter(f=>f.vectors) ?? [];
  const flow = field?.vectors && optics.field ? field : field?.name==="Von Mises stress" || field?.name==="Displacement" ? undefined : companionVector(vectors,p.physics==="wave" ? "Power flow" : field?.name??"") ?? vectors[0];
  const [min, max] = field?.limits ?? [0, 0];
  const signed = (min < 0 && max > 0) || !!field?.name.startsWith("Δ ") || !!(extent && extent[0]<0 && extent[1]>0);
  const thresholdRange = timeline && !delta ? (companion ? extent : timeline.ranges[fieldIndex]) : undefined;
  const [levelMin,levelMax] = thresholdRange ?? [min,max];
  const renderedLevel = useDeferredValue(level);
  const above = useMemo(()=>view==="Isosurface" && result && field ?
    volumeAbove(result,field,levelMin+renderedLevel*(levelMax-levelMin)):undefined,[result,field,view,levelMin,levelMax,renderedLevel]);
  const [designGrid, setDesignGrid] = useState<boolean>(viewportDefaults.grid);
  const gridVisible = mode === "Geometry" ? designGrid : viewing ? (options.resultGrid ?? viewportDefaults.grid) : options.grid;
  const isolines = method!=="raw" && (options.isolines ?? (field?.name==="Temperature" || field?.name==="Potential"));
  const useLog = log && !signed && min>0 && (!extent || extent[0]>0);
  const webgl = useMemo(() => !!document.createElement("canvas").getContext("webgl2"), []);
  const scattering = !p.equations && p.physics === "scattering",
    wave = !p.equations && p.physics === "wave";
  const opticalSource=options.wavefield?.source??"total";
  const waveRows=useMemo(()=>{
    if(!run || reference || !webgl)return;
    if(scattering && view==="Wavefield")return opticalSamples(run.data,"|E "+opticalSource+"|");
    if(wave)return optics.rows?.[0]?.length===12 ? optics.rows : opticalSamples(run.data,"|E|");
  },[run,reference,webgl,scattering,wave,view,opticalSource,optics.rows]);
  const components=useMemo(()=>{
    if(!run || reference || !webgl)return [];
    if(wave)return waveComponents(run.data.fields);
    if(!scattering || !waveRows)return [];
    const projected=(["x","y","z"] as const).flatMap(axis=>
      (["Real","Imaginary"] as const).map(display=>({
        ...opticalProjection(run.data,waveRows,"|E|",{quantity:"E",axis,display},0),
        name:(display==="Real"?"Re E":"Im E")+axis
      })));
    return waveComponents(projected);
  },[run,reference,webgl,scattering,wave,waveRows]);
  const tem = useMemo(()=>run && components.length && waveRows?.[0]?.length===12
    ? temReference(run.project,run.data) : undefined,[run,components,waveRows]);
  useEffect(()=>{
    if (view==="Far field" && (!run?.data.farField?.length || reference)) show("Slice");
    if (view==="Wavefield" && !components.length) show("Slice");
  },[view,components,run,reference]);
  const modelKind: ReturnType<typeof activePhysics> | "equations" | "coupled" = p.equations ? "equations" : scattering && p.irradiance !== undefined ? "coupled" : activePhysics(p);
  const boundaries = mode === "Physics" && p.physics!=="fluid" && p.physics!=="solid" && !wave && !scattering && !p.equations && editingFaces;
  const canvas = useRef<HTMLDivElement>(null);
  // Keep the thumb responsive while React coalesces intermediate slice positions.
  const renderedPosition=useDeferredValue(position);
  const figure = useMemo(
    () =>
      !cad && view!=="Far field" && result && (mode === "Mesh" || field)
        ? volumeFigure(
            p,
            result,
            view,
            field,
            axis,
            renderedPosition,
            renderedLevel,
            light,
            selected,
            {
              ...options, useSelectedPalette:options.palette!=="Auto",
              crop, grid:gridVisible, surfaceIntervals:method==="raw"?0:options.surfaceIntervals, isolines, showMax: view!=="Deformation" && options.showMax,
              meshView, revealPoor,
              quality,
              range: extent,
              thresholdRange,
              sliceFlow: !earlierFrame && options.sliceFlow && (!delta || pair),
              paths: !earlierFrame && options.paths && (!delta || pair),
              log: useLog,
            },
            probes,
          )
        : null,
    [
      p,
      result,
      view,
      field,
      axis,
      renderedPosition,
      crop,
      renderedLevel,
      light,
      selected,
      options,
      probes,
      quality,
      meshView, revealPoor,
      thresholdRange,
      earlierFrame,
      extent,
      delta,
      pair,
      cad,
      useLog,
      gridVisible,
      method,
      isolines,
    ],
  );
  const areaSelection=useMemo(()=>{
    if(!rectangle||!figure?.cut||view!=="Slice"||options.cross)return;
    const [a,b]=rectangle;
    const n=options.normal?new Vector3(...options.normal).normalize():new Vector3().setComponent(axis,1);
    const u=(Math.abs(n.z)>.95?new Vector3(0,1,0):new Vector3(0,0,1)).cross(n).normalize();
    const v=n.clone().cross(u);
    const diagonal=new Vector3(...b).sub(new Vector3(...a));
    const corner=new Vector3(...a).addScaledVector(u,u.dot(diagonal)).toArray();
    const opposite=new Vector3(...a).addScaledVector(v,v.dot(diagonal)).toArray();
    return {...regionStats(figure.cut,a,b,u.toArray(),v.toArray()),points:[a,corner,b,opposite,a]};
  },[rectangle,figure,axis,options.normal,view,options.cross]);
  const triangle = useMemo(()=>{
    if(drawer!=="Integrals" || probes.length<3 || !result || !field || !viewing || view==="Deformation")return;
    return probeTriangle(result,field,probes.slice(-3));
  },[drawer,probes,result,field,viewing,view]);
  const inspectionLine=useMemo(()=>view==="Deformation"?undefined:segment.length?segment:
    triangle?[...probes.slice(-3),probes.at(-3)!]:areaSelection?.points??(probes.length>1?probes.slice(-2):undefined),
    [segment,areaSelection,probes,triangle,view]);
  const sliceTotal = useMemo(() => {
    if (drawer !== "Integrals" || view !== "Slice" || options.cross || !figure?.cut || !field) return;
    const normal = options.normal ?? [0,1,2].map(i => Number(axis === i)) as Vec;
    return sliceIntegral(figure.cut, normal, field.vectors);
  }, [drawer, view, options.cross, figure, field, options.normal, axis]);
  const hasLines = view==="Streamlines" || (flow && (!delta || pair) && (view==="Surface" && options.paths || view==="Slice" && options.sliceFlow));
  const seedPlane = !!hasLines && options.seeding?.source === "plane";
  const linked = view === "Slice" && !!options.linked && !companion;
  const otherPlot = useMemo(
    () =>
      companion && reference
        ? volumeFigure(
            reference.project,
            reference.data,
            view,
            companion,
            axis,
            renderedPosition,
            renderedLevel,
            light,
            -1,
            { ...options, useSelectedPalette:options.palette!=="Auto", crop, grid:gridVisible,surfaceIntervals:method==="raw"?0:options.surfaceIntervals,isolines,quality, range: extent, thresholdRange, sliceFlow: !earlierFrame && options.sliceFlow, paths: !earlierFrame && options.paths, log: useLog },
            probes,
          )
        : null,
    [companion, reference, thresholdRange, earlierFrame, crop, view, axis, renderedPosition, renderedLevel, light, options, quality, extent, useLog, gridVisible, method, isolines, probes],
  );
  function replace(next: Volume, id = selected, record = true, fitted?: VolumeResult) {
    if(next.equations || !["joule","heat"].includes(next.physics)) delete next.transient;
    if (next.transient || next.equations || next.physics !== "joule" || next.feedback !== undefined) delete next.ac;
    if (next.transient || next.equations || !["joule","heat"].includes(next.physics)) delete next.structural;
    if (next.items.filter(item=>item.op==="layer").length<2) delete next.particleForces;
    const ready = prepare(next);
    reportFailure("");
    setSizingNotice(null);
    const snapshot = JSON.stringify(ready);
    if (new Blob([snapshot]).size > 130000) {
      fail("Too many faces. Select a smaller patch or use a domain plane.");
      return;
    }
    if (record) edits.record(draft);
    if (solving) background.current = true;
    else active.current?.abort();
    if (!fitted?.fields.length) {
      store(old=>old.filter((r,i)=>i===0||r.id===keptId));
      compareTo(0);
    }
    const saved = runs.find(r => r.id === keptId && JSON.stringify(r.project) === snapshot);
    // A changed scalar load invalidates the solution, but the same unsolved
    // mesh and patch geometry remain valid. Never use solved fields as a preview.
    const reuse = mesh && !mesh.fields.length && !mesh.resources &&
      JSON.stringify({...draft, voltage:ready.voltage, temperature:ready.temperature,
        thermalLoad:ready.thermalLoad}) === snapshot;
    setResult(fitted ?? saved?.data ?? (reuse ? mesh : null));
    setRunId(saved?.id ?? 0);
    inspect(null);
    second(-1);
    set(ready);
    if (mode === "Results") workspace("Geometry");
    if (defaultMeshView(next) !== defaultMeshView(draft)) setMeshView(defaultMeshView(next));
    else if (defaultMeshView(next) === "Full mesh" && meshView === "Solids") setMeshView("Full mesh");
    if (next.items.length !== draft.items.length || embeddedName(next) !== embeddedName(draft)) {
      hide([]);
      changeTool(id >= 0 ? "translate" : "select");
      setPicking(null);
    }
    if (
      next.physics !== draft.physics ||
      next.items.length !== draft.items.length ||
      (study.second && !Object.hasOwn(parameters(ready),study.second.key)) || !Object.hasOwn(parameters(ready), study.key)
    )
      setStudy({ ...study, second:undefined, kind: "single", key: "" });
    select(id);
    pick(0);
    show(view === "Mesh" ? "Mesh" : "Solids");
    fail("");
  }
  function edit(change: (draft: Volume) => void, id = selected) {
    const next = structuredClone(draft);
    try { change(next); } catch(error){ fail((error as Error).message); return; }
    if (next.bisections && (next.physics!==draft.physics || next.solid?.freestanding!==draft.solid?.freestanding || next.solid?.modalDensity!==draft.solid?.modalDensity || next.transient || next.equations ||
        JSON.stringify([next.grid,next.size,next.items,next.parameters,next.bindings,next.featureSizing,next.wallLayers]) !==
        JSON.stringify([draft.grid,draft.size,draft.items,draft.parameters,draft.bindings,draft.featureSizing,draft.wallLayers]))) delete next.bisections;
    try { replace(next, id); } catch(error){ fail((error as Error).message); }
  }
  function choose(i: number, extend = false, scale = false) {
    if (extend && mode === "Geometry" && selected !== i && current?.op === "layer" && draft.items[i]?.op === "layer") {
      second(multi === i ? -1 : i);
      changeTool(multi === i ? "translate" : "select");
      measure(false);
      return;
    }
    second(-1);
    select(i);
    changeTool(i < 0 ? "select" : scale && mode === "Geometry" ? "scale" : "translate");
  }
  const previousResultView = useRef("Slice");
  const previousPlot=useRef<{key:string;field:string;view:string}|undefined>(undefined);
  useEffect(()=>{
    if(run && activeField && !reference && view!=="Solids" && view!=="Mesh")
      previousPlot.current={key:physicsKey(run.project),field:activeField.name,view};
  },[run,activeField,view,reference]);
  function go(m: Mode) {
    if (solving) background.current = true;
    if (mode === "Results") previousResultView.current = view;
    second(-1);
    if (checkingSize && m !== "Mesh") active.current?.abort();
    workspace(m);
    setEditingFaces(false);
    menu(null);
    changeTool(m === "Geometry" && selected >= 0 ? "translate" : "select");
    if (draft.fittedRegions) {
      select(m === "Materials" ? (draft.fittedRegions[selected] ? selected : 0) : -1);
      changeTool("select");
    } else if (m === "Materials" && draft.items[selected]?.op !== "layer") select(-1);
    if (m === "Physics") setPicking(null);
    if(m==="Geometry"){measure(false);present(false)}
    if (m === "Results") {
      show(previousResultView.current);
    } else show(m === "Mesh" ? "Mesh" : "Solids");
  }
  function load(next: Volume) {
    active.current?.abort();
    activity.restore();
    panel("");
    replace(next, -1);
    setMeshView(defaultMeshView(next));
    go("Geometry");
    setStudy({ ...study, second:undefined, kind: "single", key: "" });
    saveConfigs([]);
    saveShelf(emptyLibrary);
    book.store(attachedStudies(next));
    titleConfig("");
    reset([]);
    summary([]);
    compareTo(0);
    hide([]);
    setPicking(null);
    rig.restore("iso",next.hardware ? hardwarePose(next.hardware) : next.windTunnel ? motorcyclePose : undefined);
    configure({ ...options, camera: "iso", pose: undefined, normal: undefined, revision: options.revision + 1 });
  }
  function undo(redo: boolean) {
    const next = edits.step(draft, redo);
    if (next) {
      replace(structuredClone(next), restoredSelection(draft,next,selected), false);
      const samePhysics = mode==="Physics" && next.physics===draft.physics &&
        JSON.stringify(next.items)===JSON.stringify(draft.items);
      if (mode !== "Materials" && !samePhysics) go("Geometry");
    }
  }
  function create(kind: Body["kind"], replaceObject = false) {
    if (fittedDomain(draft) && !replaceObject) {
      fail("Replace the fitted object before adding editable solids.");
      return;
    }
    if (draft.items.length >= 24) {
      fail("Use up to 24 solids.");
      return;
    }
    go("Geometry");
    addMenu(false);
    const length = Math.min(...draft.size) * 0.55;
    const solid = body(kind, [length, length, length]);
    solid.name += " " + (draft.items.length + 1);
    if (draft.physics === "heat" || draft.physics === "joule") solid.mat.q = 1e14;
    edit(d => {
      if (replaceObject) {
        if (d.physics==="scattering" && d.fittedRegions?.[0]) solid.mat={...d.fittedRegions[0].mat};
        detachObject(d);
      }
      d.items.push(solid);
    }, draft.items.length);
  }
  function duplicate() {
    if (!current || p.items.length >= 24) return;
    const copy = structuredClone(current);
    delete copy.selectionId;
    copy.name += " copy";
    copy.op = "layer";
    const k = p.size.findIndex((v, i) => v > current.size[i] * 1.25);
    delete copy.centerBindings;
    if (k >= 0) copy.center[k] = (current.center[k] > 0 ? -1 : 1) * (p.size[k] - current.size[k]) * 0.45;
    edit((d) => d.items.push(copy), p.items.length);
  }
  function remove() {
    if (!current) return;
    edit((d) => {
      d.items.splice(selected, 1);
      if (current.op === "layer" && d.items[selected]) d.items[selected].op = "layer";
    }, -1);
  }
  function mark(value: BoundaryTarget | Vec[], append = false, targetContact=activeContact) {
    if (Array.isArray(value) && (!mesh || !value.length)) return;
    if (!Array.isArray(value)) setPicking(null);
    edit((d) => {
      const previous = boundary(d, targetContact);
      if (typeof value === "string") {
        (d.contacts ??= {})[targetContact] = value;
        if (
          targetContact !== "sink" &&
          typeof boundary(d, targetContact === "terminal" ? "ground" : "terminal") === "string"
        ) {
          d.electrodes = value[0];
          d.contacts[targetContact === "terminal" ? "ground" : "terminal"] =
            value[0] + (value.endsWith("min") ? "_max" : "_min");
        }
      } else if (!Array.isArray(value)) (d.contacts ??= {})[targetContact] = value;
      else {
        const faces = new Map<string, Vec>();
        if (append && typeof previous !== "string" && "meshId" in previous && previous.meshId === mesh!.meshId)
          for (const f of previous.faces) faces.set(f.join(), f);
        for (const f of value) if (!faces.delete(f.join())) faces.set(f.join(), f);
        if (faces.size)
          (d.contacts ??= {})[targetContact] = { meshId: mesh!.meshId, region: scope, faces: [...faces.values()] };
        else if (d.contacts) delete d.contacts[targetContact];
      }
    });
  }
  function jump(issue: Finding) {
    toggleLeft(true,issue.mode);
    if(issue.meshQuality){
      setMeshView("Full mesh");
      qualityMode("wire");
      setRevealPoor(true);
    }
    if (issue.resolveGap && !stale && !solving) {
      if (mode === "Results" || !mesh) edit(d=>{ d.featureSizing = true; });
      else resizeMesh(d=>{ d.featureSizing = true; });
    }
    go(issue.mode);
    if (issue.mode === "Physics") setEditingFaces(true);
    if (issue.item !== undefined) choose(issue.item);
  }
  function displayRun(out: Run) {
    fail("");
    seek(Infinity);
    setRunId(out.id);
    compareTo(0);
    inspect(null);
    workspace("Results");
    applyVolumePlot(out);
  }
  function applyVolumePlot(out:Run, reset=false) {
    const example=reset ? undefined : defaultPlot(out.project);
    const authored=example && example.display!=="Map" && example.display!=="Profile" &&
      out.data.fields.some(f=>f.name===example.field) && (!out.data.rotor || example.display==="Deformation");
    const plot=authored ? example : physicsPlot(out.project,out.data);
    const previous=previousPlot.current;
    const retained=!reset && previous?.key===physicsKey(out.project)
      ? out.data.fields.findIndex(f=>f.name===previous.field) : -1;
    range(false);
    logarithm(false);
    if(retained>=0 && previous &&
      (previous.view!=="Deformation" || out.data.displacementNm) &&
      (previous.view!=="Streamlines" || out.data.fields.some(f=>f.vectors))){
      pick(retained);
      show(previous.view);
      return;
    }
    pick(Math.max(0,out.data.fields.findIndex(f=>f.name===plot.field)));
    if(reset){
      cycle(false);
      optics.reset();
      setVisual(current=>({...initialVisual,layers:current.layers,keys:current.keys}));
    }
    const propagation=metallicScattering(out.project) &&
      out.data.fields.some(f=>f.name==="Re E scattered · pol" && f.vectors && f.imaginaryVectors);
    const waveView=propagation || (out.project.physics==="wave" && !out.project.guidedMode);
    show(plot.display==="Wavefield" && !waveView ? "Slice" : plot.display);
    orient(plot.axis ?? 2);
    move(plot.position ?? 0.5);
    if (plot.direction) {
      const [x,y,z] = plot.direction;
      const scale = 2.4 / ((plot.zoom ?? 1) * Math.hypot(x,y,z));
      const up = plot.up ?? "z";
      rig.restore("iso", {
        eye: { x:x*scale, y:y*scale, z:z*scale },
        up: { x:Number(up==="x"), y:Number(up==="y"), z:Number(up==="z") },
      });
    } else if (plot.camera) rig.focus(plot.camera);
    configure({...options, normal:undefined,sections:undefined,asinh:false,isolines:undefined,intervals:undefined,surfaceIntervals:undefined,
      probeSeeds:false,seeding:undefined,
      palette:plot.palette ?? "Auto", shellOpacity:plot.opacity,
      ...(propagation ? {frame:false,resultGrid:false} : {}),
      ...(out.project.hardware ? {frame:false,resultGrid:false} : {}),
      ...(defaultMeshView(out.project) === "Object" ? {seeding:{source:"boundary" as const, face:0},frame:false, resultGrid:false} : {}),
      wavefield:out.project.physics==="wave" || out.project.physics==="scattering" ? {
        strength:true, optical:waveView ? "Propagation" : "Intensity", cutoff:12, mid:26, opacity:78, ghost:14,
        lineWidth:55, material:true, axis:1,
        ...(propagation ? {source:"scattered",cutoff:3,amplitudePercentile:99,mid:34,opacity:85,ghost:33,indexTint:true,quality:"Scientific"} : {}),
      } : undefined,
      overlay:new URLSearchParams(location.search).has("galleryCapture") ? plot.mesh ?? false : options.overlay, meshOpacity:plot.mesh_opacity,
      cross:plot.cross ?? fieldDefaults.cross, density:plot.density ?? fieldDefaults.density,
      paths:plot.paths ?? true, sliceFlow:plot.flow ?? false});
    threshold(plot.level ?? 0.45);
    if (plot.range) {
      lower(plot.range[0]);
      upper(plot.range[1]);
      range(true);
    }
  }
  function resizeMesh(change: (model: Volume) => void, region?: number) {
    if (!mesh) {
      edit(change, region);
      return;
    }
    const candidate = structuredClone(draft);
    change(candidate);
    if (candidate.ramPercent === draft.ramPercent) delete candidate.bisections;
    void calculate(false, { sizing: { model: prepare(candidate), region } });
  }
  const meshBoundContacts = hasMeshContacts(draft);
  const adaptiveMetric = refinementMetric(draft);
  async function calculate(
    solve: boolean,
    { batch, fit, sizing, convergence }: { convergence?: boolean; batch?: boolean; fit?: boolean; sizing?: { model: Volume; region?: number } } = {},
  ) {
    if (solving || (solve && blocked)) return;
    if (solve) reportFailure("");
    background.current = false;
    window.clearTimeout(preview.current);
    setSolving(solve);
    setCheckingSize(!!sizing);
    const controller = active.start();
    const status=(message:string)=>{
      if(controller.signal.aborted)return;
      setStage(message);
      if(message)activity.log(draft.name+" · "+message);
    };
    fail("");
    let attempted=draft;
    try {
      if (sizing && mesh) {
        const { model, region } = sizing;
        status("Checking mesh");
        const step = await previewRefinement(draft, mesh, model, region, controller.signal,
          (candidate) => volumeSolver.run(candidate, "mesh", controller.signal, () => {}));
        if (controller.signal.aborted) return;
        if (step.model) replace(step.model, region ?? selected, true, step.data);
        if (step.message) setSizingNotice({ region, limit: step.limit, limited: step.limited, message: step.message });
        return;
      }
      if (fit) {
        status("Fitting mesh");
        for (const candidate of meshCandidates(draft)) {
          let fitted: VolumeResult;
          try {
            fitted = await volumeSolver.run(candidate, "mesh", controller.signal, () => {});
          } catch (reason) {
            if (meshLimit((reason as Error).message)) continue;
            throw reason;
          }
          if (controller.signal.aborted) return;
          if (fitted.resources?.warning) continue;
          replace(candidate, selected, true, fitted);
          go("Mesh");
          return;
        }
        throw Error("No mesh fit the budget. Adjust intervals or simplify geometry.");
      }
      const plan: Series = convergence ? {...study,kind:"convergence",second:undefined} : study;
      const inputs = batch ? variants(draft, plan) : [draft];
      // Legacy projects kept the optimizer on the volume. A normal solve
      // evaluates the unmodified solid under the same load.
      for (const [i,model] of inputs.entries()) if(model.topology){
        const {topology,...forward}=model;
        inputs[i]={...forward,complianceLoad:{face:topology.face,flux:topology.flux}};
      }
      if (
        batch &&
        plan.kind === "convergence" &&
        new Set(inputs.map((model) => model.grid.join())).size < inputs.length
      )
        throw Error("Increase base intervals for three distinct meshes.");
      if (batch && ["optimization","sensitivity"].includes(plan.kind) && plan.start === plan.end) throw Error("Choose distinct endpoints.");
      if (solve && inputs.length === 1 && adaptiveMetric && draft.adaptiveTarget) {
        const {model, data} = await volumeSolver.refine(draft, adaptiveMetric, draft.adaptiveTarget, controller.signal, status);
        if (controller.signal.aborted) return;
        const entry = {id: ++serial.current, project: model, data, time: new Date().toLocaleTimeString()};
        activity.log("Run "+entry.id+" · "+model.name+" · "+data.cells.length+" tetrahedra");
        publish([entry]);
        if (!background.current) {
          replace(model, selected, true, data);
          summary([]);
          displayRun(entry);
        }
        return;
      }
      if (!solve) {
        status("Meshing");
        const preview = await volumeSolver.run(draft,"mesh",controller.signal,status);
        if(!controller.signal.aborted){
          setResult(preview);
          activity.log(draft.name+" · Mesh ready · "+preview.cells.length+" tetrahedra");
        }
        return;
      }
      for(const model of inputs){
        const issue=validate(model)[0];
        if(issue)throw Error(issue.message);
      }
      status("Solving");
      // Keep high-memory, device-bound and transient runs serial. The
      // server also enforces a global two-worker limit across browser tabs.
      const parallel=inputs.every(m=>!m.transient && !m.equations && m.compute==="cpu" &&
        !["wave","scattering"].includes(m.physics) && m.grid[0]*m.grid[1]*m.grid[2]<=6000);
      const started = performance.now();
      const outputs = inputs.length===1
        ? [await volumeSolver.run(inputs[0],"solve",controller.signal,status)]
        : await sweepQueue.execute(convergence ? JSON.stringify([draft,plan]) : sweepKey,inputs.length,parallel,controller.signal,
            async (i,signal)=>{
              try {
                return await volumeSolver.run(inputs[i],"solve",signal,msg=>status((i+1)+"/"+inputs.length+" · "+msg));
              } catch (reason) {
                if (!signal.aborted) attempted=inputs[i];
                throw reason;
              }
            });
      if(controller.signal.aborted)return;
      if (!batch && outputs.length===1) solveTiming(draft, outputs[0].cells.length, (performance.now()-started)/1000);
      const results:Run[]=outputs.map((data,i)=>({
        id:++serial.current,project:inputs[i],data,time:new Date().toLocaleTimeString()
      }));
      for(const entry of results)activity.log("Run "+entry.id+" · "+entry.project.name+" · "+entry.data.cells.length+" tetrahedra");
      if (batch && plan.kind==="sweep" && plan.key==="wavelength") {
        const dip = draft.physics==="wave";
        const metric = dip ? "Transmission" : "Scattering (µm²)";
        const samples = results.map(({project,data}):[number,number] =>
          [project.wavelength*1000,data.metrics.find(([name])=>name===metric)?.[1] ?? NaN]);
        if (samples.every(row=>Number.isFinite(row[1]))) {
          const estimate = resonance(samples,dip ? undefined : false);
          for (const entry of results) entry.data = {...entry.data,spectrumReading:{metric,estimate}};
        }
      }
      if (batch && plan.kind==="optimization") {
        const objective=plan.objective!;
        const values=results.map(r=>r.data.metrics.find(([name])=>name===objective)?.[1]??NaN);
        const {scores,best}=sampledOptimum(values,plan.goal!=="min",!!plan.robust);
        const settings=results.map(r=>parameters(r.project)[plan.key][0]);
        const parameter=plan.key.startsWith("size") ? draft.items[+plan.key.slice(4)].name+" · size X" : plan.key;
        const other=plan.second;
        const second=other?{parameter:other.key.startsWith("size")?draft.items[+other.key.slice(4)].name+" · size X":other.key,unit:parameters(draft)[other.key][1],values:results.map(r=>parameters(r.project)[other.key][0]),columns:plan.count}:undefined;
        const optimization={second,objective,parameter,unit:parameters(draft)[plan.key][1],values,settings,scores,best,ids:results.map(r=>r.id),goal:plan.goal??"max",robust:!!plan.robust};
        for(const entry of results) entry.data={...entry.data,optimization};
        publish(results.slice().reverse());
        if(!background.current){summary([]);displayRun(results[best]);}
        return;
      }
      publish(results.slice().reverse());
      if(inputs[0]===draft && !background.current)setResult(outputs[0]);
      if (background.current) return;
      const first = results[0],
        last = results.at(-1)!;
      const metric = (run: Run) => run.data.metrics[0]?.[1] ?? fieldRange(run.data.fields[0].values)[1];
      const report =
        inputs.length > 1 && plan.kind !== "convergence"
          ? [
              first.data.metrics[0]?.[0] ?? "Peak " + first.data.fields[0].name,
              ...results.map((o) => {
                const v = plan.kind === "pml" ? o.project.pml + " layers" : parameters(o.project)[plan.key].join(" ");
                return "#" + o.id + " · " + v + " → " + numeric(metric(o), 6);
              }),
            ]
          : [];
      if (results.length > 1 && plan.kind === "sensitivity")
        report.push(
          "Slope per " +
            parameters(draft)[plan.key][1] +
            " · " +
            numeric((metric(last) - metric(first)) / (plan.end - plan.start), 6),
        );
      if (batch && plan.kind === "convergence") setResult(last.data);
      summary(report);
      displayRun(last);
      const baseline = runs.find(r => r.id === keptId);
      if (
        inputs.length === 1 &&
        baseline &&
        JSON.stringify(baseline.project) !== JSON.stringify(last.project) &&
        baseline.project.size.every((v, i) => v === last.project.size[i]) &&
        last.data.fields.some((f) => baseline.data.fields.some((g) => g.name === f.name && g.unit === f.unit))
      ) {
        compareTo(baseline.id);
        paired(true);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        activity.log(draft.name+" · "+(e as Error).message);
        if(solve&&!background.current)panel("Diagnostics");
        if (sizing)
          setSizingNotice({
            region: sizing.region,
            limited: false,
            message: (e as Error).message + " Current mesh kept.",
          });
        else {
          const report=describeFailure(attempted,solve?"solve":"mesh",e);
          if (background.current) reportFailure({...report,title:"Background solve · "+report.title,target:undefined,parameter:undefined});
          else fail(report);
        }
      }
    } finally {
      if (active.finish(controller)) {
        if(controller.signal.aborted&&solve)activity.log(draft.name+" · Solve stopped");
        setStage("");
        setCheckingSize(false);
        setSolving(false);
      }
    }
  }
  useEffect(() => {
    if (saveDraft(draft, edits.past.length > 0 || edits.future.length > 0).length)
      fail("Browser recovery incomplete. Save your project to a file.");
  }, [draft]);
  // Geometry uses the design primitives even when a solved mesh is available.
  useEffect(() => {
    // Older saved previews only identify materials. Refresh the preview on
    // entering Mesh without changing the project's stored solution.
    const needsParts = mode === "Mesh" && !mesh?.primitiveBits && draft.items.some(s => s.op !== "layer");
    if (mode !== "Geometry" && (!mesh || needsParts) && !run && !solving && !error)
      preview.current = window.setTimeout(() => {
        if (!active.current) calculate(false);
      }, 300);
    return () => window.clearTimeout(preview.current);
  }, [draft, mesh, !!run, solving, error, mode]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector("dialog[open],.field-picker:popover-open")) return;
      if (e.key === "Escape") {
        if(tab){panel("");return}
        if (!left && !placingProbe && !measuring && !presentation && !surfaceMenu && !context && !adding && !areaTool) toggleLeft(true);
        if (mode === "Geometry" && !context && !adding && !measuring && !presentation && !surfaceMenu) choose(-1);
        setPlacingProbe(false);
        commands(false);
        measure(false);present(false);assignSurface(null);selectArea(false);outline(null);traceSegment([]);
        addMenu(false);
        menu(null);
        changeTool("select");
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!solving) commands(true);
        return;
      }
      if ((e.target as HTMLElement)?.matches("input,textarea,select")) return;
      if (!e.ctrlKey && !e.metaKey && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        if (!e.repeat) toggleLeft(!left);
        return;
      }
      if (solving) return;
      const control = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (control && k === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      }
      if (control && k === "s") {
        e.preventDefault();
        document.querySelector<HTMLButtonElement>(".work3 .bar .save-project")?.click();
        return;
      }
      if (control && k === "enter") {
        e.preventDefault();
        calculate(true, { batch: mode === "Series" });
        return;
      }
      if (mode !== "Geometry") return;
      if (!control && k === "v") changeTool("select");
      if (control && k === "d") {
        e.preventDefault();
        duplicate();
      }
      if (k === "delete" || k === "backspace") {
        e.preventDefault();
        remove();
      }
      if (
        !control &&
        current &&
        ["g", "s", "r"].includes(k) &&
        (k !== "r" || ["box", "extrusion"].includes(current.kind))
      )
        changeTool(k === "g" ? "translate" : k === "s" ? "scale" : "rotate");
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const cutNormal = ["Slice", "Clip","Volume"].includes(view) ? options.normal : undefined;
  const sample = Math.round(position * 1000);
  const count = p.grid[0] * p.grid[1] * (p.grid[2] + (wave ? p.pml : 0));
  const multimode = wave && !p.guidedMode && Math.max(p.size[0], p.size[1]) * p.bg.n >= p.wavelength / 2;
  const powerNotice = multimode && (
    <p
      className="warn"
      tabIndex={0}
      data-help="Other wave patterns can carry power too. A shortfall in reflected plus transmitted power does not necessarily mean the material absorbed it."
    >
      This guide may carry other wave patterns at this wavelength. Reflection and transmission count only the input pattern (TEM).
    </p>
  );
  function selectRegion(index: number) {
    if (mode !== "Geometry" && (mode !== "Materials" || (index >= 0 && draft.items[index]?.op !== "layer")))
      go("Geometry");
    choose(index);
  }
  const hasTools = mode === "Geometry" || mode === "Mesh" || mode === "Results" || boundaries || !webgl;
  const regionColors = useMemo(() => geometryColors(draft), [draft]);
  const span = Math.max(...draft.size);
  const dimensionsLabel = draft.size.map(v=>numeric(displayQuantity(v,"µm",span).value,4)).join(" × ") +
    " " + displayQuantity(span,"µm").unit;
  const regions = (
    <div className="tree3">
      <button aria-pressed={selected < 0} onClick={() => selectRegion(-1)}>
        <Box />
        {embeddedName(draft) ? (draft.physics==="fluid" ? "Air domain" : "Domain") : fittedDomain(draft)?.title ?? "Domain"}{selected >= 0 && <small title={dimensionsLabel}>{dimensionsLabel}</small>}
      </button>
      {draft.items.map((s, i) => {
        const Icon =
          s.kind === "box" ? Box : s.kind === "sphere" ? CircleDot : s.kind === "cylinder" ? Cylinder : Triangle;
        return (
          <div
            key={i}
            className={s.op === "layer" ? "" : "operand3"}
            onContextMenu={(e) => {
              e.preventDefault();
              selectRegion(i);
              menu([e.clientX, Math.min(innerHeight - 180, e.clientY)]);
            }}
          >
            <button
              aria-pressed={selected === i || multi === i}
              onClick={(e) => choose(i, e.shiftKey, e.metaKey || e.ctrlKey)}
            >
              <Icon
                style={{
                  color: regionColors[i],
                }}
              />
              <span>
                {s.op !== "layer" ? s.op + " · " : ""}
                {s.name}
              </span>
            </button>
            <button
              title={hidden.includes(i) ? "Show solid" : "Hide in viewport · still solved"}
              onClick={() => hide(hidden.includes(i) ? hidden.filter((j) => i !== j) : [...hidden, i])}
            >
              {hidden.includes(i) ? <EyeOff /> : <Eye />}
            </button>
          </div>
        );
      })}
      {mode==="Geometry" && (edits.past.length>0 || edits.future.length>0) && <details>
        <summary style={{padding:"10px",cursor:"pointer"}}>Edit history</summary>
        {[...edits.past,draft,...edits.future.slice().reverse()].map((snapshot,i,states)=>{
          const before=states[i-1];
          const changed=snapshot.items.find((item,k)=>JSON.stringify(item)!==JSON.stringify(before?.items[k]));
          const label=!before?"Initial state":embeddedName(before) && !embeddedName(snapshot)
            ? (snapshot.excludedObject ? "Exclude " : snapshot.items.length ? "Replace " : "Remove ")+embeddedName(before)
            : before.excludedObject && embeddedName(snapshot) ? "Include "+embeddedName(snapshot)
            : snapshot.items.length<before.items.length?"Remove solid":changed?(snapshot.items.length>before.items.length?"Add ":"Edit ")+changed.name:"Model settings";
          return <button key={i} disabled={i===edits.past.length} data-help="Restore this model and its inputs. Later edits stay available until the next change." onClick={()=>{
            const next=structuredClone(edits.seek(states, i));
            replace(next,restoredSelection(draft,next,selected),false);
            hide([]);
          }}>{i+1} · {label}</button>;
        })}
      </details>}
      {hidden.length > 0 && <button onClick={() => hide([])}>Show all</button>}
    </div>
  );
  function budgetHelp(reason: string) {
    const guide = budgetGuide(draft, reason);
    if (!guide) return null;
    return <> {guide.advice}</>;
  }
  return {
    shell: {
      book, shelf, saveShelf, modelKind, left, menu, assignSurface, addMenu, load, orient, move, light,
      solving, input, rig, draft, runs, run, refId, keptId, selected, fieldIndex, timeline,
      frame, view, axis, position, level, options, probes, hidden, quality, meshView, configs, study, report,
      mesh, pair, relative, sampling, bounds, manual, low, high, log, fail, edits, undo, blocked, mode,
      sweepQueue, sweepKey, active, calculate, set, serial, reset, setRunId, select, compareTo, seek, pick,
      threshold, configure, setProbes, hide, qualityMode, meshDisplay, setMeshView, saveConfigs, setStudy,
      summary, setResult, paired, percent, setSampling, setBounds, range, lower, upper, logarithm, workspace,
      show, go, jump, inspector, displayedFindings, result, inspectorData, field, lastFrame, publish, stale, replace,
      displayRun, edit, store, runLabels, pin, toggleLeft, parameterDialog, showParameters,
      assembly, showAssembly, arrayOpen, current, p, openArray, surfaceMenu, chooseContact, setEditingFaces,
      mark, context, keymap, commands, kinds, create, multi, changeTool, runId,
      present, measure, warning, guidance, issues, budgetHelp, error, backgroundError, stage, scattering, activity, tab, panel
    },
    VolumeGeometry: {
      hidden,hide,webgl,choose,showAssembly,
      mode, showParameters, adding, addMenu, kinds, create, draft, regions, selected, designListener, solving, sensitivity, check,
      multi, p, axes, edit, second, current, fail, openArray, duplicate, remove, round, cornerSize,
      setCornerSize, extension, setExtension, snap
    },
    VolumePhysics: {
      mode, selected, p, edit, choose, wave, scattering, boundaries, setEditingFaces, inspector, count, mesh,
      shelf,saveShelf,activeContact, chooseContact, setPicking, scope, faceMode, mark, draft, powerNotice
    },
    VolumeMeshingStudy: {book, findings, inspector, panel,
      mode, adaptiveMetric, p, resizeMesh, checkingSize, solving, mesh, error, sizingNotice, budgetHelp,
      quality, selected, select, qualityMode, draft, scattering, edit, wave, renderedPosition, position,
      figure, meshBoundContacts, calculate, stage, study, setStudy, blocked, replace, fail, configName,
      titleConfig, configs, saveConfigs, setPicking, hide, check, go
    },
    VolumeResults: {
      stageRows,
      onMotion: motion && !reference && (result?.rotor || modalPlayback || timeline || peak) ? ()=>{
        if(view!=="Deformation")show("Deformation");
      } : undefined,
      selectMode: (number:number) => {
        const shape=run?.data.eigenmodes?.[number-1]?.shape;
        if(!run || !shape)return;
        const scale=Math.max(...run.project.size)*10;
        const fields=run.data.fields.map(field=>{
          if(field.name==="Mode shape")return {...field,values:shape.map(v=>Math.hypot(...v))};
          const axis=["Mode X","Mode Y","Mode Z"].indexOf(field.name);
          return axis<0 ? field : {...field,values:shape.map(v=>v[axis])};
        });
        const displacementNm=shape.map(([x,y,z]):Vec=>[x*scale,y*scale,z*scale]);
        const data={...run.data,activeMode:number,fields,displacementNm};
        store(old=>old.map(item=>item.id===run.id ? {...item,data} : item));
        range(false);
      }, trace, frame, openDrawer, canDerive,calculated,setDerived,activeField,
      inspector, displayedFindings, optics, components, waveRows, tem, options, configure, probes, figure,
      edit,
      mode, run, field, fieldIndex, pick, range, logarithm, view, show, min, max, boxed, setBounds, bounds, p,
      keptId, pin, refId, compareTo, stale, replace, go, runs, split, paired, reference, companion, delta,
      relative, pair, swipe, percent, result, wave, balance, powerNotice, displayRun, report
    },
    VolumeTools: {
      hasLines, probes,
      manual,
      resetPhysicsPlot:()=>run && applyVolumePlot(run,true),
      inspectorData,visual,setVisual,clock,playback,timeline,airflow,setAirflow,stageRows,
      meshView, setMeshView, revealPoor, setRevealPoor, move, orient, rig,
      light, canWave:components.length>0 || !!(scattering && webgl && !reference && run?.data.fields.some(f=>f.name==="Re E total · pol" && f.imaginaryVectors)),
      mode, hasTools, presentation, current, multi, measuring, tool, measure, changeTool, snap,
      snapping, draft, showAssembly, boundaries, activeContact, layers, scope, quality,
      qualityMode, field, motion, reference, p, flow, view, pick, result, range, logarithm, wave,
      show, viewing, options, areaTool, selectArea, setPlacingProbe, traceSegment, displayStyle,
      direction,setDirection,shade,setShade,inspectPart,setInspectPart,setDimensionLabels,dimensionLabels,setDisplayStyle, spread, separate, opacity, fade, cut, clip, signed, configure, min, max, imaginary,
      phase, playPhase, setPhase, companion, method, isolines, delta, pair, surface,
      supportsSampling, diagnostic, quadratic, setSampling, rawField, boxed, useLog, extent, figure
    },
    VolumeCanvas: {
      shapeClock,
      assemblyContext,
      visual,inspectorData,sceneTrack,heldAngle,rotorPlayback,modalPlayback,
      clock,rate,exportDuration:cycleExport?clipSeconds/rate:clipSeconds,
      toggleLeft, components, tem, waveRows,
      canvas, boxed, view, cutNormal, options, axis, configure, move, position, areaTool, measuring, mode,
      wave, scattering, p, boundaries, placingProbe, faceMode, current, webgl, cad, designListener, draft,
      mesh, selected, hidden, light, tool, snap, rig, appearance, dimensionLabels,assignSurface, presentation, gridVisible,
      activeContact, scope, choose, chooseContact, setPicking, setEditingFaces, edit, menu, mark, figure,
      otherPlot, swipe, linked, result, field, useLog, probes, runId, timeline, frame, lastFrame, motion,
      trueScale, amplification, cycling, airflow, stageRows, exportIndex, setExportIndex, exportCount, setExportCount, phaseAvailable:!!imaginary || (optics.temporal && ["Slice","Clip","Surface"].includes(view)), viewing, layers, inspectionLine, setProbes, outline, selectArea,
      openDrawer, traceSegment, inspect, setPlacingProbe, changeSavedRegion, drawer, isolines, refId, refTime,
      error, stage, solving, run, fieldIndex, method, companion, range, manual, lower, upper, measure,
      present, setDesignGrid, flow, fail, meshView, setMeshView
    },
    VolumeAnalysis: {
      shapeClock,
      assemblyContext,setAssemblyContext,
      playback,heldAngle,setHeldAngle,spin,movingAir,rotorPlayback,modalPlayback,
      show, viewing, run, timeline, light, p, field, lastFrame, frame, seek, view, seedPlane, expanded, fieldIndex, inspectorData,
      pick, range, logarithm, result, meshView, motion, cycling, cycle, airflow, setAirflow, stageRows, setStageRows, amplification, trueScale,
      actual, imaginary, playingPhase, playPhase, phase, cutNormal, boxed, axes, axis, orient, configure,
      options, sample, move, level, threshold, levelMin, levelMax, above, drawer, openDrawer, probes, trace,
      min, max, placingProbe, setPlacingProbe, selectArea, outline, traceSegment, inspect, setBounds,
      setProbes, reference, companion, triangle, sliceTotal, areaSelection, region, changeSavedRegion
    },
  };
}

export function VolumeStudio(props: { initial?: { model: Volume; state?: VolumeState } }) {
  const [treeOpen, showTree] = useState(false);
  const [mini,launch]=useState<MiniApp>();
  const panels = useVolumeWorkspace(props);
  const {
    book, shelf, saveShelf, modelKind, left, menu, assignSurface, addMenu, load, orient, move, light,
    solving, input, rig, draft, runs, run, refId, keptId, selected, fieldIndex, timeline,
    frame, view, axis, position, level, options, probes, hidden, quality, meshView, configs, study, report,
    mesh, pair, relative, sampling, bounds, manual, low, high, log, fail, edits, undo, blocked, mode,
    sweepQueue, sweepKey, active, calculate, set, serial, reset, setRunId, select, compareTo, seek, pick,
    threshold, configure, setProbes, hide, qualityMode, meshDisplay, setMeshView, saveConfigs, setStudy,
    summary, setResult, paired, percent, setSampling, setBounds, range, lower, upper, logarithm, workspace,
    show, go, jump, inspector, displayedFindings, result, inspectorData, field, lastFrame, publish, stale, replace,
    displayRun, edit, store, runLabels, pin, toggleLeft, parameterDialog, showParameters,
    assembly, showAssembly, arrayOpen, current, p, openArray, surfaceMenu, chooseContact, setEditingFaces,
    mark, context, keymap, commands, kinds, create, multi, changeTool, runId,
    present, measure, warning, guidance, issues, budgetHelp, error, backgroundError, stage, scattering, activity, tab, panel
  } = panels.shell;
  const farField = mode==="Results" && view==="Far field" && run?.data.farField?.length ? run.data.farField : undefined;
  const verification = useVerificationDock(mode==="Results", !!inspectorData?.fields.length, () => {
    if (mode!=="Results") go("Results");
    toggleLeft(true,"Results");
  });
  function snapshot(){
    const pose=rig.pose;
    return {
      kind: "volume" as const,
      model: draft,
      state: {
        runs,
        jobs:activity.jobs, logs:activity.logs,
        runId: run?.id ?? 0,
        refId, keptId,
        selected,
        fieldIndex,
        timeIndex:timeline?frame:undefined,
        view,
        axis,
        position,
        level,
        options: { ...options, pose },
        probes,
        hidden,
        quality,
        meshView,
        history:{past:edits.past,future:edits.future},plans:book.plans,library:shelf, configs,
        study,
        report,
        mesh: mesh && !run ? mesh : null,
        pair,
        relative,
        sampling,
        crop: bounds,
        manual,
        low,
        high,
        log,
      },
    };
  }
  const diagnostics=displayedFindings.filter(item=>item.severity!=="Tip");
  for(const message of result?.linearSolve?.warnings??[]){
    if(!diagnostics.some(item=>item.message===message))diagnostics.push({message,mode:"Study",severity:"Warning"});
  }
  const failure=warning&&!diagnostics.some(item=>item.message===warning)
    ? guidance : undefined;
  const dock=tab&&<Dock tab={tab} open={panel} p={draft} studies={activity} progress={stage}
    data={result} issues={diagnostics} failure={failure}
    review={(item,field)=>{
      panel("");
      if(item.mode==="Mesh")qualityMode("quality");
      jump(item);
      if (field) requestAnimationFrame(()=>focusSetting("volume-panel",field));
    }}/>;
  return (
    <div
      data-physics={modelKind}
      className={"vol work3" + (left ? "" : " no-model")}
      onPointerDown={() => {
        menu(null);
        assignSurface(null);
        addMenu(false);
      }}
    >
      {mini && <Application initial={mini} close={()=>launch(undefined)}/>}
      <StudioBar
        requested={p.compute?.toUpperCase()}
        actual={run?.data.compute}
        dimension="3D"
        onCommands={()=>commands(true)}
        onNew={() => {
          if (!window.confirm("Start a blank 3D project? This replaces the current volume and its results.")) return;
          load(preset("Blank volume"));
          orient(2);
          move(0.5);
        }}
        light={light}
        onHome={() => location.assign("/")}
        disableNew={solving}
        onOpen={() => input.current?.click()}
        localCopy={<SaveExample disabled={solving} snapshot={snapshot}/>}
        onSave={()=>saveArchive(snapshot(),draft.name).catch(e=>fail(e.message))}
        actions={<>
          <HistoryButtons canUndo={!!edits.past.length} canRedo={!!edits.future.length} step={undo} />
          <SolveAction busy={solving} blocked={blocked}
            label={mode === "Series" && study.kind !== "single" ? sweepQueue.resumable(sweepKey) ? "Resume study" : "Run study" : "Solve"}
            action={() => solving ? active.current?.abort() : calculate(true, {batch:mode === "Series"})} />
        </>}
      >
        <input
          aria-label="Volume name"
          maxLength={70}
          key={draft.name}
          defaultValue={draft.name}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = draft.name;
            if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const name = e.target.value.trim() || draft.name;
            e.target.value = name;
            if (name !== draft.name) {
              edits.record(draft);
              set({ ...draft, name });
            }
          }}
        />
      </StudioBar>
      <input
        ref={input}
        hidden
        type="file"
        accept=".ofapp,.ofem,.dxf,.gds,.gdsii"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            if (file.name.toLowerCase().endsWith(".ofapp")) {launch(await readApplication(file));return;}
      if (/\.(dxf|gds|gdsii)$/i.test(file.name)) {
              load(extrude(await importLayout(file)));
              return;
            }
            const archive = await openArchive(file);
            if (archive.kind === "guided") throw Error();
            if (archive.kind === "section") {
              const next = extrude(archive.model);
              load(next);
              return;
            }
            load(archive.model);
            const state = archive.state;
            edits.past = state.history?.past.slice()??[];
            edits.future = state.history?.future.slice()??[];
            activity.restore(state);
            serial.current = Math.max(0, ...state.runs.map((r) => r.id));
            reset(state.runs, state.keptId);
            setRunId(state.runId);
            select(state.selected ?? -1);
            compareTo(state.refId);
            seek(state.timeIndex??Infinity);
            pick(state.fieldIndex);
            orient(state.axis);
            move(state.position);
            threshold(state.level);
            rig.restore(state.options.camera,state.options.pose);
            configure(state.options);
            setProbes(state.probes);
            hide(state.hidden);
            qualityMode(meshDisplay(state.quality));
            setMeshView(state.meshView);
            saveConfigs(state.configs);
            saveShelf(state.library ?? emptyLibrary);
            book.store(state.plans??[]);
            setStudy(state.study);
            summary(state.report);
            setResult(state.mesh);
            paired(state.pair);
            percent(state.relative ?? false);
            setSampling(state.sampling);
            setBounds(state.crop);
            range(state.manual);
            lower(state.low);
            upper(state.high);
            logarithm(state.log);
            workspace(state.runId ? "Results" : state.view === "Mesh" ? "Mesh" : "Geometry");
            show(state.view);
          } catch (e) {
            fail(
              e instanceof Error && (e.message.startsWith("Extrusion") || !file.name.toLowerCase().endsWith(".ofem"))
                ? e.message
                : "Choose a valid 2D or 3D Studio .ofem archive.",
            );
          }
        }}
      />
      <div className="studio-body">
      <Modes tree={treeOpen} toggleTree={()=>showTree(!treeOpen)} verifying={verification.active} reveal={next=>{if(verification.active) verification.close();toggleLeft(true,next)}} verify={()=>inspector.current?.("Checks")} solved={!!runs.length} mode={mode} go={go}>
        <StudyEntry book={book} seriesActive={mode === "Series"}
          openSeries={Object.keys(parameters(draft)).length ? () => {go("Series"); toggleLeft(true, "Series");} : undefined}
          busy={solving} source={draft} apply={m=>{if(m.format===3)replace(m,selected)}}/>
          <Inspector dock={verification}
          locate={jump}
          runId={run?.id}
          earlier={!!run && !!runLabels[runs.indexOf(run)]?.stale}
          showIndicator={index=>{
            const scores=inspectorData?.fields[index]?.cellValues;
            if(inspectorData && scores?.length) {
              let peak=0;
              for(let i=1;i<scores.length;i++) if(scores[i]>scores[peak])peak=i;
              const cell=inspectorData.cells[peak];
              const z=cell.reduce((sum,node)=>sum+inspectorData.points[node][2],0)/cell.length;
              configure({...options,normal:undefined});
              orient(2);
              move(Math.max(0,Math.min(1,0.5+z/p.size[2])));
            }
            pick(index);range(false);logarithm(false);show("Slice");
          }}
          history={runs}
          ref={inspector}
          model={draft}
          solved={run?.project}
          warnings={displayedFindings}
          data={inspectorData}
          figureTitle={timeline && field ? field.name+" · "+numeric(timeline.duration*frame/lastFrame)+" ns" : field?.name}
          field={fieldIndex}
          verified={({model,data},preview)=>{
            if(model.format!==3 || !("volumes" in data))return;
            const entry={id:++serial.current,project:model,data,time:new Date().toLocaleTimeString()};
            publish([entry],true);
            if (!preview && JSON.stringify(model) !== JSON.stringify(draft) && !stale) replace(model,selected,true,data);
            summary([]);
            displayRun(entry);
          }}
          reviewing={mode==="Results" && !!run}
          configurations={close=><Configurations state={panels.VolumeMeshingStudy} close={close}/>}
          canPublish={!!run}
          busy={solving}
          coupled={system=>edit(d=>{
            if(system)d.fieldSystem=system;
            else delete d.fieldSystem;
          })}
          equations={(rows) => {
            edit((d) => {
              if (rows) d.equations = rows;
              else delete d.equations;
            });
            setStudy({ ...study, second:undefined, kind: "single", key: "" });
            go("Study");
          }}
          append={(f) => {
            if (!run) return;
            store((old) =>
              old.map((r) => (r.id === run.id ? { ...r, data: { ...r.data, fields: [...r.data.fields, f] } } : r)),
            );
            pick(run.data.fields.length);
            compareTo(0);
            show("Slice");
          }}
          runs={runLabels.map(({ title, stale }) => title + (stale ? " · Earlier inputs" : ""))}
          current={runs.findIndex((r) => r.id === run?.id)}
          restore={(i) => displayRun(runs[i])}
          remove={(i) => {
            store((old) => old.filter((_, j) => i !== j));
            if (runs[i].id === keptId) pin(0, 0);
            if (runs[i].id === refId) compareTo(0);
          }}
        />
      </Modes>
      <WavePlayback>
      <ResultsDock active={mode==="Results"}><section className="v-layout float-host">
        {treeOpen && <ModelTree boundaries={()=>{go("Physics");setEditingFaces(true);toggleLeft(true,"Physics")}} library={shelf} store={saveShelf}
          activate={next=>{if(next.format===3){replace(next,-1);go("Study");toggleLeft(true,"Study")}}}
          plot={mode==="Results" && field && !refId ? {
            name:"",format:3,field:field.name,unit:field.unit,view,axis,position,level,options:{...options,pose:rig.pose},
            manual,low,high,log,crop:bounds,visual:panels.VolumeTools.visual,
            airflow:panels.VolumeTools.airflow,stageRows:panels.VolumeTools.stageRows,
          }:undefined}
          showPlot={entry=>{
            if(entry.format!==3 || !run) return;
            const index=run.data.fields.findIndex(f=>f.name===entry.field && f.unit===entry.unit);
            if(index<0 || (entry.view==="Deformation" && !run.data.displacementNm)) throw Error("This run lacks the field or displacement.");
            validateVisual(entry.visual,inspectorData ?? run.data);
            panels.VolumeTools.setVisual({...entry.visual,sequence:false});
            panels.VolumeTools.setAirflow(entry.airflow);
            panels.VolumeAnalysis.setStageRows(entry.stageRows);
            pick(index);show(entry.view);orient(entry.axis);move(entry.position);threshold(entry.level);
            configure(entry.options);rig.restore(entry.options.camera,entry.options.pose);
            range(entry.manual);lower(entry.low);upper(entry.high);logarithm(entry.log);setBounds(entry.crop);
          }}
          close={()=>showTree(false)} model={draft} selected={selected} mode={mode} book={book} busy={solving} go={go}
          commit={next=>{if(next.format===3)edit(d=>{d.items=next.items;d.patterns=next.patterns;d.media=next.media})}}
          group={indices=>{go("Geometry");hide(draft.items.flatMap((_,i)=>indices.length&&!indices.includes(i)?[i]:[]));select(indices[0]??-1)}}
          parameters={()=>showParameters(true)} commands={()=>commands(true)}
          runs={runs.map((r,i)=>({...r,title:runLabels[i].title+(runLabels[i].stale?" · Earlier inputs":"")}))} restore={i=>displayRun(runs[i])}
          pick={(i,material)=>{go(material?"Materials":"Geometry");select(i);changeTool(i<0?"select":"translate")}}
          apply={(i,name,folder)=>edit(d=>{
           const old=d.items[i].name;
           if(d.items.filter(s=>s.name===old).length===1){
             for(const key in d.portPatches)if(d.portPatches[key]===old)d.portPatches[key]=name;
             for(const contact of Object.values(d.contacts??{}))
               if(contact&&typeof contact==="object"&&"body" in contact&&contact.body===old)contact.body=name;
           }
           d.items[i].name=name;d.items[i].folder=folder;
          })}/>}
        <StudioInspector panel="volume-panel"
          selection={mode === "Physics" ? <PhysicsReview model={draft} meshId={mesh?.meshId} findings={panels.VolumeMeshingStudy.findings} go={go}/> :
            mode==="Geometry" || mode==="Materials" ? (mode==="Materials" ? draft.fittedRegions?.[selected]?.name : undefined) ?? draft.items[selected]?.name ?? "Domain" : undefined} mode={mode} open={left} toggle={()=>toggleLeft(!left)}
          ratios={mesh?.ratios} limitReason={mesh?.limitReason} ram={draft.ramPercent ?? 40}
          count={mesh?.quality.total} limit={mesh?.tetrahedronLimit} busy={solving || panels.VolumeMeshingStudy.checkingSize || (!mesh && !error)}>
        <aside className="v-left inspector-scroll" id="volume-panel" key={mode}>
          <VolumeGeometry state={panels.VolumeGeometry} />
          <VolumePhysics state={panels.VolumePhysics} />
          <VolumeMeshingStudy state={panels.VolumeMeshingStudy} />
          <VolumeResults state={panels.VolumeResults} />
        </aside>
          <div className="verification-slot" ref={verification.attachSidebar}/>
        </StudioInspector>
        <div className="convergence-slot" ref={verification.attachDrawer}/>
        <ScientificViewport className="v-center"
          tools={<VolumeTools state={panels.VolumeTools}/>}
          scene={farField && run ? <FarPattern key={run.id} rows={farField} angles={run.project.angles}
            elliptical={!!run.project.ellipticity} name={run.project.name}/> : <VolumeCanvas state={panels.VolumeCanvas}/>}
          scale={!farField && <VolumeScale state={panels.VolumeCanvas}/>}
          analysis={!farField && view!=="Wavefield" && <VolumeAnalysis state={panels.VolumeAnalysis}/>}
        />
        {dock}
      </section></ResultsDock>
      </WavePlayback>
      </div>
      {parameterDialog && <ParameterDialog model={draft} initial={selected} busy={solving}
        close={() => showParameters(false)} apply={next => replace(next)}/>}
      {assembly && <Assembly project={draft} append={(next,preview)=>{replace(next,-1,true,preview);showAssembly(false)}} history={edits.past} restore={model=>{replace(model,-1);showAssembly(false)}} close={()=>showAssembly(false)}/>}
      {arrayOpen && current && <PatternDialog model={p} index={selected} close={()=>openArray(false)} create={(copies,feature)=>edit(d=>{
        if(feature){
          d.items[selected].selectionId=feature.seed;
          (d.patterns??=[]).push(feature);
        }
        d.items.push(...copies);
      },selected)}/>}
      {surfaceMenu&&<div className="pop3 surface-menu" role="group" aria-label="Assign boundary" style={{left:surfaceMenu.x,top:surfaceMenu.y}}
        onPointerDown={e=>e.stopPropagation()}>
        <strong>{typeof surfaceMenu.target==="string"?"Domain · "+surfaceMenu.target.replace("_"," "):
          "body" in surfaceMenu.target?surfaceMenu.target.body+" · "+("plane" in surfaceMenu.target?surfaceMenu.target.plane.replace("_"," "):"Whole surface"):""}</strong>
        {contacts(draft).map(key=><button key={key} onClick={()=>{
          chooseContact(key);setEditingFaces(true);mark(surfaceMenu.target,false,key);assignSurface(null);toggleLeft(true)
        }}>{contactNames[key]}<span>{key==="terminal"?numeric(draft.voltage)+" V":key==="ground"?"0 V":numeric(draft.temperature)+" K"}</span></button>)}
      </div>}
      {context && (
        <div
          className="pop3"
          style={{ left: context[0], top: context[1] }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => menu(null)}
        >
          <button onClick={() => hide(p.items.map((_, j) => j).filter((j) => j !== selected))}>Isolate</button>
        </div>
      )}
      {keymap&&<Commands close={()=>commands(false)} actions={{
        "Model tree": () => showTree(true),
        ...Object.fromEntries(modes.filter(m=>m!==mode&&(m!=="Results"||runs.length)).map(m=>[m,()=>go(m)])),
        ...Object.fromEntries(Object.keys(kinds).map(k=>["Add "+k,()=>create(k as Body["kind"])])),
        "Parameters": () => showParameters(true),
        ...(mode==="Geometry" && selected>=0 ? assignmentCommands(draft,multi>=0?[selected,multi]:[selected],(reference,study)=>{
          edit(d=>assignVolume(d,multi>=0?[selected,multi]:[selected],reference,study));
        }) : {}),
        "Checks": () => inspector.current?.("Checks"),
        "Diagnostics": () => panel("Diagnostics"),
        "Console": () => panel("Console"),
        "Queue configuration": () => {activity.queue(items=>[...items,structuredClone(draft)]);panel("Queue")},
        "Toggle model panel": () => toggleLeft(!left),
        ...Object.fromEntries(draft.items.map((item,index) => ["Select · " + item.name + " · " + (index+1), () => {
          go("Geometry"); toggleLeft(true); select(index); changeTool("translate");
        }])),
        ...Object.fromEntries((runs.find(r => r.id === runId) ?? runs[0])?.data.fields.map((field,index) => [
          "Field · " + field.name + " · " + (index+1), () => {
            go("Results"); pick(index);
          }
        ]) ?? []),
        "Reset isometric view":()=>rig.focus("iso"),
        "Measure distance, angle or area":()=>{go("Geometry");present(false);measure(true)},
        "Presentation view":()=>{go("Geometry");measure(false);present(true)},
        ...(current?.op==="layer"&&mode==="Geometry"&&p.items.length<24&&(!p.items[selected+1]||p.items[selected+1].op==="layer")?{"Create array":()=>openArray(true)}:{}),
      }}/>}
      <StudioFooter
        activity={{tab,open:panel,count:activity.jobs.length,running:!!activity.stage,issue:!!failure||!!activity.queueError||diagnostics.length>0}}
        notice={tab==="Diagnostics" && !meshLimit(warning) ? undefined : warning || (!mesh?.resources?.warning && mode !== "Geometry" && mode !== "Study" && mode !== "Results"
          ? issues[0]?.message : undefined)}
        noticeHelp={meshLimit(warning) && budgetHelp(warning)}
        noticeAction={failure?.advice && !meshLimit(warning) && tab!=="Diagnostics" ? (
          <button onClick={()=>panel("Diagnostics")}>How to fix</button>
        ) : warning && (error || !backgroundError) && meshLimit(warning) && (
          <button
            title="Try coarser spacing and intervals. Review the mesh before solving."
            onClick={() => calculate(false, { fit: true })}
          >
            Fit mesh to budget
          </button>
        )}
        mode={mode}
        kind={modelKind}
        elements={result?.cells.length} seconds={result?.resources?.elapsedSeconds}
        status={stage || activity.stage || (warning || issues.length ? "Check model" : stale ? "Saved result" : result?.fields.length ? "Solved" : "Ready")}
        busy={!!stage||!!activity.stage}
        issue={!!warning || issues.length > 0}
        detail={stage || (stale ? "This saved result uses a different model." : undefined)}
        idle={
          mode === "Materials"
            ? "Select a region to edit its material. Shared values update every region using that material."
            : mode === "Physics" && scattering
              ? "Plane wave with absorbing layers on all six sides."
              : view === "Solids"
                ? "Drag to orbit · Scroll to zoom"
                : mode === "Mesh"
                  ? "Select a region to highlight it in Elements."
                  : undefined
        }
      >
      </StudioFooter>
    </div>
  );
}
