import {emptyLibrary,type WorkspaceLibrary,type PlotGroup} from "./workspaceLibrary";
import {physicsPlot,physicsKey} from "./physicsPlots";
import { ResultsDock } from "./ResultsPanel";
import { describeFailure, focusSetting, type Guidance } from "./diagnostics";
import { HistoryButtons } from "../vendor/scientific-studio/components";
import {attachedStudies,defaultPlot} from "./exampleData";
import {ModelTree} from "./ModelTree";
import {StudyEntry,useStudyBook} from "./StudyEntry";
import { appendReading } from "./measureStudy";
import { Workbench } from "./Workbench";
import { ViewportToolbar } from "./StudioControls";
import {useEM} from "./results/EMControls";
import { restoredSelection } from "./geometry";
import { exportLayout } from "./layoutImport";
import studyLimits from "../../optifem_studio/limits.json";
import { useSolverJob, useProbePlacement } from "./useSimulation";
import { PlanarInspector } from "./PlanarInspector";
import { PlanarTools } from "./PlanarTools";
import { PlanarCanvas } from "./PlanarCanvas";
import { PlanarAnalysis } from "./PlanarAnalysis";
import { type DraftListener } from "./LiveDesign";
import { frameAtTime, sectionFrame } from "./results/playback";
import { assignmentCommands, applyReference } from "./materials/library";
import { EditHistory } from "./geometry";
import { Commands } from "./ViewportTools";
import { PhysicsReview } from "./PhysicsReview";
import { StudioInspector, usePanelState } from "./StudioInspector";
import {
  adaptiveQuantity, supportsTime, Shape, numeric, Project, Result, Selection, Curve, Point,
  View, Tool, color, geometryColors, title, tidyShape, download,
} from "./model";
import { downloadCanvas } from "../vendor/scientific-studio";
import { ExportMenu } from "./ExportMenu";
import { AnimationOptions } from "./AnimationOptions";
import { sectionSnapshot } from "./results/sectionSnapshot";
import {
  solveTiming, SweepQueue, planarSolver, runJob, parameterList,
  Scan as SweepData,
} from "./solver";
import { checks, type Finding } from "./checks";
import { automaticPalette, companionVector, fieldRange, peakMagnitude } from "./fieldScale";
import { createPortal } from "react-dom";
import { Modal } from "./controls";
import { Inspector, useVerificationDock, type InspectorPage } from "./inspector";
import type { SectionState } from "./archive";
import { Mode, Modes, SolveAction, physicsKind, StudioFooter } from "./modes";
import { ArrayTool } from "./design";
import { ParameterDialog } from "./bindings";
import { Dock, useStudies, pythonScript } from "./studies";
import { Lab } from "./lab";
import { resolve } from "./parameters";
import {
  Shapes, Eye, EyeOff, Lock, Unlock, Box, MousePointer2, RectangleHorizontal, Circle, Hexagon, Hand,
} from "lucide-react";
import { useState, useRef, useEffect, useMemo, ReactNode } from "react";
import { cellAt, Reference, Palette } from "./analysis";
import { sweepPlan, type SweepPlan } from "./scan";
let clipboard: Shape[] = [];
const tools = {
  select: MousePointer2,
  rectangle: RectangleHorizontal,
  circle: Circle,
  ellipse: Circle,
  polygon: Hexagon,
  pan: Hand,
};
type Props = {
  commandAction: {current: (()=>void) | null};
  actions: HTMLDivElement | null;
  initial: Project;
  session?: SectionState;
  register: (snapshot?: () => SectionState) => void;
  active: boolean;
  light: boolean;
  change: (p: Project) => void;
  save: (p: Project) => void;
};
// Probe once across project tabs. Release the temporary WebGL context immediately.
const surfaceSupport = (() => {
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!context;
})();

