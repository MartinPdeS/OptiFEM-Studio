import { useMemo, useState } from "react";
import { download, numeric } from "./model";
import {
  assessment,
  correlation,
  insideBrush,
  refineStudy,
  refinements,
  type Refinement,
  type XY,
} from "./studySelection";
import { StudyStatistics } from "./StudyStatistics";
import { studyScale } from "./studyScale";
import { readingLabel } from "./studyPresentation";
import type { Plan, Axis, Readings } from "./studyPlan";
import type { Sample } from "./studyAlgorithms";

export type Investigation = {
  plan: Plan;
  rows: Sample[];
  axes: Axis[];
  index: number;
  pick: (i: number) => void;
  marked: number[];
  mark: (ids: number[]) => void;
  reference: number;
  pin: (i: number) => void;
};

export function DesignSpace({
  plan,
  rows,
  axes,
  index,
  pick,
  marked,
  mark,
  pin,
  reference,
  refine,
  originalRows,
  verification,
}: Investigation & {
  refine: (p: Plan) => void;
  originalRows: Sample[];
  verification: Record<number, Readings>;
}) {
  const [x, setX] = useState(axes[0].key);
  const keys = useMemo(
    () => {
      const available = new Set<string>();
      for (const row of rows)
        for (const [key, value] of Object.entries(row.metrics))
          if (Number.isFinite(value)) available.add(key);
      return [...available];
    },
    [rows]
  );
  const [y, setY] = useState(keys.includes(plan.metric) ? plan.metric : keys[0] ?? plan.metric);
  const [filter, setFilter] = useState("All samples");
  const [minimum, min] = useState(""),
    [maximum, max] = useState("");
  const [lasso, free] = useState(false);
  const [path, draw] = useState<XY[]>([]);
  const [slice, setSlice] = useState<Record<string, number>>({});
  const [strategy, choose] = useState<Refinement>("Uniform");
  const selected = useMemo(() => new Set(marked), [marked]);
  const axis = axes.find((a) => a.key === x);
  const values = useMemo(
    () =>
      rows.map((row, i) => ({
        i,
        x: axis ? row.point[axis.key] : row.metrics[x.slice(1)],
        y: row.metrics[y],
        ...assessment(plan, row),
      })),
    [rows, axis, x, y, plan]
  );
  const visible = useMemo(
    () =>
      values.filter(
        (p) =>
          Number.isFinite(p.x) &&
          Number.isFinite(p.y) &&
          (minimum === "" || p.y >= Number(minimum)) &&
          (maximum === "" || p.y <= Number(maximum)) &&
          (filter === "All samples" ||
            (filter === "Feasible" && p.feasible === true) ||
            (filter === "Review" && p.review) ||
            (filter === "Verified" && p.verified) ||
            (filter === "Selection" && selected.has(p.i))) &&
          Object.entries(slice).every(([key, v]) => rows[p.i].point[key] === v)
      ),
    [values, minimum, maximum, filter, selected, slice, rows]
  );
  const scaleX = studyScale(visible.map((p) => p.x)),
    scaleY = studyScale(visible.map((p) => p.y));
  const dots = visible.map((p) => ({
    ...p,
    x: 74 + 598 * scaleX.fraction(p.x),
    y: 285 - 258 * scaleY.fraction(p.y),
  }));
  const [start] = path,
    end = path.at(-1);
  const approved = visible.filter((p) => p.feasible === true).length;
  const known = visible.filter((p) => p.feasible !== undefined).length;
  const stats = useMemo(
    () =>
      axes
        .map((a) => {
          const r = correlation(
            visible.map((p) => rows[p.i].point[a.key]),
            visible.map((p) => p.y)
          );
          return { a, r };
        })
        .sort((a, b) => Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0)),
    [axes, rows, visible]
  );
  const proposal = useMemo(() => {
    try {
      return { plan: refineStudy(plan, rows, axes, marked, index, strategy) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [plan, rows, axes, marked, index, strategy]);
  const name = axis ? [axis.label, axis.unit].filter(Boolean).join(" · ") : readingLabel(plan, x.slice(1));
  const options = keys.map((k) => (
    <option value={k} key={k}>
      {readingLabel(plan, k)}
    </option>
  ));
  function coordinate(e: React.PointerEvent<SVGSVGElement>) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  }
  return (
    <div className="design-space">
      <div className="lab-card">
        <header>
          <strong>Design space</strong>
          <small>
            {dots.length} of {rows.length} samples · {marked.length} selected
          </small>
        </header>
        <div className="lab-controls">
          <label>
            Horizontal
            <select
              value={x}
              onChange={(e) => {
                setX(e.target.value);
                setSlice({});
              }}
            >
              {axes.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label}
                </option>
              ))}
              {keys.map((k) => (
                <option key={k} value={"@" + k}>
                  {readingLabel(plan, k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Vertical
            <select
              value={y}
              onChange={(e) => {
                setY(e.target.value);
                min("");
                max("");
              }}
            >
              {options}
            </select>
          </label>
          <label>
            Filter
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {["All samples", "Feasible", "Verified", "Review", "Selection"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label>
            Minimum
            <input type="number" placeholder="Auto" value={minimum} onChange={(e) => min(e.target.value)} />
          </label>
          <label>
            Maximum
            <input type="number" placeholder="Auto" value={maximum} onChange={(e) => max(e.target.value)} />
          </label>
        </div>
        {axes.length > 1 && (
          <details>
            <summary>Slice by input</summary>
            {axes
              .filter((a) => a !== axis)
              .map((a) => {
                const levels = [...new Set(rows.map((r) => r.point[a.key]))].sort((a, b) => a - b);
                return (
                  <label key={a.key}>
                    {a.label} · {slice[a.key] === undefined ? "All" : numeric(slice[a.key], 6) + " " + a.unit}
                    <input
                      type="range"
                      min={-1}
                      max={levels.length - 1}
                      value={levels.indexOf(slice[a.key])}
                      onChange={(e) => {
                        const copy = { ...slice },
                          n = e.target.valueAsNumber;
                        if (n < 0) delete copy[a.key];
                        else copy[a.key] = levels[n];
                        setSlice(copy);
                      }}
                    />
                  </label>
                );
              })}
          </details>
        )}
        <div className="lab-actions">
          <button aria-pressed={!lasso} onClick={() => free(false)}>
            Rectangle
          </button>
          <button aria-pressed={lasso} onClick={() => free(true)}>
            Lasso
          </button>
          <button
            disabled={!dots.length}
            onClick={() => {
              mark(dots.map((p) => p.i));
              pick(dots[0].i);
            }}
          >
            Select visible
          </button>
          <button
            onClick={() => {
              min("");
              max("");
              setFilter("All samples");
              setSlice({});
              mark([]);
            }}
          >
            Reset filters
          </button>
        </div>
        <svg
          viewBox="0 0 700 340"
          className="brush-map"
          aria-label="Design space selection"
          role="img"
          onPointerDown={(e) => {
            if (e.button !== 0 || !dots.length) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            draw([coordinate(e)]);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const p = coordinate(e);
            draw((prev) => (lasso ? [...prev, p] : [prev[0], p]));
          }}
          onPointerCancel={() => draw([])}
          onPointerUp={(e) => {
            if (!start) return;
            const p = coordinate(e);
            draw([]);
            if (dots.length && Math.hypot(start.x - p.x, start.y - p.y) < 5 && (!lasso || path.length < 4)) {
              const nearest = dots.reduce((a, b) =>
                Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b
              );
              pick(nearest.i);
              if (e.shiftKey)
                mark(
                  selected.has(nearest.i) ? marked.filter((i) => i !== nearest.i) : [...marked, nearest.i]
                );
              return;
            }
            const boundary = [...path, p];
            const ids = dots.filter((d) => insideBrush(d, boundary, lasso)).map((d) => d.i);
            mark(e.shiftKey ? [...new Set([...marked, ...ids])] : ids);
            if (ids.length) pick(ids[0]);
          }}
        >
          <text x="74" y="15">
            {readingLabel(plan, y)}
          </text>
          {scaleY.ticks.map((t) => (
            <g key={t} transform={"translate(0 " + (285 - 258 * scaleY.fraction(t)) + ")"}>
              <path d="M74 0H672" stroke="var(--line)" />
              <text x="62" y="4" textAnchor="end">
                {numeric(t, 5)}
              </text>
            </g>
          ))}
          {scaleX.ticks.map((t) => (
            <g key={t} transform={"translate(" + (74 + 598 * scaleX.fraction(t)) + " 0)"}>
              <path d="M0 27V285" stroke="var(--line)" />
              <text y="304" textAnchor="middle">
                {numeric(t, 5)}
              </text>
            </g>
          ))}
          <text x="373" y="330" textAnchor="middle">
            {name}
          </text>
          {!dots.length && (
            <text x="370" y="155" textAnchor="middle">
              No matching samples
            </text>
          )}
          {dots.map((p) => (
            <circle
              key={p.i}
              data-index={p.i}
              cx={p.x}
              cy={p.y}
              r={index === p.i ? 7 : selected.has(p.i) ? 5 : dots.length > 300 ? 2.5 : 4}
              opacity={!marked.length || selected.has(p.i) || p.i === index ? 1 : 0.36}
              stroke={p.i === index ? "var(--ink)" : p.i === reference ? "var(--blue)" : "none"}
              strokeWidth={2}
              fill={p.review ? "#e06876" : selected.has(p.i) ? "#29b994" : "#549de1"}
            >
              <title>
                #{p.i + 1} · {values[p.i].x} · {values[p.i].y}
              </title>
            </circle>
          ))}
          {start &&
            end &&
            (lasso ? (
              <polygon points={path.map((p) => p.x + "," + p.y).join(" ")} />
            ) : (
              <rect
                x={Math.min(start.x, end.x)}
                y={Math.min(start.y, end.y)}
                width={Math.abs(start.x - end.x)}
                height={Math.abs(start.y - end.y)}
              />
            ))}
        </svg>
        <small>Click to inspect · Drag to select · Shift adds to selection · Red needs review</small>
        <div className="lab-actions">
          <button onClick={() => pin(index)}>Set reference #{index + 1}</button>
          <button
            disabled={!marked.length}
            onClick={() =>
              download(
                JSON.stringify(
                  {
                    plan,
                    samples: marked.map((i) => ({
                      number: i + 1,
                      ...originalRows[i],
                      verification: verification[i],
                    })),
                  },
                  null,
                  2
                ),
                plan.title + "-selection.json"
              )
            }
          >
            Export selection
          </button>
        </div>
      </div>
      <div className="lab-pair">
        <div className="lab-card">
          <header>
            <strong>Input correlations</strong>
            <small>Pearson r</small>
          </header>
          {stats.map(({ a, r }) => (
            <button
              className="correlation"
              key={a.key}
              onClick={() => {
                setX(a.key);
                setSlice({});
              }}
            >
              <span>{a.label}</span>
              <span className="tornado">
                <i
                  style={{ left: 50 + Math.min(0, r ?? 0) * 50 + "%", width: Math.abs(r ?? 0) * 50 + "%" }}
                />
              </span>
              <b>{r === undefined ? "—" : numeric(r, 3)}</b>
            </button>
          ))}
          <small>
            Linear association over visible samples. Correlated inputs can mask individual effects.
          </small>
          {!!known && (
            <p>
              {approved} / {known} meet design limits · {numeric((100 * approved) / known, 4)}%{" "}
              {plan.method === "Monte Carlo" ? "sample yield" : "pass rate"}
            </p>
          )}
        </div>
        <div className="lab-card">
          <header>
            <strong>Refine region</strong>
          </header>
          <small>
            {marked.length ? "Bounding ranges of selected samples" : "Full recorded range"} · insert midpoints
            and reuse matching results
          </small>
          <select
            aria-label="Refinement strategy"
            value={strategy}
            onChange={(e) => choose(e.target.value as Refinement)}
          >
            {refinements.map((s) => (
              <option disabled={axes.length > 1 && s !== "Uniform"} key={s}>
                {s}
              </option>
            ))}
          </select>
          {strategy === "Interpolation error" && (
            <small>
              Split both intervals next to the largest leave-one-out linear interpolation error. This measures
              local curvature, not solver accuracy.
            </small>
          )}
          {proposal.plan ? (
            <button className="primary" onClick={() => refine(proposal.plan!)}>
              Review refined study · {proposal.plan.axes.reduce((n, a) => n * a.count, 1)} samples
            </button>
          ) : (
            <small>{proposal.error}</small>
          )}
        </div>
      </div>
      <StudyStatistics key={y} {...{ plan, axes, rows, index, pick, marked }} metric={y} metrics={keys} />
    </div>
  );
}
