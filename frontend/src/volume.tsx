import { useRunList } from "./studies";
import { LiveDesign, type DraftListener } from "./LiveDesign";
import { resonance } from "./engineering";
import { frameAtTime, sampleSeries } from "./results/playback";
import { ParameterDialog } from "./bindings";
import { EditHistory, bindDimension } from "./geometry";
import { assignmentCommands, assignVolume } from "./materials/library";
import { PanelDivider } from "./PanelDivider";
import { sampledOptimum } from "./designStudy";
import { AccuracyTarget } from "./controls";
import { FarPattern } from "./results/FarPattern";
import { useFieldPhase } from "./results/useFieldPhase";
import { Assembly } from "./Assembly";
import { Distribution, Spectrum, Polarization } from "./Measurements";
import { ProfileEditor } from "./ProfileEditor";
import { Timeline } from "./transient";
import { Trace } from "./insights";
import { volumeAbove } from "./threshold";
import {importLayout} from "./layoutImport";
import { formatIntegral, formatQuantity } from "./quantities";
import { solveTiming } from "./solver";
import { ConvergenceHistory, AnalysisDrawer, MeasurementSummary, Swipe } from "./ResultTools";
import { locate } from "./tetra";
import { checks, type Finding } from "./checks";
import { budgetGuide, previewRefinement } from "./meshPreview";
import { recoverVolume, saveDraft } from "./recovery";
import {Vector3} from "three";
import {Ruler,Grid2X2,ScanLine,Layers,Wind,Blend,SquareDashed,StretchHorizontal} from "lucide-react";
import {PatternDialog,Commands} from "./ViewportTools";
import {regionStats, sliceIntegral, probeTriangle} from "./inspection";
import { captureVolume } from "./publication";
import { ScaleRange } from "./ScaleRange";
import { fieldRange, palettes, companionVector } from "./fieldScale";
import { SectionMap } from "./SectionMap";
import { FlowScene } from "./FlowScene";
import { StudioCamera,captureScene } from "../vendor/scientific-renderer";
import { Materials3 } from "./materials/volume";
import { MeshQuality } from "./meshPanel";
import { Options } from "./options";
import { ExperimentControls } from "./bench";
import { Experiment } from "./experiment";
import { ModelEquations, PhysicsSections } from "./guide";
import type { Crop } from "./tetra";
import { CropControl, PlaneControl } from "./plane";
import { Inspector, type InspectorPage } from "./inspector";
import { saveArchive, openArchive, type VolumeState } from "./archive";
import { StudioBar, StudioTools } from "./StudioBar";
import { StudioFooter, SolveAction, Modes, Mode, modes } from "./modes";
import { Cad, Tool } from "./cad";
import {
  Run,
  contacts,
  contactNames,
  boundary,
  largeScalarMesh,
  prepare,
  validate,
  difference,
  meshLimit,
  meshCandidates,
} from "./project3";
import {
  ProbeInput,
  Convergence,
  Integrals,
  Boundaries,
  Sizing,
  Study3,
  ResourcePanel,
  Profile,
  Series,
  variants,
  parameters,
} from "./panels3";
import { Contact, FaceMode, BoundaryTarget } from "./solid";
import {
  SlidersHorizontal,
  X,
  Eye,
  EyeOff,
  Plus,
  Redo2,
  MousePointer2,
  Move3d,
  Scaling,
  RotateCw,
  Magnet,
  ChevronDown,
} from "lucide-react";
import { useEffect, useRef, useState, useMemo, useDeferredValue } from "react";
import {
  Box,
  Download,
  Play,
  Square,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
  Undo2,
  Grid3X3,
  Scan,
  Camera,
  Orbit,
  Waypoints,
  Aperture,
  CircleDot,
  Cylinder,
  Triangle,
} from "lucide-react";
import { SceneView } from "./SceneView";
import { Gallery } from "./gallery";
import { ResistivitySlope, Check, NumberBox, Choice, Group, ProbeActions, ResultFields, Modal } from "./controls";
import { color, download, numeric, parse } from "./model";
import {
  Vec,
  Volume,
  Body,
  body,
  examples,
  volumeCatalog,
  volumeAdditions,
  preset,
  physicsChoices,
  activePhysics,
  selectPhysics,
  VolumeResult,
  extrude,
  cornerProfile,
  extendEnd,
} from "./solid";
import { displayField, extremePoint } from "./tetra";
import { interpolate, roundLayers } from "./surfaces";
import { views, volumeFigure } from "./volumeView";
import { SweepQueue, runJob } from "./solver";
import "./volume.css";

const fieldViews:Record<string,[typeof Box,string]> = {
  Surface:[Box,"Inspect the outer faces of the solids."],
  Slice:[Layers,"Read the field on a plane through the model."],
  Clip:[SquareDashed,"Remove part of the model to reveal its interior."],
  Isosurface:[Blend,"Show surfaces of equal field value."],
  Volume:[Grid3X3,"Look through the field using a transparent volume."],
  Streamlines:[Wind,"Trace paths through the vector field."],
  Deformation:[StretchHorizontal,"Inspect motion from the mechanical solution."],
};
const meshDisplays = { wire: "Elements", quality: "Quality", size: "Cell size" } as const;

function meshDisplay(saved?: string): keyof typeof meshDisplays {
  if (saved === "poor") return "quality";
  return saved === "size" || saved === "quality" ? saved : "wire";
}