export function usePlanarWorkspace({ actions: toolbar, initial, active, light, change, save, session, register }: Props) {
  const designListener=useRef<DraftListener>(null);
  const [p, set] = useState(initial),
    [node, select] = useState<Selection>(
      session?.view === "result" ? "result" : session?.view === "mesh" ? "mesh" : session && initial.items[session.selected ?? -1] ? session.selected! : "domain",
    ),
    [tool, setTool] = useState<Tool>("select"),
    [view, show] = useState<View>(session?.view ?? "design");
  const [solution, setSolution] = useState<Result | null>(
      session?.mesh ?? session?.runs.find((r) => r.run === session.runId)?.data ?? null,
    ),
    [field, setField] = useState(session?.field ?? 0),
    [point, probe] = useState<Point | null>(session?.point ?? null),
    [pin, setPin] = useState<Curve | null>(session?.pin ?? null);
  const [frame, seek] = useState(session?.frame ?? Number.MAX_SAFE_INTEGER);
  const timeline = solution?.timeline;
  const channel=solution?.channel;
  const last = timeline ? timeline.samples[0].length - 1 : channel?.last??0;
  const [exportIndex, setExportIndex] = useState<number | null>(null);
  const [exportCount, setExportCount] = useState(30);
  const frames = {exportIndex, setExportIndex, exportCount, setExportCount};
  const exportPhase = exportIndex !== null && !last ? exportIndex * 360 / exportCount : undefined;
  const index = exportIndex !== null && last ? Math.round(exportIndex * last / (exportCount - 1)) : Math.min(frame, last);
  function data(next: Result | null) {
    setSolution(next);
    seek(next?.channel?.positions ? Math.round(next.channel.last*.43) : Number.MAX_SAFE_INTEGER);
  }
  const [path, drawPath] = useState<Point[] | null>(session?.path ?? null),
    [contours, contour] = useState(session?.contours ?? false);
  const [drawer,openDrawer]=useState(session?.profile?"Profile":"");
  const profile=drawer==="Profile";
  const [measurement,setMeasurement]=useState({run:-1,label:-1});
  const [swipe,split]=useState(false);
  const [texture,setTexture]=useState(session?.texture ?? false);
  const [flowLines,showFlow]=useState(session?.flowLines ?? false);
  const [seeding,setSeeding]=useState<import("./streamlines").SeedOptions>(session?.seeding ?? {});
  const [meshStyle, styleMesh] = useState<import("./MeshStyle").MeshStyle>(session?.meshStyle ?? {});
  const [smoothMap, smooth] = useState(session?.smoothMap ?? true);
  const [mapLayers, styleLayers] = useState({interfaces:1, contours:1, contoursFirst:true, intervals:session?.intervals??10});
  const [contourLabels, showLabels] = useState(session?.contourLabels ?? false);
  const [scaleBar, showBar] = useState(session?.scaleBar ?? true);
  const [bounds, limits] = useState<[number, number] | null>(session?.bounds ?? null);
  const [vertical, direction] = useState(session?.vertical ?? false),
    [snap, snapping] = useState(true),
    [overlay, setOverlay] = useState(session?.overlay ?? true),
    [zoom, zoomTo] = useState(1),
    [fit, reset] = useState(0);
  const [progress, setProgress] = useState(""),
    [error, message] = useState(""),
    [failure, setFailure] = useState<Guidance & {operation: "mesh" | "solve"}>(),
    [scan, setScan] = useState<SweepData | null>(session?.scan ?? null);
  const [storedReference, setReference] = useState<Reference | null>(session?.reference ?? null),
    [runId, numberRun] = useState(session?.runId ?? 0),
    [paired, pair] = useState(session?.paired ?? true);
  const [representation, display] = useState<"Map"|"Surface"|"Phase"|"Paths">("Map");
  const optics = useEM(solution,p,field,setField,active && view==="result" && representation!=="Phase",point,storedReference,exportPhase);
  const result = useMemo(() => {
    if (!solution) return null;
    if (index !== last) return sectionFrame(solution,index);
    if (!optics.field) return solution;
    const fields = solution.fields.slice();
    fields[field] = optics.field;
    return {...solution,fields};
  }, [solution,index,last,field,optics.field]);
  const shownReference = useMemo(()=>{
    if(!storedReference || !optics.previous || optics.priorIndex===undefined)return storedReference;
    const fields=storedReference.data.fields.slice();
    fields[optics.priorIndex]=optics.previous;
    return {...storedReference,data:{...storedReference.data,fields}};
  },[storedReference,optics.previous,optics.priorIndex]);
  const [palette, recolor] = useState<Palette | "Auto">(session?.palette ?? "Auto"),
    [log, setLog] = useState(session?.log ?? false),
    [outlines, outline] = useState(session?.outlines ?? true);
  const designLabels = useState(false), otherLabels = useState(true),
    designGrid = useState(false), otherGrid = useState(true);
  const studies = useStudies(session);
  function keep(entry: Reference | null) {
    studies.pin(entry?.run ?? 0, solution?.fields.length ? runId : 0);
    setReference(entry);
  }
  const [shelf,saveShelf]=useState<WorkspaceLibrary>(session?.library ?? emptyLibrary);
  const book=useStudyBook(session?.plans ?? (()=>attachedStudies(initial)));
  useEffect(() => {
    register(() => ({
      history:{past:edits.past,future:edits.future},plans:book.plans,library:shelf,
      path,
      profile,
      contours, smoothMap, scaleBar, contourLabels, intervals:mapLayers.intervals,
      bounds,
      runs: studies.runs,
      jobs: studies.jobs,
      logs: studies.logs,
      scan,
      view,
      point,
      pin,
      vertical,
      paired,
      outlines,
      field,
      runId: result?.fields.length ? runId : 0,
      palette,
      reference: storedReference,
      overlay, meshStyle, seeding, flowLines, texture,
      log,
      frame: index,
      selected: target,
      mesh: solution && !studies.runs.some((r) => r.data === solution) ? solution : null,
    }));
    return () => register();
  });
  const [sweep, setSweep] = useState<SweepPlan | null>(null);
  const [media, assigning] = useState(false);
  const modelKind = physicsKind(p);
  const mode: Mode =
    view === "mesh"
      ? "Mesh"
      : view === "result"
        ? "Results"
        : node === "physics" || node === "boundary"
          ? "Physics"
          : node === "sweep" ? "Series" : node === "study"
            ? "Study"
            : media
              ? "Materials"
              : "Geometry";
  const [panelOpen, setPanelOpen] = usePanelState("2d",mode);
  const focus = !panelOpen;
  const expand = (value:boolean) => setPanelOpen(!value);
  const [partEdges, showPartEdges] = useState(true);
  const [grid, showGrid] = mode === "Geometry" ? designGrid : otherGrid;
  const [labels, label] = mode === "Geometry" ? designLabels : otherLabels;
  const inspector = useRef<(page: InspectorPage) => void>(null);
  const [region, setRegion] = useState(session?.selected ?? -1);
  const selectedRegion = typeof node === "number" ? node : node === "domain" ? -1 : region;
  const target = p.items[selectedRegion] ? selectedRegion : -1;
  useEffect(() => {
    if (typeof node === "number" || node === "domain") setRegion(typeof node === "number" ? node : -1);
  }, [node]);
  function go(m: Mode) {
    assigning(m === "Materials");
    if (m === "Materials") {
      pick(ids.length ? ids : [target], false, true);
      return;
    }
    choose(
      m === "Mesh"
        ? "mesh"
        : m === "Results"
          ? "result"
          : m === "Physics"
            ? "physics"
            : m === "Study"
              ? "study"
              : typeof node === "number"
                ? node
                : target >= 0
                  ? target
                  : "domain",
    );
  }
  const [dimension, setDimension] = useState<{index:number;key:"w"|"h";x:number;y:number} | null>(null);
  const [context, setContext] = useState<[number,number] | null>(null);
  const [dialog, open] = useState(""),
    [extra, multi] = useState<number[]>([]),
    [edge, highlight] = useState(-1),
    [cell, inspect] = useState(-1);
  const [tab, panel] = useState("");
  const [vectors, arrows] = useState(!initial.flow?.particles && !flowLines);
  const [measuring, measure] = useState(false),
    [distance, read] = useState("");
  const [swap, flip] = useState(localStorage.getItem("layout") !== "left");
  const [keys, assign] = useState<Record<string, string>>(() =>
    JSON.parse(localStorage.getItem("custom-keys") || "{}"),
  );
  const ids =
    typeof node === "number" ? [...new Set([node, ...extra])].filter((i) => p.items[i]).sort((a, b) => a - b) : [];
  const locked = ids.some((i) => p.items[i].locked);
  function pick(list: number[], append = false, materials = mode === "Materials") {
    if (!materials) assigning(false);
    else
      list = [
        ...new Set(
          list
            .map((i) => {
              while (i >= 0 && p.items[i]?.op !== "layer") i--;
              return i;
            })
            .filter((i) => i >= 0),
        ),
      ];

    const all = append ? [...ids.filter((i) => !list.includes(i)), ...list.filter((i) => !ids.includes(i))] : list;
    choose(all.at(-1) ?? "domain");
    multi(all.slice(0, -1));
  }
  function copySelection() {
    if (ids.length) clipboard = structuredClone(ids.map((i) => p.items[i]));
  }
  function paste() {
    if (!clipboard.length) return message("Copy a region first.");
    const next = structuredClone(p);
    for (const s of structuredClone(clipboard)) {
      delete s.group;
      delete s.bind;
      delete s.locked;
      delete s.hidden;
      if (!next.items.length) s.op = "layer";
      s.x += p.w * 0.04;
      s.y += p.h * 0.04;
      s.name = (s.name + " copy").slice(0, 40);
      next.items.push(tidyShape(next, s));
    }
    update(next, next.items.length - 1);
  }
  function changeOrder(offset: number) {
    if (typeof node !== "number" || locked) return;
    const dest = node + offset;
    if (!p.items[dest] || p.items[dest].locked) return;
    const next = structuredClone(p);
    next.items.splice(dest, 0, ...next.items.splice(node, 1));
    if (next.items[0].op !== "layer") return message("The first region must be a layer.");
    update(next, dest);
  }
  function arrange() {
    if (locked) return;
    const ungroup = ids.every((i) => p.items[i].group === p.items[ids[0]].group) && !!p.items[ids[0]]?.group;
    const tag = crypto.randomUUID();
    edit((d) =>
      ids.forEach((i) => {
        if (ungroup) delete d.items[i].group;
        else d.items[i].group = tag;
      }),
    );
  }
  function restore(entry: Reference) {
    update(structuredClone(entry.project), "domain", true, true);
    data(entry.data);
    numberRun(entry.run);
    select("result");
    show("result");
    probe(null);
    fitView();
    applyMap(entry.project,entry.data);
    setScan(scan);
    panel("");
  }
  function library() {
    open("Commands");
  }
  const actions: Record<string, () => void> = {
    Workbench: () => open("Workbench"),
    Parameters: () => open("Parameters"),
    Materials: () => go("Materials"),
    Boundaries: () => choose("boundary"),
    Physics: () => choose("physics"),
    "Study settings": () => choose("study"),
    "Preview mesh": () => choose("mesh"),
    "Run study": runStudy,
    "Queue configuration": () => {
      studies.queue((v) => [...v, structuredClone(p)]);
      panel("Queue");
    },
    "Study runs": () => inspector.current?.("Runs"),
    Console: () => panel("Console"),
    Diagnostics: () => panel("Diagnostics"),
    "Undo history": () => panel("Undo history"),
    "Extrude in 3D": () => {
      if ([p.bg, ...p.items.map((s) => s.mat)].some((m) => m.tensor))
        return message("3D material transfer requires scalar indices.");
      const key = crypto.randomUUID();
      localStorage.setItem("extrude-" + key, JSON.stringify(p));
      window.open("/?volume&extrude=" + key, "_blank", "noopener");
    },
    "Export GDSII": () => {
      try {
        const link=document.createElement("a");
        link.href=URL.createObjectURL(new Blob([exportLayout(p)]));
        link.download=p.name+".gds";
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      } catch(error){ message((error as Error).message); }
    },
    "Export Python": () => pythonScript(p),
    "Save project": () => save(p),
    "Export PNG": exportPNG,
    Paste: paste,
    Undo: () => undo(),
    Redo: () => undo(true),
    "Toggle model panel": () => expand(!focus),
    "Fit view": fitView,
    "Swap panels": () => {
      flip(!swap);
      localStorage.setItem("layout", swap ? "left" : "right");
    },
    "Shortcut settings": () => open("Shortcuts"),
    "Clear guides": () => edit((d) => delete d.guides),
    ...Object.fromEntries(
      Object.keys(tools).map((id) => [
        "Tool · " + title(id),
        () => {
          choose("domain");
          setTool(id as Tool);
        },
      ]),
    ),
    ...(ids.length
      ? {
          Copy: copySelection,
          Duplicate: duplicate,
          Delete: remove,
          "Create array": () => open("Array"),
          "Raise layer": () => changeOrder(1),
          "Lower layer": () => changeOrder(-1),
          "Group or ungroup": arrange,
        }
      : {}),

  };
  function invoke(k: string) {
    open("");
    actions[k]?.();
  }
  const current = result?.fields[field];
  const vector = current && companionVector(result!.fields.filter(f=>f.planar),current.name);
  const timeNs = timeline ? timeline.duration * index / last : undefined;
  const lastField = useRef<{key:string;name:string} | null>(null);
  useEffect(() => {
    if (current && view==="result")
      lastField.current = {key:physicsKey(p),name:solution?.fields[field]?.name ?? current.name};
  }, [current,view,p,solution,field]);
  function applyMap(model:Project, solved:Result, reset=false) {
    const previous=lastField.current;
    const retained=!reset && previous?.key===physicsKey(model)
      ? solved.fields.findIndex(f=>f.name===previous.name) : -1;
    if(retained>=0){
      setField(retained);
      return;
    }
    const example=reset ? undefined : defaultPlot(model);
    const plot=example && solved.fields.some(f=>f.name===example.field) ? example : physicsPlot(model,solved);
    setField(Math.max(0,solved.fields.findIndex(f=>f.name===plot.field)));
    display("Map");
    recolor(plot.palette??"Auto");
    setLog(false);
    limits(plot.range??null);
    if(new URLSearchParams(location.search).has("galleryCapture")) setOverlay(plot.mesh??false);
    if(plot.mesh_opacity!==undefined)styleMesh({meshOpacity:plot.mesh_opacity});
    if(reset){
      optics.reset();
      showFlow(false);
      arrows(!model.flow?.particles);
    }
  }
  const other =
    shownReference && current && p.w === shownReference.project.w && p.h === shownReference.project.h
      ? shownReference.data.fields.findIndex((f) => f.name === current.name && f.unit === current.unit)
      : -1;
  const compare = view === "result" && paired && other >= 0 && shownReference?.run !== runId;
  const timeMs = channel ? channel.duration * index / last : undefined;
  const refChannel = shownReference?.data.channel;
  const refTimeline = shownReference?.data.timeline;
  const referenceFrame = compare && refChannel && timeMs !== undefined
    ? frameAtTime(timeMs, refChannel.duration, refChannel.last)
    : compare && refTimeline && timeNs !== undefined
      ? frameAtTime(timeNs, refTimeline.duration, refTimeline.samples[0].length - 1)
      : undefined;
  const reference = useMemo(() => {
    if (!shownReference || referenceFrame === undefined) return shownReference;
    return {
      ...shownReference,
      data: sectionFrame(shownReference.data, referenceFrame),
      timeNs: refTimeline && timeNs !== undefined ? Math.min(timeNs, refTimeline.duration) : undefined,
    };
  }, [shownReference, referenceFrame, refTimeline, timeNs]);
  const refMs = refChannel && timeMs !== undefined ? Math.min(timeMs, refChannel.duration) : undefined;
  const readingCell=useMemo(()=>result && timeline ? cellAt(result,point??[0,0]):-1,[result,timeline,point]);
  const previous = compare ? reference!.data.fields[other] : null;
  const [minimum, maximum] = useMemo(() => {
    if (!current) return [0, 1];
    const [low, high] = fieldRange(current.values);
    if (!previous) return [low, high];
    const [otherLow, otherHigh] = refTimeline?.ranges[other] ?? fieldRange(previous.values);
    return [Math.min(low, otherLow), Math.max(high, otherHigh)];
  }, [current?.values, previous?.values, refTimeline, other]);
  const wakeLimit = useMemo(() => {
    if (!channel || current?.name !== "Vorticity" || !channel.frames[0]?.[field]) return 0;
    const peak = channel.frames.reduce((max, frame) => Math.max(max, peakMagnitude(frame[field].values)), 0);
    if (!compare || !refChannel?.frames[0]?.[other]) return peak;
    return refChannel.frames.reduce((max, frame) => Math.max(max, peakMagnitude(frame[other].values)), peak);
  }, [channel, field, current?.name, compare, refChannel, other]);
  const limit = Math.max(Math.abs(minimum), Math.abs(maximum), wakeLimit);
  const opticalExtent = Math.max(optics.field?.extent ?? 0, compare ? optics.previous?.extent ?? 0 : 0);
  const range = opticalExtent ? [-opticalExtent,opticalExtent] : optics.field?.signed || current?.name.startsWith("Δ ") || (!timeline && minimum < 0 && maximum > 0) ? [-limit,limit] : timeline?.ranges[field];
  const [low, high] = bounds ?? (range ? [Math.min(minimum, range[0]), Math.max(maximum, range[1])] : [minimum, maximum]);


  const opticalMode = Number(current?.name.match(/^Mode (\d+) ·/)?.[1])-1;
  const phaseAvailable = !!result?.phasors?.[opticalMode];
  const alternate = view==="result" && !compare && ((representation==="Paths" && !!channel?.z) || representation==="Surface" || (representation==="Phase" && phaseAvailable));
  useEffect(()=>{
    if (compare || view!=="result" || (representation==="Paths" && !channel?.z) || (representation==="Phase" && !phaseAvailable)) display("Map");
  },[compare,view,representation,phaseAvailable,channel?.z]);
  const [placingProbe, setPlacingProbe] = useProbePlacement([active, view, field, runId, path, point, alternate, drawer]);
  const displayKey = useRef({ unit:current?.unit, runId, w: p.w, h: p.h });
  useEffect(() => {
    const previous = displayKey.current;
    if (previous.unit !== current?.unit || previous.runId !== runId) limits(null);
    if (previous.w !== p.w || previous.h !== p.h) drawPath(null);
    displayKey.current = { unit:current?.unit, runId, w: p.w, h: p.h };
  }, [current?.unit, runId, p.w, p.h]);
  const useLog = log && !optics.field?.signed && low >= 0 && high > low;
  const map =
    palette === "Auto"
      ? automaticPalette(current?.name ?? "", minimum < 0 && maximum > 0)
      : palette;
  function exportPNG() {
    downloadCanvas(sectionSnapshot(p.name, view, current?.name, runId, reference), p.name + "-" + view + ".png");
  }
  const [edits] = useState(() => {
    const history=new EditHistory<Project>(Infinity);
    history.past=session?.history?.past.slice()??[];
    history.future=session?.history?.future.slice()??[];
    return history;
  });
  const worker = useSolverJob();
  const findings = useMemo(() => checks(p, solution), [p, solution]);
  const blocked = !!studies.stage || findings.some((item) => item.severity === "Error");
  const busy = !!progress;
  const singleSolve = useRef<{ background: boolean } | null>(null);
  const runTitles = useMemo(() => {
    const snapshot = JSON.stringify(p);
    return studies.runs.map((r) =>
      "#" + r.run + " · " + r.project.name + " · " + (r.data.volumeCounts ? r.data.volumeCounts.tetrahedra + " tetrahedra" : r.data.cells.length + " triangles") + " · " +
      numeric(r.data.seconds, 4) + " s" +
      (r.project !== p && JSON.stringify(r.project) !== snapshot ? " · Earlier inputs" : ""));
  }, [studies.runs, p]);
  const shape = typeof node === "number" ? p.items[node] : null;
  useEffect(() => {
    set((old) => (old.name === initial.name ? old : { ...old, name: initial.name }));
  }, [initial.name]);
  function cancel() {
    singleSolve.current = null;
    worker.cancel();
    setProgress("");
  }
  function update(next: Project, selection: Selection = node, record = true, restoring = false) {
    try {
      resolve(next);
    } catch (e) {
      message((e as Error).message);
      return;
    }
    if (next.items.length > 24) return message("Use up to 24 shapes.");
    if (record) edits.record(p);
    if (singleSolve.current) singleSolve.current.background = true;
    else cancel();
    inspect(-1);
    multi([]);
    measure(false);
    if (!restoring) studies.set(old=>old.filter((r,i)=>i===0||r.run===storedReference?.run));
    if(next.composition && (!next.physics.heat || !next.physics.optical || next.physics.electric==="static" || next.equations || next.analysis || next.flow)) delete next.composition;
    const snapshot = JSON.stringify(next);
    const saved = studies.runs.find(r => r.run === storedReference?.run && JSON.stringify(r.project) === snapshot);
    data(saved?.data ?? null);
    numberRun(saved?.run ?? 0);
    setScan(null);
    if (!reference || next.w !== p.w || next.h !== p.h) probe(null);
    setField(0);
    message("");
    setTool("select");
    select(selection === "result" ? "domain" : selection);
    if (view !== "mesh" || selection !== "mesh") show("design");
    setFailure(undefined);
    set(next);
    change(next);
  }
  function reportFailure(operation: "mesh" | "solve", cause: unknown) {
    const title = operation === "solve" ? "Solve failed" : "Mesh build failed";
    const diagnostic = describeFailure(p, operation, cause);
    setFailure({...diagnostic, operation});
    studies.log(title + " · See Diagnostics");
    panel("Diagnostics");
  }
  async function sizeMesh(fn: (draft: Project) => void, fit=false) {
    if (worker.current) return;
    const candidate = structuredClone(p);
    fn(candidate);
    if (candidate.adaptiveTarget !== p.adaptiveTarget) {
      // A stopping tolerance does not change the preview mesh.
      update(candidate, "mesh");
      if (result && !result.fields.length) data(result);
      return;
    }
    if (fit) candidate.study.res = Math.max(4,Math.floor(candidate.study.res*0.8));
    const job = worker.start();
    message("");
    setProgress("Checking mesh");
    try {
      const fitDensity = fit || candidate.study.res !== p.study.res || candidate.ramPercent !== p.ramPercent || (candidate.adaptiveMesh && !p.adaptiveMesh);
      const preview = await runJob<Result>({...resolve(structuredClone(candidate)), fitDensity}, "mesh", job.signal, setProgress);
      if (job.signal.aborted) return;
      if (candidate.transient && preview.cells.length * (candidate.transient.steps + 1) > studyLimits.historySamples)
        throw Error("Reduce the time steps before refining this mesh.");
      const requested = candidate.study.res;
      candidate.study.res = preview.resolution ?? requested;
      update(candidate, "mesh");
      assigning(false);
      show("mesh");
      data(preview);
      if (candidate.study.res !== requested)
        message("Using resolution " + candidate.study.res + " to stay within " + preview.triangleLimit?.toLocaleString("en-US") + " triangles." + (preview.opticalBudget ? " Adjust Mesh → Resource limits → Available RAM share." : ""));
    } catch (e) {
      if (!job.signal.aborted) reportFailure("mesh", e);
    } finally {
      if (worker.current === job) cancel();
    }
  }
  function edit(fn: (draft: Project) => void) {
    const next = structuredClone(p);
    fn(next);
    if(next.equations)delete next.flow;
    if (!supportsTime(next)) delete next.transient;
    update(next);
  }
  function undo(redo = false) {
    const next = edits.step(p, redo);
    if (next) {
      const match=typeof node==="number"?restoredSelection(p,next,node):-1;
      const samePhysics=(node==="physics" || node==="boundary") &&
        JSON.stringify(next.physics)===JSON.stringify(p.physics) && JSON.stringify(next.items)===JSON.stringify(p.items);
      update({ ...structuredClone(next), name: p.name }, samePhysics?node:match<0?"domain":match, false);
    }
  }
  function remove() {
    if (!ids.length || locked) return;
    const next = structuredClone(p);
    for (const i of ids.slice().reverse()) {
      const [removed] = next.items.splice(i, 1);
      if (removed.op === "layer" && next.items[i]) next.items[i].op = "layer";
    }
    update(next, "domain");
  }
  function duplicate() {
    if (ids.length) {
      copySelection();
      paste();
    }
  }
  function fitView() {
    zoomTo(1);
    reset((v) => v + 1);
  }
  const [sweepQueue] = useState(()=>new SweepQueue<import("./model").Result>());
  const sweepKey = useMemo(()=>JSON.stringify([p,sweep]),[p,sweep]);
  function runStudy() {
    if (node !== "sweep") return calculate("solve");
    if (sweep && sweep.start !== sweep.end) return calculate("solve", sweep);
  }
  async function calculate(action: "mesh" | "solve", sweep?: SweepPlan) {
    if (worker.current || (action === "solve" && blocked)) return;
    const job = worker.start();
    message("");
    if (action === "solve" || failure?.operation === "mesh") setFailure(undefined);
    singleSolve.current = action === "solve" && !sweep ? { background: false } : null;
    setProgress("Preparing model");
    try {
      if (sweep) {
        const param = parameterList(p).find((x) => x.key === sweep.key)!;
        setScan(null);
        const series: SweepData = { key: param.key, unit: param.unit, labels: [], rows: [] };
        const models = Array.from({length:sweep.count}, (_,i) => {
          const v = sweep.start + ((sweep.end - sweep.start) * i) / (sweep.count - 1);
          const copy = structuredClone(p);
          param.set(copy, v);
          return {v,copy:resolve(copy)};
        });
        const record = (out: import("./model").Result) => {
          const {v,copy} = models[series.rows.length];
          appendReading(copy,out);
          studies.record(copy, out, series.rows.length > 0);
          if (!out.observables.length) throw Error("No numeric observables for this model.");
          if (out.tracking) (series.tracking ??= []).push(out.tracking);
          series.labels = out.observables.map(([k]) => k);
          series.rows.push([v, ...out.observables.map(([, n]) => n)]);
          setScan({ ...series, rows: series.rows.slice(), tracking:series.tracking?.slice() });
        };
        if (p.physics.optical && !p.equations && p.workbench?.kind!=="ports") {
          await runJob(models.map(m=>m.copy),"track",job.signal,setProgress,record);
        } else {
          const results=await sweepQueue.execute(sweepKey,models.length,!p.transient,job.signal,
            (i,signal)=>runJob(models[i].copy,"solve",signal,stage=>setProgress((i+1)+"/"+sweep.count+" · "+stage)));
          if(!job.signal.aborted)results.forEach(record);
        }
        return;
      }
      const status = (stage: string) => {
        setProgress(stage);
        studies.log(stage);
      };
      const quantity = p.adaptiveMesh && action === "solve" && adaptiveQuantity(p);
      const refined = quantity ? await planarSolver.refine(p, quantity, p.adaptiveTarget ?? 1, job.signal, status) : null;
      const started = performance.now();
      if(refined)appendReading(refined.model,refined.data);
      const forward=p.workbench?.kind==="ports" ? {...p,workbench:{...p.workbench,steps:0}} : p;
      const out = refined?.data ?? await planarSolver.run(forward, action, job.signal, status);
      if (job.signal.aborted) return;
      const dest = action === "solve" ? "result" : "mesh";
      if (action === "solve") {
        if (!refined) solveTiming(p, out.cells.length, (performance.now()-started)/1000);
        const completed = studies.record(refined?.model ?? forward, out);
        if (singleSolve.current?.background) return;
        if (refined) { set(refined.model); change(refined.model); }
        numberRun(completed);
        pair(true);
      }
      data(out);
      if(action==="solve")applyMap(p,out);
      else setField(0);
      if (!reference) probe(null);
      if (!pin && !reference) direction(out.fields[0]?.name === "Temperature");
      select(dest);
      show(dest);
      setTool("select");
      fitView();
    } catch (e) {
      if (!job.signal.aborted) {
        if (singleSolve.current?.background) {
          studies.log("Background solve failed · " + (e as Error).message.trim());
          message("Background solve failed. See Console for details.");
        } else {
          reportFailure(action, e);
        }
      }
    } finally {
      if (worker.finish(job)) {
        singleSolve.current = null;
        setProgress("");
      }
    }
  }
  useEffect(() => {
    if (active && initial.transient && !session && !solution) calculate("solve");
  }, []);
  useEffect(() => {
    if (!active || view !== "mesh" || result || busy || error || failure) return;
    const timer = setTimeout(() => calculate("mesh"), 400);
    return () => clearTimeout(timer);
  }, [active, p, view, result, error, failure, busy]);
  useEffect(() => {
    if (!active || node !== "study" || result || busy || error || failure) return;
    // A planning request must never navigate away from Solver or replace a new run.
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const preview = await planarSolver.run(p, "mesh", controller.signal, () => {});
        if (!controller.signal.aborted) data(preview);
      } catch (cause) {
        if (!controller.signal.aborted) reportFailure("mesh", cause);
      }
    }, 400);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [active, p, node, result, busy, error, failure]);
  function choose(n: Selection) {
    if (singleSolve.current) singleSolve.current.background = true;
    if (n === "sweep") setSweep(sweepPlan(parameterList(p)[0]));
    if (typeof n !== "number" && n !== "domain") assigning(false);
    multi([]);
    measure(false);
    highlight(-1);
    message("");
    setTool("select");
    if (n === "result" && !result?.fields.length) {
      calculate("solve");
      return;
    }
    if (n === "mesh" && !result) {
      select(n);
      show("mesh");
      calculate("mesh");
      return;
    }
    show(n === "mesh" || n === "result" ? n : "design");
    select(n);
  }
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (mod && k === "k") {
        e.preventDefault();
        library();
        return;
      }
      if ((e.target as HTMLElement).matches("input,textarea,select")) return;
      if (mod && k === "c" && ids.length) {
        e.preventDefault();
        copySelection();
        return;
      }
      if (mod && k === "v") {
        e.preventDefault();
        paste();
        return;
      }
      if (!mod && keys[k] && actions[keys[k]]) {
        invoke(keys[k]);
        return;
      }
      if (k === "escape" && document.querySelector(".volume-export:popover-open,.field-picker:popover-open")) return;
      if (k === "escape" && alternate) { display("Map"); return; }
      if (k === "escape" && tab) {
        panel("");
        return;
      }
      if (k === "escape") {
        measure(false);
        setPlacingProbe(false);
      }
      if (!mod && k === "f") {
        if (e.repeat) return;
        if (e.shiftKey) expand(!focus);
        else fitView();
        return;
      }
      if (k === "escape" && focus && !busy) {
        expand(false);
        return;
      }
      if (
        !mod &&
        mode === "Geometry" &&
        typeof node === "number" &&
        shape &&
        !locked &&
        tool === "select" &&
        ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.001;
        edit((d) => {
          for (const i of ids) {
            const s = d.items[i];
            s.x += step * (Number(k === "arrowright") - Number(k === "arrowleft"));
            s.y += step * (Number(k === "arrowup") - Number(k === "arrowdown"));
            tidyShape(d, s);
          }
        });
        return;
      }
      if (mod && k === "s") {
        e.preventDefault();
        save(p);
      } else if (mod && k === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      } else if (mod && k === "d") {
        e.preventDefault();
        duplicate();
      } else if (mod && k === "enter") {
        e.preventDefault();
        runStudy();
      } else if (k === "escape" && busy) cancel();
      else if (k === "escape" && mode === "Geometry" && tool !== "polygon") choose("domain");
      else if (!mod && tool !== "polygon" && ["delete", "backspace"].includes(k)) remove();
      else if (!mod && mode === "Geometry" && ["v", "r", "c", "e", "p", "h"].includes(k))
        setTool(
          ({ v: "select", r: "rectangle", c: "circle", e: "ellipse", p: "polygon", h: "pan" } as Record<string, Tool>)[
            k
          ],
        );
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function row(id: Selection, label: string, icon: ReactNode, hint?: string) {
    return (
      <button
        key={id}
        title={label}
        className={
          "tree-row " +
          (node === id || (typeof id === "number" && ids.includes(id)) ? "active " : "") +
          (typeof id === "number" ? "child" : "")
        }
        onContextMenu={(e) => {
          e.preventDefault();
          choose(id);
        }}
        onClick={(e) =>
          typeof id === "number"
            ? pick(
                p.items.flatMap((s, i) => (i === id || (s.group && s.group === p.items[id].group) ? [i] : [])),
                e.shiftKey,
              )
            : choose(id)
        }
      >
        {icon}
        <span>{label}</span>
        <small>{hint}</small>
      </button>
    );
  }
  const hint =
    view === "result"
      ? alternate ? representation==="Paths" ? "Orbit to inspect particle depths. Time follows the solved paths. Marker sizes are illustrative." : representation==="Surface" ? "Drag to rotate. Scroll to zoom. Height represents the field value." : "Choose E or H and play the phase or drag the slider." : placingProbe ? "Click the field to place one probe. Escape cancels." : "Hover to read the field. Open Probes to measure a point."
      : view === "mesh"
        ? p.layerGrading ? "Click a triangle to inspect it · Adjust row growth in Mesh" : "Click a triangle to inspect it and refine its region"
        : tool === "polygon"
          ? "Snap to highlighted points and edges. Click the first point to close. Hold Alt for free placement."
          : tool === "pan"
            ? "Drag the canvas to pan"
            : tool !== "select"
              ? "Drag to draw or click once to place"
              : shape
                ? "Drag inside to move · Hold Shift while dragging to lock an axis · Drag an edge handle to resize · Alt-drag to copy"
                : "Choose a drawing tool to add a region";
  const [reviewTarget, setReviewTarget] = useState<{mode: Mode; field: string}>();
  useEffect(() => {
    if (!reviewTarget) return;
    if (active && mode === reviewTarget.mode) {
      // Opening Mesh starts a preview that temporarily disables its inputs.
      if (busy) return;
      focusSetting("section-panel",reviewTarget.field);
    }
    setReviewTarget(undefined);
  }, [active, mode, busy, reviewTarget]);
  function locate(issue: Finding) {
    setPanelOpen(true,issue.mode);
    if (issue.fitDomain && issue.item!==undefined && !p.domainBindings?.w && !p.domainBindings?.h) {
      const item=p.items[issue.item];
      if(item)edit(d=>{
        d.w=Math.max(d.w,2*Math.abs(item.x)+item.w);
        d.h=Math.max(d.h,2*Math.abs(item.y)+item.h);
      });
    }
    if (issue.resolveGap) {
      void sizeMesh(d=>{ d.featureResolution = 2; });
      return;
    }
    if (issue.boundary) {
      choose("boundary");
      return;
    }
    go(issue.mode);
    if (issue.item !== undefined) choose(issue.item < 0 ? "domain" : issue.item);
  }
  const plot:PlotGroup|undefined = mode==="Results" && result?.fields[field] && !compare ? {
    name:"",format:2,field:result.fields[field].name,unit:result.fields[field].unit,palette,overlay,contours,outlines,
    vectors,smooth:smoothMap,flow:flowLines,texture,log,bounds,
  }:undefined;
  function showPlot(entry:PlotGroup) {
    if(entry.format!==2 || !result) return;
    const index=result.fields.findIndex(f=>f.name===entry.field && f.unit===entry.unit);
    if(index<0) throw Error("This run lacks the saved field.");
    setField(index);recolor(entry.palette);setOverlay(entry.overlay);contour(entry.contours);outline(entry.outlines);
    arrows(entry.vectors);smooth(entry.smooth);showFlow(entry.flow);setTexture(entry.texture);setLog(entry.log);limits(entry.bounds ?? null);
  }
  const regionColors = useMemo(() => geometryColors(p), [p]);
  const regions = (
    <>
      {row("domain", "Domain", <Box />, node === "domain" ? "" : p.w + " × " + p.h + " µm")}
      {p.items.map((s, i) => {
        const Icon = tools[s.kind];
        return (
          <div key={i} className="layer-row">
            {row(
              i,
              (s.group ? "↳ " : "") + s.name,
              <Icon style={{ color: mode === "Geometry" ? regionColors[i] : color(i) }} />,
              s.op !== "layer" ? s.op : p.physics.optical ? (s.mat.tensor ? "εᵣ" : "n " + numeric(s.mat.n, 5)) : "",
            )}
            <button
              className="layer-visibility"
              aria-label={`${s.hidden ? "Show" : "Hide"} ${s.name} in drawing`}
              data-help="Visibility only. Hidden shapes remain in the mesh and the solve."
              title={s.hidden ? "Show in drawing" : "Hide in drawing · still solved"}
              onClick={() => edit((d) => (d.items[i].hidden = !s.hidden))}
            >
              {s.hidden ? <EyeOff /> : <Eye />}
            </button>
            <button title={s.locked ? "Unlock" : "Lock"} onClick={() => edit((d) => (d.items[i].locked = !s.locked))}>
              {s.locked ? <Lock /> : <Unlock />}
            </button>
          </div>
        );
      })}
    </>
  );
  const issues = findings.filter(item => item.severity !== "Tip");
  const activity = tab && (
    <Dock
      issues={issues}
      failure={failure}
      review={(finding, field) => {
        panel("");
        locate(finding);
        if (field) setReviewTarget({mode: finding.mode, field});
      }}
      tab={tab}
      open={panel}
      p={p}
      data={result}
      studies={studies}
      progress={progress}
      undo={edits.past}
      rewind={(i) => update(structuredClone(edits.past[i]), "domain")}
    />
  );
  const animated = active && view === "result" && (last > 0 || optics.temporal);
  useEffect(() => setExportIndex(null), [animated, runId, field, paired, solution, representation, view, optics.vectorField?.value]);
  const viewportTools = (
    <ViewportToolbar floating zoom={{value:zoom,set:zoomTo,fit:fitView}}
      grid={view==="design" ? {active:grid,run:()=>showGrid(!grid)} : undefined}
      labels={view==="design" ? {active:labels,run:()=>label(!labels)} : undefined}>
      {view==="design" && <button type="button" aria-pressed={partEdges} aria-label="Toggle part outlines"
        title="Toggle part outlines" data-help="Trace visible part boundaries, including adjacent regions of the same material."
        onClick={()=>showPartEdges(!partEdges)}><Shapes/></button>}
      <ExportMenu exportIndex={exportIndex} exportCount={exportCount} cancel={() => setExportIndex(null)} png={exportPNG}>
        {animated && <AnimationOptions frames={frames} filename={p.name + "-result"} fail={message} capture={() => {
          const caption = timeNs !== undefined ? numeric(timeNs, 5) + " ns"
            : timeMs !== undefined ? numeric(timeMs, 5) + " ms" : numeric(exportPhase!) + "°";
          const source = sectionSnapshot(p.name, view, current?.name, runId, reference, " · " + caption);
          const scale = Math.min(1, 1200 / source.width, 900 / source.height);
          if (scale === 1) return source;
          const image = document.createElement("canvas");
          image.width = Math.round(source.width * scale);
          image.height = Math.round(source.height * scale);
          image.getContext("2d")!.drawImage(source, 0, 0, image.width, image.height);
          return image;
        }}/>}
      </ExportMenu>
    </ViewportToolbar>
  );
  return {
    shell: {
      book, shelf,saveShelf,plot,showPlot,active, modelKind, swap, focus, result, mode, go, busy, singleSolve, locate, inspector, p, findings,
      field, restore, studies, current, timeNs, map, useLog, low, high, edit, solution, data, runId, choose,
      setField, runTitles, storedReference, keep, toolbar, edits, undo, blocked, node, sweep, sweepQueue,
      sweepKey, cancel, runStudy, expand, setPanelOpen, activity, dialog, open, actions, locked, ids, multi, extra,
      pick, assigning, update, keys, assign, reference, other, error, message, failure, progress, hint, tab,
      panel, issues, sizeMesh
    },
    PlanarInspector: {panel, probe, openDrawer, display, readingCell, book, seeding, setSeeding, vector, flowLines, texture, point, alternate,
      optics, go, findings,
      active, mode, p, node, choose, edge, highlight, edit, inspector, ids, pick, open, regions,
      designListener, busy, reference, keep, locked, multi, extra, result, current, previous, solution,
      message, timeMs, timeline, field, index, last, refMs, setSolution, studies, runId, pair, setField,
      limits, swipe, split, timeNs, compare, other, sweep, setSweep, scan, target, setRegion, sizeMesh, cell, error,
      failure, progress, calculate, duplicate, remove, blocked, update
    },
    PlanarTools: {
      bounds,
      resetPhysicsPlot:()=>solution && applyMap(p,solution,true),
      meshStyle, styleMesh,
      dimension, node, mode, p, setDimension, message, edit, context, ids, setContext, go, duplicate,
      locked, open, remove, active, view, tools, tool, measure, setTool, snap, snapping, result,
      focus, field, setField, compare, surfaceSupport, phaseAvailable, alternate, display, representation,
      vector, current, vectors, arrows, texture, flowLines, showFlow, overlay, setOverlay, setTexture, map,
      palette, recolor, low, high, useLog, setLog, log, outlines, outline, smoothMap, smooth, contours,
      mapLayers, styleLayers, contour, contourLabels, showLabels, scaleBar, showBar
    },
    PlanarCanvas: {setPanelOpen, edit, frames, animated, seeding,vectorField:optics.vectorField,
      locked, tools, measure, meshStyle,
      alternate, active, current, result, representation, bounds, p, field, map, compare, swipe, runId, view,
      focus, reference, timeMs, refMs, timeline, timeNs, designListener, referenceFrame, index, cell,
      mapLayers, smoothMap, contourLabels, scaleBar, contours, profile, placingProbe, path, drawPath, mode, setContext,
      ids, pick, edge, choose, highlight, inspect, target, setRegion, measuring, read, node, setDimension, fit, tool,
      snap, light, zoom, other, low, high, useLog, grid, labels, outlines:view==="design"?partEdges:outlines, vectors, texture, flowLines, vector,
      measurement, setMeasurement, drawer, openDrawer, zoomTo, point, vertical, overlay, busy, singleSolve, update, probe,
      message, setTool, previous, limits
    },
    PlanarAnalysis: {
      focus,
      alternate, view, result, current, viewportTools, drawer, openDrawer, path, drawPath, p,
      field, compare, reference, other, point, probe, vertical, direction, pin, setPin, placingProbe,
      setPlacingProbe, timeline, readingCell, index, seek, measurement, runId, setMeasurement,
      channel, active, last, measuring, measure, setTool, read, distance, edit, message, mode, ids,
      copySelection, paste, locked, open, arrange, multi, extra, changeOrder
    },
  };
}

