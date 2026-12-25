import { LiveDesign, type DraftListener } from "./LiveDesign";
import { frameAtTime, sectionFrame } from "./results/playback";
import { StudioTools, useDesktop } from "./StudioBar";
import { StudyModes } from "./StudyModes";
import { assignmentCommands, applyReference } from "./materials/library";
import { EditHistory, dimensionInput, bindDimension } from "./geometry";
import { Commands } from "./ViewportTools";
import { PanelDivider } from "./PanelDivider";
import { adaptiveQuantity } from "./model";
import { ChannelSettings } from "./ChannelSettings";
import { channelDefaults } from "./model";
import { saveSectionSnapshot } from "./results/sectionSnapshot";
import { resizePanel } from "./panelResize";
import { Distribution, Spectrum } from "./Measurements";
import { solveTiming, SolverError, type Diagnostic } from "./solver";
import { ConvergenceHistory, AnalysisDrawer, Swipe } from "./ResultTools";
import { RegionSummary, Trace } from "./insights";
import { checks, type Finding } from "./checks";
import { ScaleRange } from "./ScaleRange";
import { automaticPalette, companionVector, fieldRange, peakMagnitude } from "./fieldScale";
import { createPortal } from "react-dom";
import { RegionCoefficients } from "./materials/regions";
import { SectionAssignment, SectionRegions } from "./materials/section";
import { Options } from "./options";
import { HeatStudy, Timeline } from "./transient";
import { supportsTime, referenceSamples, triangleArea } from "./model";
import { LinkControl, Modal, NumberBox } from "./controls";
import { ExperimentControls } from "./bench";
import { Experiment } from "./experiment";
import { ModelEquations, PhysicsSections } from "./guide";
import { Inspector, type InspectorPage } from "./inspector";
import type { SectionState } from "./archive";
import { Mode, Modes, SolveAction, physicsKind, StudioFooter } from "./modes";
import { ArrayTool } from "./design";
import { ParameterDialog } from "./bindings";
import { Dock, ActivityTabs, useStudies, pythonScript } from "./studies";
import { Lab } from "./lab";
import { resolve } from "./parameters";
import {
  X,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Ruler,
  Wind, MoveUpRight, Map as MapIcon, Mountain, Waves, Grid2X2,
  Copy,
  ClipboardPaste,
  Group as Bundle,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { Shape, faces, numeric } from "./model";
let clipboard: Shape[] = [];
import { useState, useRef, useEffect, useMemo, ReactNode } from "react";
import {
  Box,
  MousePointer2,
  RectangleHorizontal,
  Circle,
  Hexagon,
  Hand,
  Undo2,
  Redo2,
  Plus,
  Minus,
  Play,
  Square,
  Magnet,
  SlidersHorizontal,
} from "lucide-react";
import {
  Project,
  Result,
  Selection,
  Curve,
  Point,
  View,
  Tool,
  color,
  title,
  tidyShape,
  download,
} from "./model";
import { Profile, PointReading, Results, cellAt, Reference, Palette, palettes } from "./analysis";
import { ImageDown, Grid3x3, Tags, Camera, ScanLine } from "lucide-react";
import { Properties, Check } from "./controls";
import { Drawing } from "./drawing";
import { SweepQueue, run, runJob, parameterList, Scan as SweepData } from "./solver";
import { Sweep, sweepPlan, type SweepPlan } from "./scan";
const tools = {
  select: MousePointer2,
  rectangle: RectangleHorizontal,
  circle: Circle,
  ellipse: Circle,
  polygon: Hexagon,
  pan: Hand,
};
type Props = {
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

export function Workspace({ actions: toolbar, initial, active, light, change, save, session, register }: Props) {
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
  const index = Math.min(frame, last);
  const result = useMemo(() => solution && index !== last ? sectionFrame(solution, index) : solution,
    [solution, index, last]);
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
  const [texture,setTexture]=useState(false);
  const [flowLines,showFlow]=useState(false);
  const [smoothMap, smooth] = useState(session?.smoothMap ?? true);
  const [contourLabels, showLabels] = useState(session?.contourLabels ?? false);
  const [scaleBar, showBar] = useState(session?.scaleBar ?? true);
  const [bounds, limits] = useState<[number, number] | null>(session?.bounds ?? null);
  const [vertical, direction] = useState(session?.vertical ?? false),
    [snap, snapping] = useState(true),
    [overlay, setOverlay] = useState(session?.overlay ?? false),
    [zoom, zoomTo] = useState(1),
    [fit, reset] = useState(0);
  const [progress, setProgress] = useState(""),
    [error, message] = useState(""),
    [failure, setFailure] = useState<Diagnostic & {operation: "mesh" | "solve"}>(),
    [scan, setScan] = useState<SweepData | null>(session?.scan ?? null);
  const [storedReference, setReference] = useState<Reference | null>(session?.reference ?? null),
    [runId, numberRun] = useState(session?.runId ?? 0),
    [paired, pair] = useState(session?.paired ?? true);
  const [palette, recolor] = useState<Palette | "Auto">(session?.palette ?? "Auto"),
    [log, setLog] = useState(session?.log ?? false),
    [outlines, outline] = useState(session?.outlines ?? true);
  const designLabels = useState(false), otherLabels = useState(true),
    designGrid = useState(false), otherGrid = useState(true),
    [focus, expand] = useState(false);
  const studies = useStudies(session);
  function keep(entry: Reference | null) {
    studies.pin(entry?.run ?? 0, solution?.fields.length ? runId : 0);
    setReference(entry);
  }
  useEffect(() => {
    register(() => ({
      path,
      profile,
      contours, smoothMap, scaleBar, contourLabels,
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
      overlay,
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
          : node === "study" || node === "sweep"
            ? "Study"
            : media
              ? "Materials"
              : "Geometry";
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
  const desktop = useDesktop();
  const [tab, panel] = useState("");
  const [vectors, arrows] = useState(!initial.flow?.particles);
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
    setField(0);
    setScan(scan);
    panel("");
  }
  function library() {
    open("Commands");
  }
  const actions: Record<string, () => void> = {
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
    Diagnostics: () => panel("Diagnostics"),
    "Undo history": () => panel("Undo history"),
    "Extrude in 3D": () => {
      if ([p.bg, ...p.items.map((s) => s.mat)].some((m) => m.tensor))
        return message("3D material transfer requires scalar indices.");
      const key = crypto.randomUUID();
      localStorage.setItem("extrude-" + key, JSON.stringify(p));
      window.open("/?volume&extrude=" + key, "_blank", "noopener");
    },
    "Export Python": () => pythonScript(p),
    "Save project": () => save(p),
    "Export PNG": exportPNG,
    Paste: paste,
    Undo: () => undo(),
    Redo: () => undo(true),
    "Toggle model panel": () => expand((v) => !v),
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
  const lastField = useRef<string | null>(null);
  useEffect(() => {
    if (current) lastField.current = current.name;
  }, [current]);
  const other =
    storedReference && current && p.w === storedReference.project.w && p.h === storedReference.project.h
      ? storedReference.data.fields.findIndex((f) => f.name === current.name && f.unit === current.unit)
      : -1;
  const compare = view === "result" && paired && other >= 0 && storedReference?.run !== runId;
  const timeMs = channel ? channel.duration * index / last : undefined;
  const refChannel = storedReference?.data.channel;
  const refTimeline = storedReference?.data.timeline;
  const referenceFrame = compare && refChannel && timeMs !== undefined
    ? frameAtTime(timeMs, refChannel.duration, refChannel.last)
    : compare && refTimeline && timeNs !== undefined
      ? frameAtTime(timeNs, refTimeline.duration, refTimeline.samples[0].length - 1)
      : undefined;
  const reference = useMemo(() => {
    if (!storedReference || referenceFrame === undefined) return storedReference;
    return {
      ...storedReference,
      data: sectionFrame(storedReference.data, referenceFrame),
      timeNs: refTimeline && timeNs !== undefined ? Math.min(timeNs, refTimeline.duration) : undefined,
    };
  }, [storedReference, referenceFrame, refTimeline, timeNs]);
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
  const range = current?.name.startsWith("Δ ") || (!timeline && minimum < 0 && maximum > 0) ? [-limit,limit] : timeline?.ranges[field];
  const [low, high] = bounds ?? (range ? [Math.min(minimum, range[0]), Math.max(maximum, range[1])] : [minimum, maximum]);
  const [representation, display] = useState<"Map"|"Surface"|"Phase">("Map");

  const opticalMode = Number(current?.name.match(/^Mode (\d+) ·/)?.[1])-1;
  const phaseAvailable = !!result?.phasors?.[opticalMode];
  const alternate = view==="result" && !compare && (representation==="Surface" || (representation==="Phase" && phaseAvailable));
  useEffect(()=>{
    if (compare || view!=="result" || (representation==="Phase" && !phaseAvailable)) display("Map");
  },[compare,view,representation,phaseAvailable]);
  const [placingProbe, setPlacingProbe] = useState(false);
  useEffect(() => setPlacingProbe(false), [active, view, field, runId, path, point, alternate, drawer]);
  const displayKey = useRef({ field, runId, w: p.w, h: p.h });
  useEffect(() => {
    const previous = displayKey.current;
    if (previous.field !== field || previous.runId !== runId) limits(null);
    if (previous.w !== p.w || previous.h !== p.h) drawPath(null);
    displayKey.current = { field, runId, w: p.w, h: p.h };
  }, [field, runId, p.w, p.h]);
  const useLog = log && low >= 0 && high > low;
  const map =
    palette === "Auto"
      ? automaticPalette(current?.name ?? "", minimum < 0 && maximum > 0)
      : palette;
  function exportPNG() {
    saveSectionSnapshot(p.name, view, current?.name, runId, reference);
  }
  const [edits] = useState(() => new EditHistory<Project>(80));
  const worker = useRef<AbortController | null>(null);
  const findings = useMemo(() => checks(p, solution), [p, solution]);
  const blocked = findings.some((item) => item.severity === "Error");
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
    worker.current?.abort();
    worker.current = null;
    setProgress("");
  }
  useEffect(
    () => () => {
      worker.current?.abort();
      worker.current = null;
    },
    [],
  );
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
    if (!restoring) studies.publish([]);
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
    const diagnostic = cause instanceof SolverError && cause.diagnostic
      ? cause.diagnostic
      : {title, detail: cause instanceof Error ? cause.message.trim() : String(cause)};
    setFailure({...diagnostic, operation});
    studies.log(title + " · See Diagnostics");
    panel("Diagnostics");
  }
  async function sizeMesh(fn: (draft: Project) => void) {
    if (worker.current) return;
    const candidate = structuredClone(p);
    fn(candidate);
    if (candidate.adaptiveTarget !== p.adaptiveTarget) {
      // A stopping tolerance does not change the preview mesh.
      update(candidate, "mesh");
      if (result && !result.fields.length) data(result);
      return;
    }
    const job = new AbortController();
    worker.current = job;
    message("");
    setProgress("Checking mesh");
    try {
      const fitDensity = candidate.study.res !== p.study.res || (candidate.adaptiveMesh && !p.adaptiveMesh);
      const preview = await runJob<Result>({...resolve(structuredClone(candidate)), fitDensity}, "mesh", job.signal, setProgress);
      if (job.signal.aborted) return;
      if (candidate.transient && preview.cells.length * (candidate.transient.steps + 1) > 1500000)
        throw Error("Reduce the time steps before refining this mesh.");
      if (candidate.physics.optical && !candidate.equations && preview.cells.length * candidate.study.order ** 2 > 26000)
        throw Error("Reduce the field order or resolution before refining this mesh.");
      const requested = candidate.study.res;
      candidate.study.res = preview.resolution ?? requested;
      update(candidate, "mesh");
      assigning(false);
      show("mesh");
      data(preview);
      if (candidate.study.res !== requested)
        message("Using resolution " + candidate.study.res + " to stay within " + preview.triangleLimit?.toLocaleString("en-US") + " triangles.");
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
    if (next) update({ ...structuredClone(next), name: p.name }, "domain", false);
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
    const job = new AbortController();
    worker.current = job;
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
          studies.record(copy, out, series.rows.length > 0);
          if (!out.observables.length) throw Error("No numeric observables for this model.");
          if (out.tracking) (series.tracking ??= []).push(out.tracking);
          series.labels = out.observables.map(([k]) => k);
          series.rows.push([v, ...out.observables.map(([, n]) => n)]);
          setScan({ ...series, rows: series.rows.slice(), tracking:series.tracking?.slice() });
        };
        if (p.physics.optical && !p.equations) {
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
      const refined = quantity ? await runJob<{model:Project;data:Result}>(
        {model:resolve(structuredClone(p)), quantity, tolerance:p.adaptiveTarget ?? 1}, "refine", job.signal, status) : null;
      const started = performance.now();
      const out = refined?.data ?? await run(p, action, job.signal, status);
      if (job.signal.aborted) return;
      const dest = action === "solve" ? "result" : "mesh";
      if (action === "solve") {
        if (!refined) solveTiming(p, out.cells.length, (performance.now()-started)/1000);
        const completed = studies.record(refined?.model ?? p, out);
        if (singleSolve.current?.background) return;
        if (refined) { set(refined.model); change(refined.model); }
        numberRun(completed);
        pair(true);
      }
      data(out);
      const retained = out.fields.findIndex((f) => f.name === lastField.current);
      setField(
        retained >= 0
          ? retained
          : p.flow?.wake ? Math.max(0, out.fields.findIndex(f=>f.name==="Vorticity"))
          : p.physics.electric === "static"
            ? Math.max(
                0,
                out.fields.findIndex((f) => f.name === "Electric field"),
              )
            : 0,
      );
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
      if (worker.current === job) {
        singleSolve.current = null;
        worker.current = null;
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
      if (k === "escape" && document.querySelector(".view-exports:popover-open")) return;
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
        if (e.shiftKey) expand(v => !v);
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
      ? alternate ? representation==="Surface" ? "Drag to rotate. Scroll to zoom. Height represents the field value." : "Choose E or H and play the phase or drag the slider." : placingProbe ? "Click the field to place one probe. Escape cancels." : "Hover to read the field. Open Probes to measure a point."
      : view === "mesh"
        ? "Click a triangle to inspect it and refine its region"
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
      const control = document.querySelector<HTMLElement>(`#section-panel [aria-label="${reviewTarget.field}"]`);
      const input = control?.querySelector<HTMLElement>("button[aria-pressed=true]") ?? control;
      input?.focus({preventScroll:true});
      input?.scrollIntoView({block:"nearest"});
    }
    setReviewTarget(undefined);
  }, [active, mode, busy, reviewTarget]);
  function locate(issue: Finding) {
    expand(false);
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
              <Icon style={{ color: color(i) }} />,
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
  const inlineTools = desktop && view === "result" && result && current && !channel && !timeline?.samples[field];
  const viewportTools = (
    <div className="viewport-tools" role="group" aria-label="Viewport controls">
      {view === "design" && (
        <>
          <button aria-label="Toggle grid" aria-pressed={grid} onClick={() => showGrid(!grid)}>
            <Grid3x3 />
          </button>
          <button aria-label="Toggle region labels" aria-pressed={labels} onClick={() => label(!labels)}>
            <Tags />
          </button>
        </>
      )}
      <button aria-label="Zoom out" onClick={() => zoomTo(Math.max(0.5, zoom / 1.25))}>
        <Minus />
      </button>
      <button aria-label="Fit view" onClick={fitView} data-help="Fit view">
        {Math.round(zoom * 100)}%
      </button>
      <button aria-label="Zoom in" onClick={() => zoomTo(Math.min(6, zoom * 1.25))}>
        <Plus />
      </button>
      <span className="view-separator"/>
      <button aria-label="Snapshot" data-help="Save canvas snapshot" onClick={exportPNG}><ImageDown /></button>
    </div>
  );
  const docked = desktop && !focus;
  return (
    <div hidden={!active} data-physics={modelKind} className={"workspace work2 " + (swap ? "swapped " : "") + (focus ? "left-off " : "")}>
      <div className="studio-body">
      <div className="workflow">
        <Modes solved={!!result?.fields.length} mode={mode} go={go} busy={busy && !singleSolve.current}>
          <Inspector
            locate={locate}
            ref={inspector}
            model={p}
            warnings={findings}
            data={result}
            field={field}
            verified={({model,data})=>{
              if(model.format===2 && "observables" in data)
                restore({project:model, data, run:studies.record(model,data)});
            }}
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
          <div className="bar-history">
            <button aria-label="Undo" disabled={!edits.past.length} onClick={() => undo()}><Undo2 /></button>
            <button aria-label="Redo" disabled={!edits.future.length} onClick={() => undo(true)}><Redo2 /></button>
          </div>
          <SolveAction
            id="solve"
            busy={busy}
            blocked={blocked || (node === "sweep" && sweep?.start === sweep?.end)}
            label={node === "sweep" ? sweepQueue.resumable(sweepKey) ? "Resume sweep" : "Run sweep" : p.equations ? "Solve equations" : "Solve"}
            action={busy ? cancel : runStudy}
          />
        </>, toolbar)}
      </div>
      <main>
        <div className="model2 dock" id={active ? "section-panel" : undefined} key={mode}>
          <nav>
            {mode === "Physics" &&
              !p.equations &&
              (node === "boundary" || p.physics.heat || p.physics.optical || p.physics.electric !== "off") && (
                <PhysicsSections
                  boundaries={node === "boundary"}
                  select={(show) => choose(show ? "boundary" : "physics")}
                />
              )}
            {node === "boundary" && !p.equations && (p.physics.heat || p.physics.electric !== "off") && (
              <div className="edge-options" role="group" aria-label="Domain edge">
                {["All", ...faces].map((face, i) => (
                  <button key={face} aria-pressed={edge === i - 1} onClick={() => highlight(i - 1)}>
                    {face}
                  </button>
                ))}
              </div>
            )}
            {(node === "physics" || node === "boundary") && (
              <ModelEquations
                model={p}
                editor={
                  node === "boundary"
                    ? undefined
                    : {
                        dimension: 2,
                        link: (link) => <LinkControl link={link} p={p} edit={edit} />,
                        custom: () => inspector.current?.("Equations"),
                        toggle: (kind) =>
                          edit((d) => {
                            if (kind==="flow") {
                              if(d.flow)delete d.flow;
                              else {
                                d.flow={...channelDefaults,duration:d.w*.8};
                                d.physics={optical:false,electric:"off",heat:false};
                                delete d.feedback;
                                delete d.coupling;
                                delete d.bend;
                              }
                            } else if (kind === "wave") d.physics.optical = !d.physics.optical;
                            else if (kind === "heat") d.physics.heat = !d.physics.heat;
                            else d.physics.electric = d.physics.electric === kind ? "off" : kind;
                          }),
                      }
                }
              />
            )}
            {mode === "Materials" && !p.flow && (
              <SectionRegions p={p} ids={ids} select={(id, append) => id === -1 ? choose("domain") : pick([id], append)} />
            )}
            {mode === "Geometry" && (
              <>
                <div className="dock-title">
                  Regions
                  <button
                    className="parameter-link"
                    data-help="Define named lengths and use expressions to drive dimensions."
                    onClick={() => open("Parameters")}
                  >
                    Parameters
                  </button>
                </div>
                {p.items.length > 0 && <div className="tree">{regions}</div>}
                {active && <LiveDesign model={p} selected={typeof node==="number"?node:-1} listener={designListener} busy={busy}/>}
              </>
            )}
            {mode === "Study" && !p.flow && (
              <div className="study-choice">
                <StudyModes choices={{ single: "Single solve", sweep: "Sweep" }}
                  value={node === "sweep" ? "sweep" : "single"}
                  onChange={value => choose(value === "sweep" ? "sweep" : "study")} />
              </div>
            )}
            {reference && mode !== "Results" && (
              <div className="stored">
                <Camera />
                Run {reference.run} kept
                <button title="Clear stored run" onClick={() => keep(null)}>
                  ×
                </button>
              </div>
            )}
          </nav>
          <aside>
            {mode === "Materials" && !p.flow && (
              <div className="region-editor">
                {ids.length > 1 && <strong>{ids.length} regions</strong>}
                {locked ? (
                  <p>Unlock the selection in Geometry to assign materials.</p>
                ) : (
                  !p.equations && (
                    <SectionAssignment
                      p={p}
                      targets={ids.length ? ids : [-1]}
                      apply={(values) => {
                        edit((d) => {
                          if (ids.length) ids.forEach((id, i) => (d.items[id].mat = structuredClone(values[i])));
                          else d.bg = structuredClone(values[0]);
                        });
                        multi(extra);
                      }}
                    />
                  )
                )}
              </div>
            )}
            {node === "study" && supportsTime(p) && <HeatStudy p={p} edit={edit} />}
            {node === "result" && result && current ? (
              <>
                <Results
                  difference={relative => {
                    if (!previous || !solution || !reference) return;
                    try {
                      const peak = peakMagnitude(previous.values);
                      if (relative && !peak) return message("The reference peak is zero.");
                      const baseline = referenceSamples(result, reference.data, previous.values);
                      const values = current.values.map((v,i)=>(v-baseline[i])*(relative ? 100/peak : 1));
                      if (!values.every(Number.isFinite)) return message("Difference outside numerical range.");
                      const instant = timeMs !== undefined ? " at "+numeric(timeMs)+" ms" : timeline?.samples[field] ? " at "+numeric(timeline.duration*index/last)+" ns" : "";
                      const refTime = reference.timeNs ?? reference.data.timeline?.duration;
                      const name = "Δ "+current.name+instant+" − run "+reference.run+
                        (refMs !== undefined ? " at "+numeric(refMs)+" ms" : refTime !== undefined ? " at "+numeric(refTime)+" ns" : "")+(relative ? " (%)" : "");
                      const nextField = {name,unit:relative ? "%" : current.unit,values};
                      const fields = [...solution.fields];
                      const found = fields.findIndex(f=>f.name===name);
                      const nextIndex = found < 0 ? fields.length : found;
                      fields[nextIndex] = nextField;
                      const next = {...solution,fields};
                      setSolution(next);
                      studies.set(old=>old.map(r=>r.run===runId ? {...r,data:next} : r));
                      pair(false);
                      setField(nextIndex);
                      limits(null);
                    } catch(e) {message((e as Error).message);}
                  }}
                  localDifference={()=>open("Local difference")}
                  swipe={swipe} split={split}
                  current={{ project: p, data: result, run: runId, timeNs }}
                  reference={reference}
                  store={(r) => {
                    keep(r);
                    pair(true);
                  }}
                  compare={compare}
                  toggle={pair}
                  field={field}
                  select={setField}
                  other={other}
                />
                <ModelEquations model={p}/>
              </>
            ) : node === "sweep" && sweep ? (
              <Sweep project={p} plan={sweep} change={setSweep} scan={scan} busy={busy} />
            ) : (
              <>
                {node === "mesh" && target >= 0 && (
                  <section className="mesh-block group" data-help="Click a triangle to select its region. Refine the grid strips spanning this shape.">
                    <h3>{p.items[target].name}</h3>
                    <div className="option-row">Local refinement
                      <div className="row">
                        <button aria-label="Less local refinement" disabled={busy || (p.items[target].refinement ?? 1) <= 1}
                          onClick={() => sizeMesh(d => { const s = d.items[target]; if (s.refinement === 2) delete s.refinement; else s.refinement = (s.refinement ?? 2) - 1; })}><Minus/></button>
                        <output>{p.items[target].refinement ?? 1}×</output>
                        <button aria-label="More local refinement" disabled={busy || (p.items[target].refinement ?? 1) >= 4}
                          onClick={() => sizeMesh(d => d.items[target].refinement = (d.items[target].refinement ?? 1) + 1)}><Plus/></button>
                      </div>
                    </div>
                  </section>
                )}
                {node === "mesh" && result && cell >= 0 && result.cells[cell] && (
                  <section className="group">
                    Triangle {cell}
                    <p>Nodes · {result.cells[cell].join(", ")}</p>
                    <p>Area · {numeric(triangleArea(result, cell), 5)} µm²</p>
                    <p>
                      Quality {result.quality[cell].toFixed(5)}
                      {target !== result.labels[cell] - 1 && " · " + (p.items[result.labels[cell] - 1]?.name ?? "Background")}
                    </p>
                  </section>
                )}
                {node === "mesh" && !result && (error || failure) && !busy && (
                  <button onClick={() => calculate("mesh")}>Retry mesh</button>
                )}
                <fieldset disabled={locked || (mode === "Mesh" && busy)} className="inspector">
                  {p.flow && (mode==="Physics" || mode==="Study" || mode==="Materials") ? (
                    <ChannelSettings project={p} panel={mode} edit={edit}/>
                  ) : mode === "Materials" && ids.length > 1 ? (
                    <p>Select one region to inspect its properties.</p>
                  ) : mode === "Materials" && p.equations ? (
                    <RegionCoefficients
                      rows={p.equations}
                      region={
                        typeof node === "number"
                          ? p.items.slice(0, node + 1).filter((item) => item.op === "layer").length
                          : 0
                      }
                    />
                  ) : (
                    <Properties
                      materialsOnly={mode === "Materials"}
                      edge={edge}
                      key={node}
                      node={node}
                      p={p}
                      edit={mode === "Mesh" ? sizeMesh : edit}
                      duplicate={duplicate}
                      remove={remove}
                      result={result}
                    />
                  )}
                </fieldset>
              </>
            )}
            {mode === "Study" && !p.flow && node === "study" && (
              <ExperimentControls
                busy={busy}
                ready={!blocked}
                run={() => calculate("solve")}
                variables={[
                  ...parameterList(p).map((v) => ({ ...v, set: (value: number) => edit((d) => v.set(d, value)) })),
                ]}
              />
            )}
            {mode === "Study" && !p.flow && (
              <Experiment
                base={p}
                apply={(m) => {
                  if (m.format === 2) update(m, "study");
                }}
              />
            )}
          </aside>
        </div>
        <PanelDivider panel="section-panel" mode={mode} collapsed={focus} toggle={()=>expand(!focus)}
          resize={event=>resizePanel(event,"left",swap)} />
        <div className="stage">
          {dimension && node === dimension.index && mode === "Geometry" && p.items[dimension.index] &&
            <label className="dimension-editor" style={{left:Math.max(4,Math.min(innerWidth-162,dimension.x-72)),top:Math.max(4,Math.min(innerHeight-44,dimension.y-20))}}>
              <input autoFocus aria-label="Edit dimension" defaultValue={p.items[dimension.index][dimension.key]}
                onFocus={e=>e.target.select()} onBlur={()=>setDimension(null)}
                onKeyDown={e=>{
                  e.stopPropagation();
                  if (e.key==="Escape") setDimension(null);
                  if (e.key!=="Enter") return;
                  let input;
                  try {
                    input = dimensionInput(e.currentTarget.value, p.parameters);
                  } catch (error) {
                    message((error as Error).message);
                    return;
                  }
                  const { value, source } = input;
                  const shape=p.items[dimension.index];
                  const horizontal = p.w-2*Math.abs(shape.x), vertical = p.h-2*Math.abs(shape.y);
                  const limit = shape.kind==="circle" ? Math.min(horizontal,vertical) : dimension.key==="w" ? horizontal : vertical;
                  if (!(value>=1e-6 && value<=limit)) {
                    message("Enter a positive length inside the domain.");
                    return;
                  }
                  edit(d=>{
                    const item=d.items[dimension.index];
                    if (source) bindDimension(d, dimension.index, "size", dimension.key === "w" ? 0 : 1, source);
                    item[dimension.key]=value;
                    if(item.kind==="circle")item.h=value;
                  });
                  setDimension(null);
                }}/>µm
            </label>}
          {context && mode === "Geometry" && ids.length > 0 && <div className="region-menu" role="group" aria-label="Region actions"
            style={{left:context[0],top:context[1]}}
            onBlur={e=>{if (!e.currentTarget.contains(e.relatedTarget)) setContext(null)}}
            onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setContext(null)}}}>
            <button autoFocus onClick={()=>{setContext(null);go("Materials")}}>Assign material</button>
            <button onClick={()=>{setContext(null);go("Mesh")}}>Local refinement</button>
            <button onClick={()=>{setContext(null);duplicate()}}>Duplicate</button>
            <button disabled={locked} onClick={()=>{setContext(null);open("Array")}}>Create array</button>
            <button disabled={locked} onClick={()=>{setContext(null);remove()}}>Delete</button>
          </div>}
          <StudioTools target={active && mode === "Geometry" ? toolbar : null}>
          <div
            className="tools" data-results={view==="result" || undefined} data-geometry={mode === "Geometry"}
            hidden={view === "mesh" || (view === "design" && mode !== "Geometry")}
            role="group"
            aria-label="Canvas tools"
          >
            {view === "design" && mode !== "Geometry" ? null : view === "design" ? (
              <>
                {(Object.keys(tools) as Tool[]).map((id, i) => {
                  const Icon = tools[id];
                  return (
                    <button
                      key={id}
                      data-action={id}
                      data-help={
                        title(id) +
                        " (" +
                        "VRCEPH"[i] +
                        ") · " +
                        (id === "select"
                          ? "Click a region to edit it. Shift-click to extend the selection."
                          : id === "polygon"
                            ? "Click vertices, then click the first point to close."
                            : id === "pan"
                              ? "Drag the canvas to pan."
                              : "Drag to draw or click once to place.")
                      }
                      aria-label={title(id)}
                      className={(tool === id ? "active " : "") + id}
                      onClick={() => {
                        measure(false);
                        setTool(id);
                        message("");
                      }}
                    >
                      <Icon />
                      {id !== "pan" && <span>{title(id)}</span>}
                    </button>
                  );
                })}
                <div className="grow" />
                <button
                  className={snap ? "active" : ""}
                  aria-pressed={snap}
                  data-help="Snap to the grid and polygon targets · Hold Alt to bypass"
                  onClick={() => snapping(!snap)}
                >
                  <Magnet />
                  Snap
                </button>
              </>
            ) : view === "mesh" ? null : (
              result && (
                <>
                  {focus && (
                    <Options
                      label="Field"
                      id={active ? "field" : undefined}
                      value={field}
                      onPick={(nextValue) => setField(+nextValue)}
                    >
                      {result.fields.map((f, i) => (
                        <option key={f.name} value={i}>
                          {f.name}
                        </option>
                      ))}
                    </Options>
                  )}
                  {!compare && (surfaceSupport || phaseAvailable) && <div className="result-group view-choices" role="group" aria-label="Field view">
                    <button aria-label="Map" aria-pressed={!alternate} data-help="Inspect the solved cells and place probes on the cross section." onClick={()=>display("Map")}><MapIcon/><span>Map</span></button>
                    {surfaceSupport && <button aria-label="Surface" aria-pressed={representation==="Surface"} data-help="Plot field values as height. Drag to rotate the surface." onClick={()=>display("Surface")}><Mountain/><span>Surface</span></button>}
                    {phaseAvailable && <button aria-label="Phase" aria-pressed={representation==="Phase"} data-help="Animate the selected mode’s transverse electric or magnetic field." onClick={()=>display("Phase")}><Waves/><span>Phase</span></button>}
                  </div>}
                  {!alternate && <>
                    <div className="result-group overlays" role="group" aria-label="Field overlays">
                      {vector && <>
                        <button aria-label={current?.planar?"Arrows":vector.name+" arrows"} aria-pressed={vectors}
                          data-help={"Show "+vector.name.toLowerCase()+" direction and relative strength."} onClick={()=>arrows(!vectors)}>
                          <MoveUpRight/><span>Arrows</span>
                        </button>
                        <button aria-label={texture?"Flow texture":"Streamlines"} aria-pressed={flowLines}
                          data-help={texture?"Show field orientation as a texture.":"Trace the vector field. Motion indicates direction only."} onClick={()=>showFlow(!flowLines)}>
                          <Wind/><span>{texture?"Texture":"Streamlines"}</span>
                        </button>
                      </>}
                      <button aria-label="Mesh overlay" data-help="Show triangle edges over the field." aria-pressed={overlay} onClick={()=>setOverlay(!overlay)}>
                        <Grid2X2/><span>Mesh</span>
                      </button>
                    </div>
                    <button className="plot-trigger" popoverTarget={active ? "plot-settings" : undefined} aria-label="Plot settings"
                      data-help="Set the color scale, interpolation, contours and display style."><SlidersHorizontal /></button>
                  </>}
                </>
              )
            )}
          </div>
          </StudioTools>
          {active && view === "result" && current && (
            <div popover="auto" role="dialog" aria-label="Plot settings" id="plot-settings">
              <div className="spread">
                <strong>Plot settings</strong>
                <button popoverTarget="plot-settings" popoverTargetAction="hide" aria-label="Close plot settings">
                  <X />
                </button>
              </div>
              {vector && <Options label="Flow style" caption="Flow style" value={texture?"texture":"lines"} onPick={v=>{setTexture(v==="texture");showFlow(true)}}>
                <option value="lines">Lines</option><option value="texture">Texture</option>
              </Options>}
              <div className="group color-controls">
                  <label
                    className="palette-picker"
                    data-help="Auto chooses a palette for the field. Signed values use a balanced scale."
                  >
                    <span
                      aria-hidden="true"
                      style={{ background: "linear-gradient(90deg, " + palettes[map].join(",") + ")" }}
                    />
                    <select
                      className="palette"
                      aria-label="Color map"
                      value={palette}
                      onChange={(e) => recolor(e.target.value as Palette | "Auto")}
                    >
                      {["Auto", ...Object.keys(palettes)].map((k) => (
                        <option value={k} key={k}>
                          {k === "Auto" ? "Auto · " + map : k}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={low < 0 || low === high}
                    aria-pressed={useLog}
                    aria-label="Logarithmic color scale · six decades"
                    onClick={() => setLog(!log)}
                  >
                    Log
                  </button>
                  <button
                    aria-label="Show material interfaces"
                    aria-pressed={outlines}
                    onClick={() => outline(!outlines)}
                  >
                    <ScanLine />
                  </button>
                <div data-help="Area-weighted interpolation within each material. Probes and exports retain cell samples.">
                  <Check label="Smooth within materials" value={smoothMap} onChange={smooth} />
                </div>
                <Check label={smoothMap ? "Isolines" : "Cell contours"} value={contours} onChange={contour} />
                {smoothMap && contours && <Check label="Label isolines" value={contourLabels} onChange={showLabels}/>}
                <Check label="Scale bar" value={scaleBar} onChange={showBar} />
              </div>
            </div>
          )}
          {alternate && active && current && result && <Lab style={representation==="Phase"?"Phase":"Surface"} limits={bounds} p={p} data={result} field={field} map={map} />}
          <div hidden={alternate} className={"plots " + (compare ? swipe?"paired swiping":"paired" : "")}>
            {compare && swipe && <Swipe key={runId}/>}
            {(compare ? [false, true] : [false]).map((ref) => (
              <div key={String(ref)} className="viewport">
                {view === "result" && (compare || focus) && (
                  <div className="run-label">
                    {ref ? "Reference" : "Run"} {ref ? reference!.run : runId}{" "}
                    {compare && " · " + (ref ? reference!.project.name : p.name)}
                    {compare && timeMs !== undefined && (!ref || refMs !== undefined) && " · " + numeric(ref ? refMs! : timeMs) + " ms"}
                    {compare && (ref ? reference?.data.timeline : timeline) && " · " + numeric(ref ? (reference!.timeNs ?? reference!.data.timeline!.duration) : timeNs!) + " ns"}
                  </div>
                )}
                <Drawing
                  preview={candidate=>designListener.current?.(candidate)}
                  channelFrame={ref ? referenceFrame : index}
                  selectedCell={cell}
                  smoothMap={smoothMap}
                  contourLabels={contourLabels}
                  scaleBar={scaleBar}
                  contours={contours}
                  profile={profile}
                  placingProbe={placingProbe}
                  path={profile ? path : null}
                  drawPath={drawPath}
                  materialsOnly={mode === "Materials"}
                  context={mode === "Geometry" ? (x,y) => setContext([Math.max(0, Math.min(innerWidth-190,x)),Math.max(0, Math.min(innerHeight-210,y))]) : undefined}
                  ids={ids}
                  pick={pick}
                  face={edge}
                  edge={(i) => {
                    if (p.equations || (!p.physics.heat && !p.physics.optical && p.physics.electric === "off")) return;
                    choose("boundary");
                    if (p.physics.heat || p.physics.electric !== "off") highlight(i);
                  }}
                  inspect={(i) => {
                    inspect(i);
                    if (result && i >= 0) setRegion(result.labels[i] - 1);
                  }}
                  measure={measuring}
                  distance={read}
                  editDimension={(key,x,y) => {
                    if (typeof node === "number") setDimension({index:node,key,x,y});
                  }}
                  key={fit}
                  active={active && !alternate}
                  project={ref ? reference!.project : p}
                  selected={node}
                  view={view}
                  tool={tool}
                  snap={snap}
                  light={light}
                  zoom={zoom}
                  fieldIndex={ref ? other : field}
                  data={ref ? reference!.data : result}
                  reference={ref}
                  palette={map}
                  low={low}
                  high={high}
                  log={useLog}
                  grid={grid}
                  labels={labels}
                  outlines={outlines}
                  vectors={vectors}
                  texture={texture}
                  streamlines={flowLines && !!vector}
                  selectRegion={i=>{
                    setMeasurement({run:runId,label:i});
                    if(drawer!=="Probes")openDrawer("Integrals");
                  }}
                  zoomTo={zoomTo}
                  paired={compare}
                  point={point}
                  vertical={vertical}
                  showMesh={overlay}
                  busy={busy && !singleSolve.current}
                  commit={update}
                  select={choose}
                  probe={v=>{probe(v);if(!profile)openDrawer("Probes")}}
                  message={message}
                  cancel={() => setTool("select")}
                />
              </div>
            ))}
            {view==="result" && current && <ScaleRange key={field} values={current.values} reference={previous?.values}
              low={low} high={high} log={useLog} palette={map} unit={current.unit} set={limits} manual={!!bounds} reset={()=>limits(null)}/>}
          </div>
          {!alternate && view === "result" && result && current && (
            <AnalysisDrawer tools={inlineTools && viewportTools} active={drawer} select={openDrawer}
              panels={{
              Profile:<Profile
              path={path}
              drawPath={drawPath}
              data={result}
              project={p}
              field={field}
              reference={compare ? reference : null}
              other={other}
              point={point}
              probe={probe}
              vertical={vertical}
              direction={direction}
              pin={pin}
              setPin={setPin}
            />,
            Probes:<PointReading placing={placingProbe} togglePlacement={() => setPlacingProbe(!placingProbe)} data={result} project={p} field={field} reference={compare?reference:null} other={other} point={point} probe={probe}/>,
            Convergence:result.refinement && <ConvergenceHistory study={result.refinement}/>,
              Distribution:<Distribution data={result} field={current}/>,
            Spectrum:(timeline?.samples[field]?.length ?? 0) >= 4 && readingCell>=0 && timeline && <Spectrum samples={timeline.samples[field]} index={readingCell} duration={timeline.duration} unit={current.unit}/>,
            "Time history":timeline?.samples[field] && readingCell>=0 && <Trace samples={timeline.samples[field]} index={readingCell} frame={index}
              duration={timeline.duration} unit={current.unit} seek={seek}/>,
            Integrals:<RegionSummary data={result} project={p} region={measurement.run===runId?measurement.label:-1} field={field} select={label=>setMeasurement({run:runId,label})}/>
          }}/>
          )}
          <div className="under" hidden={!!inlineTools || (alternate && !timeline?.samples[field] && !channel)}>
            {active && view==="result" && channel && <Timeline allowExport={!alternate} key={runId+"-particles"} duration={channel.duration} unit="ms" last={last} index={index} seek={seek}/>}
            {active && view === "result" && timeline?.samples[field] && (
              <Timeline allowExport={!alternate} key={runId + "-" + field} duration={timeline.duration} last={last} index={index} seek={seek} />
            )}
            {view === "design" && (
              <>
                <button
                  aria-label="Measure distance"
                  data-help="Drag between two points to measure the distance in µm."
                  aria-pressed={measuring}
                  onClick={() => {
                    measure(!measuring);
                    setTool("select");
                    read("");
                  }}
                >
                  <Ruler />
                  {measuring ? distance : ""}
                </button>
                <button
                  data-help="Add construction guides"
                  onClick={() => {
                    const input = prompt("Guide intersection x, y (µm)", "0, 0");
                    if (!input) return;
                    const xy = input.split(",").map(Number);
                    if (xy.length === 2 && xy.every(Number.isFinite) && (p.guides?.length ?? 0) < 50)
                      edit((d) => (d.guides = [...(d.guides ?? []), xy as Point]));
                    else message("Enter two coordinates. Up to 50 guide pairs.");
                  }}
                >
                  + Guides
                </button>
              </>
            )}
            <div className="grow" />
            {mode === "Geometry" && ids.length > 0 && (
              <div className="context-tools" role="group" aria-label="Selection actions">
                <small>{ids.length} selected</small>
                <button aria-label="Copy" onClick={copySelection}>
                  <Copy />
                </button>
                <button aria-label="Paste" onClick={paste}>
                  <ClipboardPaste />
                </button>
                <button disabled={locked} onClick={() => open("Array")}>
                  Array
                </button>
                <button aria-label="Group or ungroup" disabled={locked} onClick={arrange}>
                  <Bundle />
                  Group
                </button>
                {ids.length > 1 && (
                  <select
                    aria-label="Align selection"
                    disabled={locked}
                    value=""
                    onChange={(event) => {
                      const [axis, side] = event.target.value.split(":") as ["x" | "y", string];
                      const size = axis === "x" ? "w" : "h";
                      if (ids.some((i) => p.items[i].bind?.[axis]))
                        return message("Clear the position binding before aligning.");
                      if (side === "distribute") {
                        const sorted = [...ids].sort((a, b) => p.items[a][axis] - p.items[b][axis]);
                        const start = p.items[sorted[0]][axis],
                          end = p.items[sorted.at(-1)!][axis];
                        edit((d) =>
                          sorted.forEach(
                            (id, index) => (d.items[id][axis] = start + ((end - start) * index) / (sorted.length - 1)),
                          ),
                        );
                        multi(extra);
                        return;
                      }
                      const left = Math.min(...ids.map((i) => p.items[i][axis] - p.items[i][size] / 2));
                      const right = Math.max(...ids.map((i) => p.items[i][axis] + p.items[i][size] / 2));
                      edit((d) => {
                        for (const i of ids) {
                          const s = d.items[i];
                          s[axis] =
                            side === "min"
                              ? left + s[size] / 2
                              : side === "max"
                                ? right - s[size] / 2
                                : (left + right) / 2;
                        }
                      });
                      multi(extra);
                    }}
                  >
                    <option value="" disabled>
                      Align
                    </option>
                    <option value="x:min">Left</option>
                    <option value="x:center">Center x</option>
                    <option value="x:max">Right</option>
                    <option value="y:min">Bottom</option>
                    <option value="y:center">Center y</option>
                    <option value="y:max">Top</option>
                    <option disabled={ids.length < 3} value="x:distribute">
                      Distribute centers X
                    </option>
                    <option disabled={ids.length < 3} value="y:distribute">
                      Distribute centers Y
                    </option>
                  </select>
                )}
                <button disabled={locked} aria-label="Raise layer" onClick={() => changeOrder(1)}>
                  <ArrowUp />
                </button>
                <button disabled={locked} aria-label="Lower layer" onClick={() => changeOrder(-1)}>
                  <ArrowDown />
                </button>
              </div>
            )}
            <div className="grow" />
            {!alternate && !inlineTools && viewportTools}
          </div>
        </div>
        {docked && activity}
      </main>
      </div>
      {dialog === "Commands" ? <Commands close={()=>open("")} actions={{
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
          limits(null);
        }])),
      }}/> : dialog === "Parameters" ? (
        <ParameterDialog model={p} initial={typeof node === "number" ? node : -1}
          close={() => open("")} apply={next => update(next)}/>
      ) : dialog && (
        <Modal heading={dialog} close={() => open("")}>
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
        notice={error}
        noticeAction={<button aria-label="Dismiss message" onClick={() => message("")}>×</button>}
        mode={mode}
        kind={modelKind}
        issue={!!error || !!failure}
        status={progress || (failure || error ? "Check model" : result?.fields.length ? "Solved" : result ? "Mesh ready" : "Ready")}
        busy={busy}
        detail={failure ? "Open Diagnostics to review the last failed calculation." : progress || (result?.seconds ? "Solve time " + result.seconds.toFixed(2) + " s" : undefined)}
        idle={
          p.flow && mode==="Materials" ? "Fluid properties apply to the entire open channel."
          : p.flow?.wake && mode==="Results" ? "Play to follow the wake. Opposite vorticity signs indicate clockwise and counterclockwise rotation."
          : p.flow?.wake && mode==="Study" ? "Duration sets the recording window after the wake develops."
          : p.flow && mode==="Study" ? "Set the observation time for the inlet release."
          : p.flow?.turbulent && mode==="Geometry" ? "For obstacles, choose Wake or Laminar in Physics. Turbulent mean requires a clear channel."
          : p.flow?.turbulent && mode==="Results" ? "Steady mean flow. Tracks exclude turbulent fluctuations. Select Eddy viscosity ratio to see the modeled mixing."
          : p.flow && mode==="Geometry" ? "Draw solid obstacles in the fluid. Leave both ends open."
          : mode === "Materials"
            ? p.items.length
              ? "Shift-click to assign several regions."
              : "Define templates in the material library."
            : mode === "Physics"
              ? !p.equations && (p.physics.heat || p.physics.electric !== "off")
                ? "Select a domain edge to edit its boundary conditions."
                : "Review the governing equations and field settings."
              : mode === "Study"
                ? "Configure a single solve or parameter sweep."
                : hint
        }
      >
        <ActivityTabs tab={tab} open={panel} count={studies.jobs.length} running={!!studies.stage} issue={!!failure || issues.length > 0}/>
        {!docked && activity}
      </StudioFooter>
    </div>
  );
}
