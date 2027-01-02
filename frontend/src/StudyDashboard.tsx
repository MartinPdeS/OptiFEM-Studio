import { allowStyleSaving } from "./plotOptions";
import { createPortal } from "react-dom";
import { PlotWorkspace } from "../vendor/scientific-plot/workspace";
import {
  Box,
  Grid2X2,
  Waves,
  Table2,
  ChartLine,
  ChartScatter,
  Gauge,
  Trophy,
  Move,
  Copy,
  Maximize2,
  Minimize2,
  Settings2,
  X,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChartColumn,
  Layers,
  ArrowLeftRight,
} from "lucide-react";
import { useId, useEffect, useRef, useMemo, useState, type ReactNode } from "react";
import { download, numeric } from "./model";
import { NumberBox } from "./controls";
import { derive } from "./derived";
import { defaultView, studyAdapter, type Axis, type Plan } from "./studyPlan";
import { layouts, plots, passes, type Plot, type Sample } from "./studyAlgorithms";
import type { Run, RunSamples } from "./studyRuns";
import { readingLabel } from "./studyPresentation";
import { palettes } from "./fieldScale";
import { gridAxis, studyLabels, studyScale } from "./studyScale";

const ramp = palettes.Viridis.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));

export function Sheet({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="study-sheet"
      aria-label={title}
      onCancel={(e) => {
        e.stopPropagation();
        close();
      }}
    >
      <header className="study-heading">
        <strong>{title}</strong>
        <button onClick={close}>Close</button>
      </header>
      {children}
    </dialog>
  );
}

type Data = {
  plan: Plan;
  rows: Sample[];
  index: number;
  pick: (i: number) => void;
  axes: Axis[];
  other?: RunSamples;
  marked?: Set<number>;
};
export const gridKinds = ["Heatmap", "Surface", "Contour"];

// The card supplies the title on screen. Keep it with standalone figures too.
function exportChart(svg: SVGSVGElement) {
  const chart = svg.cloneNode(true) as SVGSVGElement;
  if (!chart.hasAttribute("data-map")) {
    const caption = chart.querySelector(".plot-caption");
    if (caption) caption.textContent = svg.getAttribute("aria-label");
    return chart;
  }
  const frame = svg.cloneNode(false) as SVGSVGElement;
  frame.setAttribute("viewBox", "0 0 600 332");
  const caption = document.createElementNS(svg.namespaceURI, "text");
  caption.setAttribute("x", "15");
  caption.setAttribute("y", "24");
  caption.textContent = svg.getAttribute("aria-label");
  chart.setAttribute("y", "32");
  chart.setAttribute("height", "300");
  frame.append(caption, chart);
  return frame;
}

function plotReading(plan: Plan, plot: Plot, key: string) {
  const formula = plot.expression?.trim();
  return formula ? formula + (plot.unit ? " (" + plot.unit + ")" : "") : readingLabel(plan, key);
}

function PlotLabel({
  value,
  width,
  ...props
}: { value: string; width: number } & React.SVGProps<SVGTextElement>) {
  const max = Math.floor(width / 9);
  return (
    <text {...props}>
      {value.length > max ? value.slice(0, max - 1) + "…" : value}
      <title>{value}</title>
    </text>
  );
}

// The same display name can stand for different probes, expressions or acceptance limits.
function comparableReading(plan: Plan, previous: Plan, key: string, visited = new Set<string>()): boolean {
  if (visited.has(key)) return true;
  visited.add(key);
  if (key === "Field monitor")
    return !!plan.field && JSON.stringify(plan.field) === JSON.stringify(previous.field);
  if (key === "Limits passed") {
    return (
      JSON.stringify(plan.checks) === JSON.stringify(previous.checks) &&
      !!plan.checks?.every((c) => comparableReading(plan, previous, c.key, visited))
    );
  }
  if (["Mesh check", "Mesh change (%)", "Refined reading", "Refined elements"].includes(key)) {
    return (
      plan.metric === previous.metric &&
      JSON.stringify(plan.verify) === JSON.stringify(previous.verify) &&
      comparableReading(plan, previous, plan.metric, visited)
    );
  }
  const formula = plan.formulas?.find((f) => f.name === key);
  const baseline = previous.formulas?.find((f) => f.name === key);
  return (
    JSON.stringify(formula) === JSON.stringify(baseline) &&
    (!formula || formula.inputs.every((k) => comparableReading(plan, previous, k, visited)))
  );
}

