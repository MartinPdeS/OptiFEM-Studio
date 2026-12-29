import { formatQuantity } from "./quantities";
import { sequential } from "./studyAlgorithms";
import { numeric } from "./model";
import type { Axis, Plan, Readings } from "./studyPlan";
import { studyLabels } from "./studyScale";

const guidance: Record<Plan["method"], string> = {
  Sweep: "Follow one measurement across a range of input values.",
  "Design grid": "Test every combination of values and compare the results on a map.",
  "Topology optimization": "Minimize compliance at a fixed material budget.",
  "Port optimization": "Compare the adjoint design with its initial optical response.",
  Optimize: "Rank the sampled designs by your goal and constraint.",
  Sensitivity: "Estimate the slope from the two endpoints.",
  "Monte Carlo": "Sample the selected distributions. The seed reproduces the same inputs.",
  "Mesh convergence": "Check how a finer mesh changes the measurement and element count.",
};

export function RunPlan({
  axes,
  plan,
  points,
  point,
  select,
  busy,
}: {
  axes: Axis[];
  plan: Plan;
  points: Readings[];
  point: Readings;
  select: (point: Readings) => void;
  busy: boolean;
}) {
  const format = (p: Readings) => axes.map((a) => formatQuantity(p[a.key], a.unit, 7)).join("  ·  ");
  const current = points.findIndex((p) => axes.every((a) => point[a.key] === p[a.key]));
  const random = plan.method === "Monte Carlo";
  const height = axes.length >= 2 ? 110 : 36;
  const locations = points.map((p) =>
    plan.axes.map((a) => {
      const value = p[a.key];
      return !random && a.spacing === "Log"
        ? Math.log(value / a.low) / Math.log(a.high / a.low)
        : (value - a.low) / (a.high - a.low);
    }),
  );
  return (
    <div className="run-plan">
      <div className="study-heading">
        <strong>Run plan</strong>
        <span>
          {random
            ? "Seed " + plan.seed
            : axes.length >= 2
              ? plan.axes.map((a) => a.count).join(" × ") + " grid"
              : plan.method === "Sensitivity"
                ? "Endpoints"
                : plan.axes[0].spacing}{" "}
          · {points.length} solves
        </span>
      </div>
      <small>
        {sequential(plan) ? "Initial samples · up to " + plan.draws + " solves" : guidance[plan.method]}
        {axes.length > 2 && " · Preview projects onto the first two axes."}
      </small>
      <div className="planned-inputs">
        {axes.map((a, i) => (
          <div key={a.key}>
            <small>
              {axes.length >= 2 && i < 2 && (i ? "Y · " : "X · ")}
              {a.label}
            </small>
            <b>
              {studyLabels([plan.axes[i].low, plan.axes[i].high]).join(" – ")} {a.unit}
            </b>
          </div>
        ))}
      </div>
      <svg
        height={height}
        width="100%"
        role="img"
        aria-label="Planned sample positions"
        onClick={(event) => {
          if (busy) return;
          const box = event.currentTarget.getBoundingClientRect();
          let nearest = 0,
            distance = Infinity;
          locations.forEach(([x, y = 0.5], i) => {
            const d = Math.hypot(
              event.clientX - box.left - box.width * x,
              event.clientY - box.bottom + height * y,
            );
            if (d < distance) {
              distance = d;
              nearest = i;
            }
          });
          select(points[nearest]);
        }}
      >
        {(axes.length === 1 ? [0.5] : [0, 0.25, 0.5, 0.75, 1]).map((y) => (
          <line key={y} x2="100%" y1={100 * y + "%"} y2={100 * y + "%"} stroke="var(--line)" />
        ))}
        {locations.map(([x, y = 0.5], i) => (
          <circle
            key={i}
            cx={100 * x + "%"}
            cy={100 * (1 - y) + "%"}
            fill="var(--blue)"
            r={locations.length > 45 ? 2.6 : 4}
          >
            <title>
              #{i + 1} · {format(points[i])}
            </title>
          </circle>
        ))}
        {current >= 0 && (
          <circle
            cx={locations[current][0] * 100 + "%"}
            cy={100 * (1 - (locations[current][1] ?? 0.5)) + "%"}
            r="7"
            stroke="var(--blue)"
            strokeWidth="2"
            fill="var(--area)"
            pointerEvents="none"
          />
        )}
      </svg>
      <label>
        Preview inputs
        <select
          aria-label="Planned sample"
          disabled={busy}
          value={current}
          onChange={(e) => select(points[+e.target.value])}
        >
          {current < 0 && (
            <option value="-1" disabled>
              Custom · {format(point)}
            </option>
          )}
          {points.map((p, i) => (
            <option key={i} value={i}>
              #{i + 1} · {format(p)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function SampleComparison({
  rows,
  index,
  axes,
  monitors,
  reference,
  pin,
  pick,
}: {
  rows: { point: Readings; metrics: Readings }[];
  index: number;
  axes: Axis[];
  reference: number;
  pin: (index: number) => void;
  monitors: { key: string; label: string }[];
  pick: (index: number) => void;
}) {
  const fields = [
    ...axes.map((a) => ({
      label: [a.label, a.unit].filter(Boolean).join(" · "),
      a: rows[reference].point[a.key],
      b: rows[index].point[a.key],
    })),
    ...monitors.map((m) => ({
      label: m.label,
      a: rows[reference].metrics[m.key],
      b: rows[index].metrics[m.key],
    })),
  ];
  return (
    <details className="sample-comparison">
      <summary>
        Compare samples · #{reference + 1} → #{index + 1}
      </summary>
      <div className="study-heading">
        <label>
          Reference
          <select value={reference} onChange={(e) => pin(+e.target.value)}>
            {rows.map((_, i) => (
              <option key={i} value={i}>
                #{i + 1}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={reference === index}
          onClick={() => {
            pin(index);
            pick(reference);
          }}
        >
          Swap samples
        </button>
      </div>
      <div className="comparison-grid">
        <small>Quantity</small>
        <small>#{reference + 1}</small>
        <small>#{index + 1}</small>
        <small>Change</small>
        {fields.map(({ label, a, b }, i) => {
          const finite = Number.isFinite(a) && Number.isFinite(b);
          const [start, end] = finite ? studyLabels([a, b], 6) : ["—", "—"];
          return (
            <div key={i}>
              <span>{label}</span>
              <span title={String(a)}>{start}</span>
              <span title={String(b)}>{end}</span>
              <b>{finite ? (b > a ? "+" : "") + numeric(b - a, 6) : "—"}</b>
            </div>
          );
        })}
      </div>
    </details>
  );
}
