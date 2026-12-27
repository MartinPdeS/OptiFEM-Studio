import { studyScale, studyLabels } from "./studyScale";
import { StudioCamera } from "../vendor/scientific-renderer";
import { physicsKind } from "./modes";
import { StudioHome, useDesktop } from "./StudioBar";
import {
  ArrowLeft,
  ListPlus,
  Play,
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
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RunPlan, SampleComparison } from "./StudyInsights";
import { StudyModel } from "./StudyModel";
import { planarSolver, volumeSolver } from "./solver";
import type { Result } from "./model";
import type { VolumeResult } from "./solid";
import { Matrix } from "./experiment";
import { SystemFigure } from "./SystemFigure";
import { download, numeric } from "./model";
import { NumberBox } from "./controls";
import { rankDesigns } from "./designStudy";
import {
  defaultView,
  defaultRange,
  methods,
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
import "./studyBuilder.css";

export function useStudyBook(initial: Plan[] = []) {
  const [plans, store] = useState(initial);
  const [lab, openLab] = useState<"mesh" | "design">();
  return { plans, store, lab, openLab };
}
type Book = ReturnType<typeof useStudyBook>;
type Props = {
  library?: React.ReactNode;
  book?: Book;
  source: Source;
  initial?: Plan;
  catalog?: Catalog;
  close: () => void;
  apply?: CreateProject;
  storageKey?: string;
};
type Row = { point: Readings; metrics: Readings };
export function StudyEntry({
  source,
  apply,
  busy,
  book,
  openSeries,
  seriesActive,
}: {
  book: Book;
  source: Source;
  apply: CreateProject;
  busy: boolean;
  openSeries?: () => void;
  seriesActive: boolean;
}) {
  const [building, build] = useState(false);
  const [selected, select] = useState(-1);
  const saved = book.plans[selected];
  return (
    <>
      <button
        data-view="create-study"
        aria-label="Studies"
        title="Studies"
        aria-pressed={seriesActive}
        data-help="Vary inputs, optimize a design or reopen a saved study."
        disabled={busy}
        onClick={() => build(true)}
      >
        <ListPlus />
        <span>Studies</span>
      </button>
      {building && (
        <StudyBuilder
          key={selected}
          book={book}
          source={saved?.source ?? source}
          initial={saved}
          apply={apply}
          close={() => {
            build(false);
            select(-1);
          }}
          library={
            <>
              <select aria-label="Project studies" value={selected} onChange={(e) => select(+e.target.value)}>
                <option value="-1">New from current model</option>
                {book.plans.map((p, i) => (
                  <option value={i} key={i}>
                    {p.title}
                  </option>
                ))}
              </select>
              {!saved && openSeries && (
                <details className="editor-study-tools">
                  <summary>Advanced editor tools</summary>
                  <button onClick={() => { build(false); openSeries(); }}>Field series</button>
                  <small>Keep solved fields for individual samples in the editor.</small>
                  <button onClick={() => { build(false); book.openLab("design"); }}>Design tools</button>
                  <small>Explore adaptive searches and design sensitivity.</small>
                </details>
              )}
              {saved && (
                <button
                  onClick={() => {
                    if (confirm("Remove this study from the project?")) {
                      book.store(book.plans.filter((_, i) => i !== selected));
                      select(-1);
                    }
                  }}
                >
                  Remove from project
                </button>
              )}
            </>
          }
        />
      )}
    </>
  );
}

export const studyPrefix = "ofem:saved-study:";
export function StudyBuilder({
  source,
  initial,
  catalog,
  close,
  apply,
  storageKey,
  library,
  book,
}: Props) {
  const desktop = useDesktop();
  const [setup, showSetup] = useState(true);
  const [measurements, showMeasurements] = useState(true);
  const setupPanel = useRef<HTMLElement>(null);
  const measurementPanel = useRef<HTMLElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<"model" | "results" | "both">("both");
  const returnScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    const pane = desktop ? output.current : dialog.current;
    if (!pane) return;
    if (focus === "both") {
      if (returnScroll.current !== null) pane.scrollTop = returnScroll.current;
      returnScroll.current = null;
    } else if (desktop) pane.scrollTop = 0;
    else output.current?.scrollIntoView();
  }, [focus, desktop]);
  function expandButton(view: "model" | "results") {
    const expanded = focus === view;
    const label = (expanded ? "Restore " : "Expand ") + view;
    return (
      <button
        className="study-expand"
        title={label}
        aria-label={label}
        onClick={() => {
          if (!expanded) returnScroll.current = (desktop ? output.current : dialog.current)?.scrollTop ?? 0;
          setFocus(expanded ? "both" : view);
        }}
      >
        {expanded ? <Minimize2 /> : <Maximize2 />}
      </button>
    );
  }
  const adapter = useMemo(() => studyAdapter(source, catalog), [source, catalog]);
  const [plan, set] = useState(() => initial ?? newPlan(source, adapter));
  const [camera] = useState(() => new StudioCamera(plan.view?.camera ?? "iso", plan.view?.pose));
  useEffect(() => camera.dispose, [camera]);
  const [expanded, setExpanded] = useState([true, false]);
  const [key, identify] = useState(storageKey);
  const [rows, record] = useState<Row[]>([]),
    [index, pick] = useState(0),
    [position, move] = useState<Readings>({});
  const [stage, status] = useState(""),
    [error, fail] = useState(""),
    [notice, notify] = useState("");
  // Keep one full FEM result. The sample table holds only scalar readings.
  const [snapshot, inspect] = useState<{ key: string; data: Result | VolumeResult }>();
  const [fields, describe] = useState("");
  const [discovered, discover] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    return () => controller.current?.abort();
  }, []);
  const axes = plan.axes.map((range) => adapter.axes.find((a) => a.key === range.key)!);
  const active = rows[index];
  const random = plan.method === "Monte Carlo",
    mesh = plan.method === "Mesh convergence",
    slope = plan.method === "Sensitivity";
  const labels = [
    ...new Set(
      [
        ...(discovered.length ? discovered : adapter.metrics).filter((k) => k !== "Field monitor"),
        plan.field ? "Field monitor" : "",
        plan.metric,
        ...plan.monitors,
        plan.constraint,
      ].filter(Boolean),
    ),
  ];
  const shown = [
    ...new Set(
      [
        plan.metric,
        plan.field ? "Field monitor" : "",
        mesh ? "Elements" : "",
        plan.constraint,
        ...plan.monitors,
      ].filter(Boolean),
    ),
  ];
  const point =
    active?.point ??
    Object.fromEntries(
      plan.axes.map((a, i) => [a.key, position[a.key] ?? Math.max(a.low, Math.min(a.high, axes[i].value))]),
    );
  const sampleKey = JSON.stringify(point);
  const model = useMemo(() => {
    try {
      return adapter.model(point);
    } catch {
      return null;
    }
  }, [adapter, sampleKey]);
  let points: Readings[] = [],
    issue = "";
  try {
    points = studyPoints(plan, adapter);
  } catch (e) {
    issue = (e as Error).message;
  }
  const values = rows.map((r) => r.metrics[plan.metric]);
  const [detailMetric, showDetail] = useState("");
  const rawScale = studyScale(values);
  const detail = rawScale.padded && detailMetric === plan.metric;
  const plotted = detail ? values.map((value) => value - values[0]) : values;
  const scale = detail ? studyScale(plotted, true) : rawScale;
  const yLabels = studyLabels(scale.ticks);
  const xValues = rows.map((r, i) => (random ? i + 1 : r.point[axes[0].key]));
  const xTicks = Array.from({ length: Math.min(5, rows.length) }, (_, i) =>
    Math.round((i * (rows.length - 1)) / Math.max(1, Math.min(4, rows.length - 1))),
  );
  const xLabels = studyLabels(
    xTicks.map((i) => xValues[i]),
    4,
  );
  const left = Math.max(88, 14 + Math.max(...yLabels.map((label) => label.length)) * 10);
  const right = 545 - 5 * (xLabels.at(-1)?.length ?? 0);
  const chartPoints = plotted.map((v, i) => [
    left + (i * (right - left)) / Math.max(values.length - 1, 1),
    154 - 134 * scale.fraction(v),
  ]);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const valid = values.length > 0 && values.every(Number.isFinite);
  const scores = plan.goal === "Target" ? values.map((v) => Math.abs(v - plan.target)) : values;
  const limits = plan.constraint ? rows.map((r) => r.metrics[plan.constraint]) : [];
  const ranked =
    valid && limits.every(Number.isFinite)
      ? rankDesigns(scores, plan.goal === "Maximize", limits, plan.direction === "≤", plan.limit).available
      : [];
  const busy = !!stage;
  const [reference, pin] = useState(0);
  const [order, sort] = useState("sample");
  const ordered = rows.map((_, i) => i);
  if (valid && order !== "sample") {
    ordered.sort((i, j) => (order === "low" ? values[i] - values[j] : values[j] - values[i]));
  }
  const [batchRun, markBatch] = useState(false);
  const remaining = batchRun && rows.length > 0 && rows.length < points.length;
  const canResume =
    remaining &&
    rows.every((r) =>
      [plan.metric, ...plan.monitors, plan.constraint].every((k) => !k || Number.isFinite(r.metrics[k])),
    );
  function reset() {
    fail("");
    notify("");
    inspect(undefined);
    showDetail("");
    pin(0);
    sort("sample");
    if (focus === "results") setFocus("both");
    markBatch(false);
    record([]);
    pick(0);
  }
  function change(patch: Partial<Plan>, clear = true) {
    if (clear) {
      reset();
      move({});
    }
    set({ ...plan, ...patch });
    notify("");
  }
  function update(i: number, patch: Partial<Range>) {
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
  async function loadView(action: "mesh" | "solve") {
    if (controller.current || !model || model.format === "preset") return;
    if (action === "solve" && !rows.length) return run(true);
    const job = (controller.current = new AbortController());
    fail("");
    status(action === "mesh" ? "Meshing" : "Solving sample");
    try {
      const data =
        model.format === 2
          ? await planarSolver.run(model, action, job.signal, status)
          : await volumeSolver.run(model, action, job.signal, status);
      if (!job.signal.aborted) inspect({ key: sampleKey, data });
    } catch (e) {
      fail(job.signal.aborted ? "Stopped loading sample." : (e as Error).message);
    } finally {
      controller.current = null;
      status("");
    }
  }
  async function run(test: boolean, resume = false) {
    if (controller.current) return;
    showMeasurements(true);
    setFocus("both");
    const job = (controller.current = new AbortController());
    const batch = test ? [point] : points;
    const results: Row[] = resume ? [...rows] : [];
    if (!resume) reset();
    else {
      fail("");
      notify("");
    }
    markBatch(!test);
    let metric = plan.metric;
    try {
      for (const sample of batch.slice(results.length)) {
        const prefix = results.length + 1 + " / " + batch.length + " · ";
        status(prefix + "Solving");
        const data = await adapter.solve(
          { ...plan.fixed, ...sample },
          job.signal,
          (text) => status(prefix + text),
          plan.field,
          describe,
          (data) => {
            if (!job.signal.aborted) inspect({ key: JSON.stringify(sample), data });
          },
        );
        if (job.signal.aborted) throw Error("Stopped");
        const metrics = Object.fromEntries(Object.entries(data).filter(([, v]) => Number.isFinite(v)));
        const keys = Object.keys(metrics);
        if (!keys.length) throw Error("No numeric measurements were returned.");
        discover(keys);
        if (!metric || (test && !Number.isFinite(metrics[metric]))) {
          metric = keys[0];
          set((current) => ({ ...current, metric }));
        }
        const missing = [metric, ...plan.monitors, plan.constraint].find(
          (k) => k && !Number.isFinite(metrics[k]),
        );
        if (missing && !test)
          throw Error("Measurement unavailable: " + missing + ". Choose an available measurement.");
        results.push({ point: sample, metrics });
        record([...results]);
        pick(results.length - 1);
      }
      notify(test ? "Sample solved · Choose measurements" : "Completed " + results.length + " samples");
    } catch (e) {
      fail(job.signal.aborted ? "Stopped. Completed samples retained." : (e as Error).message);
    } finally {
      controller.current = null;
      status("");
    }
  }
  const parameters = adapter.axes.filter((a) => a.key !== "$mesh");
  const constants = source.format === "preset" ? parameters.filter((a) => !axes.includes(a)) : [];
  const metricLabel = (k: string) =>
    k === "Field monitor" && plan.field?.unit ? k + " (" + plan.field.unit + ")" : k;
  return createPortal(
    <dialog
      aria-label="Study builder"
      className="study-builder"
      data-physics={
        source.format === 2 ? physicsKind(source) : source.format === 3 ? source.physics : "preset"
      }
      ref={dialog}
      onCancel={(event) => {
        if (focus === "both") close();
        else {
          event.preventDefault();
          setFocus("both");
        }
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header className="bar studio-bar study-bar">
        <StudioHome
          light={document.documentElement.classList.contains("light")}
          onHome={close}
          label={book ? "Return to model" : "Return to gallery"}
        />
        <div className="project-title">
          <span className="dimension" data-dimension="Studies">
            Study
          </span>
          <input
            aria-label="Study name"
            maxLength={100}
            disabled={busy}
            value={plan.title}
            onChange={(e) => change({ title: e.target.value }, false)}
          />
          {!book && <button aria-label="← Back" title="Close study" onClick={close}>
            <X />
          </button>}
        </div>
        <div className="file-actions">
          {book && <button className="study-back" onClick={close}>
            <ArrowLeft /> Back to {source.format}D editor
          </button>}
          {book && (
            <button
              title="Keep in project"
              aria-label="Keep in project"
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
          <button
            title={book ? "Publish to gallery" : "Save study"}
            aria-label={book ? "Publish to gallery" : "Save study"}
            disabled={busy || !!issue}
            onClick={() => save(false)}
          >
            <Save />
            <span>{book ? "Publish to gallery" : "Save"}</span>
          </button>
          {key && !book && (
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
        </div>
        <div className="model-actions">
          {busy ? (
            <button className="stop" onClick={() => controller.current?.abort()}>
              <Square />
              Stop study
            </button>
          ) : (
            <button className="primary" disabled={!!issue || !model} onClick={() => run(false)}>
              <Play />
              Run study
            </button>
          )}
        </div>
      </header>
      <div
        className="study-columns"
        data-setup={!desktop || setup}
        data-measurements={!desktop || measurements}
      >
        <nav className="study-rail" aria-label="Study workspace">
          <button
            title="Parameters"
            aria-label="Parameters"
            aria-pressed={desktop ? setup : undefined}
            onClick={() => (desktop ? showSetup(!setup) : setupPanel.current?.scrollIntoView())}
          >
            <SlidersHorizontal />
            <span>Parameters</span>
          </button>
          <button
            title="Monitors"
            aria-label="Monitors"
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
          <h3>Parameters</h3>
          {!busy && library && <div className="study-projects">{library}</div>}
          <fieldset disabled={busy}>
            <label>
              Study type
              <select
                value={plan.method}
                onChange={(e) => {
                  const method = e.target.value as Plan["method"];
                  const primary = mesh && parameters.length ? defaultRange(parameters[0]) : plan.axes[0];
                  const ranges =
                    method === "Mesh convergence"
                      ? [defaultRange(adapter.axes.find((a) => a.key === "$mesh")!)]
                      : method === "Design grid"
                        ? [primary, defaultRange(parameters.find((a) => a.key !== primary.key)!)]
                        : [primary];
                  setExpanded([true, false]);
                  change({ method, axes: ranges, constraint: "" });
                }}
              >
                {methods.map((m) => (
                  <option
                    key={m}
                    disabled={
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
            {plan.axes.map((a, i) => {
              const axis = axes[i];
              const [low, high] = studyLabels([a.low, a.high]);
              const settingsId = "study-parameter-" + i;
              return (
                <section key={i} className="study-parameter">
                  <button
                    className="parameter-heading"
                    aria-expanded={expanded[i]}
                    aria-controls={settingsId}
                    aria-label={axis.label + " settings"}
                    onClick={() => setExpanded(expanded.map((open, j) => (i === j ? !open : open)))}
                  >
                    {expanded[i] ? <ChevronDown /> : <ChevronRight />}
                    <strong>{axis.label}</strong>
                    <span>{numeric(point[a.key], 6)} {axis.unit}</span>
                  </button>
                  <input
                    aria-label={axis.label + " preview"}
                    type="range"
                    min={a.low}
                    max={a.high}
                    step={axis.integer ? 1 : "any"}
                    value={point[a.key]}
                    onChange={(e) => {
                      const next = +e.target.value;
                      if (batchRun && rows.length) {
                        const distance = (row: Row) =>
                          plan.axes.reduce(
                            (score, range) =>
                              score +
                              ((row.point[range.key] - (range.key === a.key ? next : point[range.key])) /
                                (range.high - range.low)) **
                                2,
                            0,
                          );
                        pick(
                          rows.reduce(
                            (best, row, j) => (distance(row) < distance(rows[best]) ? j : best),
                            0,
                          ),
                        );
                      } else {
                        move({ ...point, [a.key]: next });
                        reset();
                      }
                    }}
                  />
                  <small className="parameter-scale">
                    <span>{low}</span>
                    {!expanded[i] && !random && !slope && <span>{a.count} samples · {a.spacing}</span>}
                    <span>{high}</span>
                  </small>
                  <div className="parameter-settings" id={settingsId} hidden={!expanded[i]}>
                    {!mesh && (
                      <select
                        aria-label={"Parameter " + (i + 1)}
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
                    <NumberBox
                      label="Minimum"
                      unit={axis.unit}
                      min={axis.min}
                      max={axis.max}
                      integer={axis.integer}
                      value={a.low}
                      onChange={(low) => update(i, { low })}
                    />
                    <NumberBox
                      label="Maximum"
                      unit={axis.unit}
                      min={axis.min}
                      max={axis.max}
                      integer={axis.integer}
                      value={a.high}
                      onChange={(high) => update(i, { high })}
                    />
                    {!random && !slope && (
                      <>
                        <NumberBox
                          label="Samples"
                          min={2}
                          max={100}
                          integer
                          value={a.count}
                          onChange={(count) => update(i, { count })}
                        />
                        <label>
                          Spacing
                          <select
                            value={a.spacing}
                            onChange={(e) => update(i, { spacing: e.target.value as Range["spacing"] })}
                          >
                            <option>Linear</option>
                            <option>Log</option>
                          </select>
                        </label>
                      </>
                    )}
                  </div>
                </section>
              );
            })}
            {["Optimize", "Monte Carlo"].includes(plan.method) && parameters.length > 1 && (
              <button
                onClick={() => {
                  setExpanded([expanded[0], true]);
                  change({
                    axes:
                      plan.axes.length === 2
                        ? [plan.axes[0]]
                        : [...plan.axes, defaultRange(parameters.find((a) => a.key !== plan.axes[0].key)!)],
                  });
                }}
              >
                {plan.axes.length === 1 ? "Add parameter" : "Remove second parameter"}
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
                  max={100}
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
                <small>Independent uniform draws between the bounds.</small>
              </>
            )}
            {mesh && (
              <small>
                Resolution factors scale the base mesh. Compare element counts and changes between levels.
              </small>
            )}
            {plan.method === "Optimize" && <small>Rank the sampled designs inside these bounds.</small>}
          </fieldset>
          {issue && <p role="alert">{issue}</p>}
        </aside>
        <div ref={output} className="study-output" data-focus={focus}>
          <div className="study-heading">
            <strong>{source.name}</strong>
            {active && rows.length > 1 ? (
              <div className="study-samples" role="group" aria-label="Sample navigation">
                <button
                  aria-label="Previous sample"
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
                  disabled={busy || index === rows.length - 1}
                  onClick={() => pick(index + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            ) : (
              <small>{source.format === "preset" ? "Solver preset" : source.format + "D model"}</small>
            )}
            {focus !== "results" && expandButton("model")}
          </div>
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
                data={snapshot?.key === sampleKey ? snapshot.data : undefined}
                busy={busy}
                load={loadView}
              />
            )}
          </div>
          {focus === "both" && !batchRun && points.length > 0 && (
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
          {active && (
            <div className="study-results-content" hidden={focus === "model"}>
              <div className="study-heading">
                <strong>
                  {detail ? "Δ " : ""}
                  {metricLabel(plan.metric)}
                </strong>
                <b>{valid ? numeric(plotted[index], 7) : "Unavailable"}</b>
                {expandButton("results")}
              </div>
              {valid && rows.length > 1 && rawScale.span === 0 && (
                <small>Constant across all {rows.length} readings</small>
              )}
              {valid && !rawScale.padded && rawScale.span > 0 && rows.length > 1 && (
                <div className="study-extrema">
                  {(["Lowest", "Highest"] as const).map((label) => {
                    const value = label === "Lowest" ? Math.min(...values) : Math.max(...values);
                    const i = values.indexOf(value);
                    return (
                      <button key={label} onClick={() => pick(i)} title={String(value)} aria-current={index === i}>
                        <small>
                          {label} · #{i + 1}
                        </small>
                        <strong>{numeric(value, 7)}</strong>
                        <small>
                          {axes.map((a) => numeric(rows[i].point[a.key], 5) + " " + a.unit).join(" · ")}
                        </small>
                      </button>
                    );
                  })}
                  <div>
                    <small>Mean · {values.length} readings</small>
                    <strong>{numeric(mean, 7)}</strong>
                    <small>Span {numeric(rawScale.span, 5)}</small>
                  </div>
                </div>
              )}
              {valid && rawScale.padded && (
                <div className="study-spread">
                  <span>
                    Peak-to-peak span · {numeric(rawScale.span, 4)}{" "}
                    {metricLabel(plan.metric).match(/ \((.+)\)$/)?.[1]}
                  </span>
                  <button aria-pressed={detail} onClick={() => showDetail(detail ? "" : plan.metric)}>
                    {detail ? "Show absolute values" : "Show changes from sample 1"}
                  </button>
                  <small>
                    {detail
                      ? "Showing differences from sample 1. The table retains absolute values."
                      : "Small relative variation. The display scale spans 0.01% of the midpoint magnitude."}
                  </small>
                </div>
              )}
              {valid &&
                rows.length > 1 &&
                (axes.length === 2 && !random ? (
                  <div className="study-lab study-map">
                    <Matrix
                      columns={points.slice(0, plan.axes[0].count).map((p) => p[axes[0].key])}
                      rows={points.filter((_, i) => !(i % plan.axes[0].count)).map((p) => p[axes[1].key])}
                      values={plotted}
                      selected={index}
                      pick={pick}
                    />
                  </div>
                ) : (
                  <svg
                    className="study-series"
                    viewBox="0 0 555 198"
                    role="img"
                    aria-label={
                      (detail ? "Change from sample 1 in " : "") +
                      plan.metric +
                      " by " +
                      (random ? "draw" : axes[0].label)
                    }
                  >
                    {scale.ticks.map((tick, i) => {
                      const y = 154 - 134 * scale.fraction(tick);
                      return (
                        <g key={i}>
                          <path d={"M" + left + " " + y + "H" + right} stroke="var(--line)" />
                          <text x={left - 10} y={y + 4} textAnchor="end">
                            {yLabels[i]}
                          </text>
                        </g>
                      );
                    })}
                    {plan.method === "Optimize" &&
                      plan.goal === "Target" &&
                      !detail &&
                      plan.target >= Math.min(...values) &&
                      plan.target <= Math.max(...values) && (
                        <line
                          x1={left}
                          x2={right}
                          y1={154 - 134 * scale.fraction(plan.target)}
                          y2={154 - 134 * scale.fraction(plan.target)}
                          stroke="var(--mute)"
                          strokeDasharray="5 4"
                        >
                          <title>Target · {plan.target}</title>
                        </line>
                      )}
                    {!random && (
                      <polyline
                        points={chartPoints.map((pair) => pair.join(",")).join(" ")}
                        fill="none"
                        stroke="var(--blue)"
                        strokeWidth="2"
                      />
                    )}
                    {chartPoints.map(([x, y], i) => (
                      <g key={i}>
                        <circle
                          cx={x}
                          cy={y}
                          fill={index === i ? "#ffb05c" : "var(--blue)"}
                          r={index === i ? 6 : values.length > 40 ? 2.5 : 4}
                          onClick={() => pick(i)}
                        >
                          <title>
                            {xValues[i] + " → " + values[i] + (detail ? " · Δ " + plotted[i] : "")}
                          </title>
                        </circle>
                        {xTicks.includes(i) &&
                          (xLabels.every(
                            (label) =>
                              label.length * 10 + 8 < (right - left) / Math.max(1, xTicks.length - 1),
                          ) ||
                            i === 0 ||
                            i === values.length - 1) && (
                            <text x={x} y="177" textAnchor="middle">
                              {xLabels[xTicks.indexOf(i)]}
                            </text>
                          )}
                      </g>
                    ))}
                  </svg>
                ))}
              <small>
                {random
                  ? "Draw order"
                  : axes.map((a) => [a.label, a.unit].filter(Boolean).join(" · ")).join(" × ")}{" "}
                · {plan.axes[0].spacing === "Log" && !random ? "Log spacing · " : ""}Select a sample to
                inspect its model
              </small>
              {valid && mesh && index > 0 && (
                <p>
                  Change from previous mesh ·{" "}
                  {values[index - 1] === 0
                    ? "Zero baseline"
                    : numeric(100 * Math.abs((values[index] - values[index - 1]) / values[index - 1]), 5) +
                      "%"}
                  {active.metrics.Elements === rows[index - 1].metrics.Elements
                    ? " · Same element count"
                    : ""}
                </p>
              )}
              {valid && slope && rows.length === 2 && (
                <p>
                  Endpoint slope ·{" "}
                  {numeric((values[1] - values[0]) / (plan.axes[0].high - plan.axes[0].low), 6)} per{" "}
                  {axes[0].unit || "unit"}
                </p>
              )}
              {valid && random && (
                <p>
                  Sample mean · {numeric(mean, 6)}
                  {values.length > 1 && (
                    <>
                      {" "}
                      · Sample standard deviation ·{" "}
                      {numeric(
                        Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1)),
                        5,
                      )}
                    </>
                  )}
                </p>
              )}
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
                        " · Target " + plan.target + " · Absolute error " + numeric(scores[ranked[0]], 5)}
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
              {valid && rows.length > 1 && (
                <div className="study-heading table-order">
                  <strong>Samples</strong>
                  <select aria-label="Sort samples" value={order} onChange={(e) => sort(e.target.value)}>
                    <option value="sample">Run order</option>
                    <option value="low">Lowest first</option>
                    <option value="high">Highest first</option>
                  </select>
                </div>
              )}
              <div className="study-table">
                <table>
                  <thead>
                    <tr>
                      <th>Sample</th>
                      {axes.map((a) => (
                        <th key={a.key}>
                          {a.label} {a.unit}
                        </th>
                      ))}
                      {shown.map((k) => (
                        <th key={k}>{metricLabel(k)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {ordered.map((i) => {
                      const r = rows[i];
                      return (
                        <tr key={i} aria-selected={i === index} onClick={() => pick(i)}>
                          <td>
                            <button>#{i + 1}</button>
                          </td>
                          {axes.map((a) => (
                            <td key={a.key} title={String(r.point[a.key])}>
                              {numeric(r.point[a.key], 6)}
                            </td>
                          ))}
                          {shown.map((k) => (
                            <td
                              key={k}
                              title={Number.isFinite(r.metrics[k]) ? String(r.metrics[k]) : undefined}
                            >
                              {Number.isFinite(r.metrics[k]) ? numeric(r.metrics[k], 7) : "—"}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <button
                onClick={() => {
                  const metrics = Object.keys(rows[0].metrics);
                  const headers = [
                    ...axes.map((a) => a.label + " " + a.unit),
                    ...metrics.map(metricLabel),
                  ].map((k) => '"' + k.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"');
                  download(
                    [
                      headers.join(","),
                      ...rows.map((r) =>
                        [...axes.map((a) => r.point[a.key]), ...metrics.map((k) => r.metrics[k])].join(","),
                      ),
                    ].join("\n"),
                    plan.title + ".csv",
                  );
                }}
              >
                Export CSV
              </button>
            </div>
          )}
          {apply && model && model.format !== "preset" && (
            <button
              disabled={busy || !!issue}
              onClick={() => {
                close();
                apply(model);
              }}
            >
              {book ? "Apply inputs to model" : "Open model in editor"}
            </button>
          )}
        </div>
        <aside ref={measurementPanel} hidden={desktop && !measurements}>
          <h3>Monitors</h3>
          <fieldset disabled={busy}>
            {labels.length > 0 ? (
              <label>
                Monitor
                <select value={plan.metric} onChange={(e) => change({ metric: e.target.value }, false)}>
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
                <summary>More monitors · {plan.monitors.length}</summary>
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
                        change({ field: { expression: "f1", unit: "", mode: "Point", point: [0, 0, 0] } });
                      else
                        change({
                          field: undefined,
                          metric: plan.metric === "Field monitor" ? (adapter.metrics[0] ?? "") : plan.metric,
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
                              mode: e.target.value as NonNullable<Plan["field"]>["mode"],
                            },
                          })
                        }
                      >
                        <option>Point</option>
                        <option>Mean</option>
                        <option>Minimum</option>
                        <option>Maximum</option>
                      </select>
                    </label>
                    {plan.field.mode === "Point" &&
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
                      weighted by {source.format === 3 ? "volume" : "area"}
                    </small>
                  </>
                )}
              </>
            )}
            {plan.method === "Optimize" && (
              <>
                <label>
                  Goal
                  <select
                    value={plan.goal}
                    onChange={(e) => change({ goal: e.target.value as Plan["goal"] }, false)}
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
                    onChange={(target) => change({ target }, false)}
                  />
                )}
                <label>
                  Constraint
                  <select
                    value={plan.constraint}
                    onChange={(e) => change({ constraint: e.target.value }, false)}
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
                      onChange={(e) => change({ direction: e.target.value as Plan["direction"] }, false)}
                    >
                      <option>≤</option>
                      <option>≥</option>
                    </select>
                    <NumberBox
                      label="Limit"
                      value={plan.limit}
                      onChange={(limit) => change({ limit }, false)}
                    />
                  </>
                )}
              </>
            )}
          </fieldset>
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
              {plan.method} · {points.length} samples
            </strong>
            {!busy && remaining && !canResume && (
              <small>Choose monitors available in all completed samples to resume.</small>
            )}
            {!busy && remaining && (
              <button className="primary" disabled={!canResume || !!issue} onClick={() => run(false, true)}>
                Resume study · {points.length - rows.length} remaining
              </button>
            )}
            <button
              disabled={busy || !!issue || !model}
              onClick={() => (batchRun && rows.length ? loadView("solve") : run(true))}
            >
              {batchRun && rows.length ? "Solve selected sample" : "Solve one sample"}
            </button>
            {busy && points.length > 1 && (
              <progress aria-label="Completed samples" value={rows.length} max={points.length} />
            )}
            <span role="status">{stage || notice}</span>
            {error && <p role="alert">{error}</p>}
          </section>
        </aside>
      </div>
    </dialog>,
    document.body,
  );
}