export function Workspace(props: Props) {
  const [treeOpen, showTree] = useState(false);
  useEffect(()=>{
    if (!props.active) return;
    props.commandAction.current=()=>open("Commands");
    return ()=>{props.commandAction.current=null};
  },[props.active,props.commandAction]);
  const panels = usePlanarWorkspace(props);
  const {
    book, shelf,saveShelf,plot,showPlot,active, modelKind, swap, focus, result, mode, go, busy, singleSolve, locate, inspector, p, findings,
    field, restore, studies, current, timeNs, map, useLog, low, high, edit, solution, data, runId, choose,
    setField, runTitles, storedReference, keep, toolbar, edits, undo, blocked, node, sweep, sweepQueue,
    sweepKey, cancel, runStudy, expand, setPanelOpen, activity, dialog, open, actions, locked, ids, multi, extra,
    pick, assigning, update, keys, assign, reference, other, error, message, failure, progress, hint, tab,
    panel, issues, sizeMesh
  } = panels.shell;
  const verification = useVerificationDock(mode==="Results", !!result?.fields.length, () => {
    if (mode!=="Results") go("Results");
    setPanelOpen(true,"Results");
  });
  return (
    <div hidden={!active} data-physics={modelKind} className={"workspace work2 " + (swap || verification.active ? "swapped " : "") + (focus ? "left-off " : "")}>
      <div className="studio-body">
      <div className="workflow">
        <Modes tree={treeOpen} toggleTree={()=>showTree(!treeOpen)} verifying={verification.active} reveal={next=>{if(verification.active) verification.close();setPanelOpen(true,next)}} verify={()=>inspector.current?.("Checks")} solved={!!result?.fields.length} mode={mode} go={go} busy={busy && !singleSolve.current}>
          <StudyEntry book={book} seriesActive={node === "sweep"}
            openSeries={!p.flow && parameterList(p).length ? () => { choose("sweep"); expand(false); } : undefined}
            busy={busy||locked} source={p} apply={m=>{if(m.format===2)update(m,"study")}}/>
          <Inspector dock={verification}
            locate={locate}
            runId={runId}
            history={studies.runs}
            showIndicator={index=>{setField(index);panels.PlanarCanvas.limits(null);panels.PlanarTools.display("Map")}}
            ref={inspector}
            model={p}
            warnings={findings}
            data={result}
            field={field}
            verified={({model,data})=>{
              if(model.format===2 && "observables" in data)
                restore({project:model, data, run:studies.record(model,data,true)});
            }}
            reviewing={mode === "Results" && !!current}
            canPublish={mode === "Results"}
            figureTitle={current && timeNs!==undefined ? current.name+" · "+numeric(timeNs)+" ns" : undefined}
            scale={{palette:map,log:useLog,limits:[low,high]}}
            busy={busy}
            archive={() => download(JSON.stringify(studies.runs), "optifem-runs.json")}
            onRun={(i) => (
              <>
                <button onClick={() => studies.queue((old) => [...old, studies.runs[i].project])}>Queue</button>
              </>
            )}
            coupled={system=>edit(d=>{
              if(system)d.fieldSystem=system;
              else delete d.fieldSystem;
            })}
            equations={(rows) =>
              edit((d) => {
                if (rows) d.equations = rows;
                else delete d.equations;
              })
            }
            append={(f) => {
              if (!result) return;
              const next = { ...solution!, fields: [...solution!.fields, f] };
              data(next);
              studies.set((old) => old.map((r) => (r.run === runId ? { ...r, data: next } : r)));
              choose("result");
              setField(result.fields.length);
            }}
            runs={runTitles}
            current={studies.runs.findIndex((r) => r.run === runId)}
            restore={(i) => restore(studies.runs[i])}
            remove={(i) => {
              const id = studies.runs[i].run;
              if (id === storedReference?.run) keep(null);
              studies.set(old => old.filter(r => r.run !== id));
            }}
          />
        </Modes>
        {toolbar && active && createPortal(<>
          <HistoryButtons canUndo={!!edits.past.length} canRedo={!!edits.future.length} step={undo} />
          <SolveAction
            id="solve"
            busy={busy}
            blocked={blocked || (node === "sweep" && sweep?.start === sweep?.end)}
            label={node === "sweep" ? sweepQueue.resumable(sweepKey) ? "Resume sweep" : "Run sweep" : "Solve"}
            action={busy ? cancel : runStudy}
          />
        </>, toolbar)}
      </div>
      <ResultsDock active={mode==="Results"}><main className="float-host">
        {treeOpen && <ModelTree boundaries={()=>{choose("boundary");setPanelOpen(true,"Physics")}} library={shelf} store={saveShelf} plot={plot} showPlot={showPlot}
            activate={next=>{if(next.format===2){update(next,"domain");go("Study");setPanelOpen(true,"Study")}}}
            close={()=>showTree(false)} model={p} selected={typeof node==="number"?node:-1} mode={mode} book={book} busy={busy} go={go}
            commit={next=>{if(next.format===2)edit(d=>{d.items=next.items})}}
            group={indices=>pick(indices,false,false)}
            parameters={()=>open("Parameters")} commands={()=>open("Commands")}
            runs={studies.runs.map((r,i)=>({...r,title:runTitles[i]}))} restore={i=>restore(studies.runs[i])}
            pick={(i,material)=>{assigning(material);pick(i<0?[]:[i],false,material)}}
            apply={(i,name,folder)=>edit(d=>{
             if(d.workbench?.region===d.items[i].name)d.workbench.region=name;
             d.items[i].name=name;d.items[i].folder=folder;
            })}/>}
        <StudioInspector panel="section-panel"
          selection={mode === "Physics" ? <PhysicsReview model={p} findings={findings} go={go}/> :
            mode==="Geometry" || mode==="Materials" ? ids.length>1 ? ids.length+" regions" : p.items[ids[0]]?.name ?? (mode==="Materials" ? "Background" : "Domain") : undefined} mode={mode} open={!focus} toggle={()=>expand(!focus)}
          ratios={result?.quality} ram={p.ramPercent ?? 40} count={result?.cells.length} limit={result?.triangleLimit} left={!swap && !verification.active} busy={busy || locked}>
          <PlanarInspector state={panels.PlanarInspector} />
          <div className="verification-slot" ref={verification.attachSidebar}/>
        </StudioInspector>
        <div className="convergence-slot" ref={verification.attachDrawer}/>
        <div className="stage">
          <PlanarTools state={panels.PlanarTools} />
          <PlanarCanvas state={panels.PlanarCanvas} />
          <PlanarAnalysis state={panels.PlanarAnalysis} />
        </div>
        {activity}
      </main></ResultsDock>
      </div>
      {dialog === "Commands" ? <Commands close={()=>open("")} actions={{
        "Model tree": () => showTree(true),
        ...actions,
        Geometry: () => go("Geometry"),
        ...(!locked && !busy ? assignmentCommands(p,ids,(reference,study)=>{
          edit(d=>{ for(const index of ids) d.items[index].mat = applyReference(d.items[index].mat,reference,study); });
          multi(extra);
        }) : {}),
        Checks: () => inspector.current?.("Checks"),
        ...Object.fromEntries(p.items.map((item, index) => ["Select · " + item.name + " · " + (index+1), () => {
          expand(false);
          assigning(false);
          choose(index);
        }])),
        ...Object.fromEntries((result?.fields ?? []).map((field,index) => ["Field · " + field.name + " · " + (index+1), () => {
          go("Results");
          setField(index);
        }])),
      }}/> : dialog === "Parameters" ? (
        <ParameterDialog model={p} initial={typeof node === "number" ? node : -1}
          close={() => open("")} apply={next => update(next)}/>
      ) : dialog && (
        <Modal heading={dialog} close={() => open("")}>
          {dialog === "Workbench" && <Workbench model={p} launch={plan=>{open("");book.launch.current(-1,plan)}} result={result} selected={typeof node==="number"?node:-1}
            apply={next=>{update(next,"domain");open("")}}
            accept={({model,data})=>{restore({project:model,data,run:studies.record(model,data,true)});open("")}}
          />}
          {dialog === "Shortcuts" && (
            <div className="commands">
              <p>Assign a single letter or digit to override a shortcut.</p>
              {Object.keys(actions).map((k) => (
                <label key={k}>
                  {k}
                  <input
                    maxLength={1}
                    value={Object.keys(keys).find((key) => keys[key] === k) ?? ""}
                    onChange={(e) => {
                      const n = Object.fromEntries(Object.entries(keys).filter(([, v]) => v !== k));
                      if (e.target.value) n[e.target.value.toLowerCase()] = k;
                      assign(n);
                      localStorage.setItem("custom-keys", JSON.stringify(n));
                    }}
                  />
                </label>
              ))}
            </div>
          )}
          {dialog === "Array" && ids.length > 0 && (
            <ArrayTool
              p={p}
              ids={ids}
              apply={(next) => {
                update(next);
                open("");
              }}
            />
          )}
          {dialog === "Local difference" && result && current && reference && other>=0 && (
            <Lab style="Relative" p={p} data={result} field={field} refRun={reference} other={other} map={map} />
          )}
        </Modal>
      )}
      <StudioFooter
        activity={{tab,open:panel,count:studies.jobs.length,running:!!studies.stage,issue:!!failure||!!studies.queueError||issues.length>0}}
        notice={error || failure?.title}
        noticeAction={failure && p.study.res>4 && (failure.parameter==="resolution" || /RAM budget|triangles|memory allowance/i.test(failure.detail)) ?
          <button disabled={busy} onClick={()=>sizeMesh(d=>{delete d.qualityPasses; delete d.adaptiveStrips;},true)}>Fit mesh to budget</button>
          : failure ? <button onClick={()=>panel("Diagnostics")}>How to fix</button> :
          <button aria-label="Dismiss message" onClick={() => message("")}>×</button>}
        mode={mode}
        kind={modelKind}
        issue={!!error || !!failure}
        elements={result?.cells.length} seconds={result?.seconds}
        status={progress || studies.stage || (failure || error ? "Check model" : result?.fields.length ? "Solved" : result ? "Mesh ready" : "Ready")}
        busy={busy||!!studies.stage}
        detail={failure ? "Open Diagnostics to review the last failed calculation." : progress || (result?.seconds ? "Solve time " + result.seconds.toFixed(2) + " s" : undefined)}
        idle={
          p.flow && mode==="Materials" ? "Fluid properties apply to the entire open channel."
          : p.flow?.wake && mode==="Results" ? "Play to follow the wake. Opposite vorticity signs indicate clockwise and counterclockwise rotation."
          : p.flow?.wake && mode==="Study" ? "Duration sets the recording window after the wake develops."
          : p.flow && mode==="Study" ? "Set the observation time for the inlet release."
          : p.flow?.turbulent && mode==="Geometry" ? "For obstacles, choose Wake or Finite element in Physics. Turbulent mean requires a clear channel."
          : p.flow?.turbulent && mode==="Results" ? "Steady mean flow. Tracks exclude turbulent fluctuations. Select Eddy viscosity ratio to see the modeled mixing."
          : p.flow && mode==="Geometry" ? "Draw solid obstacles in the fluid. Leave both ends open."
          : mode === "Materials"
            ? p.items.length
              ? "Shift-click to assign several regions."
              : "Select a region to edit its properties. Templates stay unchanged."
            : mode === "Physics"
              ? !p.equations && (p.physics.heat || p.physics.electric !== "off")
                ? "Select a domain edge to edit its boundary conditions."
                : "Review the governing equations and field settings."
              : mode === "Study"
                ? "Configure the current model. Use Studies for parameter sweeps and optimization."
                : hint
        }
      >
      </StudioFooter>
    </div>
  );
}
