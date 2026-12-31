import { BackgroundStudies } from "./BackgroundStudies";
import { About } from "./About";
import { StartRun, StudyTabs, ThemeButton, useStudioLight } from "../vendor/scientific-studio/components";
import { StudyInspector } from "./StudyInspector";
import { StudyCapture } from "./StudyCapture";
import { StudyAnalysis } from "./StudyAnalysis";
import { StudyExchange } from "./StudyExchange";
import { InspectorCard } from "./InspectorCard";
import { StudyActivity } from "./StudyActivity";
import { formatQuantity } from "./quantities";
import { StudySampling } from "./StudySampling";
import { StudyRunsView } from "./StudyRunsView";
import { requestedViews, projectView, resolveStudyView, viewBytes, type StudyData } from "./studyStorage";
import { savedView, saveRecoveredView, subscribeRuns, runSnapshot, enqueue, measured, verifySample, type Run, type RunSamples } from "./studyRuns";
import { budget, linkInputs, passes, sequential, objectiveScores, type Sample } from "./studyAlgorithms";
import { CustomSamples, Sampling, Measurements } from "./StudyOptions";
import { Sheet, Report, Dashboard, gridKinds } from "./StudyDashboard";
import { FileText } from "lucide-react";
import { readingLabel, splitStudyPlan, type StudyPresentation } from "./studyPresentation";
import { studyLabels } from "./studyScale";
import { StudySeries, StudyTable } from "./StudySamples";
import { StudioCamera } from "../vendor/scientific-renderer";
import { physicsKind } from "./modes";
import { StudioHome, useDesktop } from "./StudioBar";
import {
  ArrowLeft,
  Square,
  Save,
  Copy,
  Download,
  FolderPlus,
  ChevronDown,
  SlidersHorizontal,
  Maximize2,
  ChevronLeft,
  ChevronRight,
  Minimize2,
  Gauge,
  X,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { RunPlan, SampleComparison } from "./StudyInsights";
import { StudyModel, IndependentModel } from "./StudyModel";
import studyLimits from "../../optifem_studio/limits.json";
import { planarSolver, volumeSolver, runJob } from "./solver";
import type { Result } from "./model";
import type { VolumeResult } from "./solid";
import { SystemFigure } from "./SystemFigure";
import { download, numeric } from "./model";
import { NumberBox } from "./controls";
import { rankDesigns } from "./designStudy";
import {
  defaultView,
  defaultRange,
  methods, supportsTopology, exportStudyYaml, designPlan,
  newPlan,
  readPlan,
  studyAdapter,
  studyPoints,
  type Source,
  type Plan,
  type Range,
  type Readings,
} from "./studyPlan";
import type { Catalog } from "./devices";
import type { CreateProject } from "./TemplateButton";
import { PanelLeft, PanelRight, Command } from "lucide-react";
import { StudyNavigator, type LabView } from "./StudyNavigator";
import { StudyComparison } from "./StudyComparison";
import { DesignSpace } from "./DesignSpace";
import "./studyBuilder.css";
import "./studyLab.css";

type Props = {
  library?: React.ReactNode;
  editorTools?: React.ReactNode;
  book?: { plans: Plan[]; store: (plans: Plan[]) => void };
  source: Source;
  initial?: Plan;
  catalog?: Catalog;
  close: () => void;
  apply?: (model: Parameters<CreateProject>[0]) => void | boolean;
  storageKey?: string;
};
function readPreference(key:string){
  try{return localStorage.getItem(key)}catch{return null}
}
function savePreference(key:string,value:string){
  try{localStorage.setItem(key,value)}catch{ /* Keep the active in-memory layout. */ }
}
export const studyPrefix = "ofem:saved-study:";
export function StudyBuilder({
  source: origin,
  initial,
  catalog,
  close,
  apply,
  storageKey,
  library,
  editorTools,
  book,
}: Props) {
  const light = useStudioLight();
  const desktop = useDesktop();
  const [sidebar,showSidebar]=useState(()=>readPreference("study.navigation")!=="false");
  const [details,showDetails]=useState(()=>readPreference("study.inspector")!=="false");
  const [popout,setPopout]=useState<Window>();
  useEffect(()=>{
    if(!popout)return;
    const close=()=>setPopout(undefined);
    popout.addEventListener("pagehide",close);
    return ()=>{popout.removeEventListener("pagehide",close);popout.close()};
  },[popout]);
  const [commands,showCommands]=useState(false);
  const [search,query]=useState("");
  useLayoutEffect(()=>{
    for(const side of ["left","right"]){
      const size=Number(readPreference("study.width."+side));
      if(size>=180&&size<=900)dialog.current?.style.setProperty("--"+side+"-width",size+"px");
    }
  },[]);
  function resizePanel(side: "left" | "right") {
    return (
      <div
        className="pane-resize"
        role="separator"
        aria-orientation="vertical"
        aria-label={"Resize " + side + " panel"}
        onDoubleClick={() => {
          dialog.current?.style.removeProperty("--" + side + "-width");
          savePreference("study.width."+side,"");
        }}
        onPointerUp={()=>savePreference("study.width."+side,String(parseFloat(dialog.current?.style.getPropertyValue("--"+side+"-width")||"0")))}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const x =
            side === "left"
              ? e.clientX - (setupPanel.current?.getBoundingClientRect().left ?? 0)
              : innerWidth - e.clientX;
          dialog.current?.style.setProperty(
            "--" + side + "-width",
            Math.max(220, Math.min(innerWidth * 0.33, x)) + "px",
          );
        }}
      />
    );
  }
  const [setup, showSetup] = useState(true);
  const [defining, design] = useState(!!book || origin.format === "preset");
  const [backgroundOpen, showBackground] = useState(false);
  const [tool, openTool] = useState<"Analyze samples" | "Python exchange">();
  const [managing, history] = useState(false);
  const [selected, select] = useState<RunSamples>();
  const live = useSyncExternalStore(subscribeRuns, () =>
    selected && runSnapshot().find(item =>
      item.run.id === selected.run.id && (item.run.revision ?? 0) >= (selected.run.revision ?? 0)
    )
  );
  const execution = defining ? undefined : (live?.run ?? selected?.run);
  const batchRun = !!execution;
  const [draft, edit] = useState(() => initial ?? newPlan(origin, studyAdapter(origin, catalog)));
  // Dashboard preferences belong to the viewer. Never edit a stored run's inputs.
  const [runLayouts, arrange] = useState<Record<string, StudyPresentation>>({});
  const plan = useMemo(
    () => (execution ? { ...execution.plan, ...runLayouts[execution.id] } : draft),
    [execution?.plan, runLayouts, draft],
  );
  const source = plan.source;
  const activeRun = live?.run ?? selected?.run;
  const sameInputs = useMemo(() => {
    if (!activeRun) return false;
    return JSON.stringify(splitStudyPlan(activeRun.plan).inputs) === JSON.stringify(splitStudyPlan(draft).inputs);
  }, [activeRun?.plan, draft]);
  function set(update: (current: Plan) => Plan) {
    if (!execution) return edit(update);
    const { presentation } = splitStudyPlan(update(plan));
    arrange(previous => ({ ...previous, [execution.id]: presentation }));
  }
  const [previewMs, timed] = useState<number>();
  const [inspector, setInspector] = useState<HTMLDivElement | null>(null);
  const [measurements, showMeasurements] = useState(true);
  const setupPanel = useRef<HTMLElement>(null);
  const measurementPanel = useRef<HTMLElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<"model" | "results" | "both" | "dashboard">("dashboard");
  const designing = focus === "dashboard";
  useEffect(() => {
    const title = document.title;
    document.title = (defining ? "Study Designer" : "Study Workspace") + " · " + plan.title + " · OptiFEM";
    return () => {
      document.title = title;
    };
  }, [defining, plan.title]);

  const returnScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    const pane = desktop ? output.current : output.current?.parentElement;
    if (!pane) return;
    if (focus === "both" || focus === "dashboard") {
      if (returnScroll.current !== null) pane.scrollTop = returnScroll.current;
      returnScroll.current = null;
    } else if (desktop) pane.scrollTop = 0;
    else output.current?.scrollIntoView();
  }, [focus, desktop, defining]);
  function expandButton(view: "model" | "results") {
    const expanded = focus === view;
    const label = (expanded ? "Restore " : "Expand ") + view;
    return (
      <button
        className="study-expand"
        title={label}
        aria-label={label}
        onClick={() => {
          if (!expanded)
            returnScroll.current = (desktop ? output.current : output.current?.parentElement)?.scrollTop ?? 0;
          setFocus(expanded ? "both" : view);
        }}
      >
        {expanded ? <Minimize2 /> : <Maximize2 />}
      </button>
    );
  }

  const adapter = useMemo(() => studyAdapter(source, catalog, plan), [source, catalog, plan.topology, plan.method]);

  const camera = useMemo(() => new StudioCamera(plan.view?.camera ?? "iso", plan.view?.pose), [source]);
  useEffect(() => camera.dispose, [camera]);
  const [expanded, setExpanded] = useState([true, false]);
  const [key, identify] = useState(storageKey);
  const [playing, play] = useState(false);
  const [activity, panel] = useState("");

  const [report, openReport] = useState(false);

  const [other, compare] = useState<RunSamples>();
  const warning = execution ? (live?.warning ?? "") : "";
  const dashboard = useRef<HTMLDivElement>(null);
  const [detached, detach] = useState(false);
  const [preview, record] = useState<Sample[]>([]);
  const rows =
    execution || (defining && !detached && sameInputs)
      ? (live?.rows ?? selected?.rows ?? [])
      : defining
        ? preview
        : [];
  const [cursor, setCursor] = useState<number>();
  const picking = useRef<number | undefined>(undefined);
  const pick = useMemo(() => (sample: number | undefined) => {
    picking.current = sample === undefined ? undefined : performance.now();
    setCursor(sample);
  }, []);
  const index = rows.length ? Math.min(cursor ?? rows.length - 1, rows.length - 1) : 0;

  const [position, move] = useState<Readings>({});
  const [stage, status] = useState(""),
    [problem, fail] = useState(""),
    [message, notify] = useState("");
  const error = problem || execution?.error || "";
  const notice =
    message ||
    (execution?.state === "Completed"
      ? "Completed " + execution.count + " samples"
      : (execution?.state ?? ""));
  const progress =
    execution && (execution.state === "Running" || execution.state === "Queued")
      ? live?.stage || execution.state
      : "";
  // Preview and manual recovery are independent from persisted run views.
  const [snapshot, inspect] = useState<{ key: string; data: Result | VolumeResult }>();
  const [pinned, keepField] = useState<{ data: Result | VolumeResult; label: string }>();
  const [difference, showDifference] = useState(false);
  const [fields, describe] = useState("");
  const [discovered, discover] = useState<string[]>([]);

  const controller = useRef<AbortController | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    return () => {
      controller.current?.abort();
    };
  }, []);
  const axes = plan.axes.map((range) => adapter.axes.find((a) => a.key === range.key)!);
  const active = rows[index];
  const optimizing = !!plan.topology || plan.method==="Port optimization";
  const random = plan.method === "Monte Carlo",
    mesh = plan.method === "Mesh convergence",
    slope = plan.method === "Sensitivity";
  const adaptive = sequential(plan);
  const byIndex =
    random ||
    adaptive ||
    axes.length > 2 ||
    (axes.length === 2 && plan.axes[0].count * plan.axes[1].count > 1024);
  const labels = [
    ...new Set(
      [
        ...(execution
          ? Object.keys(active?.metrics ?? {})
          : discovered.length
            ? discovered
            : adapter.metrics
        ).filter((k) => k !== "Field monitor"),
        ...(plan.formulas ?? []).map((f) => f.name),
        plan.field ? "Field monitor" : "",
        plan.metric,
        ...(plan.objective ? [plan.objective.key] : []),
        ...plan.monitors,
        plan.constraint,
      ].filter(Boolean),
    ),
  ];
  const shown = [
    ...new Set(
      [
        plan.metric,
        ...(plan.formulas ?? []).map((f) => f.name),
        plan.field ? "Field monitor" : "",
        mesh ? "Elements" : "",
        plan.verify ? "Mesh change (%)" : "",
        ...(plan.checks?.map((c) => c.key) ?? []),
        plan.constraint,
        ...(plan.objective ? [plan.objective.key] : []),
        ...plan.monitors,
      ].filter(Boolean),
    ),
  ];
  let point =
    active?.point ??
    Object.fromEntries(
      plan.axes.map((a, i) => [a.key, position[a.key] ?? Math.max(a.low, Math.min(a.high, axes[i].value))]),
    );
  let linkIssue = "";
  try {
    if (!active) point = linkInputs(plan, adapter.axes, point);
  } catch (e) {
    linkIssue = (e as Error).message;
  }
  const reviewing = defining && !detached && sameInputs;
  const displayedRun = reviewing ? activeRun : execution;
  const sampleKey = JSON.stringify([displayedRun?.id, displayedRun ? index : null, point]);
  const [stored, restoreView] = useState<{key:string; data?: StudyData}>();
  const runId = displayedRun?.id;
  const immediate = snapshot?.key === sampleKey ? snapshot.data :
    displayedRun && index === rows.length - 1 ? live?.data : undefined;
  const currentData: StudyData | undefined = immediate ?? (stored?.key === sampleKey ? stored.data : undefined);
  const ahead = useRef<{ id: string; index: number; load: Promise<StudyData | undefined> } | undefined>(undefined);
  const lastView = useRef<{ id: string; index: number } | undefined>(undefined);
  const loadingView = !!(active && runId && !immediate && stored?.key !== sampleKey);
  useEffect(() => {
    const next = ahead.current;
    ahead.current = undefined;
    if (!active || !runId || immediate) return;
    let cancelled = false;
    const direction = lastView.current?.id === runId && lastView.current.index > index ? -1 : 1;
    lastView.current = { id: runId, index };
    const predicted = next?.id === runId && next.index === index;
    const start = performance.now();
    const load = predicted ? next.load.then(d => d ?? savedView(runId,index)) : savedView(runId,index);
    load.then(data => {
      if (cancelled) return;
      const label = predicted ? "studio.playback.predicted" : "studio.playback.read";
      performance.clearMeasures(label);
      performance.measure(label, {start});
      restoreView({key:sampleKey,data});
      const neighbor = index + direction;
      if (data && displayedRun?.state === "Completed" && neighbor >= 0 && neighbor < displayedRun.count &&
          viewBytes(data) <= 8 * 1024 ** 2) {
        ahead.current = { id: runId, index: neighbor, load: savedView(runId,neighbor).catch(() => undefined) };
      }
    }, () => {
      if (!cancelled) {
        restoreView({key:sampleKey});
        notify("Could not read the saved view from browser storage.");
      }
    });
    return () => { cancelled = true; };
  },[runId,index,sampleKey,immediate,active]);
  useEffect(() => {
    const start = picking.current;
    if (start === undefined || loadingView || !active) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (picking.current !== start) return;
        picking.current = undefined;
        performance.clearMeasures("studio.selection.frame");
        performance.measure("studio.selection.frame", { start });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [sampleKey, loadingView, active]);
  const deltaData = useMemo(() => {
    if (!pinned || !currentData || !difference) return;
    const base = pinned.data;
    if (
      "volumes" in base !== "volumes" in currentData ||
      base.points.length !== currentData.points.length ||
      base.cells.length !== currentData.cells.length ||
      base.points.some((a, i) => a.some((x, j) => currentData.points[i][j] !== x)) ||
      base.cells.some((a, i) => a.some((x, j) => currentData.cells[i][j] !== x))
    )
      return;
    const fields = currentData.fields.flatMap((f) => {
      const ref = base.fields.find(
        (g) => g.name === f.name && g.unit === f.unit && g.values.length === f.values.length,
      );
      return ref ? [{ name: f.name, unit: f.unit, values: f.values.map((v, i) => v - ref.values[i]) }] : [];
    });
    if (fields.length) return { ...currentData, fields };
  }, [pinned, currentData, difference]);
  const model = useMemo(() => {
    try {
      return adapter.model(point);
    } catch {
      return null;
    }
  }, [adapter, sampleKey]);
  const prepared = useMemo(() => {
    try {
      return { points: studyPoints(plan, adapter), issue: "" };
    } catch (e) {
      return { points: [], issue: (e as Error).message };
    }
  }, [plan, adapter]);
  const points = prepared.points,
    issue = prepared.issue || linkIssue;
  const total = adaptive ? plan.draws : points.length;
  const values = useMemo(() => rows.map(row => row.metrics[plan.metric]), [rows, plan.metric]);
  const [detailMetric, showDetail] = useState("");
  const { valid, scores, limits, ranked } = useMemo(() => {
    const valid = values.length > 0 && values.every(Number.isFinite);
    const scores = objectiveScores(plan, rows);
    const limits = plan.constraint ? rows.map(row => row.metrics[plan.constraint]) : [];
    const ranked = valid && limits.every(Number.isFinite)
      ? rankDesigns(scores, false, limits, plan.direction === "≤", plan.limit).available.filter(
          i => passes(plan, rows[i].metrics) && (!plan.verify || rows[i].metrics["Mesh check"] === 1),
        )
      : [];
    return { valid, scores, limits, ranked };
  }, [plan, rows, values]);
  const busy = !!stage;
  const [baseline,setBaseline] = useState<number>();
  const reference = baseline ?? 0;
  const [marked,mark] = useState<number[]>([]);
  const markedSet = useMemo(()=>new Set(marked),[marked]);
  const [lab,openLab] = useState<"Design space"|"Compare">();
  const [notes,writeNotes] = useState<Record<string,string>>({});
  const [verification,audit] = useState<Record<number,Readings>>({});
  const [verificationTolerance,tolerance]=useState(1);
  function pin(i:number){setBaseline(i)}
  const view:LabView = lab??(designing?"Dashboard":"Samples");
  function navigate(next:LabView){
    play(false);
    openLab(next==="Compare"||next==="Design space"?next:undefined);
    setFocus(next==="Samples"?"both":"dashboard");
    if(output.current) output.current.scrollTop=0;
  }
  const inspectedRows=useMemo(()=>!Object.keys(verification).length?rows:rows.map((r,i)=>{
    const check=verification[i];
    return check?{...r,metrics:{...r.metrics,"Mesh check":check["Mesh check"],"Mesh change (%)":check["Mesh change (%)"]}}:r;
  }),[verification,rows]);
  const investigation={rows:inspectedRows,plan,axes,index,pick:(i:number)=>{play(false);pick(i)},marked,mark,reference,pin};
  function clearSelection(){
    mark([]);
    audit({});
    track([]);
    setBaseline(undefined);
    openLab(undefined);
    play(false);
  }
  const [tracked,track]=useState<{index:number;metrics:Readings;tracking:Result["tracking"]}[]>([]);
  async function trackModes(){
    if(controller.current)return;
    const job=controller.current=new AbortController();
    fail("");track([]);play(false);
    status("Tracking optical modes");
    try{
      const ids=(marked.length?marked:rows.map((_,i)=>i)).slice().sort((i,j)=>rows[i].point[axes[0].key]-rows[j].point[axes[0].key]);
      const readings:typeof tracked=[];
      await runJob(ids.map(i=>adapter.model(rows[i].point,true)),"track",job.signal,status,result=>{
        readings.push({index:ids[readings.length],metrics:Object.fromEntries(result.observables),tracking:result.tracking});
      });
      job.signal.throwIfAborted();
      track(readings);
    }catch(e){fail(job.signal.aborted?"Stopped mode tracking":(e as Error).message)}
    finally{controller.current=null;status("")}
  }
  async function checkSample(ids:number[]){
    if(!active||controller.current)return;
    const job=controller.current=new AbortController();
    play(false);
    fail("");
    status("Verifying sample");
    try{
      for(const [j,i] of ids.entries()){
        const metrics={...rows[i].metrics};
        for(const k of Object.keys(metrics))if(/^Mesh change|^Mesh check|^Refined /.test(k))delete metrics[k];
        await verifySample(adapter,{...plan,verify:{levels:2,tolerance:verificationTolerance}},rows[i].point,metrics,plan.metric,job.signal,
          msg=>status("Verification "+(j+1)+"/"+ids.length+" · "+msg));
        job.signal.throwIfAborted();
        metrics["Tolerance (%)"]=verificationTolerance;
        audit(prev=>({...prev,[i]:metrics}));
      }
    }catch(e){fail(job.signal.aborted?"Stopped verification":(e as Error).message)}
    finally{controller.current=null;status("")}
  }
  const [page, showPage] = useState(0);
  const [order, sort] = useState("sample");
  function switchTo(editor: boolean, dashboard = true) {
    if (busy) return;
    if (defining && !editor) {
      const opened = JSON.parse(serializePlan()) as Plan;
      edit(opened);
      if (sameInputs && activeRun) {
        const { presentation } = splitStudyPlan(opened);
        arrange(previous => ({ ...previous, [activeRun.id]: presentation }));
      } else {
        clearSelection();
        select(undefined);
        compare(undefined);
        pick(undefined);
        showPage(0);
        inspect(undefined);
      }
    } else if (!defining && editor && execution && sameInputs) {
      const { presentation } = splitStudyPlan(JSON.parse(serializePlan()));
      edit(current => ({ ...current, ...presentation }));
    }
    openLab(undefined);
    history(false);
    detach(false);
    design(editor);
    play(false);
    notify("");
    fail("");
    returnScroll.current = null;
    setFocus(dashboard ? "dashboard" : "both");
    if (output.current) output.current.scrollTop = 0;
    if (output.current?.parentElement) output.current.parentElement.scrollTop = 0;
  }
  function inspectRun(run: Run, list: Sample[]) {
    if (selected?.run.id !== run.id) {
      pick(run.state === "Completed" ? 0 : undefined);
      showPage(0);
      clearSelection();
      sort("sample");
      compare(undefined);
      showDifference(false);
      showDetail("");
    }
    select({ run, rows: list });
  }
  function reset() {
    detach(true);
    fail("");
    notify("");
    inspect(undefined);
    showDetail("");
    clearSelection();
    sort("sample");
    showPage(0);
    if (focus === "results") setFocus("both");
    timed(undefined);
    record([]);
  }
  function change(patch: Partial<Plan>, clear = true) {
    if (patch.axes && plan.plots) {
      const next = patch.axes.map((a) => a.key);
      patch.plots = plan.plots.map((plot) => {
        if (
          (plot.widget === "Best" || plot.widget === "Objective") &&
          patch.method &&
          patch.method !== "Optimize"
        )
          return { ...plot, widget: "Empty" };
        if (plot.widget) return plot;
        const grid = gridKinds.includes(plot.kind);
        const x = plan.axes.some((a) => a.key === plot.x) && !next.includes(plot.x) ? next[0] : plot.x;
        const second = next.find((k) => k !== x);
        if (grid && (next.length !== 2 || patch.method === "Monte Carlo"))
          return { ...plot, kind: "Scatter", x, second: undefined };
        return { ...plot, x, second: grid ? second : plot.second };
      });
    }
    if (patch.metric && plan.plots)
      patch.plots = (patch.plots ?? plan.plots).map((plot) =>
        !plot.widget && plot.y === plan.metric ? { ...plot, y: patch.metric! } : plot,
      );
    if (patch.metric && patch.metric === plan.objective?.key) patch.objective = undefined;
    if (clear) {
      reset();
      move({});
    }
    if (
      patch.formulas &&
      plan.formulas?.some((f) => f.name === plan.metric) &&
      !patch.formulas.some((f) => f.name === plan.metric)
    )
      patch.metric = adapter.metrics[0] ?? "";
    set((current) => ({ ...current, ...patch }));
    notify("");
  }
  useEffect(() => {
    if (!designing || plan.layout) return;
    const grid = !adaptive && !random && axes.length === 2 && !slope;
    const chart: NonNullable<Plan["plots"]>[number] = {
      kind: grid ? "Heatmap" : byIndex ? "Scatter" : "Line",
      x: byIndex ? "#Sample" : axes[0].key,
      second: grid ? axes[1].key : undefined,
      y: plan.metric,
    };
    const plots = plan.plots?.slice() ?? [chart];
    if (plan.dashboardModel !== false && plots.length < 16) plots.unshift({ ...chart, widget: "Model" });
    if (plan.dashboardReadings && plots.length < 16) plots.push({ ...chart, widget: "Readings" });
    if ((plan.dashboardTable ?? !!initial) && plots.length < 16) plots.push({ ...chart, widget: "Table" });
    change({ layout: "Grid", plots }, false);
  }, [designing, execution?.id, plan.layout]);
  function update(i: number, patch: Partial<Range>) {
    if (patch.key && patch.key !== plan.axes[i].key)
      patch = { ...patch, values: undefined, distribution: undefined };
    change({ axes: plan.axes.map((a, k) => (i === k ? { ...a, ...patch } : a)) });
  }
  function serializePlan() {
    // Read the orbit pose at save time so dragging never re-renders the study form.
    if (source.format !== 3) return JSON.stringify(plan);
    return JSON.stringify({ ...plan, view: { ...(plan.view ?? defaultView), pose: camera.pose } });
  }
  function save(copy: boolean) {
    try {
      const data = serializePlan();
      readPlan(data, catalog);
      const id = !copy && key ? key : studyPrefix + crypto.randomUUID();
      localStorage.setItem(id, data);
      identify(id);
      window.dispatchEvent(new Event("study-saved"));
      notify("Saved in this browser · Studies");
      fail("");
    } catch (e) {
      fail((e as Error).message);
    }
  }
  async function loadView(action: "mesh" | "solve", allFields=false) {
    if (controller.current || !model || model.format === "preset") return;
    if (action === "solve" && !rows.length && defining) return run(true);
    const job = (controller.current = new AbortController());
    fail("");
    status(action === "mesh" ? "Meshing" : "Solving sample");
    try {
      const request=adapter.model(point,true);
      if(request.format==="preset")return;
      const data = request.format===2
          ? await planarSolver.run(request, action, job.signal, status)
          : await volumeSolver.run(request, action, job.signal, status);
      if (!job.signal.aborted) {
        inspect({ key: sampleKey, data });
        if (displayedRun && active && !displayedRun.memoryOnly && !progress) {
          try {
            const recovered = projectView(data, [
              ...requestedViews(plan),
              plan.view ?? defaultView,
              ...((allFields?data.fields:currentData?.fields) ?? []).map(f => ({...defaultView, mode:"Field" as const, field:f.name})),
            ]);
            await saveRecoveredView(displayedRun,index,recovered);
            restoreView({key:sampleKey,data:recovered});
          } catch {
            notify("Computed view available in this tab only.");
          }
        }
      }
    } catch (e) {
      fail(job.signal.aborted ? "Stopped loading sample." : (e as Error).message);
    } finally {
      controller.current = null;
      status("");
    }
  }
  const views = requestedViews(plan);
  const needsField = views.some(v => v.mode === "Field");
  const missingView = views.some(view => !resolveStudyView(currentData, view).ready);
  const estimate = useMemo(() => {
    const requested = requestedViews(plan);
    if (!defining || !requested.length || !model || model.format === "preset") return;
    const projected = currentData && projectView(currentData,requested);
    const count = new Set(requested.filter(v => v.mode === "Field").map(v => v.field)).size;
    const cells = model.format === 3 ? 6 * model.grid.reduce((a,b) => a*b,1) : 2 * model.study.res ** 2;
    const bytes = projected && projected.fields.length >= count ? viewBytes(projected)
      : cells * (model.format === 3 ? 72 + 16 * count : 48 + 8 * count);
    return Math.max(0.01,bytes*total/1048576);
  },[defining,plan,model,currentData,total]);
  useEffect(() => {
    if (!playing || busy || loadingView) return;
    if (error || !batchRun || !active || missingView) {
      play(false);
      return;
    }
    const timer = setTimeout(() => pick((index + 1) % rows.length), 750);
    return () => clearTimeout(timer);
  }, [playing, busy, error, active, missingView, loadingView, batchRun, index, rows.length]);
  async function run(test: boolean) {
    if (controller.current) return;
    if (!test) {
      try {
        const copy = JSON.parse(serializePlan());
        await enqueue(copy, adapter, points, (run) => {
          fail("");
          inspectRun(run, []);
        });
      } catch (e) {
        fail((e as Error).message);
      }
      return;
    }
    const job = (controller.current = new AbortController());
    reset();
    const started = performance.now();
    status("Solving sample");
    try {
      const metrics = measured(
        await adapter.solve({ ...plan.fixed, ...point }, job.signal, status, plan.field, describe, (data) =>
          inspect({ key: sampleKey, data }),
        ),
        plan,
      );
      job.signal.throwIfAborted();
      const keys = Object.keys(metrics);
      if (!keys.length) throw Error("No numeric measurements were returned.");
      await verifySample(
        adapter,
        plan,
        point,
        metrics,
        Number.isFinite(metrics[plan.metric]) ? plan.metric : keys[0],
        job.signal,
        status,
      );
      discover(keys);
      if (!Number.isFinite(metrics[plan.metric])) set((current) => ({ ...current, metric: keys[0] }));
      record([{ point, metrics }]);
      timed(performance.now() - started);
      notify("Sample solved · Choose measurements");
    } catch (e) {
      fail(job.signal.aborted ? "Stopped" : (e as Error).message);
    } finally {
      controller.current = null;
      status("");
    }
  }
  const parameters = adapter.axes.filter((a) => a.key !== "$mesh" && a.key !== "Iteration budget");
  const constants = source.format === "preset" ? parameters.filter((a) => !axes.includes(a)) : [];
  const metricLabel = (key: string) => readingLabel(plan, key);
  const modelView = (
    <>
      <div className="study-model-content" hidden={focus === "results"}>
        {!model ? (
          <p role="alert">This combination cannot be previewed.</p>
        ) : model.format === "preset" ? (
          <div className="experiment-content">
            <SystemFigure
              id={model.id === "bands" ? "Woodpile" : model.id === "inverse" ? "thermal" : model.id}
            />
          </div>
        ) : (
          <StudyModel
            model={model}
            camera={camera}
            view={plan.view ?? defaultView}
            update={(view) => set((current) => ({ ...current, view }))}
            data={deltaData ?? currentData}
            loading={loadingView} sample={!!displayedRun && !!active} preview={defining}
            busy={busy || !!progress}
            load={loadView}
          />
        )}
      </div>
      {focus !== "results" && plan.view?.mode === "Field" && !!currentData?.fields.length && (
        <div className="plot-actions">
          <button
            onClick={() => {
              keepField({ data: currentData, label: plan.title + " #" + (index + 1) });
              showDifference(false);
            }}
          >
            Pin field
          </button>
          {pinned && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={difference}
                  onChange={(e) => showDifference(e.target.checked)}
                />
                Subtract {pinned.label}
              </label>
              <button
                onClick={() => {
                  keepField(undefined);
                  showDifference(false);
                }}
              >
                Unpin
              </button>
              {difference && (
                <small>
                  {deltaData
                    ? "Field difference · current minus pinned"
                    : "Showing current field. Subtraction requires identical mesh coordinates, cells and compatible fields."}
                </small>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
  const sampleTable = (
    <StudyTable plan={plan} axes={axes} availableAxes={adapter.axes} rows={rows} index={index} pick={pick}
      marked={markedSet} mark={mark} shown={shown} defining={defining} valid={valid} values={values} page={page} showPage={showPage} order={order} sort={sort} />
  );
  const dashboardView = (
    <div ref={dashboard}>
      <Dashboard
        key={defining ? "designer" : "workspace"}
        grid={!adaptive && !random ? points : undefined}
        designing={defining}
        primaryField={currentData?.primaryField ?? currentData?.fields[0]?.name}
        available={labels}
        inspector={defining && desktop && measurements ? inspector : null}
        scores={scores}
        pose={() => camera.pose}
        content={(plot, patch, open) => {
          if (plot.widget === "Readings")
            return (
              <div className="board-readings">
                {shown.map((k) => (
                  <div key={k}>
                    <small>{metricLabel(k)}</small>
                    <strong>
                      {Number.isFinite(active?.metrics[k]) ? numeric(active.metrics[k], 7) : "—"}
                    </strong>
                  </div>
                ))}
              </div>
            );
          if (plot.widget === "Table")
            return <div className="slot-table">{sampleTable}</div>;
          if (plot.widget === "Best")
            return (
              <div className="board-empty">
                {ranked.length ? (
                  <div className="best-design-values">
                    <small>{ranked.length} of {rows.length} feasible</small>
                    <b>{metricLabel(plan.metric)} · {numeric(values[ranked[0]], 6)}</b>
                    {axes.map((axis) => (
                      <div key={axis.key}>
                        {axis.label} · {formatQuantity(rows[ranked[0]].point[axis.key], axis.unit, 6)}
                      </div>
                    ))}
                    {plan.constraint && (
                      <div>
                        {metricLabel(plan.constraint)} · {numeric(limits[ranked[0]], 5)} {plan.direction} {plan.limit}
                      </div>
                    )}
                    <button onClick={() => pick(ranked[0])}>Inspect best feasible sample · #{ranked[0] + 1}</button>
                  </div>
                ) : rows.length ? (
                  "No feasible sample"
                ) : (
                  "Waiting for samples"
                )}
              </div>
            );
          if (!model || model.format === "preset") return modelView;
          const props = {
            model, view:optimizing && !open && !defining && !currentData && !rows.length ? defaultView : plot.view ?? plan.view ?? defaultView,
            update:(view: typeof defaultView) => patch({view, linkCamera: plot.linkCamera ?? !plot.view}),
            busy:busy || !!progress, load:loadView, data:currentData,
            loading:loadingView, preview:defining, sample:!!displayedRun && !!active,
            panel:open ? "settings" as const : "display" as const,
          };
          return (
            <div className="board-model">
              <IndependentModel linked={(plot.linkCamera ?? !plot.view) && model.format === 3 ? camera : undefined} {...props}/>
              {open && !defining && active && !progress && (
                <StudyCapture index={index} count={rows.length} playing={playing} play={play}
                  name={plot.title || (props.view.mode === "Field" ?
                    props.view.field || currentData?.primaryField || currentData?.fields[0]?.name || "Field" : props.view.mode)}/>
              )}
            </div>
          );
        }}
        total={total}
        layout={(layout) => set((current) => ({ ...current, layout }))}
        playback={
          !defining &&
          rows.length > 1 && (
            <button disabled={busy && !playing} onClick={() => play(!playing)}>
              {playing ? "Pause playback" : needsField ? "Play fields" : "Play samples"}
            </button>
          )
        }
        plan={plan}
        rows={rows}
        index={index}
        pick={pick}
        axes={axes}
        marked={markedSet}
        other={other}
        clear={() => compare(undefined)}
        update={(plots) => set((current) => ({ ...current, plots }))}
      />
    </div>
  );
  const actions=[
    {label:"Setup",run:()=>switchTo(true)},
    ...(["Dashboard","Samples","Design space","Compare"] as const).map(label=>({label,run:()=>navigate(label),disabled:!rows.length&&label!=="Dashboard"})),
    {label:"Report",run:()=>openReport(true),disabled:!active},
    {label:"Execution queue",run:()=>panel("Queue")},
    {label:"Diagnostics",run:()=>panel("Diagnostics")},
    {label:"Run history",run:()=>history(true)},
    {label:"Background studies",run:()=>{play(false);openTool("Python exchange")},disabled:!!issue},
    {label:"Branch from selected sample",disabled:!active || !!book || optimizing || source.format === "preset",run:()=>{
      try {
        const resolved = adapter.model({ ...plan.fixed, ...active.point });
        const branch = studyAdapter(resolved, catalog);
        const copy = newPlan(resolved, branch);
        const axis = branch.axes.find(a => a.key === plan.axes[0].key);
        if (axis && axis.key !== "$mesh") {
          copy.method = "Sweep";
          copy.axes = [defaultRange(axis)];
        }
        if (branch.metrics.includes(plan.metric)) copy.metric = plan.metric;
        copy.title = plan.title.slice(0, 60) + " · sample " + (index + 1);
        const checked = readPlan(JSON.stringify(copy), catalog);
        reset();
        move({});
        identify(undefined);
        describe("");
        discover([]);
        select(undefined);
        compare(undefined);
        switchTo(true);
        edit(checked);
        setExpanded([true, false]);
      } catch (e) { fail((e as Error).message); }
    }},
    {label:"Toggle selected sample",run:()=>mark(marked.includes(index)?marked.filter(i=>i!==index):[...marked,index]),disabled:!active},
    {label:"Set reference",run:()=>pin(index),disabled:!active},
    {label:"Save dashboard layout",run:()=>{
      const title=prompt("Layout name",plan.title)?.trim();
      if(!title)return;
      try{
        const {presentation}=splitStudyPlan(JSON.parse(serializePlan()));
        localStorage.setItem("ofem:dashboard:"+title,JSON.stringify(presentation));
        notify("Saved dashboard layout · "+title);
      }catch{fail("Cannot save this layout in browser storage.")}
    }},
    {label:"Load dashboard layout",run:()=>{
      try{
        const names=Object.keys(localStorage).filter(k=>k.startsWith("ofem:dashboard:")).map(k=>k.slice(15)).sort();
        if(!names.length){notify("Save a dashboard layout first.");return}
        const name=prompt("Layout name · "+names.join(", "),names[0])?.trim();
        if(!name)return;
        const value=localStorage.getItem("ofem:dashboard:"+name);
        if(!value)throw Error("Unknown layout.");
        const {presentation}=splitStudyPlan(JSON.parse(value));
        const restored=readPlan(JSON.stringify({...plan,...presentation}),catalog);
        const allowed=new Set([...labels,...axes.map(a=>a.key),"#Sample"]);
        if(restored.plots?.some(p=>!p.widget&&[p.x,p.y,p.second,p.curve].some(k=>k&&!allowed.has(k))))
          throw Error("Layout contains inputs or readings unavailable in this study.");
        set(()=>restored);navigate("Dashboard");
      }catch(e){fail((e as Error).message)}
    }},
    {label:"Show both panels",run:()=>{showSidebar(true);showDetails(true);savePreference("study.navigation","true");savePreference("study.inspector","true")}},
  ].filter(a=>a.label.toLowerCase().includes(search.toLowerCase()));
  return createPortal(
    <dialog
      aria-label="Study builder"
      className="study-builder"
      data-lab={lab}
      data-mode={defining ? "designer" : "workspace"}
      data-physics={
        source.format === 2 ? physicsKind(source) : source.format === 3 ? source.physics : "preset"
      }
      ref={dialog}
      onCancel={(event) => {
        if (activity) {
          event.preventDefault();
          panel("");
        } else if (focus === "both" || designing) close();
        else {
          event.preventDefault();
          setFocus("both");
        }
      }}
      onKeyDown={e=>{
        e.stopPropagation();
        const el=e.target as HTMLElement;
        if(defining||busy||el.closest("dialog")!==dialog.current)return;
        if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){
          e.preventDefault();query("");showCommands(true);return;
        }
        if(!active||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||el.closest("input,textarea,select,button,[contenteditable=true],[role=slider],canvas"))return;
        if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
          e.preventDefault();investigation.pick(Math.min(rows.length-1,Math.max(0,index+(e.key==="ArrowLeft"?-1:1))));
        }
      }}
    >
      <header className="bar studio-bar study-bar">
        <StudioHome
          light={light}
          onHome={close}
          label={book ? "Return to model" : "Return to gallery"}
        />
        <div className="project-title">
          <span className="dimension" data-dimension="Studies">
            {defining ? "Study Designer" : "Study Workspace"}
          </span>
          <input
            aria-label="Study name"
            data-help="Name this setup before saving it in the gallery or project."
            maxLength={100}
            readOnly={!defining}
            disabled={busy}
            value={plan.title}
            onChange={(e) => change({ title: e.target.value }, false)}
          />
          {!book && (
            <button aria-label="← Back" title="Close study" onClick={close}>
              <X />
            </button>
          )}
        </div>
        <div className="file-actions">
          {book && (
            <button className="study-back" onClick={close}>
              <ArrowLeft /> Back to {source.format}D editor
            </button>
          )}
          {defining && book && (
            <button
              title="Keep in project"
              aria-label="Keep in project"
              data-help="Keep a snapshot of this setup with the current project."
              disabled={busy || !!issue}
              onClick={() => {
                try {
                  const checked = readPlan(serializePlan());
                  const existing = book.plans.findIndex((p) => p.title === plan.title);
                  if (existing < 0 && book.plans.length >= 12) throw Error("The project holds 12 studies.");
                  if (
                    existing >= 0 &&
                    book.plans[existing] !== initial &&
                    !confirm("Replace the saved project study with this name?")
                  )
                    return;
                  book.store(
                    existing < 0
                      ? [...book.plans, checked]
                      : book.plans.map((p, i) => (i === existing ? checked : p)),
                  );
                  notify("Study kept · Save the project to write the .ofem file");
                  fail("");
                } catch (e) {
                  fail((e as Error).message);
                }
              }}
            >
              <FolderPlus />
              <span>Keep in project</span>
            </button>
          )}
          {defining && (
            <button
              title={book ? "Publish to gallery" : "Save study"}
              aria-label={book ? "Publish to gallery" : "Save study"}
              data-help="Save this study and its dashboard in the browser gallery."
              disabled={busy || !!issue}
              onClick={() => save(false)}
            >
              <Save />
              <span>{book ? "Publish to gallery" : "Save"}</span>
            </button>
          )}
          {defining && key && !book && (
            <button
              title="Save a copy"
              aria-label="Save a copy"
              disabled={busy || !!issue}
              onClick={() => save(true)}
            >
              <Copy />
              <span>Save a copy</span>
            </button>
          )}
          <button
            title="Export study"
            aria-label="Export study"
            data-help="Download the model, parameters and dashboard as a study file."
            disabled={!!issue || busy}
            onClick={() => {
              try {
                const data = serializePlan();
                readPlan(data, catalog);
                download(data, plan.title + ".ofstudy");
              } catch (e) {
                fail((e as Error).message);
              }
            }}
          >
            <Download />
            <span>Export</span>
          </button>
          <button title="Export study YAML" aria-label="Download YAML" disabled={!!issue || busy}
            onClick={()=>{
              try {
                const text=exportStudyYaml(readPlan(serializePlan(),catalog));
                if(new Blob([text]).size>4000000) throw Error("YAML exceeds 4 MB. Export the compact study instead.");
                download(text,plan.title+".yaml");
              } catch(e){fail((e as Error).message)}
            }}>YAML</button>
        </div>
        <div className="bar-settings"><About /><ThemeButton /></div>
        <div className="model-actions">
          {busy ? (
            <button
              className="stop"
              data-help="Stop the single sample preview."
              onClick={() => controller.current?.abort()}
            >
              <Square />
              Stop preview
            </button>
          ) : defining ? (
            <button
              className="primary"
              disabled={!!issue || !model || !plan.title.trim()}
              data-help={issue || "Open the interactive workspace without starting a run."}
              onClick={() => switchTo(false)}
            >
              <ArrowLeft style={{ transform: "rotate(180deg)" }} />
              Open study
            </button>
          ) : (
            <StartRun disabled={!!issue || !model || !plan.title.trim()}
              help={issue || "Solve the planned samples and save checkpoints in this browser."}
              run={()=>run(false)}/>
          )}
        </div>
      </header>
      <div className="study-navigation">
        {defining ? (
          <>
            <strong>Design dashboard</strong>
            <small>{issue || plan.method + " · " + total + " samples"}</small>
          </>
        ) : (
          <>
            <div className="lab-switches">
            <button title="Toggle study navigation" aria-label="Toggle study navigation" aria-pressed={sidebar}
              onClick={()=>{showSidebar(!sidebar);savePreference("study.navigation",String(!sidebar))}}><PanelLeft size={16}/></button>
            <button title="Study commands (Ctrl or ⌘ K)" aria-label="Study commands" disabled={busy} onClick={()=>{query("");showCommands(true)}}><Command size={16}/></button>
            <button title="Toggle sample inspector" aria-label="Toggle sample inspector" aria-pressed={details}
              onClick={()=>{showDetails(!details);savePreference("study.inspector",String(!details))}}><PanelRight size={16}/></button>
          </div>
          <StudyTabs dashboard={designing} items={[
              {label:"Dashboard", disabled:busy, action:()=>navigate("Dashboard")},
              {label:"Samples", disabled:busy, action:()=>navigate("Samples")},
              {label:"Explore", disabled:!rows.length, action:()=>{play(false);openTool("Analyze samples");},
                help:"Inspect linked measurements, select a range and export figures."},
              {label:"Python", disabled:busy || !!issue, action:()=>{play(false);openTool("Python exchange");},
                help:"Run a fixed design in the background, export models or import a Python study."},
              {label:"Runs", disabled:busy, action:()=>history(true)},
            ]}/>
            <div className="analysis-tools" data-count={rows.length}>
              {execution ? (
                <button
                  className="study-run-status"
                  disabled={busy}
                  onClick={() => history(true)}
                  title={execution.plan.title}
                >
                  <span role="status">
                    {execution.state === "Completed"
                      ? "Completed " + execution.count + " samples"
                      : execution.state + " · " + execution.count + "/" + execution.total}
                  </span>
                  <progress aria-label="Run progress" max={execution.total} value={execution.count} />
                </button>
              ) : (
                <small>
                  {plan.method} · {total} samples
                </small>
              )}
              <button disabled={!active || busy} onClick={() => openReport(true)}>
                <FileText size={14} /> Report
              </button>
              <button
                disabled={busy}
                onClick={() => switchTo(true)}
                data-help="Edit the study definition and dashboard."
              >
                <SlidersHorizontal size={14} />
                Edit study
              </button>
            </div>
          </>
        )}
      </div>
      {popout&&!popout.closed&&createPortal(<div className="lab-popout">
        <h2>{plan.title}</h2><p>{rows.length} readings · {marked.length} selected</p>
        {rows.length?sampleTable:<p>No recorded readings</p>}
      </div>,popout.document.body)}
      {commands&&<Sheet title="Study commands" close={()=>showCommands(false)}>
        <div className="lab-nav"><input autoFocus aria-label="Search commands" value={search} placeholder="Find a command" onChange={e=>query(e.target.value)}
          onKeyDown={e=>{if(e.key==="Enter"&&actions[0]&&!actions[0].disabled){showCommands(false);actions[0].run()}}}/>
          {actions.map(a=><button key={a.label} disabled={a.disabled} onClick={()=>{showCommands(false);a.run()}}>{a.label}</button>)}
          {!actions.length&&<small>No matching commands</small>}
        </div></Sheet>}
      {tool && <Sheet title={tool} close={() => openTool(undefined)}>
        {tool === "Analyze samples" ? (rows.length > 0 &&
          <StudyAnalysis {...{plan, rows, axes, index, pick}}/>) :
          <StudyExchange {...{plan, adapter, points}} accept={(run,list) => {
            inspectRun(run,list);
            switchTo(false);
            openTool(undefined);
          }}/>}
      </Sheet>}
      {managing && (
        <Sheet title="Runs" close={() => history(false)}>
          <div className="study-runs-panel">
            <details open={backgroundOpen} onToggle={e => showBackground(e.currentTarget.open)}>
              <summary>Background studies</summary>
              {backgroundOpen && <BackgroundStudies />}
            </details>
            <StudyRunsView
              source={draft.source}
              restrict={!!book || !!catalog}
              catalog={catalog}
              plan={plan}
              axes={axes}
              selected={execution?.id}
              hasRows={!!rows.length}
              deleted={(id) => {
                if (selected?.run.id === id) {clearSelection();select(undefined)}
                if (other?.run.id === id) compare(undefined);
              }}
              inspect={inspectRun}
              analyze={(run, list) => {
                switchTo(false);
                inspectRun(run, list);
              }}
              reproduce={(copy) => {
                if (
                  !confirm(
                    "Replace the current definition with this run’s setup? Saved studies and runs will stay unchanged.",
                  )
                )
                  return;
                reset();
                move({});
                identify(undefined);
                describe("");
                discover([]);
                select(undefined);
                compare(undefined);
                switchTo(true);
                edit(structuredClone(copy));
                setExpanded([true, false]);
              }}
              compare={(run, list) => {
                compare({ run, rows: list });
                switchTo(false);
              }}
            />
          </div>
        </Sheet>
      )}
      <div
        data-board={designing && !defining}
        data-nav={sidebar} data-inspect={details}
        className="study-columns"
        data-setup={!desktop || setup}
        data-measurements={!desktop || measurements}
      >
        {defining && (
          <>
            <nav className="study-rail" aria-label="Study workspace">
              <button
                title="Parameters"
                aria-label="Parameters"
                data-help="Choose the inputs, ranges and sampling method for this study."
                aria-pressed={desktop ? setup : undefined}
                onClick={() => (desktop ? showSetup(!setup) : setupPanel.current?.scrollIntoView())}
              >
                <SlidersHorizontal />
                <span>Parameters</span>
              </button>
              <button
                title="Monitors"
                aria-label="Monitors"
                data-help="Choose what to measure, set limits and check mesh convergence."
                aria-pressed={desktop ? measurements : undefined}
                onClick={() =>
                  desktop ? showMeasurements(!measurements) : measurementPanel.current?.scrollIntoView()
                }
              >
                <Gauge />
                <span>Monitors</span>
              </button>
            </nav>
            <aside ref={setupPanel} hidden={desktop && !setup}>
              {resizePanel("left")}
              <InspectorCard title="Parameters" tone="field">
              {defining && !busy && library && <div className="study-projects">{library}</div>}
              <fieldset disabled={busy || batchRun}>
                <label data-help="Choose a sweep, design grid, optimization or verification method.">
                  Study type
                  <select
                    value={plan.method}
                    onChange={(e) => {
                      const method = e.target.value as Plan["method"];
                      if(method==="Topology optimization" || method==="Port optimization"){
                        const design=designPlan(source);
                        change({...design,title:plan.title,objective:undefined,strategy:undefined,links:[],verify:undefined,field:undefined});
                        return;
                      }
                      const primary = (mesh || optimizing) && parameters.length ? defaultRange(parameters[0]) : plan.axes[0];
                      const ranges =
                        method === "Mesh convergence"
                          ? [defaultRange(adapter.axes.find((a) => a.key === "$mesh")!)]
                          : method === "Design grid"
                            ? [primary, defaultRange(parameters.find((a) => a.key !== primary.key)!)]
                            : [primary];
                      setExpanded([true, false]);
                      change({
                        method,
                        axes: ranges, topology:undefined,
                        ...(optimizing?{metric:studyAdapter(source,catalog).metrics[0]??"",monitors:[],view:defaultView}:{}),
                        constraint: "",
                        objective: undefined,
                        strategy: undefined,
                        links: [],
                        verify: undefined,
                      });
                    }}
                  >
                    {methods.map((m) => (
                      <option
                        key={m}
                        disabled={
                          m==="Topology optimization" ? !supportsTopology(source) :
                          m==="Port optimization" ? !(source.format===2&&source.workbench?.kind==="ports") :
                          m === "Mesh convergence"
                            ? source.format === "preset"
                            : parameters.length < (m === "Design grid" ? 2 : 1)
                        }
                      >
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                {source.format === 2 && source.workbench?.kind === "ports" && (
                  <small>
                    Port model · modes{" "}
                    {source.workbench.modeA} and {source.workbench.modeB}. Edit the targets in the 2D
                    Workbench.
                  </small>
                )}
                {optimizing ? <>
                  {plan.topology && <>
                    <small>Minimize compliance in a homogeneous box up to 4,000 cells. The weak phase retains 1% of the solid coefficient.</small>
                    <NumberBox label="Material budget" unit="%" min={1} max={99} value={plan.topology.fill} onChange={fill=>change({topology:{...plan.topology!,fill}})}/>
                    <NumberBox label="Filter radius" unit="µm" min={1e-8} value={plan.topology.radius} onChange={radius=>change({topology:{...plan.topology!,radius}})}/>
                    {source.format===3&&source.physics==="heat"&&<>
                      <label>Heated face<select value={plan.topology.face} onChange={e=>change({topology:{...plan.topology!,face:e.target.value}})}>
                        {["x_min","x_max","y_min","y_max","z_min","z_max"].map(face=><option key={face}>{face}</option>)}
                      </select></label>
                      <NumberBox label="Inward heat flux" unit="W/m²" min={1e-8} value={plan.topology.flux} onChange={flux=>change({topology:{...plan.topology!,flux}})}/>
                    </>}
                  </>}
                  <NumberBox label="Design steps" integer min={1} max={plan.topology?40:24} value={plan.axes[0].high} onChange={high=>update(0,{high,count:high+1})}/>
                  <small>Sample zero is the initial design. Each later sample reruns from that seed up to its step budget. A converged design can repeat.</small>
                </>:<Sampling plan={plan} change={change} parameters={parameters} />}
              </fieldset>
              {!optimizing && plan.axes.map((a, i) => {
                const axis = axes[i];
                const [low, high] = studyLabels([a.low, a.high]);
                const settingsId = "study-parameter-" + i;
                return (
                  <section
                    key={a.key}
                    className="study-parameter"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const j = plan.axes.findIndex(
                        (b) => b.key === e.dataTransfer.getData("application/x-study-axis"),
                      );
                      if (busy || batchRun || j < 0 || j === i || plan.links?.length) return;
                      const next = plan.axes.slice();
                      next.splice(i, 0, ...next.splice(j, 1));
                      change({ axes: next });
                      setExpanded(next.map(() => true));
                    }}
                  >
                    <button
                      className="parameter-heading"
                      draggable={!batchRun && !busy && axes.length > 1 && !plan.links?.length}
                      onDragStart={(e) => e.dataTransfer.setData("application/x-study-axis", a.key)}
                      aria-expanded={!!expanded[i]}
                      aria-controls={settingsId}
                      aria-label={axis.label + " settings"}
                      data-help="Expand or collapse the parameter definition, including during a run."
                      onClick={() =>
                        setExpanded(axes.map((_, j) => (i === j ? !expanded[j] : !!expanded[j])))
                      }
                    >
                      {expanded[i] ? <ChevronDown /> : <ChevronRight />}
                      <strong>{axis.label}</strong>
                      <span>{formatQuantity(point[a.key], axis.unit, 6)}</span>
                    </button>
                    <fieldset disabled={busy}>
                      <input
                        aria-label={axis.label + " preview"}
                        data-help="Preview an input value or inspect the nearest solved sample."
                        type="range"
                        min={a.low}
                        max={a.high}
                        step={axis.integer ? 1 : "any"}
                        value={point[a.key]}
                        onChange={(e) => {
                          const next = +e.target.value;
                          move({ ...point, [a.key]: next });
                          reset();
                        }}
                      />
                      <small className="parameter-scale">
                        <span>{low}</span>
                        {!expanded[i] && !random && !slope && !(adaptive && plan.method === "Optimize") && (
                          <span>
                            {a.count} samples · {a.spacing}
                          </span>
                        )}
                        <span>{high}</span>
                      </small>
                      <fieldset
                        disabled={batchRun}
                        className="parameter-settings"
                        id={settingsId}
                        hidden={!expanded[i]}
                      >
                        {!mesh && (
                          <select
                            aria-label={"Parameter " + (i + 1)}
                            data-help="Choose the model input varied along this axis."
                            value={a.key}
                            onChange={(e) =>
                              update(i, defaultRange(parameters.find((p) => p.key === e.target.value)!))
                            }
                          >
                            {parameters.map((p) => (
                              <option
                                key={p.key}
                                value={p.key}
                                disabled={plan.axes.some((b, j) => j !== i && b.key === p.key)}
                              >
                                {p.label}
                              </option>
                            ))}
                          </select>
                        )}
                        {a.spacing === "Custom" &&
                        !random &&
                        !slope &&
                        !(adaptive && plan.method === "Optimize") ? (
                          <CustomSamples
                            key={a.key}
                            range={a}
                            axis={axis}
                            update={(patch) => update(i, patch)}
                          />
                        ) : (
                          <>
                            <NumberBox
                              label="Minimum"
                              help="Lower bound for this input."
                              unit={axis.unit}
                              min={axis.min}
                              max={axis.max}
                              integer={axis.integer}
                              value={a.low}
                              onChange={(low) => update(i, { low })}
                            />
                            <NumberBox
                              label="Maximum"
                              help="Upper bound for this input."
                              unit={axis.unit}
                              min={axis.min}
                              max={axis.max}
                              integer={axis.integer}
                              value={a.high}
                              onChange={(high) => update(i, { high })}
                            />
                          </>
                        )}
                        {random && (
                          <label data-help="Choose how to sample values between the two bounds.">
                            Distribution
                            <select
                              value={a.distribution ?? "Uniform"}
                              onChange={(e) =>
                                update(i, { distribution: e.target.value as Range["distribution"] })
                              }
                            >
                              <option>Uniform</option>
                              <option>Triangular</option>
                              <option>Log uniform</option>
                            </select>
                          </label>
                        )}
                        {!random && !slope && !(adaptive && plan.method === "Optimize") && (
                          <>
                            {a.spacing !== "Custom" && (
                              <NumberBox
                                label="Samples"
                                help="Number of values along this axis, including both endpoints."
                                min={2}
                                max={budget}
                                integer
                                value={a.count}
                                onChange={(count) => update(i, { count })}
                              />
                            )}
                            {a.spacing === "Linear" && (
                              <small>
                                Step · {formatQuantity((a.high - a.low) / (a.count - 1), axis.unit, 5)}
                              </small>
                            )}
                            <label data-help="Choose equally spaced values, logarithmic spacing or a custom list.">
                              Spacing
                              <select
                                value={a.spacing}
                                onChange={(e) =>
                                  update(
                                    i,
                                    e.target.value === "Custom"
                                      ? { spacing: "Custom", values: [a.low, a.high], count: 2 }
                                      : { spacing: e.target.value as Range["spacing"], values: undefined },
                                  )
                                }
                              >
                                <option>Linear</option>
                                <option>Log</option>
                                <option>Custom</option>
                              </select>
                            </label>
                          </>
                        )}
                        {axes.length > (plan.method === "Design grid" ? 2 : 1) && (
                          <button onClick={() => change({ axes: plan.axes.filter((_, j) => i !== j) })}>
                            Remove parameter
                          </button>
                        )}
                      </fieldset>
                    </fieldset>
                  </section>
                );
              })}
              <fieldset disabled={busy || batchRun}>
                {["Design grid", "Optimize", "Monte Carlo"].includes(plan.method) &&
                  parameters.some((a) => !axes.includes(a) && !plan.links?.some((l) => l.key === a.key)) && (
                    <button
                      onClick={() => {
                        const next = parameters.find(
                          (a) => !axes.includes(a) && !plan.links?.some((l) => l.key === a.key),
                        )!;
                        setExpanded([...axes.map((_, i) => !!expanded[i]), true]);
                        change({ axes: [...plan.axes, defaultRange(next)] });
                      }}
                    >
                      Add parameter
                    </button>
                  )}
                {constants.length > 0 && (
                  <details className="fixed-inputs">
                    <summary>Fixed inputs · {constants.length}</summary>
                    {constants.map((a) => (
                      <NumberBox
                        key={a.key}
                        label={a.label}
                        unit={a.unit}
                        min={a.min}
                        max={a.max}
                        integer={a.integer}
                        value={plan.fixed?.[a.key] ?? a.value}
                        onChange={(v) => change({ fixed: { ...plan.fixed, [a.key]: v } })}
                      />
                    ))}
                  </details>
                )}
                {random && (
                  <>
                    <NumberBox
                      label="Draws"
                      min={2}
                      max={budget}
                      integer
                      value={plan.draws}
                      onChange={(draws) => change({ draws })}
                    />
                    <NumberBox
                      label="Seed"
                      min={0}
                      max={4294967295}
                      integer
                      value={plan.seed}
                      onChange={(seed) => change({ seed })}
                    />
                    <small>Sampling stays within the bounds. Triangular draws peak at the midpoint.</small>
                  </>
                )}
                {mesh && (
                  <small>
                    Resolution factors scale the base mesh. Compare element counts and changes between levels.
                  </small>
                )}
                <details className="study-options">
                  <summary data-help="Set concurrency and choose whether to reuse matching results.">
                    Execution · {adaptive ? 1 : (plan.workers ?? 1)} worker
                    {!adaptive && plan.workers === 2 ? "s" : ""}
                  </summary>
                  {!adaptive && (
                    <label>
                      Parallel solves
                      <select
                        value={plan.workers ?? 1}
                        onChange={(e) => change({ workers: +e.target.value })}
                      >
                        <option>1</option>
                        <option>2</option>
                      </select>
                    </label>
                  )}
                  <label data-help="Look up matching samples across all compatible completed runs. Leave this off for timing measurements.">
                    <input
                      type="checkbox"
                      checked={!!plan.reuse}
                      onChange={(e) => change({ reuse: e.target.checked })}
                    />
                    Reuse matching readings
                  </label>
                  <small>
                    Runs continue in this tab after leaving Studies. Open Runs to recover saved readings.
                    For fixed designs, Python → Run in background can continue after closing this tab.
                  </small>
                </details>
              </fieldset>
              </InspectorCard>
              {issue && <p role="alert">{issue}</p>}
              {defining && !busy && editorTools}
            </aside>
          </>
        )}
        {!defining && (
          <aside className="study-navigator" hidden={!sidebar}>
            {resizePanel("left")}
            <StudyNavigator {...investigation} view={view} navigate={navigate} busy={busy} run={execution} total={total}
              popout={()=>{
                if(popout&&!popout.closed){popout.focus();return}
                const win=window.open("","_blank","popup,width=800,height=550");
                if(!win){fail("Allow popups to detach readings.");return}
                win.document.title=plan.title+" · Readings";
                document.querySelectorAll('link[rel="stylesheet"],style').forEach(el=>win.document.head.append(el.cloneNode(true)));
                win.document.documentElement.className=document.documentElement.className;
                setPopout(win);
              }} activity={panel}/>
          </aside>
        )}
        <div ref={output} className="study-output" data-focus={focus} onContextMenu={e=>{
          if(defining||busy||!(e.target as Element).closest(".study-table tbody tr, .plot-panel circle, .brush-map circle"))return;
          e.preventDefault();
          const target=e.target as Element;
          if(target.closest(".study-table tbody tr"))target.closest("tr")?.click();
          else if(target.closest(".brush-map"))pick(Number(target.getAttribute("data-index")));
          else target.dispatchEvent(new MouseEvent("click",{bubbles:true}));
          query("");showCommands(true);
        }}>
          <div className="study-heading">
            <strong>{source.name}</strong>
            {!defining && !rows.length && !busy && !issue && <span className="study-ready">Press Start run to compute {total} {total === 1 ? "sample" : "samples"}</span>}
            {active && rows.length > 1 ? (
              <div className="study-samples" role="group" aria-label="Sample navigation">
                <button
                  aria-label="Previous sample"
                  data-help="Inspect the previous sample in run order."
                  disabled={busy || index === 0}
                  onClick={() => pick(index - 1)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  Sample {index + 1} / {rows.length}
                </span>
                <button
                  aria-label="Next sample"
                  data-help="Inspect the next sample in run order."
                  disabled={busy || index === rows.length - 1}
                  onClick={() => pick(index + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            ) : (
              <small>{source.format === "preset" ? "Solver preset" : source.format + "D model"}</small>
            )}
            {!designing && focus !== "results" && expandButton("model")}
          </div>
          {!defining&&active&&execution&&lab&&<fieldset className="lab-surface" disabled={busy} key={execution.id}>
            {lab==="Compare"?<StudyComparison {...investigation} solve={()=>loadView("solve",true)} working={busy||!!progress||loadingView} adapter={adapter} runId={execution.id} data={currentData} labels={shown} camera={camera}/>:
              <DesignSpace {...investigation} originalRows={rows} verification={verification} refine={next=>{
                try{
                  const validated=readPlan(JSON.stringify(next),catalog);
                  studyPoints(validated,adapter);
                  if(!sameInputs&&!confirm("Replace the current draft with this refined plan? Saved runs stay unchanged."))return;
                  switchTo(true);reset();move({});identify(undefined);select(undefined);compare(undefined);
                  edit(validated);describe("");discover([]);pick(undefined);setExpanded([true,false]);
                  notify("Review the refined inputs and open the study to run.");
                }catch(e){fail((e as Error).message)}
              }}/>}
          </fieldset>}
          {designing && (
            <div id="dashboard-panel" hidden={!!lab}>
              {estimate !== undefined && defining && (
                <small className="view-estimate" data-help="Estimated numeric payload for all samples. Actual mesh sizes and browser storage overhead vary.">
                  {needsField ? "Mesh and selected fields" : "Mesh"} · about {numeric(estimate,3)} MiB in this browser
                </small>
              )}
              {dashboardView}
              {defining && !batchRun && points.length > 0 && (
                <RunPlan
                  axes={axes}
                  plan={plan}
                  points={points}
                  point={point}
                  busy={busy}
                  select={(sample) => {
                    move(sample);
                    reset();
                  }}
                />
              )}
            </div>
          )}
          <div id="study-panel" hidden={designing}>
            {!designing && modelView}
            {!designing && active && (
              <div className="study-results-content" hidden={focus === "model"}>
                <StudySeries plan={plan} rows={rows} axes={axes} index={index} pick={pick} valid={valid}
                  values={values} points={points} byIndex={byIndex} total={total} expand={expandButton("results")}
                  detailMetric={detailMetric} showDetail={showDetail} />
                {valid &&
                  plan.method === "Optimize" &&
                  (ranked.length ? (
                    <div className="study-heading optimum-summary">
                      <button onClick={() => pick(ranked[0])}>
                        Best feasible sample · #{ranked[0] + 1} · {numeric(values[ranked[0]], 6)}
                      </button>
                      <small>
                        {ranked.length} of {rows.length} feasible
                        {plan.goal === "Target" &&
                          " · Target " +
                            plan.target +
                            " · Absolute error " +
                            numeric(Math.abs(values[ranked[0]] - plan.target), 5)}
                      </small>
                    </div>
                  ) : (
                    <p>No feasible sample</p>
                  ))}
                {rows.length > 1 && (
                  <SampleComparison
                    rows={rows}
                    reference={reference}
                    pin={pin}
                    axes={axes}
                    index={index}
                    pick={pick}
                    monitors={shown.map((key) => ({ key, label: metricLabel(key) }))}
                  />
                )}
                {sampleTable}
              </div>
            )}
          </div>
          {(!designing || defining || !!active) && apply && model && model.format !== "preset" && (
            <button
              disabled={busy || !!issue}
              onClick={() => {
                if (apply(model) !== false) close();
              }}
            >
              {optimizing ? "Open forward model" : book ? "Apply inputs to model" : "Open model in editor"}
            </button>
          )}
        </div>
        {!defining && (
          <StudyInspector
            key={execution?.id}
            baseline={baseline}
            setBaseline={setBaseline}
            checkSample={()=>checkSample([index])}
            batchCheck={marked.length>1?()=>checkSample(marked):undefined}
            selectedCount={marked.length}
            tracking={source.format===2&&source.physics.optical&&!source.equations&&source.workbench?.kind!=="ports"&&axes.length===1&&rows.length>1?
              <div className="mode-tracking"><strong>Branch tracking</strong>
                <button disabled={busy||!!progress||(marked.length||rows.length)<2||(marked.length||rows.length)>studyLimits.sweepMax} onClick={trackModes}>
                  Track optical modes · {marked.length||rows.length} solves</button>
                <small>Re-solve 2–{studyLimits.sweepMax} inputs in ascending order. Original readings stay unchanged.</small>
                {tracked.map(({index:i,metrics,tracking},j)=><button key={i} aria-pressed={i===index} onClick={()=>pick(i)}>
                  #{i+1} {Object.entries(metrics).filter(([k])=>/^Mode .*Re\(neff/.test(k)).map(([k,v])=>k+" "+numeric(v,6)).join(" · ")}
                  {j>0&&tracking&&<small>Overlap · {tracking.confidence.map(v=>numeric(v,3)).join(", ")}
                    {tracking.degenerate.some(Boolean)||tracking.confidence.some(v=>v<0.8)?" · Review branch":""}</small>}
                </button>)}
              </div>:undefined}
            verification={verification[index]}
            tolerance={verificationTolerance}
            setTolerance={tolerance}
            resize={resizePanel("right")}
            hidden={!details}
            plan={plan}
            axes={axes}
            rows={rows}
            index={index}
            point={point}
            labels={shown}
            label={metricLabel}
            execution={execution}
            busy={busy}
            progress={progress}
            warning={warning}
            error={error}
            issue={issue}
            pick={pick}
            move={move}
            pause={() => play(false)}
          />
        )}
        {defining && (
          <aside ref={measurementPanel} hidden={desktop && !measurements}>
            {resizePanel("right")}
            <div className="panel-inspector" ref={setInspector} />
            <InspectorCard title="Monitors" tone="measurement">
            <fieldset disabled={busy || batchRun}>
              {labels.length > 0 ? (
                <label data-help="Choose the main measurement to plot and compare across samples.">
                  Monitor
                  <select
                    value={plan.metric}
                    onChange={(e) => change({ metric: e.target.value }, !!plan.verify || adaptive)}
                  >
                    {!plan.metric && <option value="">First available</option>}
                    {labels.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <small>Solve one sample to discover available measurements.</small>
              )}
              {labels.length > 1 && (
                <details>
                  <summary data-help="Record additional measurements for each sample.">
                    More monitors · {plan.monitors.length}
                  </summary>
                  {labels
                    .filter((k) => k !== plan.metric)
                    .map((k) => (
                      <label key={k}>
                        <input
                          type="checkbox"
                          checked={plan.monitors.includes(k)}
                          onChange={(e) =>
                            change(
                              {
                                monitors: e.target.checked
                                  ? [...plan.monitors, k]
                                  : plan.monitors.filter((v) => v !== k),
                              },
                              false,
                            )
                          }
                        />
                        {k}
                      </label>
                    ))}
                </details>
              )}
              {source.format !== "preset" && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      checked={!!plan.field}
                      onChange={(e) => {
                        if (e.target.checked)
                          change({
                            field: { expression: "f1", unit: "", mode: "Point", point: [0, 0, 0] },
                          });
                        else
                          change({
                            field: undefined,
                            metric:
                              plan.metric === "Field monitor" ? (adapter.metrics[0] ?? "") : plan.metric,
                            monitors: plan.monitors.filter((k) => k !== "Field monitor"),
                            constraint: plan.constraint === "Field monitor" ? "" : plan.constraint,
                          });
                      }}
                    />{" "}
                    Field monitor
                  </label>
                  {plan.field && (
                    <>
                      <small>
                        {fields || "Solve one sample for the field list. Use f1 for the first field."}
                      </small>
                      <label>
                        Expression
                        <input
                          value={plan.field.expression}
                          maxLength={180}
                          onChange={(e) => change({ field: { ...plan.field!, expression: e.target.value } })}
                        />
                      </label>
                      <label>
                        Output unit
                        <input
                          value={plan.field.unit}
                          maxLength={32}
                          onChange={(e) => change({ field: { ...plan.field!, unit: e.target.value } })}
                        />
                      </label>
                      <label>
                        Measure
                        <select
                          value={plan.field.mode}
                          onChange={(e) =>
                            change({
                              field: {
                                ...plan.field!,
                                end: plan.field!.end ?? [0.1, 0],
                                mode: e.target.value as NonNullable<Plan["field"]>["mode"],
                              },
                            })
                          }
                        >
                          <option>Point</option>
                          <option>Mean</option>
                          <option>Minimum</option>
                          <option>Maximum</option>
                          <option>Scalar overlap</option>
                          {source.format === 2 ? (
                            <option>Line integral</option>
                          ) : (
                            <>
                              <option>Surface integral</option>
                              <option>Flux</option>
                            </>
                          )}
                          <option>Integral</option>
                          <option>Standard deviation</option>
                        </select>
                      </label>
                      {plan.field.mode === "Scalar overlap" && (
                        <>
                          <NumberBox
                            label="Reference f"
                            value={plan.field.reference ?? 1}
                            min={1}
                            integer
                            onChange={(reference) => change({ field: { ...plan.field!, reference } })}
                          />
                          <small>Squared normalized overlap of two real display fields.</small>
                        </>
                      )}
                      {plan.field.mode === "Line integral" &&
                        plan.field.end?.map((v, i) => (
                          <NumberBox
                            key={i}
                            label={"End " + "XY"[i]}
                            unit="µm"
                            value={v}
                            onChange={(value) => {
                              const end: [number, number] = [...plan.field!.end!];
                              end[i] = value;
                              change({ field: { ...plan.field!, end } });
                            }}
                          />
                        ))}
                      {["Flux", "Surface integral"].includes(plan.field.mode) && (
                        <>
                          <label>
                            Plane normal
                            <select
                              value={plan.field.normal ?? 2}
                              onChange={(e) => change({ field: { ...plan.field!, normal: +e.target.value } })}
                            >
                              {["X", "Y", "Z"].map((n, i) => (
                                <option key={n} value={i}>
                                  +{n}
                                </option>
                              ))}
                            </select>
                          </label>
                          <NumberBox
                            label="Position"
                            unit="µm"
                            value={plan.field.point[plan.field.normal ?? 2]}
                            onChange={(value) => {
                              const point: [number, number, number] = [...plan.field!.point];
                              point[plan.field!.normal ?? 2] = value;
                              change({ field: { ...plan.field!, point } });
                            }}
                          />
                          <small>Interior section in µm². Flux requires a single vector field.</small>
                        </>
                      )}
                      {["Line integral", "Point"].includes(plan.field.mode) &&
                        plan.field.point.slice(0, source.format).map((value, i) => (
                          <NumberBox
                            key={i}
                            unit="µm"
                            label={"Probe " + "XYZ"[i]}
                            value={value}
                            onChange={(v) => {
                              const point = [...plan.field!.point] as [number, number, number];
                              point[i] = v;
                              change({ field: { ...plan.field!, point } });
                            }}
                          />
                        ))}
                      <small>
                        {source.format === 3 ? "Linear interpolation of nodal samples" : "Cell values"} · Mean
                        weighted by {source.format === 3 ? "volume (µm³)" : "area (µm²)"}
                      </small>
                    </>
                  )}
                </>
              )}
              <Measurements plan={plan} labels={labels} change={change} />
              {plan.method === "Optimize" && (
                <>
                  <label>
                    Goal
                    <select
                      value={plan.goal}
                      onChange={(e) => change({ goal: e.target.value as Plan["goal"] }, adaptive)}
                    >
                      <option>Minimize</option>
                      <option>Maximize</option>
                      <option>Target</option>
                    </select>
                  </label>
                  {plan.goal === "Target" && (
                    <NumberBox
                      label="Target"
                      value={plan.target}
                      onChange={(target) => change({ target }, adaptive)}
                    />
                  )}
                  <details className="study-options">
                    <summary data-help="Combine another measurement with the primary objective.">
                      Second objective · {plan.objective ? "On" : "Off"}
                    </summary>
                    <select
                      aria-label="Second objective"
                      value={plan.objective?.key ?? ""}
                      onChange={(e) =>
                        change(
                          {
                            objective: e.target.value
                              ? { key: e.target.value, goal: "Minimize", weight: 1 }
                              : undefined,
                          },
                          adaptive,
                        )
                      }
                    >
                      <option value="">None</option>
                      {labels
                        .filter((k) => k !== plan.metric)
                        .map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                    </select>
                    {plan.objective && (
                      <>
                        <select
                          aria-label="Second goal"
                          value={plan.objective.goal}
                          onChange={(e) =>
                            change(
                              {
                                objective: {
                                  ...plan.objective!,
                                  goal: e.target.value as "Minimize" | "Maximize",
                                },
                              },
                              adaptive,
                            )
                          }
                        >
                          <option>Minimize</option>
                          <option>Maximize</option>
                        </select>
                        <NumberBox
                          label="Weight"
                          value={plan.objective.weight}
                          min={1e-16}
                          onChange={(weight) =>
                            change({ objective: { ...plan.objective!, weight } }, adaptive)
                          }
                        />
                        <small>
                          Minimize the signed weighted sum. Set the weight in primary units per second unit.
                          Use a Pareto plot to inspect the trade-off.
                        </small>
                      </>
                    )}
                  </details>
                  <label>
                    Constraint
                    <select
                      value={plan.constraint}
                      onChange={(e) => change({ constraint: e.target.value }, adaptive)}
                    >
                      <option value="">None</option>
                      {labels.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  {plan.constraint && (
                    <>
                      <select
                        aria-label="Constraint direction"
                        value={plan.direction}
                        onChange={(e) => change({ direction: e.target.value as Plan["direction"] }, adaptive)}
                      >
                        <option>≤</option>
                        <option>≥</option>
                      </select>
                      <NumberBox
                        label="Limit"
                        value={plan.limit}
                        onChange={(limit) => change({ limit }, adaptive)}
                      />
                    </>
                  )}
                </>
              )}
            </fieldset>
            </InspectorCard>
            {plan.verify && active && (
              <small>
                {active.metrics["Mesh check"] === 1
                  ? "✅ Passed"
                  : active.metrics["Mesh check"] === 0
                    ? "❌ Failed"
                    : "Unchecked"}{" "}
                · mesh change ≤ {plan.verify.tolerance}%
              </small>
            )}
            {active &&
              plan.checks?.map((check, i) => (
                <small key={i}>
                  {active.metrics["Limits passed"] === undefined
                    ? "Unchecked"
                    : passes({ ...plan, checks: [check] }, active.metrics)
                      ? "✅"
                      : "❌"}{" "}
                  {check.key}{" "}
                  {check.direction === "±"
                    ? check.bound + " ± " + check.tolerance
                    : check.direction + " " + check.bound}
                </small>
              ))}
            {active &&
              shown.map((k) => (
                <p key={k}>
                  {k}
                  {k === "Field monitor" && plan.field?.unit ? " · " + plan.field.unit : ""}
                  <br />
                  <b>{Number.isFinite(active.metrics[k]) ? numeric(active.metrics[k], 7) : "Unavailable"}</b>
                </p>
              ))}
            <section>
              <strong>
                {plan.method} · {total} samples
              </strong>
              {!batchRun && <button
                disabled={busy || !!issue || !model}
                data-help="Solve only the selected inputs to inspect fields and numerical diagnostics."
                onClick={() => run(true)}
              >
                Solve one sample
              </button>}

              {progress && execution?.count && execution.count < total ? (
                <small>
                  About{" "}
                  {Math.ceil(((execution.elapsed / 1000) * (total - execution.count)) / execution.count)} s
                  remaining
                </small>
              ) : null}
              {!!execution?.reused && <small>Reused {execution.reused} readings</small>}
              {active?.metrics["Estimated memory (MiB)"] !== undefined && (
                <small>
                  Estimated memory · {numeric(active.metrics["Estimated memory (MiB)"], 4)} MiB per solve
                </small>
              )}
              {active?.metrics["Peak process memory (MiB)"] !== undefined && (
                <small>Worker lifetime peak · {numeric(active.metrics["Peak process memory (MiB)"], 4)} MiB</small>
              )}
              {warning && <small>{warning}</small>}
              <span role="status">{stage || notice}</span>
              {error && <p role="alert">{error}</p>}
            </section>
            {defining && !issue && (
              <StudySampling
                plan={plan}
                axes={axes}
                points={points}
                metrics={active?.metrics}
                previewMs={previewMs}
                data={currentData}
              />
            )}
          </aside>
        )}
      </div>
      <StudyActivity
        key={defining ? "designer" : "workspace"}
        tab={activity}
        open={panel}
        model={model}
        data={currentData}
        plan={plan}
        rows={rows}
        index={index}
        pick={pick}
        run={execution}
        total={total}
        stage={stage || progress}
        notice={notice}
        error={error}
        warning={warning}
        issue={issue || (!model ? "The selected inputs cannot produce a model." : "")}
        designing={designing}
        managing={managing}
        history={() => {
          panel("");
          history(true);
        }}
      />
      {report && (
        <Report
          plan={plan}
          rows={rows}
          run={execution}
          close={() => openReport(false)}
          dashboard={dashboard.current}
          selection={marked} tracked={tracked} baseline={baseline} verification={verification}
          description={notes[execution?.id??""]??""}
          edit={value=>writeNotes(prev=>({...prev,[execution?.id??""]:value}))}
        />
      )}
    </dialog>,
    document.body,
  );
}