const axes = ["x", "y", "z"];
const kinds = { box: "Box", cylinder: "Cylinder", sphere: "Sphere", extrusion: "Extrusion" };
export function VolumeStudio({ initial }: { initial?: { model: Volume; state: VolumeState } }) {
  const designListener=useRef<DraftListener>(null);
  const [toolbar, mountToolbar] = useState<HTMLDivElement | null>(null);
  const session = initial?.state;
  const [draft, set] = useState<Volume>(
    () =>
      initial?.model ??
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
    [error, fail] = useState(""),
    [backgroundError, reportFailure] = useState(""),
    [stage, status] = useState(""),
    [view, show] = useState(session?.view ?? "Solids"),
    [fieldIndex, pick] = useState(session?.fieldIndex ?? 0),
    [axis, orient] = useState(session?.axis ?? 2),
    [position, move] = useState(session?.position ?? 0.5),
    [level, threshold] = useState(session?.level ?? 0.45),
    [light, theme] = useState(localStorage.getItem("theme") === "light");
  const [drawer,openDrawer]=useState("");
  const [swipe,split]=useState(false);
  const [probes, setProbes] = useState<Vec[]>(session?.probes ?? []);
  const [areaTool,selectArea]=useState(false);
  const [rectangle,outline]=useState<[Vec,Vec]|null>(null);
  const [segment,traceSegment]=useState<Vec[]>([]);
  const [placingProbe, setPlacingProbe] = useState(false);
  useEffect(() => {
    if (drawer !== "Probes") setPlacingProbe(false);
  }, [drawer]);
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
  const appearance=useMemo(()=>presentation&&mode==="Geometry"?{spread,opacity,cut,paper:displayStyle==="Publication"}:{spread:0,opacity:1,cut:1,paper:false},[presentation,mode,spread,opacity,cut,displayStyle]);
  const [surfaceMenu,assignSurface]=useState<{target:BoundaryTarget;x:number;y:number}|null>(null);
  useEffect(()=>{present(false);measure(false);assignSurface(null);},[mode]);
  const [tool, changeTool] = useState<Tool>("select");
  const [hidden, hide] = useState<number[]>(session?.hidden ?? []);
  const [snap, snapping] = useState(false);
  const [extension,setExtension] = useState<number>();
  const [cornerSize, setCornerSize] = useState<number>();
  const [adding, addMenu] = useState(false);
  const [multi, second] = useState(-1);
  const [context, menu] = useState<[number, number] | null>(null);
  const [library, browse] = useState(false);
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
  const [sweepQueue] = useState(()=>new SweepQueue<VolumeResult>());
  const sweepKey = useMemo(()=>JSON.stringify([draft,study]),[draft,study]);
  const [report, summary] = useState<string[]>(session?.report ?? []);
  const [meshView, setMeshView] = useState(session?.meshView ?? "Full mesh");
  const [quality, qualityMode] = useState(meshDisplay(session?.quality));
  const [panelWidth, width] = useState(324);
  const [manual, range] = useState(session?.manual ?? false),
    [low, lower] = useState(session?.low ?? 0),
    [high, upper] = useState(session?.high ?? 1);
  const [pair, paired] = useState(session?.pair ?? false);
  const [log, logarithm] = useState(session?.log ?? false);
  const run = mode === "Results" ? (runs.find((r) => r.id === runId) ?? runs[0]) : undefined;
  const reference = runs.find((r) => r.id === refId);
  const p = run?.project ?? draft;
  const [timeIndex,seek] = useState(session?.timeIndex ?? Infinity);
  const timeline = !fieldIndex && view !== "Streamlines" ? run?.data.timeline : undefined;
  const lastFrame = (timeline?.samples[0].length ?? 1)-1;
  const frame = Math.min(timeIndex,lastFrame);
  const refTimeline = reference?.data.timeline;
  const refTime = timeline && refTimeline ? Math.min(timeline.duration * frame / lastFrame, refTimeline.duration) : undefined;
  // Keep the mesh identity stable so slice playback reuses surface and spatial indices.
  const result = run?.data ?? mesh;
  const earlierFrame = !!timeline && frame !== lastFrame;
  const trace = useMemo(()=>{
    if(!timeline || !run)return;
    const point = probes.at(-1) ?? [0,0,0];
    const hit = locate(run.data,point);
    if(!hit)return;
    return timeline.samples[0].map(values=>[hit.nodes.reduce((v,j,k)=>v+hit.weights[k]*values[j],0)]);
  },[timeline,run,probes]);
  const findings = useMemo(() => checks(draft, mesh), [draft, mesh]);
  const issues = findings.filter((item) => item.severity === "Error");
  const displayedFindings = useMemo(() => run ? checks(run.project, run.data) : findings, [run, findings]);
  const [checkingSize, setCheckingSize] = useState(false);
  const [sizingNotice, setSizingNotice] = useState<{ region?: number; message: string; limited: boolean; limit?: string } | null>(null);
  const blocked = checkingSize || !!(issues.length || meshLimit(error));
  const warning = error || backgroundError || (mode !== "Results" && mode !== "Geometry" && !stage && mesh?.resources?.warning) || "";

  const cad = mode !== "Results" && mode !== "Mesh";
  const activeContact = contacts(p).includes(contact) ? contact : (contacts(p)[0] ?? "terminal");
  const assignment = boundary(p, activeContact);
  const layers = p.items.filter((s) => s.op === "layer");
  const selectedRegion =
    picking?.scope ??
    (typeof assignment === "string"
      ? 0
      : "body" in assignment
        ? layers.findIndex((s) => s.name === assignment.body) + 1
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
  const [edits] = useState(() => new EditHistory<Volume>(60));
  const [options, configure] = useState<VolumeState["options"]>(
    session?.options ?? {
      ghost: true,
      overlay: false,
      cross: false,
      arrows: 0,
      grid: true,
      frame: false,
      paths: true,
      local: true,
      camera: "iso",
      palette: "Auto",
      revision: 0,
    },
  );
  const [rig] = useState(()=>new StudioCamera(options.camera, options.pose));
  useEffect(()=>rig.dispose,[rig]);
  const [left, toggleLeft] = useState(true);
  const expanded = !left;
  // An in-flight solve owns its input snapshot. Navigation and edits release
  // its claim on the viewport, while the finished run stays in history.
  const background = useRef(false);
  const [solving, setSolving] = useState(false);
  const preview = useRef<number | undefined>(undefined);
  const active = useRef<AbortController | null>(null),
    input = useRef<HTMLInputElement>(null);
  const sourceField = useMemo(()=>{
    const selected = run?.data.fields[fieldIndex];
    if(!selected || !timeline || !earlierFrame) return selected;
    return {...selected,values:timeline.samples[0][frame]};
  },[run,fieldIndex,timeline,earlierFrame,frame]);
  const imaginary = !reference && ["Slice","Clip","Surface"].includes(view) && sourceField?.name.startsWith("Re ")
    ? sourceField.imaginary ?? run?.data.fields.find(f=>f.name==="Im "+sourceField.name.slice(3)) : undefined;
  const [cycling,cycle]=useState(false);
  const [trueScale,actual]=useState(false);
  const motion=run?.data.displacementNm;
  const amplification=useMemo(()=>{
    const peak=motion?.reduce((max,v)=>Math.max(max,Math.hypot(...v)),0);
    return peak ? Math.max(1,0.12*Math.min(...p.size)*1000/peak) : 1;
  },[motion,p.size]);
  useEffect(()=>{cycle(false);actual(false);},[runId,mode,view]);
  useEffect(()=>{if(view==="Deformation" && (!motion || reference))show("Slice");},[view,motion,reference]);
  const { phase, setPhase, playingPhase, playPhase, rawField, amplitude } =
    useFieldPhase(sourceField, imaginary, runId, fieldIndex, view, refId, mode);
  const [relative, percent] = useState(session?.relative ?? false);
  const referenceField = useMemo(() => {
    if (!run || !reference || !rawField || run.project.size.some((size,i) => size !== reference.project.size[i])) return;
    const other = reference.data.fields.find(f => f.name === rawField.name && f.unit === rawField.unit);
    if (!other || other !== reference.data.fields[0] || !refTimeline || refTime === undefined) return other;
    const series = refTimeline.samples[0];
    const values = sampleSeries(series, frameAtTime(refTime, refTimeline.duration, series.length - 1));
    return { ...other, values };
  }, [run, reference, rawField, refTimeline, refTime]);
  const delta = useMemo(
    () => (!pair && run && reference && rawField && referenceField ? difference(run, reference, rawField, relative, referenceField) : undefined),
    [run, reference, rawField, referenceField, relative, pair],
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
  const diagnostic = rawField?.name === "Flux jump indicator";
  const method = diagnostic && supportsSampling ? "raw" : !supportsSampling ? "nodal" : sampling === "quadratic" && !quadratic ? "material" : sampling;
  const source = pair ? rawField : (delta ?? rawField);
  const field = useMemo(
    () => (run && source ? displayField(run.data, source, method) : undefined),
    [run, source, method],
  );
  const companion = useMemo(() => pair && reference && referenceField
    ? displayField(reference.data, referenceField, method) : undefined, [pair, reference, referenceField, method]);
  const extent = useMemo<[number,number] | undefined>(() => {
    if (manual && high > low) return [low, high];
    if (timeline && (!delta || pair)) {
      const [min, max] = timeline.ranges[0];
      const other = refTimeline?.ranges[0] ?? companion?.limits;
      if (companion && other) return [Math.min(min, other[0]), Math.max(max, other[1])];
      if (max > min) return timeline.ranges[0];
    }
    if(amplitude) return [-amplitude,amplitude];
    if (!companion || !field) return;
    const min=Math.min(field.limits[0],companion.limits[0]), max=Math.max(field.limits[1],companion.limits[1]);
    const peak=Math.max(Math.abs(min),Math.abs(max));
    return min<0 && max>0 ? [-peak,peak] : [min,max];
  }, [manual, high, low, field, companion, amplitude,timeline,refTimeline,delta,pair]);
  const balance = result?.ports
    ? [result.ports.S11, result.ports.S21]
        .flat()
        .reduce((sum, v) => sum + v * v, 0)
    : 0;
  useEffect(() => {setPlacingProbe(false);selectArea(false);outline(null);traceSegment([])}, [mode, view, runId, fieldIndex]);
  useEffect(()=>outline(null),[axis,position,options.normal,options.cross]);
  const current = p.items[selected];
  const round = current?.kind === "sphere" || current?.kind === "cylinder";
  const viewing = !!field && view !== "Solids" && view !== "Mesh";
  const curved = roundLayers(p);
  const surface = curved.length > 0;
  const vectors = earlierFrame ? [] : result?.fields.filter(f=>f.vectors) ?? [];
  const flow = field?.name==="Von Mises stress" || field?.name==="Displacement" ? undefined : companionVector(vectors,p.physics==="wave" ? "Power flow" : field?.name??"") ?? vectors[0];
  const [min, max] = field?.limits ?? [0, 0];
  const signed = (min < 0 && max > 0) || !!field?.name.startsWith("Δ ") || !!(extent && extent[0]<0 && extent[1]>0);
  const thresholdRange = timeline && !delta ? (companion ? extent : timeline.ranges[0]) : undefined;
  const [levelMin,levelMax] = thresholdRange ?? [min,max];
  const renderedLevel = useDeferredValue(level);
  const above = useMemo(()=>view==="Isosurface" && result && field ?
    volumeAbove(result,field,levelMin+renderedLevel*(levelMax-levelMin)):undefined,[result,field,view,levelMin,levelMax,renderedLevel]);
  const [designGrid, setDesignGrid] = useState(false);
  const gridVisible = mode === "Geometry" ? designGrid : viewing ? !!options.resultGrid : options.grid;
  const isolines = method!=="raw" && (options.isolines ?? (field?.name==="Temperature" || field?.name==="Potential"));
  const useLog = log && !signed && min>0 && (!extent || extent[0]>0);
  const cameraButtons = ["iso", "x", "y", "z"];
  const webgl = useMemo(() => !!document.createElement("canvas").getContext("webgl2"), []);
  const scattering = !p.equations && p.physics === "scattering",
    wave = !p.equations && p.physics === "wave";
  const modelKind = p.equations ? "equations" : scattering && p.irradiance !== undefined ? "coupled" : activePhysics(p);
  const boundaries = mode === "Physics" && !wave && !scattering && !p.equations && editingFaces;
  const canvas = useRef<HTMLDivElement>(null);
  // Keep the thumb responsive while React coalesces intermediate slice positions.
  const renderedPosition=useDeferredValue(position);
  const figure = useMemo(
    () =>
      !cad && result && (mode === "Mesh" || field)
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
              ...options,
              crop, grid:gridVisible, isolines, showMax: view!=="Deformation" && options.showMax,
              meshView,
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
      meshView,
      thresholdRange,
      earlierFrame,
      extent,
      delta,
      pair,
      cad,
      useLog,
      gridVisible,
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
  const seeded = !!options.probeSeeds && !!probes.length;
  const hasLines = view==="Streamlines" || (flow && (!delta || pair) && (view==="Surface" && options.paths || view==="Slice" && options.sliceFlow));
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
            { ...options, crop, grid:gridVisible,isolines,quality, range: extent, thresholdRange, sliceFlow: !earlierFrame && options.sliceFlow, paths: !earlierFrame && options.paths, log: useLog },
            probes,
          )
        : null,
    [companion, reference, thresholdRange, earlierFrame, crop, view, axis, renderedPosition, renderedLevel, light, options, quality, extent, useLog, gridVisible, isolines, probes],
  );
  useEffect(() => {
    document.documentElement.classList.toggle("light", light);
  }, [light]);
  function replace(next: Volume, id = selected, record = true, fitted?: VolumeResult) {
    if(next.equations || !["joule","heat"].includes(next.physics)) delete next.transient;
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
      publish([]);
      compareTo(0);
    }
    const saved = runs.find(r => r.id === keptId && JSON.stringify(r.project) === snapshot);
    setResult(fitted ?? saved?.data ?? null);
    setRunId(saved?.id ?? 0);
    inspect(null);
    second(-1);
    set(ready);
    if (mode === "Results") workspace("Geometry");
    if (!next.items.length && meshView === "Solids") setMeshView("Full mesh");
    if (next.items.length !== draft.items.length) {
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
    change(next);
    if (next.bisections && (next.physics!==draft.physics || next.transient || next.equations ||
        JSON.stringify([next.grid,next.size,next.items,next.parameters,next.bindings,next.featureSizing,next.wallLayers]) !==
        JSON.stringify([draft.grid,draft.size,draft.items,draft.parameters,draft.bindings,draft.featureSizing,draft.wallLayers]))) delete next.bisections;
    replace(next, id);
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
  function go(m: Mode) {
    if (solving) background.current = true;
    if (mode === "Results") previousResultView.current = view;
    second(-1);
    if (checkingSize && m !== "Mesh") active.current?.abort();
    workspace(m);
    setEditingFaces(false);
    menu(null);
    changeTool(m === "Geometry" && selected >= 0 ? "translate" : "select");
    if (m === "Materials" && draft.items[selected]?.op !== "layer") select(-1);
    if (m === "Physics") setPicking(null);
    if(m==="Geometry"){measure(false);present(false)}
    if (m === "Results") {
      show(previousResultView.current);
    } else show(m === "Mesh" ? "Mesh" : "Solids");
  }
  function load(next: Volume) {
    active.current?.abort();
    replace(next, -1);
    setMeshView("Full mesh");
    go("Geometry");
    setStudy({ ...study, second:undefined, kind: "single", key: "" });
    saveConfigs([]);
    titleConfig("");
    reset([]);
    summary([]);
    compareTo(0);
    hide([]);
    setPicking(null);
    rig.restore("iso");
    configure({ ...options, camera: "iso", pose: undefined, normal: undefined, revision: options.revision + 1 });
  }
  function undo(redo: boolean) {
    const next = edits.step(draft, redo);
    if (next) {
      replace(structuredClone(next), -1, false);
      go("Geometry");
    }
  }
  function create(kind: Body["kind"]) {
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
    edit((d) => d.items.push(solid), draft.items.length);
  }
  function duplicate() {
    if (!current || p.items.length >= 24) return;
    const copy = structuredClone(current);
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
    toggleLeft(true);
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
    pick(
      out.project.name==="Plasmonic nanorod dimer" && out.project.irradiance===undefined
        ? Math.max(0,out.data.fields.findIndex(f=>f.name==="|E total|"))
        : out.project.physics === "scattering" && out.project.irradiance !== undefined
        ? Math.max(
            0,
            out.data.fields.findIndex((f) => f.name === "Temperature"),
          )
        : 0,
    );
    inspect(null);
    workspace("Results");
    range(false);
    logarithm(false);
    show(roundLayers(out.project).length && out.project.physics === "static" ? "Surface" : "Slice");
    if (out.project.physics === "scattering") {
      const [azimuth, elevation] = (out.project.angles ?? [0, 0, 0]).map((v) => (v * Math.PI) / 180);
      const normal =
        Math.abs(Math.sin(elevation)) < 0.5 ? 2 : Math.abs(Math.cos(azimuth)) > Math.abs(Math.sin(azimuth)) ? 1 : 0;
      orient(normal);
      if (!runs.length) rig.focus(["x", "y", "z"][normal]);
    } else orient(out.project.physics === "wave" || out.project.name === "Thermal vias" ? 1 : 2);
    move(0.5);
  }
  function resizeMesh(change: (model: Volume) => void, region?: number) {
    if (!mesh) {
      edit(change, region);
      return;
    }
    const candidate = structuredClone(draft);
    delete candidate.bisections;
    change(candidate);
    void calculate(false, { sizing: { model: prepare(candidate), region } });
  }
  const meshBoundContacts = Object.values(draft.contacts ?? {}).some(c => typeof c === "object" && "meshId" in c);
  const adaptiveMetric = !draft.transient && !draft.equations && !meshBoundContacts
    ? ({heat: "Peak above sink (K)", joule: "Joule power (W)", static: "Stored energy (J)",
        current: "Joule power (W)", wave: "Transmission", scattering: "Scattering (µm²)"})[draft.physics] : "";
  async function calculate(
    solve: boolean,
    { batch, fit, sizing }: { batch?: boolean; fit?: boolean; sizing?: { model: Volume; region?: number } } = {},
  ) {
    if (solving || (solve && blocked)) return;
    if (solve) reportFailure("");
    background.current = false;
    active.current?.abort();
    window.clearTimeout(preview.current);
    setSolving(solve);
    setCheckingSize(!!sizing);
    const controller = new AbortController();
    active.current = controller;
    fail("");
    try {
      if (sizing && mesh) {
        const { model, region } = sizing;
        status("Checking mesh");
        const step = await previewRefinement(draft, mesh, model, region, controller.signal,
          (candidate) => runJob<VolumeResult>(candidate, "mesh", controller.signal, () => {}));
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
            fitted = await runJob<VolumeResult>(candidate, "mesh", controller.signal, () => {});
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
      const inputs = batch ? variants(draft, study) : [draft];
      if (
        batch &&
        study.kind === "convergence" &&
        new Set(inputs.map((model) => model.grid.join())).size < inputs.length
      )
        throw Error("Increase base intervals for three distinct meshes.");
      if (batch && ["optimization","sensitivity"].includes(study.kind) && study.start === study.end) throw Error("Choose distinct endpoints.");
      if (solve && inputs.length === 1 && adaptiveMetric && draft.adaptiveTarget) {
        const {model, data} = await runJob<{model: Volume; data: VolumeResult}>(
          {model: draft, quantity: adaptiveMetric, tolerance: draft.adaptiveTarget}, "refine", controller.signal, status);
        if (controller.signal.aborted) return;
        const entry = {id: ++serial.current, project: model, data, time: new Date().toLocaleTimeString()};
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
        const preview = await runJob<VolumeResult>(draft,"mesh",controller.signal,status);
        if(!controller.signal.aborted)setResult(preview);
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
        ? [await runJob<VolumeResult>(inputs[0],"solve",controller.signal,status)]
        : await sweepQueue.execute(sweepKey,inputs.length,parallel,controller.signal,
            (i,signal)=>runJob(inputs[i],"solve",signal,msg=>status((i+1)+"/"+inputs.length+" · "+msg)));
      if(controller.signal.aborted)return;
      if (!batch && outputs.length===1) solveTiming(draft, outputs[0].cells.length, (performance.now()-started)/1000);
      const results:Run[]=outputs.map((data,i)=>({
        id:++serial.current,project:inputs[i],data,time:new Date().toLocaleTimeString()
      }));
      if (batch && study.kind==="sweep" && study.key==="wavelength") {
        const dip = draft.physics==="wave";
        const metric = dip ? "Transmission" : "Scattering (µm²)";
        const samples = results.map(({project,data}):[number,number] =>
          [project.wavelength*1000,data.metrics.find(([name])=>name===metric)?.[1] ?? NaN]);
        if (samples.every(row=>Number.isFinite(row[1]))) {
          const estimate = resonance(samples,dip ? undefined : false);
          for (const entry of results) entry.data = {...entry.data,spectrumReading:{metric,estimate}};
        }
      }
      if (batch && study.kind==="optimization") {
        const objective=study.objective!;
        const values=results.map(r=>r.data.metrics.find(([name])=>name===objective)?.[1]??NaN);
        const {scores,best}=sampledOptimum(values,study.goal!=="min",!!study.robust);
        const settings=results.map(r=>parameters(r.project)[study.key][0]);
        const parameter=study.key.startsWith("size") ? draft.items[+study.key.slice(4)].name+" · size X" : study.key;
        const other=study.second;
        const second=other?{parameter:other.key.startsWith("size")?draft.items[+other.key.slice(4)].name+" · size X":other.key,unit:parameters(draft)[other.key][1],values:results.map(r=>parameters(r.project)[other.key][0]),columns:study.count}:undefined;
        const optimization={second,objective,parameter,unit:parameters(draft)[study.key][1],values,settings,scores,best,ids:results.map(r=>r.id),goal:study.goal??"max",robust:!!study.robust};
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
        inputs.length > 1 && study.kind !== "convergence"
          ? [
              first.data.metrics[0]?.[0] ?? "Peak " + first.data.fields[0].name,
              ...results.map((o) => {
                const v = study.kind === "pml" ? o.project.pml + " layers" : parameters(o.project)[study.key].join(" ");
                return "#" + o.id + " · " + v + " → " + numeric(metric(o), 6);
              }),
            ]
          : [];
      if (results.length > 1 && study.kind === "sensitivity")
        report.push(
          "Slope per " +
            parameters(draft)[study.key][1] +
            " · " +
            numeric((metric(last) - metric(first)) / (study.end - study.start), 6),
        );
      if (batch && study.kind === "convergence") setResult(last.data);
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
        if (sizing)
          setSizingNotice({
            region: sizing.region,
            limited: false,
            message: (e as Error).message + " Current mesh kept.",
          });
        else if (background.current) reportFailure("Background solve failed. " + (e as Error).message);
        else fail((e as Error).message);
      }
    } finally {
      if (controller === active.current) {
        status("");
        setCheckingSize(false);
        setSolving(false);
        active.current = null;
      }
    }
  }
  useEffect(() => {
    if (saveDraft(draft, edits.past.length > 0 || edits.future.length > 0).length)
      fail("Browser recovery incomplete. Save your project to a file.");
  }, [draft]);
  useEffect(() => () => active.current?.abort(), []);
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
      if (library || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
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
        calculate(true, { batch: mode === "Study" });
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
  const regions = (
    <div className="tree3">
      <button aria-pressed={selected < 0} onClick={() => selectRegion(-1)}>
        <Box />
        Domain{selected >= 0 && <small>{draft.size.join(" × ")} µm</small>}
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
                  color: color((draft.items.slice(0, i + 1).filter((t) => t.op === "layer").length - 1) * 2),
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
          const label=!before?"Initial state":snapshot.items.length<before.items.length?"Remove solid":changed?(snapshot.items.length>before.items.length?"Add ":"Edit ")+changed.name:"Model settings";
          return <button key={i} disabled={i===edits.past.length} data-help="Restore this model and its inputs. Later edits stay available until the next change." onClick={()=>{
            replace(structuredClone(edits.seek(states, i)), -1, false);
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
    const { setting, advice } = guide;
    const destination = setting === "Linear solver" || setting === "Compute" ? "Physics"
      : mode === "Study" ? "Study" : "Mesh";
    return (
      <>
        {" "}{advice}
        {setting && (
          <button type="button" className="budget-link" onClick={() => {
            toggleLeft(true);
            if (mode !== destination) go(destination);
            requestAnimationFrame(() => {
              const field = document.querySelector<HTMLElement>(`#volume-panel [aria-label="${setting}"]`);
              field?.focus({ preventScroll: true });
              field?.scrollIntoView({ block: "center" });
            });
          }}>
            {destination} → {setting}
          </button>
        )}
      </>
    );
  }
  return (
    <div
      data-physics={modelKind}
      className={"vol work3" + (left ? "" : " no-model")}
      style={{ "--panel3": panelWidth + "px" } as React.CSSProperties}
      onPointerDown={() => {
        menu(null);
        assignSurface(null);
        addMenu(false);
      }}
    >
      <StudioBar
        dimension="3D"
        mountActions={mountToolbar}
        onNew={() => {
          if (!window.confirm("Start a blank 3D project? This replaces the current volume and its results.")) return;
          load(preset("Blank volume"));
          orient(2);
          move(0.5);
        }}
        light={light}
        onHome={() => location.assign("/")}
        onExamples={() => browse(true)}
        disableExamples={solving}
        onOpen={() => input.current?.click()}
        onTheme={() => theme(!light)}
        onSave={() => {
          const pose = rig.pose;
          saveArchive(
            {
              kind: "volume",
              model: draft,
              state: {
                runs,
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
                configs,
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
            },
            draft.name,
          ).catch((e) => fail(e.message));
        }}
        actions={<>
          <div className="bar-history">
            <button aria-label="Undo" disabled={!edits.past.length} onClick={() => undo(false)}>
              <Undo2 />
            </button>
            <button aria-label="Redo" disabled={!edits.future.length} onClick={() => undo(true)}>
              <Redo2 />
            </button>
          </div>
          <SolveAction busy={solving} blocked={blocked}
            label={mode === "Study" && study.kind !== "single" ? sweepQueue.resumable(sweepKey) ? "Resume study" : "Run study" : draft.equations ? "Solve equations" : "Solve"}
            action={() => solving ? active.current?.abort() : calculate(true, {batch:mode === "Study"})} />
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
        accept=".ofem,.dxf,.gds,.gdsii"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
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
            edits.past = [];
            edits.future = [];
            const state = archive.state;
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
      <Modes solved={!!runs.length} mode={mode} go={go}>
        <Inspector
          locate={jump}
          ref={inspector}
          model={draft}
          solved={run?.project}
          warnings={displayedFindings}
          data={result}
          figureTitle={timeline && field ? field.name+" · "+numeric(timeline.duration*frame/lastFrame)+" ns" : field?.name}
          field={fieldIndex}
          verified={({model,data})=>{
            if(model.format!==3 || !("volumes" in data))return;
            const entry={id:++serial.current,project:model,data,time:new Date().toLocaleTimeString()};
            publish([entry]);
            if (JSON.stringify(model) !== JSON.stringify(draft) && !stale) replace(model,selected,true,data);
            summary([]);
            displayRun(entry);
          }}
          canPublish={!!run}
          busy={solving}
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
      <section className="v-layout">
        <aside className="v-left" id="volume-panel" key={mode}>
          {mode === "Geometry" && (
            <>
              <div className="title3">
                <strong>Solids</strong>
                <div onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    className="parameter-link"
                    data-help="Define named lengths and use expressions to drive dimensions."
                    onClick={() => showParameters(true)}
                  >
                    Parameters
                  </button>
                  <button className="add3" aria-expanded={adding} onClick={() => addMenu(!adding)}>
                    <Plus />
                    Add
                    <ChevronDown />
                  </button>
                  {adding && (
                    <div className="addlist3">
                      {Object.entries(kinds).map(([k, name], i) => {
                        const Icon = [Box, Cylinder, CircleDot, Triangle][i];
                        return (
                          <button key={k} onClick={() => create(k as Body["kind"])}>
                            <Icon />
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              {draft.items.length > 0 && regions}
              <LiveDesign model={draft} selected={selected} listener={designListener} busy={solving}/>
              {multi >= 0 && (
                <Group name={"Combine with " + p.items[multi].name}>
                  <div className="segments3">
                    {axes.map((axis, i) => (
                      <button
                        key={axis}
                        onClick={() => {
                          edit((d) => (d.items[multi].center[i] = d.items[selected].center[i]));
                          second(multi);
                        }}
                      >
                        Align {axis}
                      </button>
                    ))}
                  </div>
                  <div className="segments3">
                    {(["union", "subtract", "intersect"] as const).map((op) => (
                      <button
                        key={op}
                        disabled={p.items[multi + 1]?.op !== undefined && p.items[multi + 1].op !== "layer"}
                        onClick={() =>
                          edit(
                            (d) => {
                              const [operand] = d.items.splice(multi, 1);
                              operand.op = op;
                              let at = selected - (multi < selected ? 1 : 0) + 1;
                              while (d.items[at] && d.items[at].op !== "layer") at++;
                              d.items.splice(at, 0, operand);
                            },
                            selected - (multi < selected ? 1 : 0),
                          )
                        }
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </Group>
              )}
              {multi < 0 && <Group name={current ? kinds[current.kind] : draft.items.length ? undefined : "Domain"}>
                {current && (
                  <>
                    <div className="solid-actions">
                      <input
                        aria-label="Solid name"
                        key={selected + current.name}
                        defaultValue={current.name}
                        maxLength={50}
                        onBlur={(e) => {
                          const name = e.target.value.trim();
                          if (!name || draft.items.some((s,i)=>i!==selected && s.name===name)) {
                            e.target.value=current.name;
                            fail("Choose a unique solid name.");
                            return;
                          }
                          if (name !== current.name) edit(d=>{
                            if (current.op==="layer") for (const contact of Object.values(d.contacts??{}))
                              if (typeof contact==="object" && "body" in contact && contact.body===current.name) contact.body=name;
                            d.items[selected].name=name;
                          });
                        }}
                      />
                      <div className="row">
                        {p.items.length > 1 && [-1, 1].map((offset) => (
                          <button
                            key={offset}
                            title={offset < 0 ? "Move up" : "Move down"}
                            disabled={
                              !p.items[selected + offset] ||
                              (offset === -1 && selected === 1 && current.op !== "layer") ||
                              (offset === 1 && selected === 0 && p.items[1]?.op !== "layer")
                            }
                            onClick={() =>
                              edit((d) => {
                                d.items.splice(selected + offset, 0, ...d.items.splice(selected, 1));
                              }, selected + offset)
                            }
                          >
                            {offset < 0 ? <ArrowUp /> : <ArrowDown />}
                          </button>
                        ))}
                        {current.op === "layer" && (!p.items[selected + 1] || p.items[selected + 1].op === "layer") && <button aria-label="Create array" data-help="Repeat the selected layer in a grid or around a vertical axis."
                          disabled={p.items.length >= 24} onClick={() => openArray(true)}><Grid2X2/></button>}
                        <button aria-label="Duplicate" disabled={p.items.length >= 24} onClick={duplicate}>
                          <Copy />
                        </button>
                        <button aria-label="Delete solid" onClick={() => remove()}>
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                    {selected > 0 && (
                      <Choice
                        label="Combine"
                        value={current.op}
                        choices={{ layer: "Layer", union: "Union", subtract: "Subtract", intersect: "Intersect" }}
                        onChange={(s) => edit((d) => (d.items[selected].op = s as Body["op"]))}
                      />
                    )}
                    <fieldset className="geometry-vector">
                      <legend>Center</legend>
                      {axes.map((a, i) => current.centerBindings?.[i] ? (
                        <div className="metric" key={a}>
                          <span>{a.toUpperCase()} · {current.centerBindings[i]}</span>
                          <b>{current.center[i]} µm</b>
                        </div>
                      ) : (
                        <NumberBox
                          key={a}
                          shortLabel={a.toUpperCase()}
                          label={"Center " + a}
                          unit="µm"
                          value={current.center[i]}
                          binding={{parameters:p.parameters ?? "", set:source => edit(d => bindDimension(d, selected, "center", i, source))}}
                          onChange={value => edit(d => { d.items[selected].center[i] = value; })}
                        />
                      ))}
                    </fieldset>
                  </>
                )}
                <fieldset className={round ? "geometry-round" : "geometry-vector"}>
                  <legend>Size</legend>
                  {axes.map((a, i) => {
                    if (round && (i === 1 || (i === 2 && current.kind === "sphere"))) return null;
                    const binding = (current ?? p).bindings?.[i];
                    if (binding)
                      return (
                        <div className="metric" key={a}>
                          <span>
                            {round ? (i === 0 ? "Diameter" : "Depth") : a.toUpperCase()} · {binding}
                          </span>
                          <b>
                            {(current ?? p).size[i]} µm
                          </b>
                        </div>
                      );
                    return (
                      <NumberBox
                        key={a}
                        shortLabel={round ? undefined : a.toUpperCase()}
                        label={round && i === 0 ? "Diameter" : i === 2 ? "Depth" : "Size " + a}
                        unit="µm"
                        value={(current ?? p).size[i]}
                        binding={{
                          parameters: p.parameters ?? "",
                          set: source => edit(d => bindDimension(d, selected, "size", i, source)),
                        }}
                        max={10000}
                        min={0.001}
                        onChange={(v) =>
                          edit((d) => {
                            const size = (d.items[selected] ?? d).size;
                            size[i] = v;
                            if (round && i === 0) {
                              size[1] = v;
                              if (current.kind === "sphere") size[2] = v;
                            }
                          })
                        }
                      />
                    );
                  })}
                </fieldset>
                {current?.kind === "box" && <details>
                  <summary>Shape vertical edges</summary>
                  <NumberBox label="Corner size" unit="µm" min={0.000001}
                    value={cornerSize ?? Math.min(current.size[0],current.size[1])/10} onChange={setCornerSize}/>
                  <div className="segments3">{["Chamfer","Round"].map((label,index) => <button key={label}
                    data-help="Convert all four vertical corners to an editable extrusion. Rounded corners use five planar segments per arc."
                    onClick={() => {
                      try {
                        const profile = cornerProfile(current.size,cornerSize ?? Math.min(current.size[0],current.size[1])/10,index===1);
                        edit(d => {d.items[selected].points=profile; d.items[selected].kind="extrusion"});
                        setCornerSize(undefined);
                      } catch (error) { fail((error as Error).message); }
                    }}>{label}</button>)}</div>
                </details>}
                {current && (current.kind === "box" || current.kind === "extrusion") && (
                  <NumberBox
                    label="Rotation Z"
                    unit="°"
                    value={current.angle ?? 0}
                    min={-360}
                    max={360}
                    onChange={(v) => edit((d) => (d.items[selected].angle = v))}
                  />
                )}
                {current && current.kind!=="sphere" && !current.bindings?.[2] && !current.centerBindings?.[2] &&
                  <details><summary>Extend end face</summary>
                    <NumberBox label="Distance" unit="µm" min={.000001} value={extension ?? current.size[2]/10} onChange={setExtension}/>
                    <div className="segments3">{([-1,1] as const).map(sign=><button key={sign}
                      data-help="Move one end face outward and keep the opposite end fixed."
                      onClick={()=>{
                        const distance=extension ?? current.size[2]/10;
                        if (Math.abs(current.center[2]+sign*(current.size[2]/2+distance))>p.size[2]/2+1e-10)
                          return fail("The extended face would leave the domain.");
                        try { edit(d=>extendEnd(d.items[selected],distance,sign)); }
                        catch(error){ fail((error as Error).message); }
                      }}>{sign===1?"Extend +Z":"Extend −Z"}</button>)}</div>
                  </details>}
                {current?.kind === "extrusion" && <ProfileEditor key={selected} points={current.points} size={current.size} snap={snap}
                  fail={fail} commit={points=>edit(d=>d.items[selected].points=points)}/>}
              </Group>}
            </>
          )}
          {mode === "Materials" && <Materials3 key={selected} p={p} edit={edit} selected={selected} select={choose} />}
          {mode === "Physics" && !p.equations && !wave && !scattering && (
            <PhysicsSections boundaries={boundaries} select={setEditingFaces} />
          )}
          {mode === "Physics" && (
            <ModelEquations
              model={p}
              editor={
                boundaries
                  ? undefined
                  : {
                      dimension: 3,
                      custom: () => inspector.current?.("Equations"),
                      select: (kind) =>
                        edit((d) => {
                          selectPhysics(d, kind);
                          if (kind === "scattering" && !d.waveSteps && count > 512)
                            d.waveSteps = d.order === 2 ? 4 : 6.5;
                          if (kind === "wave" && count > 1500) d.grid = [6, 6, 20];
                        }),
                    }
              }
            />
          )}
          {mode==="Physics" && !boundaries && !p.equations && p.deposition && ["heat","joule"].includes(p.physics) &&
            <NumberBox label="Imported heating" unit="W" min={0} max={1e9} value={p.deposition.watts}
              help="Total absorbed power from the imported spatial map. Added to material heating. Set to zero to disable."
              onChange={watts=>edit(d=>{d.deposition!.watts=watts})}/>}
          {boundaries && (
            <Boundaries
              p={p}
              edit={edit}
              r={mesh}
              contact={activeContact}
              pick={(key) => {
                chooseContact(key);
                setPicking(null);
              }}
              scope={scope}
              method={faceMode}
              setPicking={setPicking}
              mark={mark}
            />
          )}
          {mode === "Physics" && !boundaries && !p.equations && (
            <>
              {(scattering || wave) && (
                <Group name="Excitation">
                  <NumberBox
                    label="Vacuum wavelength"
                    help="Wavelength in free space. A wider guide or shorter wavelength can allow additional wave patterns."
                    unit="µm"
                    min={0.001}
                    value={p.wavelength}
                    onChange={(v) => edit((d) => (d.wavelength = v))}
                  />
                  {scattering ? (
                    <>
                      {p.items.filter(item=>item.op==="layer").length>1 && <Check label="Forces by particle" value={!!p.particleForces} help="Maxwell stress per unit irradiance. Use isolated bodies with a full host layer and check mesh convergence." onChange={v=>edit(d=>{d.particleForces=v})}/>}
                      <Choice label="Optical coupling"
                        help="Heating transfers absorbed power once. Feedback repeats Maxwell and heat solves until the refractive index settles."
                        value={p.irradiance === undefined ? "off" : !p.opticalFeedback ? "heat" : p.opticalFeedback.expansion === undefined ? "index" : "strain"}
                        choices={{off:"Optics only",heat:"Optical heating",index:"Index feedback",strain:"Expansion feedback"}}
                        onChange={v => edit(d => {
                          if (v === "off") delete d.irradiance;
                          else d.irradiance ??= 1e9;
                          const slope = d.opticalFeedback?.slope ?? 100;
                          if (v === "strain") d.opticalFeedback = {slope,expansion:12,strain:-0.5,young:70,poisson:0.2};
                          else if (v === "index") d.opticalFeedback = {slope};
                          else delete d.opticalFeedback;
                        })}/>
                      {p.opticalFeedback && <>
                        <NumberBox label="dn/dT" unit="10⁻⁶/K" help="Index slope of every inclusion relative to the wall temperature. The background index stays fixed." min={-1e5} max={1e5} value={p.opticalFeedback.slope} onChange={v => edit(d => d.opticalFeedback!.slope = v)}/>
                        {p.opticalFeedback.expansion !== undefined && <>
                          <Check label="Move optical mesh" value={!!p.opticalFeedback.moving} help="Update the optical field on displaced interior vertices. Absorber boundaries stay fixed." onChange={v=>edit(d=>{d.opticalFeedback!.moving=v})}/>
                          <NumberBox label="Expansion" unit="10⁻⁶/K" help="The physical domain is a solid clamped at −Z." min={-1e4} max={1e4} value={p.opticalFeedback.expansion} onChange={v => edit(d => d.opticalFeedback!.expansion = v)}/>
                          <NumberBox label="Index / strain" help="Change of inclusion index per unit volumetric strain." min={-100} max={100} value={p.opticalFeedback.strain!} onChange={v => edit(d => d.opticalFeedback!.strain = v)}/>
                          <NumberBox label="Young modulus" unit="GPa" min={1e-6} max={1e5} value={p.opticalFeedback.young!} onChange={v => edit(d => d.opticalFeedback!.young = v)}/>
                          <NumberBox label="Poisson ratio" min={-0.99} max={0.499} value={p.opticalFeedback.poisson!} onChange={v => edit(d => d.opticalFeedback!.poisson = v)}/>
                        </>}
                      </>}
                      {p.irradiance !== undefined && (
                        <>
                          <NumberBox
                            label="Irradiance"
                            help="Set thermal conductivity k in Material library. Optical fields stay normalized to 1 V/m."
                            unit="W/m²"
                            min={0}
                            max={1e16}
                            value={p.irradiance}
                            onChange={(v) => edit((d) => (d.irradiance = v))}
                          />
                          <NumberBox
                            label="All outer walls"
                            unit="K"
                            min={0}
                            value={p.temperature}
                            onChange={(v) => edit((d) => (d.temperature = v))}
                          />
                        </>
                      )}
                      {["Azimuth", "Elevation", "Polarization"].map((label, i) => (
                        <NumberBox
                          key={label}
                          label={label}
                          help={["Direction from +X toward +Y.", "Angle toward +Z.", "Rotation of the electric field about the wave vector."][i]}
                          unit="°"
                          min={-360}
                          max={360}
                          value={p.angles?.[i] ?? 0}
                          onChange={(v) =>
                            edit((d) => {
                              d.angles ??= [0, 0, 0];
                              d.angles[i] = v;
                            })
                          }
                        />
                      ))}
                      <NumberBox
                        label="Ellipticity"
                        help="0° is linear polarization. ±45° is circular."
                        unit="°"
                        min={-45}
                        max={45}
                        value={p.ellipticity ?? 0}
                        onChange={(v) => edit((d) => (d.ellipticity = v))}
                      />
                      <p>Incident field · 1 V/m</p>
                      <Choice
                        label="PML per side"
                        value={String(p.shell ?? 2)}
                        choices={{ 2: "2 layers", 3: "3 layers", 4: "4 layers", 5: "5 layers", 6: "6 layers" }}
                        onChange={(v) => edit((d) => (d.shell = Number(v)))}
                      />
                      <Choice
                        label="Nédélec"
                        help="Local second order adds detail on scatterer edges and faces. The mesh allowance depends on available memory."
                        value={p.hp && draft.adaptiveTarget ? "hp" : String(p.order ?? 1)}
                        choices={{ 1: "First order", 2: "Local second order", ...(draft.adaptiveTarget ? {hp:"Adaptive h/p"} : {}) }}
                        onChange={(v) =>
                          edit((d) => {
                            d.hp = v === "hp";
                            d.order = d.hp ? 1 : Number(v);
                            if ((d.hp || d.order === 2) && d.linearSolver === "auxiliary") d.linearSolver = "auto";
                            if (d.waveSteps) d.waveSteps = d.order === 2 ? 4 : 6.5;
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <Choice label="Ports" value={p.guidedMode ? "guided" : p.twoPort ? "both" : "tem"}
                        help="TEM uses electric and magnetic sidewalls. TE/TM uses conducting sidewalls and solves all propagating modes of each uniform end."
                        choices={{tem:"TEM", both:"TEM · two-port matrix", guided:"TE/TM · conducting walls"}}
                        onChange={choice => edit(d => {
                          d.twoPort = choice === "both";
                          if (choice !== "tem") d.pml = 0;
                          if (choice === "guided") d.guidedMode = 1;
                          else { delete d.guidedMode; delete d.modeMix; }
                        })} />
                      {p.guidedMode ? (
                        <>
                          <NumberBox label="Input mode" integer min={1} max={1200} value={p.guidedMode}
                            help="One watt total. Modes are sorted by decreasing propagation constant at the lower Z end. Use straight, uniform leads."
                            onChange={v => edit(d => { d.guidedMode = v; })} />
                          <Check label="Mix a second mode" value={!!p.modeMix}
                            onChange={enabled => edit(d => { d.modeMix = enabled ? {mode:d.guidedMode === 1 ? 2 : 1, amplitude:1, phase:0} : undefined; })} />
                          {p.modeMix && <>
                            <NumberBox label="Second mode" integer min={1} max={1200} value={p.modeMix.mode} onChange={v => edit(d => { d.modeMix!.mode=v; })} />
                            <NumberBox label="Amplitude ratio" min={0} max={100} value={p.modeMix.amplitude} onChange={v => edit(d => { d.modeMix!.amplitude=v; })} />
                            <NumberBox label="Relative phase" unit="°" min={-360} max={360} value={p.modeMix.phase} onChange={v => edit(d => { d.modeMix!.phase=v; })} />
                          </>}
                        </>
                      ) : p.twoPort ? (
                        <p>Matched ends · fields show the +Z launch. Both directions are solved.</p>
                      ) : <>
                      <Choice
                        label="Output"
                        help="Matched uses the input wave’s impedance. A perfectly matched layer (PML) absorbs outgoing waves beyond the +Z end. The number sets its thickness in mesh cells."
                        value={String(p.pml)}
                        choices={{ 0: "Matched", 4: "PML · 4", 8: "PML · 8", 12: "PML · 12", 16: "PML · 16" }}
                        onChange={(s) => edit((d) => {
                          d.pml = Number(s);
                          if (d.pml) delete d.twoPort;
                        })}
                      />
                      <p
                        tabIndex={0}
                        data-help="In a transverse electromagnetic (TEM) wave, both fields point across the guide. The walls at ±Y are perfect electric conductors. The walls at ±X are perfect magnetic conductors."
                      >
                        The wave travels along +Z. The electric field points along Y (1 V/m).
                      </p>
                      </>}
                      {powerNotice}
                    </>
                  )}
                </Group>
              )}

              {!p.transient && ["heat","joule"].includes(p.physics) && (
                <Group help="One uniform elastic material covers the full domain. The sink temperature is stress-free. One face is fixed. Small strains only. Larger models use matrix-free elasticity.">
                  <Check label="Thermal expansion" value={!!p.structural} onChange={enabled => edit(d => {
                    if (enabled) d.structural = {young: 70, poisson: 0.33, expansion: 23, clamp: "z_min"};
                    else delete d.structural;
                  })}/>
                  {p.structural && <>
                    <Choice label="Fixed face" value={p.structural.clamp} choices={{x_min:"−X",x_max:"+X",y_min:"−Y",y_max:"+Y",z_min:"−Z",z_max:"+Z"}} onChange={v => edit(d => d.structural!.clamp = v)}/>
                    <NumberBox label="Young’s modulus" unit="GPa" value={p.structural.young} onChange={v => edit(d => d.structural!.young = v)}/>
                    <NumberBox label="Poisson ratio" value={p.structural.poisson} onChange={v => edit(d => d.structural!.poisson = v)}/>
                    <NumberBox label="Expansion" unit="µm/(m·K)" value={p.structural.expansion} onChange={v => edit(d => d.structural!.expansion = v)}/>
                  </>}
                </Group>
              )}
              {p.physics === "joule" && p.feedback !== undefined && (
                <Group name="Resistivity">
                  <ResistivitySlope
                    value={p.feedback}
                    set={(value) =>
                      edit((d) => {
                        d.feedback = value;
                      })
                    }
                  />
                </Group>
              )}
              {contacts(p).includes("sink") && (
                <Group name="Heat generation" help="Set the heat released per unit volume in each region.">
                  {[-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))].map((i) => (
                    <NumberBox
                      key={i}
                      label={p.items[i]?.name ?? "Background"}
                      value={(p.items[i]?.mat ?? p.bg).q}
                      unit="W/m³"
                      onChange={(v) => edit((d) => ((d.items[i]?.mat ?? d.bg).q = v))}
                    />
                  ))}
                </Group>
              )}
              {!(wave && p.guidedMode) && <Group name="Solver settings">
                {!wave && !scattering && (
                  <>
                    <Choice
                      label="Compute"
                      help="Select the solver and hardware. Auto keeps double precision. Choose Metal explicitly on a Mac."
                      value={p.compute!}
                      choices={{
                        cpu: "CPU · CG",
                        direct: "CPU · LU",
                        auto: "Auto · CG",
                        metal: "Metal GPU",
                        cuda: "CUDA GPU",
                      }}
                      onChange={(v) => edit((d) => (d.compute = v as Volume["compute"]))}
                    />
                    <NumberBox
                      label="CPU workers"
                      help="Choose how many CPU workers can share assembly. A single source may use fewer workers."
                      value={p.workers!}
                      min={1}
                      max={64}
                      integer
                      onChange={(v) => edit((d) => (d.workers = v))}
                    />
                    <details className="computeGuide">
                      <summary>CPU vs GPU</summary>
                      <div className="computeBody">
                        <p>
                          <b>Multicore CPU</b> shares assembly across workers. A single source may use fewer than six.
                        </p>
                        <p>
                          <b>GPU</b> can help on large meshes. Apple Metal uses mixed precision. NVIDIA CUDA uses double
                          precision.
                        </p>
                        <p>
                          <b>Auto</b> keeps double precision. On a Mac, choose Metal to use the GPU.
                        </p>
                        <div className="computeSample">
                          <strong>Example · six sources</strong>
                          <div>
                            CPU · 6 workers <b>44.5 ms</b>
                          </div>
                          <div>
                            GPU · Metal <b>94.5 ms</b>
                          </div>
                          <small>13,824 nodes · Apple Silicon · median of three warm diffusion solves.</small>
                        </div>
                      </div>
                    </details>
                  </>
                )}
                {(wave || scattering) && (
                  <Choice
                    label="Linear solver"
                    value={p.linearSolver ?? "auto"}
                    choices={{ auto: "Automatic", direct: "Sparse LU", iterative: "GMRES", fgmres: "Flexible GMRES", matrix_free: "Matrix-free GMRES", ...(!scattering || (p.order ?? 1) === 1 ? { auxiliary: "Auxiliary GMRES · SciPy" } : {}) }}
                    onChange={(v) => edit((d) => (d.linearSolver = v as Volume["linearSolver"]))}
                  />
                )}
              </Group>}
            </>
          )}
          {mode === "Mesh" && (
            <>
              <Sizing
                adaptiveMetric={adaptiveMetric}
                p={p}
                edit={resizeMesh}
                checking={checkingSize || solving || (!mesh && !error)}
                notice={sizingNotice && { ...sizingNotice, message: <>{sizingNotice.message}{budgetHelp(sizingNotice.limit ?? "")}</> }}
                selected={quality === "wire" ? selected : -1}
                select={(i) => {
                  select(i);
                  qualityMode("wire");
                }}
                targets={mesh?.localTargets}
              />
              {adaptiveMetric && draft.adaptiveTarget && <Group help="Solve on up to four meshes, alternating local refinement and global checks. The target measures successive changes, not an absolute error bound.">
                <small>{draft.physics==="wave"?(draft.guidedMode ? "Reflected and transmitted power" : draft.twoPort ? "Full complex TEM matrix" : "Complex S11 and S21 · incident amplitude"):scattering?"Cross sections and energy balance":adaptiveMetric}</small>
                <AccuracyTarget value={draft.adaptiveTarget} onChange={target=>edit(d=>{d.adaptiveTarget=target;})}/>
                {!!draft.bisections?.length && <button onClick={()=>edit(d=>{d.bisections?.pop();})}>Coarsen one level</button>}
              </Group>}
              {scattering && <ResourcePanel p={p} mesh={mesh} edit={edit} />}
              {mesh?.solverPlan === "Matrix-free GMRES" && <div className="metric">Solver<b>{mesh.solverPlan}</b></div>}
              {mesh?.planningMiB && <div className="metric" data-help="Planning estimate including browser data and solver arrays. Actual memory depends on sparse fill, solver and the number of saved runs.">Estimated working memory<b>{mesh.planningMiB} MiB</b></div>}
              {mesh && !scattering && <div className="metric" data-help="Work per assembly pass relative to the Medium base grid, using actual fitted tetrahedra including absorbing layers. Solver time depends on conditioning and factorization.">
                Assembly vs. medium<b>{numeric(mesh.quality.total/(6*(wave ? 5*5*(20+p.pml) : largeScalarMesh(p) ? 24*18*16 : 16*12*10)),3)}×</b>
              </div>}
              {mesh && <MeshQuality model={draft} result={mesh} busy={checkingSize || solving || renderedPosition !== position}
                highlighted={figure?.flaggedCells.length}
                unavailable={wave || scattering ? "Use region sizing for wave and scattering meshes."
                  : quality !== "wire" ? "Choose Elements to see and refine poor cells."
                  : !figure?.flaggedCells.length ? "Choose Full mesh to see poor cells outside this view."
                  : meshBoundContacts ? "Replace triangle contacts with named boundaries before refining."
                  : (draft.bisections?.length ?? 0) >= 8 ? "Eight passes reached. Change the base mesh density to start again."
                  : undefined}
                refine={() => {
                  if (!figure?.flaggedCells.length) return;
                  const cells = figure.flaggedCells.slice();
                  if (cells.length > 1500) cells.sort((a, b) => mesh.ratios[a] - mesh.ratios[b]);
                  const model = structuredClone(draft);
                  (model.bisections ??= []).push({mesh: mesh.meshId, cells: cells.slice(0, 1500)});
                  void calculate(false, {sizing: {model}});
                }} />}
              {!mesh && error && !stage && <button onClick={() => calculate(false)}>Retry mesh</button>}
            </>
          )}
          {mode === "Study" && (
            <>
              <Study3 edit={edit} p={draft} study={study} setStudy={setStudy} />
              <ExperimentControls
                busy={solving}
                ready={!blocked}
                run={() => calculate(true)}
                variables={[
                  ...Object.entries(parameters(draft)).map(([key, [value, unit]]) => ({
                    key: key.startsWith("size")
                      ? draft.items[+key.slice(4)].name + " · size X (" + (+key.slice(4) + 1) + ")"
                      : key,
                    value,
                    unit,
                    set: (v: number) => {
                      try {
                        replace(variants(draft, { kind: "sweep", key, start: v, end: v, count: 2 })[0]);
                      } catch (e) {
                        fail((e as Error).message);
                      }
                    },
                  })),
                ]}
              />
              <Experiment
                base={draft}
                apply={(m) => {
                  if (m.format === 3) replace(m, selected);
                }}
              />
              {scattering && <ResourcePanel p={p} mesh={mesh} edit={edit} />}
              <Group name="Configurations" help="Keep and restore study inputs for this tab.">
                <div className="row">
                  <input
                    aria-label="Configuration name"
                    placeholder="Name"
                    value={configName}
                    maxLength={45}
                    onChange={(e) => titleConfig(e.target.value)}
                  />
                  <button
                    title="Keep study inputs"
                    disabled={configs.length >= 12 || !configName.trim()}
                    onClick={() => {
                      saveConfigs([...configs, { name: configName.trim(), project: draft, study }]);
                      titleConfig("");
                    }}
                  >
                    <Plus />
                  </button>
                </div>
                {configs.map((config, i) => (
                  <div className="config3" key={i}>
                    <button
                      title="Restore study inputs"
                      onClick={() => {
                        replace(config.project, -1);
                        setStudy(config.study);
                        setPicking(null);
                        hide([]);
                      }}
                    >
                      {config.name}
                      <small>{config.study.kind}</small>
                    </button>
                    <button title="Remove configuration" onClick={() => saveConfigs(configs.filter((_, k) => k !== i))}>
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </Group>
            </>
          )}
          {mode === "Results" && (
            <>
              {!run ? (
                <>
                  <p>Run a study to inspect fields and measurements.</p>
                </>
              ) : (
                <>
                  {run.data.refinement && <div className="adaptive-outcome" role="status"
                    data-help={run.data.refinement.quantity + " · Target " + run.data.refinement.tolerance + "% over two changes. See Checks for every mesh."}>
                    <strong>{run.data.refinement.reason}</strong>
                    <span>{run.data.refinement.history.length} meshes</span>
                    {run.data.refinement.history.at(-1)?.change!=null &&
                      <small>Last change {numeric(run.data.refinement.history.at(-1)!.change!,3)}%</small>}
                    <small>{(run.project.physics==="wave"?(run.project.guidedMode ? "Port powers" : run.project.twoPort ? "Full TEM matrix" : "S11 and S21"):run.data.refinement.quantity.replace(/ \([^)]+\)$/, ""))} · {run.data.refinement.tolerance}% target</small>
                  </div>}
                  {field && (
                    <ResultFields model={run.project} points={run.data.points} cells={run.data.cells}
                      label="3D field"
                      fields={run.data.fields}
                      run={run.id}
                      index={fieldIndex}
                      select={(next) => {
                        pick(next);
                        range(false);
                        logarithm(false);
                        if (view === "Streamlines" && !run.data.fields[next].vectors) show("Slice");
                      }}
                      field={field}
                      min={min}
                      max={max}
                    />
                  )}
                {view === "Clip" && <Group>
                  <Check label="Clipping box" value={boxed}
                    help="Trim both ends of each axis. The six faces sample the field inside the retained box."
                    onChange={enabled=>setBounds(enabled ? [[-.35,-.35,-.35],[.35,.35,.35]] : undefined)}/>
                  {bounds && <CropControl bounds={bounds} size={p.size} set={setBounds}/>}
                </Group>}
                  {run.data.spectrumReading && <div className="reading" data-help="Apparent Q uses the sampled center wavelength divided by the interpolated half-depth width relative to the endpoint average. Repeat with finer spacing.">
                    <small>{run.data.spectrumReading.metric} · sweep</small><br/>
                    {typeof run.data.spectrumReading.estimate==="string" ? run.data.spectrumReading.estimate :
                      <>{run.data.spectrumReading.estimate.minimum?"Dip":"Peak"} · λ ≈ {numeric(run.data.spectrumReading.estimate.center)} nm · Q ≈ {numeric(run.data.spectrumReading.estimate.q,3)}
                      <br/>Width ≈ {numeric(run.data.spectrumReading.estimate.width,4)} nm</>}
                  </div>}
                  {field && <MeasurementSummary data={run.data} field={field}/>}
                  <section className="capture">
                    {keptId ? <>
                      <div className="spread">
                        <span>Reference · Run {keptId}</span>
                        <button title="Clear reference" onClick={() => {
                          pin(0, run.id);
                          if (refId === keptId) compareTo(0);
                        }}><Trash2 /></button>
                      </div>
                      {keptId !== run.id && <button className="replace" onClick={() => {
                        pin(run.id, run.id);
                        compareTo(0);
                      }}>Replace with run {run.id}</button>}
                    </> : <button className="outline" onClick={() => pin(run.id, run.id)}>
                      <Camera /> Keep as reference
                    </button>}
                  </section>
                  {stale && (
                    <div className="stale3">
                      Viewing saved inputs{" "}
                      <button
                        onClick={() => {
                          replace(run.project, -1);
                          go("Geometry");
                        }}
                      >
                        Restore
                      </button>
                    </div>
                  )}
                  {runs.length > 1 && (
                    <Choice
                      label="Compare with"
                      value={String(refId)}
                      choices={{
                        0: "None",
                        ...Object.fromEntries(
                          runs.filter((r) => r !== run).map((o) => [o.id, "#" + o.id + " · " + o.time]),
                        ),
                      }}
                      onChange={(v) => {
                        compareTo(+v);split(false);
                        paired(true);
                        range(false);
                        if (view === "Streamlines" || view==="Deformation") show("Slice");
                      }}
                    />
                  )}
                  {reference && (companion || delta || relative) && (
                    <Choice
                      label="Comparison"
                      value={pair ? swipe?"swipe":"pair" : relative ? "percent" : "diff"}
                      choices={{ pair: "Side by side", swipe:"Swipe", diff: "Subtract", percent: "Δ / peak |ref| (%)" }}
                      onChange={(v) => {
                        paired(v === "pair"||v==="swipe");split(v==="swipe");
                        percent(v === "percent");
                        range(false);
                        logarithm(false);
                      }}
                    />
                  )}
                  {reference && !companion && !delta && (
                    <p className="warn">
                      Use matching fields and domains, with a nonzero reference for percentages. Showing original.
                    </p>
                  )}
                  {result?.fields.length ? (
                    <>
                        {field && min === max && (
                          <p className="warn">{view === "Slice" ? "Constant field." : "Constant field. Use Slice."}</p>
                        )}

                      <section className="reading3">
                        <details className="diagnostics">
                        <summary>Solver details</summary>
                        <div className="metric">
                          Solved at<b>{run.time}</b>
                        </div>
                        {result.resources?.elapsedSeconds !== undefined && (
                          <div className="metric">
                            Solve time<b>{numeric(result.resources.elapsedSeconds, 3)} s</b>
                          </div>
                        )}
                        {result.studySeconds !== undefined && (
                          <div className="metric">
                            Study time<b>{numeric(result.studySeconds, 3)} s</b>
                          </div>
                        )}
                        {result.electricResidual !== undefined && (
                          <div className="metric">
                            Free-node imbalance
                            <b>
                              {result.electricResidual.toExponential(2)} {p.physics === "static" ? "C" : "A"}
                            </b>
                          </div>
                        )}
                        {result.heatImbalance !== undefined && (
                          <div className="metric">
                            Heat imbalance<b>{result.heatImbalance.toPrecision(3)}%</b>
                          </div>
                        )}
                        {result.couplingDefects && (
                          <div className="metric" data-help="Largest index update at each Maxwell solve. Feedback stops at 10⁻⁷.">
                            Index updates<b style={{overflowWrap:"anywhere"}}>{result.couplingDefects.map(value => value.toExponential(1)).join(" → ")}</b>
                          </div>
                        )}
                        {result.thermalResidual !== undefined && (
                          <div className="metric">
                            Heat residual<b>{result.thermalResidual.toExponential(2)} W</b>
                          </div>
                        )}
                        {result.peakBytes && (
                          <div className="metric">
                            Worker lifetime peak<b>{Math.ceil(result.peakBytes / 1048576).toLocaleString()} MiB</b>
                          </div>
                        )}
                        {result.linearSolve && (
                          <p>
                            {["iterative", "fgmres", "matrix_free", "auxiliary"].includes(result.linearSolve.method)
                              ? (result.linearSolve.method === "fgmres" ? "FGMRES" : result.linearSolve.method === "auxiliary" ? "Auxiliary GMRES" : result.linearSolve.method === "matrix_free" ? "Matrix-free GMRES" : "GMRES") +
                                " · " +
                                result.linearSolve.iterations +
                                " iterations"
                              : result.linearSolve.method === "zero"
                                ? "Zero source"
                                : "Sparse LU"}
                          </p>
                        )}
                        {result.reusedThermalSystem && <div>Reused thermal system</div>}
                        {result.compute && <div>Compute · {result.compute}</div>}
                        </details>
                        {result.linearSolve?.warnings?.map(message=><p key={message} role="status">{message}</p>)}
                        {result.modal && (
                          <Group name="Outgoing modes" help="Each row shows the amplitude in square root watts and phase in degrees for a 1 W total input. Mode numbers restart at each port.">
                            {result.modal.outgoing.map(([re, im], i) => {
                              const split = result.modal!.left;
                              return <div key={i} className="metric">
                                <span>{i < split ? "Reflected" : "Transmitted"} {i < split ? i+1 : i-split+1}</span>
                                <b>{numeric(Math.hypot(re,im),5)} √W · {numeric(Math.atan2(im,re)*180/Math.PI,4)}°</b>
                              </div>;
                            })}
                          </Group>
                        )}
                        {result.metrics.filter(([key])=>!(field?.name==="Temperature" && ["Peak temperature (K)","Peak over time (K)"].includes(key))).map(([key, value]) => {
                          const baseline = reference?.data.metrics.find(([name]) => name === key)?.[1];
                          const unit = key.match(/\(([^)]+)\)$/)?.[1] ?? "";
                          const change = baseline === undefined ? undefined : value - baseline;
                          return (
                          <div className="metric" key={key}>
                            {key.replace(/ \([^)]+\)$/, "")}
                            <b>{formatQuantity(value,unit,6)}
                              {change !== undefined && <small className="metric-delta"
                                data-help={"Current minus run #" + reference!.id + " · Reference " + formatQuantity(baseline!,unit,6)}>
                                Δ {change > 0 ? "+" : ""}{formatQuantity(change,unit,5)}
                              </small>}
                            </b>
                          </div>
                        )})}
                        {wave && result.ports && (
                          <>
                            <div className="metric" tabIndex={0} data-help="Sum of the reflected and transmitted fractions of input power in the transverse electromagnetic (TEM) mode, |S₁₁|² + |S₂₁|².">
                              Reflected + transmitted<b>{numeric(balance, 6)}</b>
                            </div>
                            {powerNotice}
                          </>
                        )}
                      </section>
                      {result.farField && (
                        <Group name="Far field · µm²/sr" help="Check mesh convergence in Study. Vary PML thickness separately.">
                          <FarPattern rows={result.farField} angles={p.angles} elliptical={!!p.ellipticity} />
                          <button
                            className="soft"
                            onClick={() =>
                              download(
                                [
                                  "sx,sy,sz,differential_um2_per_sr,weight_sr",
                                  ...result.farField!.map((row) => row.join(",")),
                                ].join("\n"),
                                p.name + "-far-field.csv",
                              )
                            }
                          >
                            Export angular data
                          </button>
                        </Group>
                      )}
                      {run.data.optimization && <SampledDesign data={run.data.optimization} selected={run.id} available={runs.map(r=>r.id)} open={id=>displayRun(runs.find(r=>r.id===id)!)}/>}
                      <Convergence runs={runs} run={run} />
                      {report.length > 0 && (
                        <Group name="Study series">
                          {report.map((line, i) => (
                            <p key={i}>{line}</p>
                          ))}
                        </Group>
                      )}
                      <ModelEquations model={p} />
                      <section className="measure3">
                        <button
                          className="fields-export"
                          onClick={() => download(JSON.stringify({ project: p, ...result }), p.name + "-fields.json")}
                        >
                          <Download />
                          Export fields
                        </button>
                      </section>
                    </>
                  ) : null}
                </>
              )}
            </>
          )}
        </aside>
        <PanelDivider panel="volume-panel" mode={mode} collapsed={expanded} toggle={()=>toggleLeft(!left)}
          resize={(e) => {
            const el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            el.onpointermove = (ev) =>
              width(Math.max(255, Math.min(460, innerWidth > 800 ? innerWidth - ev.clientX : ev.clientX)));
            el.onlostpointercapture = () => (el.onpointermove = null);
          }}
        />
        <section className="v-center">
          <StudioTools target={mode === "Geometry" || mode === "Mesh" ? toolbar : null}>
          <div className="v-tools" data-results={mode==="Results" || undefined} hidden={!hasTools || (mode==="Geometry"&&presentation)}>
            {mode === "Geometry" && (
              <fieldset className="cad-tools" disabled={presentation}>
                {(["select", "translate", "scale", "rotate"] as const).map((t, i) => {
                  if (i > 0 && (!current || multi >= 0 || (i === 3 && !["box", "extrusion"].includes(current.kind)))) return null;
                  const Icon = [MousePointer2, Move3d, Scaling, RotateCw][i];
                  return (
                    <button
                      key={t}
                      aria-label={["Select", "Move", "Scale", "Rotate Z"][i]}
                      data-help={
                        [
                          "Hide the handles. Select a solid to show its move arrows. Shift-click a second layer to combine.",
                          "Drag an arrow to move. Alt-drag to copy. Click a highlighted face, then drag it to resize.",
                          "Drag a handle or double-click a dimension to type its size.",
                          "Rotate a box or extrusion around the z axis.",
                        ][i]
                      }
                      aria-pressed={!measuring&&tool === t}
                      onClick={() => {measure(false);changeTool(t)}}
                    >
                      <Icon />
                      {["Select", "Move", "Scale", "Rotate Z"][i]}
                    </button>
                  );
                })}
                <button
                  aria-pressed={snap}
                  data-help="Align centres and bounding faces with other solids or the domain. Snap measurements to box corners and edge midpoints."
                  onClick={() => snapping(!snap)}
                >
                  <Magnet />
                  Snap
                </button>
                <button aria-pressed={measuring} data-help="Pick two points for distance. A third gives the angle at the second point and triangle area. Escape ends measurement."
                  onClick={()=>measure(!measuring)}><Ruler/>Measure</button>
                {!!draft.items.length && <button data-help="Check overlapping parts and export STEP. Requires the optional CAD extra." onClick={()=>showAssembly(true)}><Box/>Assembly</button>}
              </fieldset>
            )}
            {boundaries && (
              <span>Assign {contactNames[activeContact].toLowerCase()} · {layers[scope - 1]?.name ?? "Domain"}</span>
            )}
            {mode === "Mesh" &&
              (Object.keys(meshDisplays) as (keyof typeof meshDisplays)[]).map((key) => (
                <button key={key} aria-pressed={quality === key} onClick={() => qualityMode(key)}>
                  {meshDisplays[key]}
                </button>
              ))}
            {mode === "Results" &&
              field && <div className="result-group view-choices" role="group" aria-label="Field view">{views
                .slice(2)
                .filter((v) => (v !== "Deformation" || (motion && !reference)) && (v !== "Surface" || !!p.items.length) && (v !== "Streamlines" || (flow && !reference)))
                .map((v) => {
                  const [Icon,help] = fieldViews[v];
                  return (
                  <button
                    key={v} aria-label={v} data-help={help}
                    aria-pressed={view === v}
                    onClick={() => {
                      if (v==="Deformation") {
                        pick(result!.fields.findIndex(f=>f.name==="Displacement"));
                        range(false);
                        logarithm(false);
                      }
                      if (v === "Streamlines" && !field.vectors) {
                        const vector = wave
                          ? (result!.fields.find((f) => f.name === "Power flow" && f.vectors) ?? flow)
                          : flow;
                        pick(result!.fields.indexOf(vector!));
                        range(false);
                        logarithm(false);
                      }
                      show(v);
                    }}
                  >
                    <Icon/><span>{v}</span>
                  </button>
                  );
                })}</div>}
              {mode==="Results" && viewing && view==="Slice" && !options.cross && <button aria-label="Measure slice region" data-help="Drag a rectangle across the 3D slice to calculate area, mean and integral."
                aria-pressed={areaTool} onClick={()=>{selectArea(!areaTool);setPlacingProbe(false);traceSegment([])}}><ScanLine/></button>}
            <span className="grow" />
            {viewing && (
              <button
                className="plot-trigger"
                popoverTarget="plot-settings"
                aria-label="Plot settings"
                data-help="Adjust the color scale and options for this view."
              >
                <SlidersHorizontal />
              </button>
            )}
          </div>
          </StudioTools>
          {mode==="Geometry"&&presentation&&<div className="display-tools">
            <Choice label="Style" choices={{Presentation:"Presentation",Publication:"Publication"}} value={displayStyle} onChange={setDisplayStyle}/>
            {layers.length>1&&<label>Explode<input type="range" min={0} max={1} step={.01} value={spread} onChange={e=>separate(+e.target.value)}/></label>}
            <label>Opacity<input type="range" min={.1} max={1} step={.01} value={opacity} onChange={e=>fade(+e.target.value)}/></label>
            <label>Cut Z<input type="range" min={0} max={1} step={.01} value={cut} onChange={e=>clip(+e.target.value)}/></label>
          </div>}
          {viewing && (
            <div popover="auto" role="dialog" aria-label="Plot settings" id="plot-settings">
              <div className="spread">
                <strong>Plot settings</strong>
                <button popoverTarget="plot-settings" popoverTargetAction="hide" aria-label="Close plot settings">
                  <X />
                </button>
              </div>
              <div className="group">
                {!signed && (
                  <label>
                    Color scale
                    <select
                      aria-label="Color scale"
                      value={options.palette}
                      onChange={(e) => configure({ ...options, palette: e.target.value })}
                    >
                      {["Auto", ...Object.keys(palettes)].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                )}
                {view !== "Streamlines" && view !== "Deformation" && min < max && <label>Domain maximum
                  <input type="checkbox" checked={options.showMax??view==="Surface"} onChange={e=>configure({...options,showMax:e.target.checked})}/>
                </label>}
                {imaginary && <label>Phase · {phase}°<input aria-label="Phase angle" type="range" min="0" max="359" value={phase}
                    onChange={event=>{playPhase(false);setPhase(+event.target.value)}}/></label>}
                {view === "Slice" && <>
                  {!companion && <label data-help="Inspect the same cutting plane face-on. Shift-drag to move both views.">
                    Linked section<input type="checkbox" checked={!!options.linked} onChange={e=>configure({...options,linked:e.target.checked})}/>
                  </label>}
                  {method !== "raw" && <label>Isolines<input type="checkbox" checked={isolines} onChange={e=>configure({...options,isolines:e.target.checked})}/></label>}
                  {isolines && <label>Label isolines<input type="checkbox" checked={!!options.contourLabels} onChange={e=>configure({...options,contourLabels:e.target.checked})}/></label>}
                  {flow && (!delta || pair) && <label>{flow.name} lines<input type="checkbox" checked={!!options.sliceFlow} onChange={e=>configure({...options,sliceFlow:e.target.checked})}/></label>}
                </>}
                {view === "Streamlines" && <>
                  {field?.name==="Electric field" && <>
                    <Check label="Trace positive charges" value={!!options.mobility}
                      help="Steady drift from seeds at mobility × field. No inertia, diffusion or space charge. Playback is rescaled."
                      onChange={enabled=>configure({...options,mobility:enabled?1e-4:undefined})}/>
                    {options.mobility && <NumberBox label="Mobility" unit="m²/(V s)" fixedUnit min={1e-12} max={1e4} value={options.mobility}
                      onChange={mobility=>configure({...options,mobility})}/>}
                  </>}
                  {!(options.mobility && field?.name==="Electric field") && <label data-help="Moving markers show direction only. Their speed has no physical meaning.">Animate direction
                    <input type="checkbox" checked={!!options.animate} onChange={e=>configure({...options,animate:e.target.checked})}/>
                  </label>}
                </>}
                {view==="Isosurface" && <label data-help="Display two neighboring transparent surfaces around the measured level. Volume statistics use the center threshold.">Three levels<input type="checkbox" checked={!!options.nestedLevels} onChange={e=>configure({...options,nestedLevels:e.target.checked})}/></label>}
                {["Slice","Streamlines","Isosurface"].includes(view) && options.ghost && p.items.length>0 && <label>Shell opacity
                  <input aria-label="Shell opacity" type="range" min={0.01} max={0.95} step={0.01} value={options.shellOpacity??(view==="Streamlines" ? 0.18 : 0.16)} onChange={event=>configure({...options,shellOpacity:+event.target.value})}/>
                </label>}
                {["Streamlines","Isosurface"].includes(view) && <label>Transparent solids<input type="checkbox" checked={!!options.ghost} onChange={e=>configure({...options,ghost:e.target.checked})}/></label>}
                {hasLines && !!probes.length && <label data-help="Trace in both directions from each saved probe instead of a uniform seed grid.">
                  Seed at probes<input type="checkbox" checked={seeded} onChange={e=>configure({...options,probeSeeds:e.target.checked})}/>
                </label>}
                {hasLines && !seeded &&
                  <Choice label="Line density" choices={{4:"Low",6:"Medium",9:"High"}} value={String(options.density??6)}
                    onChange={v=>configure({...options,density:+v})}/>}
                {view === "Surface" && !field?.corner && surface && p.items.length === 1 && (
                  <button
                    aria-pressed={options.local}
                    onClick={() => configure({ ...options, local: !options.local })}
                    title="Fit color limits to interpolated surface values"
                  >
                    Surface range
                  </button>
                )}
                {view === "Surface" && flow && (!delta || pair) && (
                  <button
                    aria-pressed={options.paths}
                    title={flow.name + " streamlines"}
                    onClick={() => configure({ ...options, paths: !options.paths })}
                  >
                    <Waypoints />
                    {flow.name} lines
                  </button>
                )}
                {supportsSampling && !diagnostic && field.cellValues && (
                  <Choice
                    label="Sampling"
                    value={method}
                    choices={{
                      ...(quadratic ? { quadratic: "Quadratic · by material" } : {}),
                      material: "By material",
                      raw: "Raw elements",
                      nodal: "Smooth across all",
                    }}
                    onChange={(value) => {
                      setSampling(value);
                      range(false);
                      logarithm(false);
                    }}
                  />
                )}
                {supportsSampling && delta && !pair && rawField?.cellValues && <p>Subtract compares nodal averages.</p>}
                {view === "Slice" && (
                  <>
                    <label>
                      Three planes
                      <input
                        type="checkbox"
                        checked={options.cross}
                        disabled={!!options.normal}
                        onChange={(e) => configure({ ...options, cross: e.target.checked })}
                      />
                    </label>
                    {field.vectors && (
                      <Choice
                        label="Direction arrows"
                        value={String(options.arrows)}
                        choices={{ 0: "Off", 6: "Sparse", 12: "Normal", 18: "Dense" }}
                        onChange={(v) => configure({ ...options, arrows: +v })}
                      />
                    )}
                  </>
                )}
                {!boxed && ["Slice", "Clip","Volume"].includes(view) && (
                  <PlaneControl
                    normal={options.normal}
                    set={(normal) => configure({ ...options, normal, cross: false })}
                  />
                )}
                {["Slice", "Clip"].includes(view) && (
                  <>
                    {view === "Slice" && (
                      <label className="check">
                        Transparent solids
                        <input
                          type="checkbox"
                          checked={!!options.ghost}
                          onChange={(event) => configure({ ...options, ghost: event.target.checked })}
                        />
                      </label>
                    )}
                    <label>
                      Mesh overlay
                      <input
                        type="checkbox"
                        checked={options.overlay}
                        onChange={(e) => configure({ ...options, overlay: e.target.checked })}
                      />
                    </label>
                  </>
                )}
                {min > 0 && !signed && (
                  <label>
                    Log colors
                    <input type="checkbox" checked={useLog} disabled={!!extent && extent[0]<=0} onChange={(e) => logarithm(e.target.checked)} />
                  </label>
                )}
              </div>
            </div>
          )}
          <div
            ref={canvas}
            className="v-canvas"
            onPointerDownCapture={e => {
              if (boxed || !(e.shiftKey || e.altKey) || e.button !== 0 || !(["Clip","Slice"].includes(view) || view==="Volume" && (e.altKey || cutNormal)) || !(e.target as Element).closest(".plots3")) return;
              e.stopPropagation();
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);
              const start = e.clientY;
              const n = options.normal ?? [0,1,2].map(i=>Number(i===axis));
              const elevation = Math.asin(Math.max(-1,Math.min(1,n[2])));
              const azimuth = Math.atan2(n[1],n[0]);
              el.onpointermove = event => {
                if (event.pointerId !== e.pointerId) return;
                if (e.altKey) {
                  const az = azimuth+(event.clientX-e.clientX)*2*Math.PI/el.clientWidth;
                  const tilt = Math.max(-Math.PI/2,Math.min(Math.PI/2,elevation+(start-event.clientY)*Math.PI/el.clientHeight));
                  configure({...options, cross:false, normal:[Math.cos(az)*Math.cos(tilt),Math.sin(az)*Math.cos(tilt),Math.sin(tilt)]});
                } else move(Math.max(view === "Clip" ? .001 : 0, Math.min(1, position + (start-event.clientY)/el.clientHeight)));
              };
              el.onlostpointercapture = () => {el.onpointermove=null;el.onlostpointercapture=null;};
            }}
            data-help={
              areaTool?"Drag diagonally across the 3D slice to measure a region.":measuring?"Pick two points for distance, then a third for angle and area. Escape ends measurement.":
              mode==="Physics"&&!wave&&!scattering&&!p.equations&&!boundaries?"Right-click a solid or a domain face to assign a boundary condition.":
              view !== "Solids"
                ? placingProbe ? "Click to place a point or drag a line for a profile. Escape cancels." : !boxed && ["Slice","Clip","Volume"].includes(view) ? "Shift-drag to move the plane. Option-drag (Alt on Windows) to rotate it." : undefined
                : boundaries
                  ? faceMode === "triangles"
                    ? "Click a triangle. Shift-click to add or remove triangles."
                    : faceMode === "flat"
                      ? "Click a flat face in the model."
                      : faceMode === "surface"
                        ? "The highlighted surface follows the solid when you remesh."
                        : "Choose how much of the region to select."
                  : mode === "Materials"
                    ? "Select a solid to assign a material. Drag to orbit and scroll to zoom."
                    : mode === "Geometry"
                      ? current
                        ? current.kind === "box" && !current.angle
                          ? "Drag an arrow to move. Click a face, then drag it to resize. Shift-drag a face to add a pad."
                          : "Drag an arrow to move. Command-click for Scale handles (Ctrl on Windows or Linux)."
                        : "Click a highlighted face, then drag it to resize. Drag empty space to orbit."
                      : undefined
            }
          >
            {!webgl ? (
              <p>Enable WebGL 2 for 3D rendering. Solves and exports remain available.</p>
            ) : cad ? (
              <Cad
                preview={(i,body)=>designListener.current?.(body ? {...draft,items:draft.items.map((s,k)=>k===i?body:s)} : undefined)}
                p={draft}
                r={mode==="Physics" || (mode!=="Geometry" && p.items.some(s=>s.op!=="layer")) ? mesh : null}
                mode={mode}
                selected={selected}
                hidden={hidden}
                light={light}
                tool={tool}
                snap={snap}
                rig={rig}
                appearance={appearance}
                measuring={measuring&&mode==="Geometry"}
                assign={(target,x,y)=>assignSurface({target,x:Math.max(0,Math.min(x,innerWidth-220)),y:Math.max(0,Math.min(y,innerHeight-172))})}
                presentation={mode==="Geometry" && presentation}
                grid={gridVisible && !(mode==="Geometry" && presentation)}
                frame={options.frame}
                contact={activeContact}
                scope={boundaries && (scope > 0 || faceMode === "triangles") ? scope : -1}
                method={faceMode}
                choose={choose}
                editContacts={key => { chooseContact(key); setPicking(null); setEditingFaces(true); }}
                insert={body => {
                  if (draft.items.length < 24) edit(d => d.items.push(body),draft.items.length);
                }}
                commit={(i, s) => edit((d) => (d.items[i] = s), i)}
                menu={(id, x, y) => {
                  choose(id);
                  menu([Math.min(x, innerWidth - 190), Math.min(y, innerHeight - 175)]);
                }}
                mark={boundaries && (faceMode === "flat" || faceMode === "triangles") ? mark : undefined}
              />
            ) : figure ? (
              <div className={otherPlot && swipe?"plots3 swiping":otherPlot || linked ? "plots3 twin" : "plots3"} data-probing={placingProbe||areaTool}>
                {otherPlot && swipe && <Swipe/>}
                {view==="Streamlines" && result && field && !otherPlot
                  ? <FlowScene rig={rig} figure={figure} data={result} options={options} size={p.size} light={light} unit={field.unit} log={useLog} probes={probes}/>
                  : <div>
                  {otherPlot && <strong>#{runId}{timeline && " · " + numeric(timeline.duration * frame / lastFrame) + " ns"}</strong>}
                  <SceneView
                    fig={figure}
                    deformation={view==="Deformation" && motion ? {vectors:motion,factor:trueScale?1:amplification,playing:cycling}:undefined}
                    rig={rig}
                    interaction={viewing?{
                      region:point=>{
                        if(!result)return "";
                        const hit=locate(result,point);
                        return hit?layers[result.labels[hit.cell]-1]?.name??"Background":"";
                      },
                      outline:inspectionLine,
                      move:(i,point)=>setProbes(old=>old.map((v,k)=>i===k?point:v)),
                      draw:areaTool ? (a,b,done)=>{
                        outline(a===b?null:[a,b]);
                        if(done){selectArea(false);openDrawer("Integrals")}
                      }:placingProbe?(a,b,done)=>{
                        if(!done){traceSegment(a===b?[]:[a,b]);return}
                        traceSegment([]);
                        if(Math.hypot(...a.map((v,k)=>v-b[k]))<Math.max(...p.size)*.002)inspect(b);
                        else {openDrawer("Profile");setPlacingProbe(false);setProbes(old=>[...old,a,b].slice(-12))}
                      }:undefined,
                    }:undefined}
                    click={({ x, y, z, data }) => {
                      if(viewing && result && !placingProbe && !areaTool && data?.type!=="lines"){
                        const hit=locate(result,[x,y,z]);
                        if(hit){
                          const id=result.labels[hit.cell];
                          changeSavedRegion({run:runId,region:id});
                          if(drawer!=="Probes")openDrawer("Integrals");
                        }
                        return;
                      }
                      if (mode === "Mesh" && typeof data?.meta === "number") {
                        choose(data.meta);
                        return;
                      }
                      if (
                        viewing && placingProbe &&
                        typeof z === "number" &&
                        [x, y, z].every(Number.isFinite) &&
                        data?.type !== "lines"
                      ) {
                        inspect([x, y, z]);
                      }
                    }}
                  />
                </div>}
                {linked && <SectionMap domain={p.size} figure={figure} axis={axis} normal={options.normal}
                  probes={probes} place={placingProbe ? inspect : undefined}
                  overlay={options.overlay} contours={isolines} log={useLog}/>}
                {otherPlot && (
                  <div>
                    <strong>#{refId}{refTime !== undefined && " · " + numeric(refTime) + " ns"}</strong>
                    <SceneView comparison
                      fig={otherPlot}
                      rig={rig}
                      click={({ x, y, z, data }) => {
                        if (placingProbe && typeof z === "number" && [x, y, z].every(Number.isFinite) && data?.type !== "lines") {
                          inspect([x, y, z]);
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            ) : (
              <p>
                {error
                  ? "Adjust the model to rebuild the mesh."
                  : stage ||
                    (mode === "Results" && !run ? "Choose Solve to compute the first solution." : "Updating geometry")}
              </p>
            )}
            {viewing && !boxed && (view==="Clip" || view==="Slice") && <button className="plane-grip"
              role="slider" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={+(100*position).toFixed(2)} aria-valuetext={numeric(figure?.plane??0,5)+" µm"} aria-label="Drag cutting plane" data-help="Drag vertically to move the plane. Use arrow keys for fine steps or Shift + arrow for 5%."
              style={{top:(85-position*65)+"%"}}
              onKeyDown={e=>{
                if(e.key==="ArrowUp"||e.key==="ArrowDown"){
                  e.preventDefault();
                  move(Math.max(view==="Clip"?.001:0,Math.min(1,position+(e.key==="ArrowUp"?1:-1)*(e.shiftKey?.05:.001))));
                }
              }}
              onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={e=>{
                if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
                const rect=e.currentTarget.parentElement!.getBoundingClientRect();
                move(Math.max(view==="Clip"?.001:0,Math.min(1,(.85-(e.clientY-rect.top)/rect.height)/.65)));
              }}>↕</button>}
            {viewing && field && figure && <ScaleRange key={fieldIndex}
              values={method==="raw" && field.cellValues ? field.cellValues : method==="quadratic" && field.quadratic ? field.quadratic : field.values}
              reference={companion?.values} low={figure.bottom} high={figure.top} palette={figure.palette}
              unit={field.unit} log={useLog} reset={()=>range(false)} manual={manual}
              set={([a,b])=>{range(true);lower(a);upper(b);}}/>}
            {(figure || cad) && webgl && (
              <>
                {viewing && (view === "Surface" || view === "Streamlines") && (
                  <div className="view-corner result-caption">
                    <span>
                      {view === "Surface"
                        ? field.corner
                          ? "Fitted faces · " + field.unit
                          : "Interpolated on boundary"
                        : options.mobility && field.name==="Electric field" ? "Drift window · "+formatQuantity(figure!.trajectories.reduce((max,t)=>Math.max(max,t.seconds?.at(-1)??0),0),"s",4) : options.animate ? "Direction markers · illustrative speed" : "Interpolated trajectories"}
                    </span>
                  </div>
                )}
                <div className="viewport-tools" role="group" aria-label="Viewport controls">
                  {cameraButtons.map((key) => (
                    <button
                      key={key}
                      data-axis={key}
                      aria-label={key === "iso" ? "Reset isometric view" : "Look along " + key}
                      onClick={() => rig.focus(key)}
                    >
                      {key === "iso" ? <Orbit /> : key.toUpperCase()}
                    </button>
                  ))}
                <span className="view-separator"/>
                  {mode==="Geometry" && <button aria-label="Presentation view" aria-pressed={presentation}
                    data-help="Orbit and export shaded geometry without handles, edges or axes. Switch off to edit."
                    onClick={()=>{measure(false);present(!presentation)}}><Aperture/></button>}
                  <button
                    disabled={mode==="Geometry" && presentation}
                    aria-label="Axes and grid"
                    aria-pressed={gridVisible}
                    onClick={() => mode === "Geometry" ? setDesignGrid(!gridVisible) : configure({ ...options, [viewing?"resultGrid":"grid"]: !gridVisible })}
                  >
                    <Grid3X3 />
                  </button>
                  <button
                    disabled={mode==="Geometry" && presentation}
                    aria-label="Domain frame"
                    aria-pressed={options.frame}
                    onClick={() => configure({ ...options, frame: !options.frame })}
                  >
                    <Scan />
                  </button>
                  <button
                    aria-label="Download plot as PNG"
                    disabled={view==="Deformation" && cycling}
                    data-help={view==="Deformation" && cycling ? "Stop playback to export the solved displacement." : "Export the plot with its current orientation and color scale."}
                    onClick={async () => {
                      const design = canvas.current?.querySelector<HTMLCanvasElement>(".cad canvas");
                      if (design) {
                        const a = document.createElement("a");
                        a.href = captureScene(design,appearance.paper?3000:2160).toDataURL();
                        a.download = p.name + ".png";
                        a.click();
                        return;
                      }
                      if (figure)
                        try {
                          const plot = new Image();
                          plot.src = await captureVolume(3600,2520,light);
                          await plot.decode();
                          const sheet = document.createElement("canvas");
                          sheet.width = 3600;
                          sheet.height = 2700;
                          const pen = sheet.getContext("2d")!;
                          pen.fillStyle = light ? "#ffffff" : "#101a28";
                          pen.fillRect(0, 0, sheet.width, sheet.height);
                          pen.scale(2, 2);
                          pen.fillStyle = light ? "#152535" : "#e0eaf8";
                          pen.font = "600 30px system-ui";
                          pen.fillText(p.name + "  ·  " + (boxed ? "Clipping box" : view), 42, 48, 1650);
                          pen.font = "22px system-ui";
                          pen.fillStyle = light ? "#435972" : "#a8c6df";
                          const quantity = viewing ? field.name + " (" + field.unit + ")" : p.size.join(" × ") + " µm";
                          const extra = view==="Deformation" ? " · Displacement ×"+numeric(trueScale?1:amplification,4)
                            : timeline ? " · "+numeric(timeline.duration*frame/lastFrame,6)+" ns"
                            : view === "Surface" && options.paths && flow ? "  ·  " + flow.name + " lines" : "";
                          pen.fillText(
                            (p.equations ? "Custom equations" : physicsChoices[activePhysics(p)]) +
                              "  ·  " +
                              quantity +
                              extra,
                            42,
                            85,
                            1650,
                          );
                          pen.drawImage(plot, 0, 90, 1800, 1260);
                          const anchor = document.createElement("a");
                          anchor.href = sheet.toDataURL("image/png");
                          anchor.download = p.name + "-" + view + ".png";
                          anchor.click();
                        } catch {
                          fail("Could not export this plot.");
                        }
                    }}
                  >
                    <Camera />
                  </button>
                </div>
              </>
            )}
          </div>
          {viewing && run?.data.timeline && (timeline ?
            <Timeline key={run.id} volume light={light} title={p.name+" · "+field?.name+" ("+field?.unit+")"} duration={timeline.duration} last={lastFrame} index={frame} seek={seek}/> :
            <small className="time-final">Final state · {numeric(run.data.timeline.duration)} ns</small>)}
          <div className="v-controls" data-mesh={view === "Mesh" || undefined} hidden={view === "Solids" || ((view === "Surface" || view==="Streamlines" && seeded) && !expanded)}>
            {expanded && viewing && (
              <Options
                label="3D field"
                value={fieldIndex}
                onPick={(nextValue) => {
                  pick(+nextValue);
                  range(false);
                  logarithm(false);
                }}
              >
                {result!.fields.map((f, i) => (
                  <option key={i} value={i} disabled={view === "Streamlines" && !f.vectors}>
                    {f.name} · {f.unit}
                  </option>
                ))}
              </Options>
            )}
            {view === "Mesh" &&
              (p.items.length ? ["Full mesh", "Solids", "Section"] : ["Full mesh", "Section"]).map((name) => (
                <button
                  key={name}
                  aria-pressed={meshView === name}
                  onClick={() => setMeshView(name)}
                >
                  {name}
                </button>
              ))}
            {view==="Deformation" && motion && <>
              <button aria-label={cycling?"Stop deformation":"Animate deformation"} aria-pressed={cycling} onClick={()=>cycle(!cycling)}
                data-help="Cycle between the undeformed and solved shapes. This illustrates a static displacement, not a time-dependent vibration.">
                {cycling?<Square/>:<Play/>} Deformation
              </button>
              {amplification>1 && <button aria-pressed={trueScale} onClick={()=>actual(!trueScale)} data-help="Toggle actual displacement and magnification. Colors always show solved values.">
                {trueScale?"True scale":numeric(amplification,3)+"×"}
              </button>}
            </>}
            {imaginary && <button aria-pressed={playingPhase} aria-label={playingPhase?"Pause phase":"Play phase"}
              data-help="Rotate the complex field through one cycle at a fixed color scale. Raw exports retain both solved components."
              onClick={()=>playPhase(!playingPhase)}>{playingPhase?<Square/>:<Play/>} {phase}°</button>}
            {(view==="Volume" && cutNormal || !boxed && ["Slice", "Clip"].includes(view) || (view==="Streamlines" && !seeded) || (view === "Mesh" && meshView === "Section")) && (
              <div className="plane-controls">
                {view!=="Volume" && axes.map((a, i) => (
                  <button
                    aria-pressed={!cutNormal && axis === i}
                    key={a}
                    onClick={() => {
                      orient(i);
                      configure({ ...options, normal: undefined });
                    }}
                  >
                    {a.toUpperCase()}
                  </button>
                ))}
                <input
                  aria-label="Plane position"
                  data-help="Move the section along the selected normal, or Shift-drag up and down in the viewport."
                  type="range"
                  min={view === "Clip" || view === "Mesh" ? 1 : 0}
                  max={1000}
                  value={sample}
                  onChange={(e) => move(+e.target.value / 1000)}
                />
                <span>
                  {numeric(
                    (sample / 1000 - 0.5) *
                      (cutNormal ? cutNormal.reduce((sum, n, i) => sum + Math.abs(n) * p.size[i], 0) : p.size[axis]),
                  )}{" "}
                  µm
                </span>
              </div>
            )}
            {["Isosurface", "Volume"].includes(view) && field && (
              <>
                <span>Level</span>
                <input
                  aria-label="Threshold"
                  type="range"
                  min={0.01}
                  max={0.99}
                  step={0.01}
                  value={level}
                  onChange={(e) => threshold(+e.target.value)}
                />
                <span data-nested={view==="Isosurface" && options.nestedLevels || undefined}>
                  {view==="Isosurface" && options.nestedLevels ? [-1,0,1].map(offset=>numeric(levelMin+(level+offset*Math.min(level,1-level,0.2))*(levelMax-levelMin))).join(" · ") : numeric(levelMin + level * (levelMax - levelMin))} {field.unit}
                </span>
                {above && <output data-help="Volume at or above the isosurface, using linear interpolation inside each displayed tetrahedron.">
                  {numeric(above.volume,4)} µm³ · {numeric(above.percent,4)}%
                </output>}
              </>
            )}
          </div>
          {viewing && field && result && run && <AnalysisDrawer active={drawer} select={openDrawer}
            panels={{
              Convergence:run.data.refinement && <ConvergenceHistory study={run.data.refinement}/>,
              Distribution:<Distribution data={run.data} field={field}/>,
              Polarization:run.data.ports && <Polarization data={run.data} probe={probes.at(-1)}/>,
              Spectrum:trace && trace.length>=4 && timeline && <Spectrum samples={trace} index={0} duration={timeline.duration} unit="K"/>,
              "Time history":trace && timeline && <section>
                <div className="spread">
                  <span>{probes.length?"Probe "+probes.length:"Domain center"} · {numeric(trace[frame][0],6)} K</span>
                  <button onClick={()=>download(["time_ns,temperature_K",...trace.map(([t],i)=>[i*timeline.duration/lastFrame,t].join(","))].join("\n"),"temperature-history.csv")}>Export trace</button>
                </div>
                <Trace samples={trace} index={0} frame={frame} duration={timeline.duration} unit="K" seek={seek}/>
              </section>,
              Probes:<section className="measure3">
                    {field && <ProbeActions min={min} max={max} active={placingProbe}
                      help="Click to place a point or drag a line for a profile. Escape cancels."
                      toggle={view === "Streamlines" || view === "Deformation" ? undefined : () => {
                        setPlacingProbe(!placingProbe);
                        selectArea(false);
                        outline(null);
                        traceSegment([]);
                      }}
                      locate={value => {
                        const at = extremePoint(run.data, field, value);
                        if (!at) return;
                        inspect(at);
                        if (boxed) setBounds(undefined);
                        if (view === "Slice" || view === "Clip") {
                          const n = options.normal;
                          const fraction = n ? n.reduce((sum,v,k) => sum + v*at[k],0) /
                            n.reduce((sum,v,k) => sum + Math.abs(v)*p.size[k],0) : at[axis]/p.size[axis];
                          move(Math.max(view === "Clip" ? 0.001 : 0, Math.min(1, fraction + 0.5)));
                        }
                      }}
                    />}
                        {field && <ProbeInput key={"probe-"+run.id} size={p.size} add={inspect} />}
                        {field &&
                          probes.map((probe, i) => (
                            <div className="v-probe" key={i}>
                              <div className="spread">
                                <span className="probe-id">{i + 1}</span>
                                <code>{probe.map((v) => numeric(v, 4)).join(", ")} µm</code>
                                <button
                                  aria-label={"Remove probe " + (i + 1)}
                                  onClick={() => setProbes(probes.filter((_, k) => k !== i))}
                                >
                                  ×
                                </button>
                              </div>
                              <strong>
                                {numeric(interpolate(result, field.values, probe, field.corner), 6)} {field.unit}
                                {reference && companion && (
                                  <small>
                                    {" "}
                                    · Ref{" "}
                                    {numeric(
                                      interpolate(reference.data, companion.values, probe, companion.corner),
                                      6,
                                    )}{" "}
                                    {companion.unit}
                                  </small>
                                )}
                              </strong>
                            </div>
                          ))}
                        {probes.length === 2 && <div className="metric">Distance
                          <b>{numeric(Math.hypot(...probes[0].map((x,i) => x-probes[1][i])))} µm</b></div>}
              </section>,
              Profile:probes.length>1 && <Profile points={probes} r={result} field={field}/>,
              Integrals:<section className="measure3">
                        {triangle && field && <Group name={"Probes "+(probes.length-2)+" → "+(probes.length-1)+" → "+probes.length}
                          help="Integrate over the triangle formed by the last three probes. The right-hand rule sets the positive flux direction.">
                          <div className="metric">Area <b>{numeric(triangle.area)} µm²</b></div>
                          <div className="metric">Mean <b>{formatQuantity(triangle.integral/triangle.area,field.unit,5)}</b></div>
                          <div className="metric">Integral <b>{formatIntegral(triangle.integral,field.unit,2)}</b></div>
                          {triangle.flux!==undefined && <div className="metric">Signed flux <b>{formatIntegral(triangle.flux,field.unit,2)}</b></div>}
                        </Group>}
                        {sliceTotal && field && <Group name="Full slice" help="The mean uses the displayed triangle samples. Signed flux uses cell vectors dotted with the positive plane normal.">
                          <div className="metric">Area <b>{numeric(sliceTotal.area)} µm²</b></div>
                          <div className="metric">Mean <b>{sliceTotal.area ? formatQuantity(sliceTotal.integral / sliceTotal.area, field.unit, 5) : "—"}</b></div>
                          <div className="metric">Integral <b>{formatIntegral(sliceTotal.integral, field.unit, 2)}</b></div>
                          {sliceTotal.flux !== undefined && <div className="metric">Signed flux
                            <b>{formatIntegral(sliceTotal.flux, field.unit, 2)}</b>
                          </div>}
                        </Group>}
                        {areaSelection && field && <Group name="Slice region" help="Area and integral over the selected rectangle clipped to the displayed slice.">
                          <div className="metric">Area <b>{numeric(areaSelection.area)} µm²</b></div>
                          <div className="metric">Mean <b>{areaSelection.area?numeric(areaSelection.average):"—"} {field.unit}</b></div>
                          <div className="metric">Integral <b>{numeric(areaSelection.integral)} {field.unit} · µm²</b></div>
                          <button onClick={()=>outline(null)}>Clear region</button>
                        </Group>}
                        {field && <Integrals key={"integrals-"+run.id} p={p} r={result} field={field} region={region}
                          select={region=>changeSavedRegion({run:run.id,region})} />}
              </section>
            }}/>}
        </section>
      </section>
      </div>
      {parameterDialog && <ParameterDialog model={draft} initial={selected} busy={solving}
        close={() => showParameters(false)} apply={next => replace(next)}/>}
      {assembly && <Assembly items={draft.items} history={edits.past} restore={model=>{replace(model,-1);showAssembly(false)}} close={()=>showAssembly(false)}/>}
      {arrayOpen && current && <PatternDialog model={p} index={selected} close={()=>openArray(false)} create={copies=>edit(d=>d.items.push(...copies),selected)}/>}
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
      {library && (
        <Modal heading="3D examples" close={() => browse(false)}>
          <Gallery
            catalog={volumeCatalog.filter(([name]) => name !== "Blank volume")}
            additions={volumeAdditions}
            note="Replaces current model and results"
            open={(name) => {
              load(preset(name));
              orient(2);
              move(0.5);
              browse(false);
            }}
          />
        </Modal>
      )}
      {keymap&&<Commands close={()=>commands(false)} actions={{
        ...Object.fromEntries(modes.filter(m=>m!==mode&&(m!=="Results"||runs.length)).map(m=>[m,()=>go(m)])),
        ...Object.fromEntries(Object.keys(kinds).map(k=>["Add "+k,()=>create(k as Body["kind"])])),
        "Parameters": () => showParameters(true),
        ...(mode==="Geometry" && selected>=0 ? assignmentCommands(draft,multi>=0?[selected,multi]:[selected],(reference,study)=>{
          edit(d=>assignVolume(d,multi>=0?[selected,multi]:[selected],reference,study));
        }) : {}),
        "Checks": () => inspector.current?.("Checks"),
        "Toggle model panel": () => toggleLeft(!left),
        ...Object.fromEntries(draft.items.map((item,index) => ["Select · " + item.name + " · " + (index+1), () => {
          go("Geometry"); toggleLeft(true); select(index); changeTool("translate");
        }])),
        ...Object.fromEntries((runs.find(r => r.id === runId) ?? runs[0])?.data.fields.map((field,index) => [
          "Field · " + field.name + " · " + (index+1), () => {
            go("Results"); pick(index); range(false); logarithm(false);
            if (!field.vectors && (view === "Streamlines" || previousResultView.current === "Streamlines")) show("Slice");
          }
        ]) ?? []),
        "Reset isometric view":()=>rig.focus("iso"),
        "Measure distance, angle or area":()=>{go("Geometry");present(false);measure(true)},
        "Presentation view":()=>{go("Geometry");measure(false);present(true)},
        ...(current?.op==="layer"&&mode==="Geometry"&&p.items.length<24&&(!p.items[selected+1]||p.items[selected+1].op==="layer")?{"Create array":()=>openArray(true)}:{}),
      }}/>}
      <StudioFooter
        notice={warning || (!mesh?.resources?.warning && mode !== "Geometry" && mode !== "Study" && mode !== "Results"
          ? issues[0]?.message : undefined)}
        noticeHelp={meshLimit(warning) && budgetHelp(warning)}
        noticeAction={warning && (error || !backgroundError) && meshLimit(warning) && (
          <button
            title="Try coarser spacing and intervals. Review the mesh before solving."
            onClick={() => calculate(false, { fit: true })}
          >
            Fit mesh to budget
          </button>
        )}
        mode={mode}
        kind={modelKind}
        status={stage || (warning ? "Check model" : stale ? "Saved result" : result?.fields.length ? "Solved" : "Ready")}
        busy={!!stage}
        issue={!!warning}
        detail={stage || (stale ? "This saved result uses a different model." : undefined)}
        idle={
          mode === "Materials"
            ? "Colors show material assignments. Edit properties in the material library."
            : mode === "Physics" && scattering
              ? "Plane wave with absorbing layers on all six sides."
              : view === "Solids"
                ? "Drag to orbit · Scroll to zoom"
                : mode === "Mesh"
                  ? "Select a region to highlight it in Elements."
                  : undefined
        }
      />
    </div>
  );
}


function SampledDesign({data,selected,available,open}:{data:NonNullable<VolumeResult["optimization"]>;selected:number;available:number[];open:(id:number)=>void}) {
  const {settings,unit,values,scores,ids,best,robust,parameter,objective}=data;
  const other=data.second;
  const [minimum, maximum] = fieldRange(values), span = maximum - minimum;
  const points=values.map((v,i)=>[10+240*i/(values.length-1),span?77-65*(v-minimum)/span:44]);
  return <Group name="Optimization">
    <strong>{data.goal==="min"?"Minimum":"Maximum"} · {objective}</strong>
    <p>{parameter} · {numeric(settings[best],6)} {unit}</p>
    {other ? <>
      <p>{other.parameter} · {numeric(other.values[best],6)} {other.unit}</p>
      <strong>{numeric(values[best],6)}</strong>
      <div role="group" aria-label="Objective map" style={{display:"grid",gap:2,gridTemplateColumns:"repeat("+other.columns+",1fr)"}}>
        {values.map((v,i)=>{
          const label=numeric(settings[i],5)+" "+unit+" × "+numeric(other.values[i],5)+" "+other.unit+" → "+numeric(v,6);
          return <button key={i} style={{padding:0,minWidth:0,height:28,background:"hsl("+(220-180*(span?(v-minimum)/span:0))+" 65% 40%)",outline:ids[i]===selected?"2px solid currentColor":"none"}} aria-label={label} data-help={label} disabled={!available.includes(ids[i])} onClick={()=>open(ids[i])}>{i===best?"★":""}</button>;
        })}
      </div>
      <p>{parameter} → · {other.parameter} ↓</p>
    </> : <>
    <svg role="img" aria-label="Sampled objective" viewBox="0 0 260 90" style={{width:"100%"}}>
      <polyline points={points.map(p=>p.join(",")).join(" ")} fill="none" stroke="var(--blue)" strokeWidth="1.5"/>
      {points.map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i===best?5:3} fill={i===best?"#ffbb51":"var(--blue)"} stroke={ids[i]===selected?"currentColor":"none"}/>)}
    </svg>
    <small>{robust?"Worst of three adjacent samples":"Best sampled value"} · {numeric(scores[best]!,6)}</small>
    <div style={{maxHeight:175,overflowY:"auto"}}>{values.map((v,i)=>
      <button key={i} disabled={!available.includes(ids[i])} aria-pressed={selected===ids[i]} style={{width:"100%",justifyContent:"space-between"}} onClick={()=>open(ids[i])}>
        <span>{i===best?"★ ":""}{numeric(settings[i],5)} {unit}</span><span>{numeric(v,6)}</span>
      </button>)}</div>
    </>}
  </Group>;
}