export function Dashboard({
  plan,
  rows,
  index,
  pick,
  axes,
  other,
  marked,
  clear,
  grid,
  playback,
  designing,
  primaryField,
  content,
  scores,
  inspector,
  pose,
  available,
  total,
  layout,
  update,
}: Data & {
  designing: boolean;
  primaryField?: string;
  scores: number[];
  inspector?: HTMLElement | null;
  pose: () => NonNullable<Plot["view"]>["pose"];
  content: (plot: Plot, patch: (change: Partial<Plot>) => void, open: boolean) => ReactNode;
  available: string[];
  total: number;
  layout: (name: keyof typeof layouts) => void;
  grid?: Sample["point"][];
  playback: ReactNode;
  clear: () => void;
  update: (p: Plot[]) => void;
}) {
  const panels = plan.plots ?? [];
  const empty: Plot = { widget: "Empty", kind: "Line", x: "#Sample", y: plan.metric };
  const shape = plan.layout ?? "Grid";
  const count = shape === "Grid" ? Math.max(4, panels.length) : layouts[shape];
  const [choosing, choose] = useState<number>();
  const [expanded, expand] = useState<number>();
  const [settings, configure] = useState<number>();
  useEffect(() => configure(undefined), [designing]);
  useEffect(() => {
    if (settings !== undefined && inspector?.parentElement) inspector.parentElement.scrollTop = 0;
  }, [settings, inspector]);
  const [controls, showControls] = useState(false);
  const [target, dropAt] = useState<number>();
  const visible = Array.from({ length: count }, (_, i) => panels[i] ?? empty);
  const spare = visible.findIndex((p) => p.widget === "Empty");
  function place(i: number, value: Plot, from?: number) {
    const next = [...visible, ...panels.slice(count)];
    if (from !== undefined) {
      if (from === i || !visible[from]) return;
      next[from] = next[i];
    }
    next[i] = value;
    update(next);
  }
  useEffect(() => {
    if (expanded === undefined) return;
    const dialog = document.querySelector("dialog.study-builder");
    function restore(e: Event) {
      e.preventDefault();
      e.stopImmediatePropagation();
      expand(undefined);
    }
    dialog?.addEventListener("cancel", restore, true);
    return () => dialog?.removeEventListener("cancel", restore, true);
  }, [expanded]);
  const keys = useMemo(
    () =>
      rows.length
        ? Object.keys(rows[0].metrics).filter((k) => rows.every((r) => Number.isFinite(r.metrics[k])))
        : available,
    [rows, available],
  );
  // Fix the coordinate ranges from the plan before the first row is complete.
  const coordinates = useMemo(() => grid ?? rows.map((r) => r.point), [grid, rows]);
  const pairs = useMemo(() => {
    const pairs: [string, string][] = [];
    if (coordinates.length < 4) return pairs;
    const dimensions = plan.axes.map(({ key }) => {
      const values = new Set(coordinates.map((point) => point[key]));
      return { key, size: values.size > 1 && [...values].every(Number.isFinite) ? values.size : 0 };
    });
    for (const [i, a] of dimensions.entries()) {
      for (const b of dimensions.slice(i + 1)) {
        if (a.size * b.size !== coordinates.length) continue;
        const cells = new Set(coordinates.map((point) => point[a.key] + "/" + point[b.key]));
        if (cells.size === coordinates.length) pairs.push([a.key, b.key], [b.key, a.key]);
      }
    }
    return pairs;
  }, [plan.axes, coordinates, panels.length]);
  const x = axes.map((a) => a.key);
  const [comparisonKey, chooseComparison] = useState("");
  const shared = useMemo(() => {
    const compatible = new Set<string>();
    if (!other?.rows.length) return compatible;
    const previous = other.run.plan;
    if (previous.source.format !== plan.source.format) return compatible;
    if (previous.source.format === "preset" && plan.source.format === "preset") {
      if (previous.source.id !== plan.source.id) return compatible;
    } else {
      const inputs = studyAdapter(previous.source,undefined,previous).axes;
      if (axes.some((axis) => inputs.find((a) => a.key === axis.key)?.unit !== axis.unit)) return compatible;
    }
    for (const key of keys) {
      if (Number.isFinite(other.rows[0].metrics[key]) && comparableReading(plan, previous, key))
        compatible.add(key);
    }
    return compatible;
  }, [other, plan, axes, keys]);
  const selected = shared.has(comparisonKey) ? comparisonKey : plan.metric;
  const matched =
    rows[index] &&
    other?.rows.find(
      (r) =>
        Object.keys(r.point).length === Object.keys(rows[index].point).length &&
        Object.keys(r.point).every((key) => rows[index].point[key] === r.point[key]),
    );
  const baseline = shared.has(selected) ? matched?.metrics[selected] : undefined,
    current = rows[index]?.metrics[selected];
  const history = useMemo(
    () =>
      panels.some((p) => p.widget === "Objective")
        ? rows.map((row, j) => ({ ...row, metrics: { "Objective score": scores[j] } }))
        : [],
    [rows, scores, panels],
  );
  const choices: { group: string; label: string; icon: typeof Box; plot: Plot }[] = [];
  const base: Plot = { kind: "Line", x: x[0], y: plan.metric };
  const model = (mode: "Geometry" | "Mesh" | "Field", display = defaultView.display): Plot => ({
    ...base,
    widget: "Model",
    view: { ...defaultView, mode, display },
  });
  if (plan.source.format !== "preset") {
    choices.push(
      { group: "Model", label: "Geometry", icon: Box, plot: model("Geometry") },
      { group: "Model", label: "Mesh", icon: Grid2X2, plot: model("Mesh") },
    );
    if (plan.source.format === 2)
      choices.push({
        group: "Model",
        label: "Materials",
        icon: Layers,
        plot: { ...model("Geometry"), view: { ...defaultView, materials: true } },
      });
    choices.push({ group: "Model", label: "Solved field", icon: Waves, plot: model("Field") });
  }
  const metric =
    [plan.metric, ...plan.monitors].find((k) => !visible.some((p) => !p.widget && p.y === k)) ?? plan.metric;
  for (const kind of plots) {
    if (gridKinds.includes(kind) && !pairs.length) continue;

    if (kind === "Pareto" && keys.length < 2) continue;

    choices.push({
      group: "Metrics",
      label: kind,
      icon:
        kind === "Scatter"
          ? ChartScatter
          : gridKinds.includes(kind)
            ? Grid2X2
            : kind === "Histogram"
              ? ChartColumn
              : ChartLine,
      plot: {
        kind,
        x: gridKinds.includes(kind)
          ? pairs[0][0]
          : kind === "Pareto"
            ? keys.find((k) => k !== metric)!
            : x[0],
        second: gridKinds.includes(kind) ? pairs[0][1] : undefined,
        y: metric,
      },
    });
  }
  choices.push(
    { group: "Data", label: "Sample table", icon: Table2, plot: { ...base, widget: "Table" } },
    { group: "Data", label: "Readings", icon: Gauge, plot: { ...base, widget: "Readings" } },
  );
  if (plan.method === "Optimize")
    choices.push(
      { group: "Optimization", label: "Best design", icon: Trophy, plot: { ...base, widget: "Best" } },
      {
        group: "Optimization",
        label: "Objective history",
        icon: ChartLine,
        plot: {
          ...base,
          widget: "Objective",
          x: "#Sample",
          title: "Objective history",
          y: "Objective score",
        },
      },
    );
  return (
    <div className="study-dashboard" data-editing={designing} data-preview={!controls}>
      {choosing !== undefined && (
        <Sheet title={"Add plot · position " + (choosing + 1)} close={() => choose(undefined)}>
          <div className="plot-picker">
            {[...new Set(choices.map((c) => c.group))].map((group) => (
              <div key={group}>
                <h3>{group}</h3>
                <div>
                  {choices
                    .filter((c) => c.group === group)
                    .map(({ icon: Icon, label, plot }) => (
                      <button
                        key={label}
                        onClick={() => {
                          place(choosing, { ...plot, panelId: crypto.randomUUID() });
                          configure(plot.widget && plot.widget !== "Model" ? undefined : choosing);
                          choose(undefined);
                        }}
                      >
                        <Icon size={18} />
                        {label}
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </Sheet>
      )}
      <div className="plot-actions board-tools">
        {designing ? (
          <>
            <label>
              Layout
              <select
                aria-label="Dashboard layout"
                data-help="Arrange plots in the study workspace. Smaller layouts retain hidden panels."
                value={shape}
                onChange={(e) => {
                  configure(undefined);
                  layout(e.target.value as keyof typeof layouts);
                }}
              >
                <option value="Grid">Grid · 2 × 2</option>
                <option>Single</option>
                <option>Horizontal</option>
                <option>Vertical</option>
                <option>Focus</option>
              </select>
            </label>
            {panels.slice(count).some((p) => p.widget !== "Empty") && (
              <small>Hidden panels saved · choose a larger layout to see them</small>
            )}
            <small>
              {rows.length} / {total} samples
            </small>
          </>
        ) : (
          rows.length > 0 &&
          visible.some((p) => !p.widget) && (
            <button aria-pressed={controls} onClick={() => showControls(!controls)}>
              {controls ? "Hide controls" : "Plot controls"}
            </button>
          )
        )}
        {playback}
      </div>
      {other && (
        <div className="study-option">
          <div className="study-heading">
            <strong>Comparison · {other.run.plan.title}</strong>
            <button onClick={clear}>Clear</button>
          </div>
          <small>
            {other.run.plan.source.name} · {new Date(other.run.started).toLocaleString()} ·{" "}
            {other.rows.length} samples
          </small>
          {!!shared.size && (
            <label>
              Compare reading
              <select
                aria-label="Compare reading"
                value={selected}
                onChange={(e) => chooseComparison(e.target.value)}
              >
                {!shared.has(plan.metric) && (
                  <option value={plan.metric} disabled>
                    {readingLabel(plan, plan.metric)} · incompatible
                  </option>
                )}
                {[...shared].map((k) => (
                  <option key={k} value={k}>
                    {readingLabel(plan, k)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!shared.has(selected) ? (
            <small>
              Cannot compare {readingLabel(plan, selected)}. Check the parameter units, measurement definition
              and source model.
            </small>
          ) : baseline !== undefined && Number.isFinite(baseline) && Number.isFinite(current) ? (
            <span>
              Matching inputs · Δ {numeric(current - baseline, 6)}{" "}
              {baseline !== 0 && " (" + numeric((100 * (current - baseline)) / Math.abs(baseline), 5) + "%)"}
              <small style={{ display: "block" }}>
                Current {numeric(current, 7)} · Comparison {numeric(baseline, 7)}
              </small>
            </span>
          ) : (
            <small>No matching input and monitor for this sample.</small>
          )}
        </div>
      )}
      {!designing && visible.every((p) => p.widget === "Empty") && (
        <p>Choose Edit study to add a panel, or open Samples to inspect individual results.</p>
      )}
      <div className="slot-grid" data-layout={shape}>
        {visible.map((plot, i) => {
          const blank = plot.widget === "Empty";
          const full = expanded === i;
          const patch = (change: Partial<Plot>) => place(i, { ...plot, ...change });
          const open = settings === i;
          const view = plot.view ?? plan.view ?? defaultView;
          const name =
            plot.widget === "Model"
              ? plan.source.format === "preset"
                ? "System"
                : view.mode === "Geometry" && view.materials
                  ? "Materials"
                  : view.mode === "Field" ? view.field || primaryField || "Solved field" : view.mode
              : plot.widget === "Table"
                ? "Samples"
                : plot.widget === "Best"
                  ? "Best design"
                  : (plot.widget ?? plot.kind);
          const y = keys.includes(plot.y) ? plot.y : keys.includes(plan.metric) ? plan.metric : (keys[0] ?? "");
          const gridPlot = !plot.widget && gridKinds.includes(plot.kind);
          const title = plot.title || (gridPlot && plotReading(plan, plot, y)) || name;
          const properties = (
            <>
              <div className="study-heading">
                <strong>
                  Panel {i + 1} · {name}
                </strong>
                <button title="Close panel settings" onClick={() => configure(undefined)}>
                  Done
                </button>
              </div>
              <div className="slot-settings">
                <input
                  aria-label="Plot title"
                  maxLength={70}
                  value={plot.title ?? ""}
                  placeholder={name}
                  onChange={(e) => patch({ title: e.target.value })}
                />
                <button
                  title="Move earlier"
                  disabled={!i}
                  onClick={() => {
                    place(i - 1, plot, i);
                    configure(i - 1);
                  }}
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  title="Move later"
                  disabled={i === count - 1}
                  onClick={() => {
                    place(i + 1, plot, i);
                    configure(i + 1);
                  }}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
              <div className="slot-size">
                <label><input type="checkbox" checked={!!plot.wide} onChange={e => patch({wide:e.target.checked})}/>Full row</label>
                <label><input type="checkbox" checked={!!plot.tall} onChange={e => patch({tall:e.target.checked})}/>Tall</label>
                {plot.widget === "Model" && plan.source.format === 3 && <label>
                  <input type="checkbox" checked={plot.linkCamera ?? !plot.view}
                    onChange={e => patch({linkCamera:e.target.checked, view:{...view, pose:pose()}})}/>
                  Link 3D camera
                </label>}
              </div>
            </>
          );
          return (
            <div
              data-selected={open}
              key={plot.panelId ? "panel-" + plot.panelId : i}
              className="plot-slot"
              data-empty={blank}
              data-slot={i}
              data-target={target === i}
              data-full={full}
              data-wide={!!plot.wide}
              data-tall={!!plot.tall}
              onDragOver={(e) => {
                if (designing && e.dataTransfer.types.includes("application/x-study-plot")) {
                  e.preventDefault();
                  dropAt(i);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                dropAt(undefined);
                const from = e.dataTransfer.getData("application/x-study-plot");
                if (designing && from && visible[+from]) {
                  place(i, visible[+from], +from);
                  configure(undefined);
                }
              }}
            >
              {blank ? (
                designing && (
                  <button
                    className="slot-add"
                    data-help="Choose a model view, field, metric or data panel for this position."
                    onClick={() => choose(i)}
                  >
                    <Plus size={19} />
                    Add plot
                  </button>
                )
              ) : (
                <>
                  <div className="slot-bar">
                    {designing && !full && (
                      <span
                        draggable
                        title="Drag to move"
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("application/x-study-plot", String(i));
                        }}
                        onDragEnd={() => dropAt(undefined)}
                      >
                        <Move size={14} />
                      </span>
                    )}
                    <strong title={gridPlot ? name + " · " + title : title}>{title}</strong>
                    {(plot.widget === "Model" || (designing && !full)) && (
                        <button
                          title="Panel settings"
                          aria-pressed={open}
                          onClick={() => configure(open ? undefined : i)}
                        >
                          <Settings2 />
                        </button>
                    )}
                    {designing && !full && (
                      <>
                        <button title="Replace plot" onClick={() => choose(i)}>
                          <ArrowLeftRight />
                        </button>
                        <button
                          title="Duplicate"
                          disabled={spare < 0}
                          onClick={() => {
                            place(spare, {
                              ...plot,
                              panelId: crypto.randomUUID(),
                              view:
                                plot.widget === "Model"
                                  ? { ...view, pose: plot.view ? view.pose : pose() }
                                  : undefined,
                            });
                            configure(spare);
                          }}
                        >
                          <Copy />
                        </button>
                        <button
                          title="Remove plot"
                          onClick={() => {
                            place(i, empty);
                            configure(undefined);
                          }}
                        >
                          <X />
                        </button>
                      </>
                    )}
                    <button
                      title={full ? "Restore panel" : "Fullscreen"}
                      onClick={() => expand(full ? undefined : i)}
                    >
                      {full ? <Minimize2 /> : <Maximize2 />}
                    </button>
                  </div>
                  {designing && open && (inspector ? createPortal(properties, inspector) : properties)}
                  {plot.widget === "Objective" ? (
                    <Panel
                      {...{ plan, index, pick, axes, marked, plot, pairs, coordinates, shared, patch }}
                      rows={history}
                      y="Objective score"
                      keys={["Objective score"]}
                      preview
                    />
                  ) : plot.widget ? (
                    content(plot, patch, open)
                  ) : (
                    <Panel
                      {...{
                        plan,
                        rows,
                        index,
                        pick,
                        axes,
                        other,
                        marked,
                        plot,
                        keys,
                        y,
                        pairs,
                        coordinates,
                        shared,
                        patch,
                      }}
                      inspector={inspector}
                      preview={designing ? !open : !controls}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Panel({
  plan,
  rows,
  index,
  pick,
  axes,
  other,
  marked,
  shared,
  plot,
  keys,
  y,
  pairs,
  coordinates,
  preview,
  inspector,
  patch,
}: Data & {
  plot: Plot;
  shared: Set<string>;
  keys: string[];
  y: string;
  pairs: [string, string][];
  coordinates: Sample["point"][];
  preview: boolean;
  inspector?: HTMLElement | null;
  patch: (p: Partial<Plot>) => void;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [zoom, scale] = useState(1),
    [pan, move] = useState([0, 0]);
  const requestedGrid = gridKinds.includes(plot.kind);
  const map = requestedGrid && pairs.length > 0;
  const kind = plot.kind;
  const surface = kind === "Surface";
  // Each pair is stored in both directions. Keep the opposite coordinate whenever possible.
  const partner = (first: string, preferred?: string) =>
    (pairs.find(([a, b]) => a === first && b === preferred) ?? pairs.find(([a]) => a === first))?.[1];
  const gridX = partner(plot.x) !== undefined ? plot.x : (partner(plot.second ?? "") ?? pairs[0]?.[0]);
  const axisKeys = [
    ...new Set(map ? pairs.map(([a]) => a) : ["#Sample", ...axes.map((a) => a.key), ...keys]),
  ];
  const x = map ? gridX : !axisKeys.includes(plot.x) ? "#Sample" : plot.x;
  const zKey = map ? partner(x, plot.second)! : "";

  const readingUnit = (key: string) => readingLabel(plan, key).match(/ \((.*)\)$/)?.[1] ?? "";
  const compatibleCurves = keys.filter((key) => key !== y && readingUnit(key) === readingUnit(y));
  const curve = plot.curve && compatibleCurves.includes(plot.curve) ? plot.curve : undefined;
  useEffect(() => {
    scale(1);
    move([0, 0]);
  }, [kind, x, y, zKey, plot.log, plot.expression]);
  const parallel = kind === "Parallel",
    box = kind === "Box",
    histogram = kind === "Histogram";
  const curves = kind === "Line" || kind === "Scatter";
  const inputs = new Set(axes.map((a) => a.key));
  const read = (r: Sample, key: string, i: number) =>
    key === "#Sample" ? i + 1 : inputs.has(key) ? r.point[key] : r.metrics[key];
  const expression = plot.expression?.trim();
  const reading = readingLabel(plan, y);
  const ordinate = plotReading(plan, plot, y);
  const calculate = (samples: Sample[], key: string) => {
    const raw = samples.map((r) => r.metrics[key]);
    const values = expression
      ? derive([{ name: "f1", unit: "", values: raw }], expression, "Display", plot.unit ?? "").values
      : raw;
    return samples.map((r, i) => ({ x: read(r, x, i), y: values[i], i }));
  };
  let points: { x: number; y: number; i: number }[] = [],
    additional: typeof points = [],
    overlay: typeof points = [];
  let computationError = "",
    comparisonError = "";
  try {
    points = calculate(rows, y);
    if (curves && curve) additional = calculate(rows, curve);
  } catch (error) {
    computationError = (error as Error).message;
  }
  if (curves && other && shared.has(y) && (x === "#Sample" || inputs.has(x) || shared.has(x))) {
    try {
      overlay = calculate(other.rows, y).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    } catch (error) {
      comparisonError = (error as Error).message;
    }
  }
  let data = points.slice();
  if (kind === "Convergence")
    data = points.slice(1).map((p, i) => ({ ...p, x: i + 2, y: Math.abs(p.y - points[i].y) }));
  if (kind === "Pareto") {
    const signX = plot.maxX ? -1 : 1,
      signY = plot.maxY ? -1 : 1;
    let best = Infinity;
    data = data
      .filter(
        (p) =>
          passes(plan, rows[p.i].metrics) &&
          (!plan.verify || rows[p.i].metrics["Mesh check"] === 1) &&
          (!plan.constraint ||
            (plan.direction === "≤"
              ? rows[p.i].metrics[plan.constraint] <= plan.limit
              : rows[p.i].metrics[plan.constraint] >= plan.limit)),
      )
      .sort((a, b) => signX * (a.x - b.x) || signY * (a.y - b.y))
      .filter((p) => {
        const improve = p.y * signY < best;
        if (improve) best = p.y * signY;
        return improve;
      });
  }
  const combined = [...data, ...overlay, ...additional];
  const xGrid = map ? [...new Set(coordinates.map((p) => p[x]))].sort((a, b) => a - b) : [];

  const zGrid = map ? [...new Set(coordinates.map((p) => p[zKey]))].sort((a, b) => a - b) : [];
  const lookup = new Map(map ? points.map((p) => [p.x + "/" + read(rows[p.i], zKey, p.i), p] as const) : []);
  const logAvailable = combined.length > 0 && combined.every((p) => p.y > 0);
  const log = plot.log && logAvailable;
  const valid =
    !computationError &&
    (!requestedGrid || map) &&
    !!data.length &&
    combined.every((p) => Number.isFinite(p.y) && (histogram || box || Number.isFinite(p.x)));
  const transform = (n: number) => (log ? Math.log10(n) : n);
  const guide =
    curves && plot.reference !== undefined
      ? [plot.reference - (plot.band ?? 0), plot.reference + (plot.band ?? 0)].filter((v) =>
          Number.isFinite(transform(v)),
        )
      : [];
  const domain = studyScale([...combined.map((p) => transform(p.y)), ...guide.map(transform)]);
  const xs = studyScale(map ? xGrid : combined.map((p) => p.x)),
    zs = studyScale(zGrid);
  const X = (v: number) => 98 + 470 * xs.fraction(v),
    Y = (v: number) => 245 - 216 * domain.fraction(transform(v));
  const clusters = new Map<string, typeof data>();
  if (valid && (curves || kind === "Convergence" || kind === "Pareto"))
    for (const p of data) {
      const token = Math.round(X(p.x) * zoom) + "/" + Math.round(Y(p.y) * zoom);
      if (!clusters.has(token)) clusters.set(token, []);
      clusters.get(token)!.push(p);
    }
  const gradient = useId();
  const color = (v: number) => {
    const t = Math.max(0, Math.min(1, domain.fraction(transform(v)))) * (ramp.length - 1);
    const i = Math.min(Math.floor(t), ramp.length - 2);
    return "rgb(" + ramp[i].map((c, j) => Math.round(c + (ramp[i + 1][j] - c) * (t - i))).join(",") + ")";
  };
  const label = (key: string) => {
    const a = axes.find((a) => a.key === key);
    if (!a) return readingLabel(plan, key);
    const name = a.label.replace(/^Parameter · /, "");
    const unit = a.unit === "um" ? "µm" : a.unit;
    return name + (unit ? " (" + unit + ")" : "");
  };

  const heading = [...new Set([plot.title, kind, ordinate, log ? "log₁₀ scale" : ""].filter(Boolean))].join(" · ");
  const caption = [plot.title === ordinate ? "" : ordinate, log ? "log₁₀ scale" : ""].filter(Boolean).join(" · ");
  const comparisonLabel = overlay.length && other ? "Comparison · " + other.run.plan.title : "";
  const filename = plan.title + "-" + kind;
  const xmin = xs.ticks.at(-1)!,
    xmax = xs.ticks[0];
  const labels = studyLabels(domain.ticks.map((t) => (log ? 10 ** t : t)));
  const values = points.map((p) => p.y).sort((a, b) => a - b);
  const summary = !values.length
    ? []
    : [0, 0.25, 0.5, 0.75, 1].map((f) => {
        const i = f * (values.length - 1),
          lo = Math.floor(i);
        return values[lo] + (i - lo) * (values[Math.ceil(i)] - values[lo]);
      });
  const bins = Array.from({ length: Math.min(32, Math.ceil(Math.sqrt(rows.length))) }, () => [] as number[]);
  if (histogram && valid)
    points.forEach((p) =>
      bins[
        Math.max(0, Math.min(bins.length - 1, Math.floor(domain.fraction(transform(p.y)) * bins.length)))
      ].push(p.i),
    );
  const peak = Math.max(1, ...bins.map((b) => b.length));

  const tx = (v: number) => 100 + 450 * domain.fraction(transform(v));
  const heatmap = kind === "Heatmap";
  const horizontal = gridAxis(xGrid, 102, 476, heatmap, true);
  const vertical = gridAxis(zGrid, 232, 18, heatmap, false);
  const xEdges = horizontal.edges, zEdges = vertical.edges;
  const projected = (a: number, b: number, v?: number) =>
    surface
      ? [
          87.5 + 300 * xs.fraction(a) + 125 * zs.fraction(b),
          244 - 80 * zs.fraction(b) - (v === undefined ? 0 : 108 * domain.fraction(transform(v))),
        ]
      : [horizontal.position(a), vertical.position(b)];
  const axesScales = parallel ? axes.map((a) => studyScale(rows.map((r) => r.point[a.key]))) : [];
  const properties = !preview && (
    <>
      <div className="plot-actions">
        <select
          aria-label="Plot type"
          data-help="Choose a chart compatible with the planned inputs."
          value={kind}
          onChange={(e) =>
            patch({
              kind: e.target.value as Plot["kind"],
              x,
              ...(gridKinds.includes(e.target.value)
                ? { x: gridX, second: partner(gridX, plot.second) }
                : {}),
            })
          }
        >
          {plots
            .filter(
              (k) =>
                k === kind ||
                ((!gridKinds.includes(k) || pairs.length) && (k !== "Pareto" || keys.length > 1)),
            )
            .map((k) => (
              <option key={k}>{k}</option>
            ))}
        </select>
        <button onClick={() => patch({ wide: !plot.wide })}>{plot.wide ? "Compact" : "Expand"}</button>
        {curves && points.length > 0 && (
          <PlotWorkspace
            allowStyleSaving={allowStyleSaving}
            horizontal={label(x)}
            vertical={ordinate}
            filename={filename}
            series={[points, additional, overlay].map((samples, i) => ({
              name: [ordinate, curve ?? "", comparisonLabel][i],
              x: samples.map(point => point.x),
              y: samples.map(point => point.y),
              style: kind === "Scatter" ? "points" as const : "line" as const,
            })).filter(trace => trace.x.length)}
            onSelect={sample => {
              if (sample.series === 0 || (sample.series === 1 && additional.length)) pick(sample.index);
            }}
          />
        )}
      </div>
      <div className="plot-axes">
        {!parallel && !box && !histogram && kind !== "Convergence" && (
          <label>
            X
            <select
              aria-label="Plot X"
              data-help="Choose the horizontal coordinate. Grid axes swap automatically."
              value={x}
              onChange={(e) => {
                const next = e.target.value;
                patch(map ? { x: next, second: next === zKey ? x : partner(next, zKey) } : { kind, x: next });
              }}
            >
              {axisKeys.map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </label>
        )}
        {map && (
          <label>
            Y
            <select
              aria-label="Plot Y"
              data-help="Choose the second grid parameter."
              value={zKey}
              onChange={(e) => {
                const next = e.target.value;
                patch({ second: next, x: next === x ? zKey : partner(next, x) });
              }}
            >
              {axisKeys.map((k) => (
                <option key={k} value={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {map ? "Z" : "Reading"}
          <select
            aria-label="Plot reading"
            data-help="Choose the measured value shown by this chart."
            value={y}
            onChange={(e) => {
              const y = e.target.value;
              patch({
                y,
                curve: curve && curve !== y && readingUnit(y) === readingUnit(curve) ? curve : undefined,
              });
            }}
          >
            {keys.map((k) => (
              <option key={k} value={k}>
                {readingLabel(plan, k)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {curves && (
        <label>
          Second curve · matching units
          <select
            aria-label="Second curve"
            value={curve ?? ""}
            onChange={(e) => patch({ curve: e.target.value || undefined })}
          >
            <option value="">None</option>
            {compatibleCurves.map((k) => (
              <option key={k} value={k}>
                {readingLabel(plan, k)}
              </option>
            ))}
          </select>
        </label>
      )}
      <details>
        <summary>{expression ? "Plot formula · " + ordinate : "Plot formula"}</summary>
        <small>
          Use f1 for each selected reading. This changes only this plot and its comparison points.
        </small>
        <label>
          Formula
          <input
            aria-label="Plot formula"
            maxLength={180}
            placeholder="f1 - 293.15"
            value={plot.expression ?? ""}
            onChange={(e) => patch({ expression: e.target.value || undefined })}
          />
        </label>
        <label>
          Output unit
          <input
            aria-label="Plot unit"
            maxLength={32}
            placeholder="K"
            value={plot.unit ?? ""}
            onChange={(e) => patch({ unit: e.target.value || undefined })}
          />
        </label>
        <button onClick={() => patch({ expression: undefined, unit: undefined })}>Clear formula</button>
      </details>
      {kind === "Pareto" && (
        <div className="plot-actions">
          <button onClick={() => patch({ maxX: !plot.maxX })}>{plot.maxX ? "Maximize" : "Minimize"} X</button>
          <button onClick={() => patch({ maxY: !plot.maxY })}>{plot.maxY ? "Maximize" : "Minimize"} Y</button>
          <small>{data.length} non-dominated designs</small>
        </div>
      )}
    </>
  );
  return (
    <article data-kind={kind} className="plot-panel" data-wide={!!plot.wide}>
      {!preview && (inspector ? createPortal(properties, inspector) : properties)}
      {map && valid && plot.title && plot.title !== ordinate && <small>{ordinate}</small>}
      {expression && (
        <small>
          f1 = {reading}
          {curve && curves && " · second curve uses " + readingLabel(plan, curve)}
        </small>
      )}
      {computationError ? (
        <small role="alert">Plot formula · {computationError}</small>
      ) : !rows.length ? (
        <div className="board-empty">
          {map?<Grid2X2 size={26}/>:<ChartLine size={26}/>}
          <strong>{map ? "Waiting for samples" : ordinate || "Solve one sample to discover readings"}</strong>
          <small>{map ? label(x) + " × " + label(zKey) : curves ? label(x) : "Waiting for samples"}</small>
        </div>
      ) : requestedGrid && !map ? (
        <p>{kind} needs a two-parameter grid. Choose another plot for these samples.</p>
      ) : !valid ? (
        <p>
          {kind === "Pareto"
            ? "No feasible designs meet the current limits."
            : "No complete readings available yet."}
        </p>
      ) : (
        <svg
          ref={ref}
          data-map={map && !surface ? kind : undefined}
          aria-label={heading}
          xmlns="http://www.w3.org/2000/svg"
          viewBox={pan[0] + " " + pan[1] + " " + 600 / zoom + " " + 300 / zoom}
          style={{
            width: "100%",
            font: !plot.wide ? "16px system-ui" : "13px system-ui",
            background: "#111923",
            touchAction: "none",
          }}
          fill="#dbe5f1"
          onPointerMove={(e) => {
            if (zoom > 1 && e.buttons === 1)
              move([
                pan[0] - (e.movementX * 300) / e.currentTarget.clientHeight / zoom,
                pan[1] - (e.movementY * 300) / e.currentTarget.clientHeight / zoom,
              ]);
          }}
        >
          <title>{heading}</title>
          {!map && (
            <PlotLabel className="plot-caption" x="15" y="18" value={caption} width={additional.length ? 328 : 570} />
          )}
          {histogram || box ? (
            <>
              {domain.ticks.map((v, i) => (
                <text key={i} x={100 + 450 * domain.fraction(v)} y="262" textAnchor="middle">
                  {labels[i]}
                </text>
              ))}
              <text x="310" y="286" textAnchor="middle">
                {histogram ? "Count per bin" : "Minimum · Q1 · Median · Q3 · Maximum"}
              </text>
              {histogram ? (
                bins.map((b, i) => (
                  <g key={i} onClick={() => b.length && pick(b[(b.indexOf(index) + 1) % b.length])}>
                    <rect
                      x={100 + (i * 450) / bins.length}
                      y={235 - (175 * b.length) / peak}
                      width={450 / bins.length - 2}
                      height={(175 * b.length) / peak}
                      fill={b.includes(index) ? "#ffad72" : "#67abdb"}
                    />
                    <text
                      x={100 + ((i + 0.5) * 450) / bins.length}
                      y={229 - (175 * b.length) / peak}
                      textAnchor="middle"
                    >
                      {b.length}
                    </text>
                  </g>
                ))
              ) : (
                <>
                  <line x1={tx(summary[0])} x2={tx(summary[4])} y1="134" y2="134" stroke="#fff" />
                  <rect
                    x={tx(summary[1])}
                    y="90"
                    width={tx(summary[3]) - tx(summary[1])}
                    height="88"
                    fill="#5184bb"
                  />
                  <line
                    x1={tx(summary[2])}
                    x2={tx(summary[2])}
                    y1="90"
                    y2="178"
                    stroke="white"
                    strokeWidth="3"
                  />
                  {points.map((p) => (
                    <circle
                      key={p.i}
                      cx={tx(p.y)}
                      cy={200}
                      r={index === p.i ? 6 : 3}
                      fill="#ffad72"
                      onClick={() => pick(p.i)}
                    />
                  ))}
                </>
              )}
            </>
          ) : parallel ? (
            <>
              {axes.map((a, i) => (
                <g key={a.key}>
                  <path d={"M" + (45 + (i * 500) / axes.length) + " 43v193"} stroke="#8193a6" />
                  <text x={45 + (i * 500) / axes.length} y="260" textAnchor="middle">
                    p{i + 1}
                  </text>
                </g>
              ))}
              <path d="M545 43v193" stroke="#8193a6" />
              <text x="545" y="260">
                Y
              </text>
              {points.map((p) => (
                <polyline
                  key={p.i}
                  points={
                    axes
                      .map(
                        (a, i) =>
                          45 +
                          (i * 500) / axes.length +
                          "," +
                          (236 - 193 * axesScales[i].fraction(rows[p.i].point[a.key])),
                      )
                      .join(" ") +
                    " 545," +
                    (236 - 193 * domain.fraction(transform(p.y)))
                  }
                  stroke={color(p.y)}
                  strokeWidth={index === p.i ? 4 : marked?.has(p.i)?3:1}
                  opacity={index === p.i ? 1 : 0.5}
                  fill="none"
                  onClick={() => pick(p.i)}
                />
              ))}
            </>
          ) : map ? (
            <>
              {kind === "Contour" && lookup.size < coordinates.length && (
                <g stroke="#415569" strokeWidth="1" fill="none">
                  {xGrid.map((a) => (
                    <polyline key={"x" + a} points={zGrid.map((z) => projected(a, z).join(",")).join(" ")} />
                  ))}
                  {zGrid.map((z) => (
                    <polyline key={"y" + z} points={xGrid.map((a) => projected(a, z).join(",")).join(" ")} />
                  ))}
                </g>
              )}
              {zGrid.map((z, j) =>
                xGrid.map((a, i) => {
                  const p = lookup.get(a + "/" + z);
                  if (!p) return heatmap ? (
                    <rect key={i + "-" + j} x={xEdges[i]} y={zEdges[j + 1]}
                      width={xEdges[i + 1] - xEdges[i]} height={zEdges[j] - zEdges[j + 1]}
                      fill="#202c39" stroke="#111923">
                      <title>{label(x)} · {a}&#10;{label(zKey)} · {z}&#10;No result</title>
                    </rect>
                  ) : null;
                  const [cx, cy] = projected(a, z, p.y);
                  const corners =
                    !heatmap &&
                    i &&
                    j &&
                    lookup.has(xGrid[i - 1] + "/" + z) &&
                    lookup.has(xGrid[i - 1] + "/" + zGrid[j - 1]) &&
                    lookup.has(a + "/" + zGrid[j - 1])
                      ? [
                          [a, z],
                          [xGrid[i - 1], z],
                          [xGrid[i - 1], zGrid[j - 1]],
                          [a, zGrid[j - 1]],
                        ].map(([u, v]) => {
                          const w = lookup.get(u + "/" + v)!.y;
                          return [...projected(u, v, w), transform(w)];
                        })
                      : [];
                  if (surface)
                    return corners.length === 4 ? (
                      <polygon
                        key={i + "-" + j}
                        points={corners.map(([u, v]) => u + "," + v).join(" ")}
                        fill={color(p.y)}
                        stroke="#172330"
                        onClick={() => pick(p.i)}
                      >
                        <title>
                          {label(x)} · {a}&#10;{label(zKey)} · {z}&#10;{ordinate} · {p.y}
                        </title>
                      </polygon>
                    ) : null;
                  return (
                    <g key={i + "-" + j} onClick={() => pick(p.i)}>
                      <title>
                        {label(x)} · {a}&#10;{label(zKey)} · {z}&#10;{ordinate} · {p.y}
                      </title>
                      {kind === "Heatmap" && (
                        <rect
                          x={xEdges[i]}
                          y={zEdges[j + 1]}
                          width={xEdges[i + 1] - xEdges[i]}
                          height={zEdges[j] - zEdges[j + 1]}
                          fill={color(p.y)}
                          shapeRendering="crispEdges"
                        />
                      )}
                      {kind === "Contour" &&
                        corners.length > 0 &&
                        [0, 2].map((start) =>
                          Array.from({ length: 9 }, (_, k) => {
                            const level =
                              domain.ticks[0] - ((domain.ticks[0] - domain.ticks.at(-1)!) * (k + 1)) / 10;
                            const triangle = [corners[start], corners[start + 1], corners[(start + 2) % 4]];
                            const hits = triangle.flatMap(([u, v, w], n) => {
                              const [r, s, t] = triangle[(n + 1) % 3];
                              if (w < level === t < level) return [];
                              const f = (level - w) / (t - w);
                              return [[u + f * (r - u), v + f * (s - v)]];
                            });
                            return hits.length === 2 ? (
                              <line
                                key={k}
                                x1={hits[0][0]}
                                y1={hits[0][1]}
                                x2={hits[1][0]}
                                y2={hits[1][1]}
                                stroke={color(log ? 10 ** level : level)}
                                strokeWidth="2"
                              >
                                <title>{numeric(log ? 10 ** level : level, 6)}</title>
                              </line>
                            ) : null;
                          }),
                        )}
                      {(!heatmap || p.i === index || marked?.has(p.i)) && <circle
                        cx={cx}
                        cy={cy}
                        r={p.i === index ? 6 : 4}
                        strokeWidth={p.i === index ? 2 : 1}
                        fill={p.i === index ? "#142130" : color(p.y)}
                        stroke={index === p.i ? "#fff" : marked?.has(p.i)?"#29b994":"#182333"}
                      />}
                    </g>
                  );
                }),
              )}
              {!surface && (
                <g fontSize="16" pointerEvents="none">
                  <defs>
                    <linearGradient id={gradient} x1="0" y1="1" x2="0" y2="0">
                      {palettes.Viridis.map((stop, i) => (
                        <stop key={stop} offset={i / (ramp.length - 1)} stopColor={stop} />
                      ))}
                    </linearGradient>
                  </defs>
                  {horizontal.ticks.map(({ at, text }) => (
                    <text key={text} x={at} y="255" textAnchor="middle" fontSize={Math.min(16, 120 / text.length)}>{text}</text>
                  ))}
                  {vertical.ticks.map(({ at, text }) => (
                    <text key={text} x="91" y={at + 5} textAnchor="end" fontSize={Math.min(16, 90 / text.length)}>{text}</text>
                  ))}
                  <text x="289" y="284" textAnchor="middle" fontSize={Math.min(18, 660 / label(x).length)}>{label(x)}</text>
                  <text transform="translate(24 125) rotate(-90)" textAnchor="middle" fontSize={Math.min(18, 345 / label(zKey).length)}>{label(zKey)}</text>
                  <rect x="497" y={domain.span ? 18 : 117} width="14" height={domain.span ? 214 : 16}
                    rx="3" fill={domain.span ? "url(#" + gradient + ")" : color(points[0].y)} />
                  {studyLabels(domain.ticks.map((v) => log ? 10 ** v : v), 3).map((text, i) => (
                    <text key={i} x="520" y={237 - 214 * domain.fraction(domain.ticks[i])}
                      fontSize={Math.min(16, 117 / text.length)}>{text}</text>
                  ))}
                </g>
              )}
            </>
          ) : (
            <>
              {domain.ticks.map((v, i) => (
                <g key={i}>
                  <path d={"M98 " + (245 - 216 * domain.fraction(v)) + "h470"} stroke="#394454" />
                  <text
                    x="90"
                    y={249 - 216 * domain.fraction(v)}
                    textAnchor="end"
                    fontSize={Math.min(plot.wide ? 13 : 16, 136 / labels[i].length)}
                  >
                    {labels[i]}
                  </text>
                </g>
              ))}
              {studyLabels([xmin!, xmax!]).map((v, i) => (
                <text key={i} x={i ? 568 : 98} y="265" textAnchor={i ? "end" : "start"}>
                  {v}
                </text>
              ))}
              <PlotLabel
                x={comparisonLabel ? 15 : 320}
                y="286"
                textAnchor={comparisonLabel ? "start" : "middle"}
                width={comparisonLabel ? 275 : 535}
                value={kind === "Convergence" ? "Sample · absolute change from previous" : label(x)}
              />
              {comparisonLabel && (
                <PlotLabel
                  x="580"
                  y="286"
                  width={265}
                  textAnchor="end"
                  value={comparisonLabel}
                  fill="#51aaff"
                />
              )}
              {curves && plot.reference !== undefined && Number.isFinite(Y(plot.reference)) && (
                <>
                  {plot.band !== undefined && Number.isFinite(Y(plot.reference - plot.band)) && (
                    <rect
                      x="98"
                      width="470"
                      y={Y(plot.reference + plot.band)}
                      height={Y(plot.reference - plot.band) - Y(plot.reference + plot.band)}
                      fill="#80cfa7"
                      opacity=".16"
                    />
                  )}
                  <path stroke="#87dbb2" strokeDasharray="5 4" d={"M98 " + Y(plot.reference) + "h470"} />
                </>
              )}
              {!!additional.length && (
                <>
                  <PlotLabel
                    x="575"
                    y="18"
                    width={215}
                    textAnchor="end"
                    fill="#6ee0bc"
                    value={readingLabel(plan, curve!)}
                  />
                  {kind === "Line" && (
                    <polyline
                      points={additional
                        .slice()
                        .sort((a, b) => a.x - b.x)
                        .map((p) => X(p.x) + "," + Y(p.y))
                        .join(" ")}
                      stroke="#6ee0bc"
                      strokeWidth="2"
                      fill="none"
                    />
                  )}
                  {additional.map((p) => (
                    <circle
                      key={p.i}
                      cx={X(p.x)}
                      cy={Y(p.y)}
                      fill="#6ee0bc"
                      r={index === p.i ? 6 : 3}
                      onClick={() => pick(p.i)}
                    >
                      <title>
                        #{p.i + 1} · {p.y}
                      </title>
                    </circle>
                  ))}
                </>
              )}
              {overlay.map((p) => (
                <circle key={p.i} cx={X(p.x)} cy={Y(p.y)} fill="#51aaff" r="4">
                  <title>
                    Comparison #{p.i + 1} · {p.y}
                  </title>
                </circle>
              ))}
              {kind !== "Scatter" && (
                <polyline
                  points={data
                    .slice()
                    .sort((a, b) => a.x - b.x)
                    .map((p) => X(p.x) + "," + Y(p.y))
                    .join(" ")}
                  stroke="#ffad72"
                  strokeWidth="2"
                  fill="none"
                />
              )}
              {[...clusters.values()].map((group) => {
                const selected = group.findIndex((p) => p.i === index);
                const p = group[selected < 0 ? 0 : selected];
                return (
                  <circle
                    key={group[0].i}
                    cx={X(p.x)}
                    cy={Y(p.y)}
                    fill="#ffad72"
                    r={selected >= 0 ? 6 : group.length > 1 ? 5 : 3}
                    strokeWidth={2} stroke={selected >= 0 ? "white" : group.some(p=>marked?.has(p.i))?"#29b994":"none"}
                    onClick={() => pick(group[(selected + 1) % group.length].i)}
                  >
                    <title>
                      {group.map((item) => "#" + (item.i + 1) + " · " + item.x + " · " + item.y).join("\n")}
                    </title>
                  </circle>
                );
              })}
            </>
          )}
        </svg>
      )}
      {other && curves && !overlay.length && (
        <small>
          {comparisonError || "Comparison unavailable for the selected axes or measurement definition."}
        </small>
      )}
      {curves && !!plot.curve && !curve && <small>Choose a second reading with matching units.</small>}
      {curves && plot.reference !== undefined && (
        <small>
          {log && plot.reference <= 0
            ? "A logarithmic reference must be positive."
            : "Reference · " + plot.reference + (plot.band ? " ± " + plot.band : "")}
        </small>
      )}
      {clusters.size > 0 && clusters.size < data.length && (
        <small>Overlapping markers · click again to cycle through samples.</small>
      )}
      {parallel && (
        <small>
          Each axis spans its own minimum to maximum.{" "}
          {axes.map((a, i) => "p" + (i + 1) + " = " + label(a.key)).join(" · ")}
        </small>
      )}
      <div className="plot-actions plot-toolbar">
        <label>
          <input
            type="checkbox"
            disabled={!logAvailable}
            checked={!!log}
            onChange={(e) => patch({ log: e.target.checked })}
          />{" "}
          Log scale
        </label>
        {valid && (
          <>
            <button
              onClick={() => {
                scale(Math.min(zoom * 1.5, 8));
                move([
                  pan[0] + 300 / zoom - 300 / Math.min(zoom * 1.5, 8),
                  pan[1] + 150 / zoom - 150 / Math.min(zoom * 1.5, 8),
                ]);
              }}
            >
              Zoom +
            </button>
            <button
              onClick={() => {
                scale(1);
                move([0, 0]);
              }}
            >
              Reset
            </button>
            <button
              className="plot-export"
              title="Download SVG"
              onClick={() => download(new XMLSerializer().serializeToString(exportChart(ref.current!)), filename + ".svg")}
            >
              SVG
            </button>
            <button
              title="Download PNG"
              onClick={() => {
                const clone = exportChart(ref.current!);
                const height = clone.viewBox.baseVal.height / clone.viewBox.baseVal.width * 2400;
                const img = new Image();
                img.onload = () => {
                  const canvas = document.createElement("canvas");
                  canvas.width = 2400;
                  canvas.height = height;
                  canvas.getContext("2d")!.drawImage(img, 0, 0, 2400, height);
                  const a = document.createElement("a");
                  a.href = canvas.toDataURL();
                  a.download = filename + ".png";
                  a.click();
                };
                clone.setAttribute("width", "2400");
                clone.setAttribute("height", String(height));
                clone.style.width = "2400px";
                img.src =
                  "data:image/svg+xml;charset=utf-8," +
                  encodeURIComponent(new XMLSerializer().serializeToString(clone));
              }}
            >
              PNG
            </button>
          </>
        )}
      </div>
      {!preview && curves && (
        <details>
          <summary>Reference and band</summary>
          <NumberBox
            label="Reference"
            value={plot.reference ?? 0}
            onChange={(reference) => patch({ reference })}
          />
          <NumberBox
            label="Half width"
            value={plot.band ?? 0}
            min={0}
            onChange={(band) => patch({ band, reference: plot.reference ?? 0 })}
          />
          <button onClick={() => patch({ reference: undefined, band: undefined })}>Clear guide</button>
        </details>
      )}
    </article>
  );
}

export function Report({
  plan,
  rows,
  run,
  close,
  dashboard, description, edit, selection, baseline, verification, tracked,
}: {
  plan: Plan;
  rows: Sample[];
  run?: Run;
  close: () => void;
  dashboard: HTMLDivElement | null;
  description:string;
  edit:(text:string)=>void;
  selection:number[];
  baseline?:number;
  verification:Record<number,Sample["metrics"]>;
  tracked:{index:number;metrics:Sample["metrics"]}[];
}) {
  const [hideFigures,hide]=useState<number[]>([]);
  const [short,condense]=useState(false);
  const chosen=new Set(selection);
  const selectedSamples=selection.map(i=>i+1);
  const ref = useRef<HTMLDivElement>(null);
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r.metrics)))];
  const inputs = Object.keys(rows[0].point);
  const table = rows.map((r) => [...inputs.map((k) => r.point[k]), ...keys.map((k) => r.metrics[k])]);
  const values = rows.map((r) => r.metrics[plan.metric]).filter(Number.isFinite);
  const figures = useMemo(() => {
    const figures = [...(dashboard?.querySelectorAll<SVGSVGElement>(".plot-panel > svg") ?? [])].map((svg) =>
      new XMLSerializer().serializeToString(exportChart(svg)),
    );
    if (!figures.length) {
      const primary = dashboard?.closest(".study-output")?.querySelector("svg.study-series");
      if (primary) {
        const clone = primary.cloneNode(true) as SVGSVGElement;
        clone.setAttribute(
          "style",
          "width:100%;background:#111923;font:12px system-ui;fill:#dbe5f1;--line:#394454;--blue:#ffad72;--mute:#aaa",
        );
        figures.push(new XMLSerializer().serializeToString(clone));
      }
    }
    return figures;
  }, [dashboard, rows]);
  const units = plan.source.format === "preset" ? [] : studyAdapter(plan.source,undefined,plan).axes;

  const filename = plan.title;
  const snapshot = { description, plan, run, rows, tracked, selectedSamples, referenceSample:baseline===undefined?undefined:baseline+1,
    localChecks:Object.entries(verification).map(([i,metrics])=>({sample:Number(i)+1,metrics})) };
  const source = plan.source;
  return (
    <Sheet title="Study report" close={close}>
      <textarea
        placeholder="Research question, assumptions and interpretation"
        aria-label="Report notes"
        value={description}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="plot-actions">
        <button onClick={() => download(JSON.stringify(snapshot, null, 2), filename + ".json")}>JSON</button>
        {["HTML", "Print / PDF"].map((format) => (
          <button
            key={format}
            onClick={() => {
              const html =
                '<!doctype html><meta charset="utf-8"><title>Study report</title><style>body{font:15px system-ui;max-width:1050px;margin:auto;padding:2em}table{border-collapse:collapse;font-size:12px}th,td{border:1px solid #ccc;padding:4px}pre{white-space:pre-wrap;overflow-wrap:anywhere}svg{max-width:800px;print-color-adjust:exact}tr,svg{break-inside:avoid}@page{size:landscape}</style>' +
                ref.current!.innerHTML;
              if (format === "HTML") download(html, filename + ".html");
              else {
                const popup = window.open("", "_blank");
                if (!popup) {
                  alert("Allow a print window to save a PDF.");
                  return;
                }
                popup.document.write(html);
                popup.document.close();
                popup.print();
              }
            }}
          >
            {format}
          </button>
        ))}
        {source.format !== "preset" &&
          ["Python", "Notebook"].map((format) => (
            <button
              key={format}
              onClick={() => {
                const adapter = studyAdapter(source,undefined,plan);
                const projects = rows.map((r) => adapter.model({...plan.fixed, ...r.point},true));
                const code = [
                  "import json",
                  "from optifem_studio.execution import Model",
                  "# Replay base solves in run order. Geometry in µm and wavelengths in nm (2D) or µm (3D).",
                  "projects = json.loads(" + JSON.stringify(JSON.stringify(projects)) + ")",
                  "for sample, project in enumerate(projects, 1):",
                  "    result = Model(project=project).solve()",
                  '    print(sample, result.observables, result.verify())',
                ].join("\n");
                if (format === "Python") download(code, filename + ".py");
                else
                  download(
                    JSON.stringify({
                      nbformat: 4,
                      nbformat_minor: 4,
                      metadata: {},
                      cells: [
                        { cell_type: "code", metadata: {}, execution_count: null, outputs: [], source: code },
                      ],
                    }),
                    filename + ".ipynb",
                  );
              }}
            >
              {format}
            </button>
          ))}
        <button
          onClick={() => {
            const escape = (s: string) =>
              s.replace(/[\\{}%$&#^_~]/g, (c) =>
                c === "\\"
                  ? "\\textbackslash{}"
                  : c === "^"
                    ? "\\textasciicircum{}"
                    : c === "~"
                      ? "\\textasciitilde{}"
                      : "\\" + c,
              );
            const lines = [
              "\\documentclass{article}",
              "\\begin{document}",
              "\\section*{" + escape(filename) + "}",
              escape(description),
              escape(source.name + " · " + plan.method + " · " + plan.metric),
              "\\begin{enumerate}",
              ...rows.map(
                (r) =>
                  "\\item " +
                  escape(
                    [
                      ...Object.entries(r.point).map(([k, v]) => k + " = " + v),
                      plan.metric + " = " + r.metrics[plan.metric],
                    ].join(", "),
                  ),
              ),
              "\\end{enumerate}",
              "\\end{document}",
            ];
            download(lines.join("\n"), filename + ".tex");
          }}
        >
          LaTeX
        </button>
      </div>
      <div className="lab-actions">
        {figures.map((_,i)=><label key={i}><input type="checkbox" checked={!hideFigures.includes(i)}
          onChange={()=>hide(hideFigures.includes(i)?hideFigures.filter(j=>i!==j):[...hideFigures,i])}/> Figure {i+1}</label>)}
        {!!selection.length&&<label><input type="checkbox" checked={short} onChange={()=>condense(!short)}/> Only selected rows in HTML and PDF</label>}
      </div>
      <div ref={ref}>
        <h2>{plan.title}</h2>
        <p style={{whiteSpace:"pre-wrap"}}>{description}</p>
        {baseline!==undefined&&<p>Reference sample · #{baseline+1}</p>}
        {!!selection.length&&<p>Selected samples · {selectedSamples.join(", ")}</p>}
        {Object.entries(verification).map(([i,m])=><p key={i}>Local mesh check #{Number(i)+1} · {m["Mesh check"]===1?"Passed":m["Mesh check"]===0?"Failed":"Unchecked"} · change {m["Mesh change (%)"]??"—"}% at {m["Tolerance (%)"]}% tolerance</p>)}
        <p>
          {source.name} · {plan.method} · {rows.length} readings · {run?.state ?? "Single sample"}
        </p>
        {run && (
          <p>
            {new Date(run.started).toISOString()} ·{" "}
            Studio {run.runtime.studio} · OptiFEM {run.runtime.engine} · Python {run.runtime.python}
            {run.runtime.fingerprint && <> · Environment {run.runtime.fingerprint.slice(0,12)}</>}
          </p>
        )}
        <p>
          {plan.metric} ·{" "}
          {values.length
            ? numeric(Math.min(...values), 7) + " to " + numeric(Math.max(...values), 7)
            : "Unavailable"}
        </p>
        {plan.verify && (
          <p>
            Mesh check · {rows.filter((r) => r.metrics["Mesh check"] === 1).length} passed ·{" "}
            {rows.filter((r) => r.metrics["Mesh check"] === 0).length} failed ·{" "}
            {rows.filter((r) => !(r.metrics["Mesh check"] >= 0)).length} unchecked
          </p>
        )}
        {plan.verify && (
          <p>
            Mesh check codes · 1 passed, 0 failed, −1 unchecked. A refinement comparison tests mesh
            sensitivity.
          </p>
        )}
        {figures.map((svg, i) => !hideFigures.includes(i)&&(
          <div key={i} dangerouslySetInnerHTML={{ __html: svg }} />
        ))}
        {!!tracked.length&&<><h3>Tracked optical modes</h3>{tracked.map(t=><p key={t.index}>#{t.index+1} · {Object.entries(t.metrics).filter(([k])=>k.includes("neff")).map(([k,v])=>k+" "+numeric(v,7)).join(" · ")}</p>)}</>}
        <h3>Study inputs</h3>
        <ul>
          {plan.axes.map((a) => (
            <li key={a.key}>
              {a.key} · {a.low} – {a.high} {units.find((item) => item.key === a.key)?.unit}
            </li>
          ))}
        </ul>
        {plan.method === "Optimize" && (
          <p>
            {plan.goal} {plan.metric} {plan.goal === "Target" ? plan.target : ""}{" "}
            {plan.constraint && " · " + plan.constraint + " " + plan.direction + " " + plan.limit}
          </p>
        )}
        {!!plan.checks?.length && (
          <p>
            Limits met by {rows.filter((r) => r.metrics["Limits passed"] === 1).length} of {rows.length}{" "}
            samples.
          </p>
        )}
        <h3>Sample readings</h3>
        <div style={{ overflow: "auto" }}>
          <table>
            <thead>
              <tr>
                {[
                  "#",
                  ...inputs.map((k) => [k, units.find((a) => a.key === k)?.unit].filter(Boolean).join(" · ")),
                  ...keys,
                ].map((k, i) => (
                  <th key={i}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.map((row, i) => (!short||chosen.has(i))&&(
                <tr key={i}>
                  <td>{i + 1}</td>
                  {row.map((v, j) => (
                    <td key={j}>{v ?? "—"}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details>
          <summary>Model, materials, boundaries and study settings</summary>
          <pre>{JSON.stringify(plan, null, 2)}</pre>
        </details>
      </div>
    </Sheet>
  );
}
