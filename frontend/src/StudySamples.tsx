import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Matrix } from "./experiment";
import { download, numeric } from "./model";
import type { Sample } from "./studyAlgorithms";
import type { Axis, Plan, Readings } from "./studyPlan";
import { readingLabel } from "./studyPresentation";
import { studyScale, studyLabels } from "./studyScale";

type Samples = {
  plan: Plan;
  rows: Sample[];
  axes: Axis[];
  index: number;
  pick: (index: number) => void;
  values: number[];
  valid: boolean;
};

export function StudyTable({
  plan, rows, axes, index, pick, values, valid, availableAxes, shown, defining, order, sort, page, showPage, marked, mark,
}: Samples & {
  marked:Set<number>;
  mark:(ids:number[])=>void;
  availableAxes: Axis[];
  shown: string[];
  defining: boolean;
  order: string;
  sort: (order: string) => void;
  page: number;
  showPage: (page: number) => void;
}) {
  const [only,filter]=useState(false);
  const ordered = useMemo(() => {
    const indices = values.map((_, i) => i).filter(i=>!only||!marked.size||marked.has(i));
    if (valid && order !== "sample") {
      indices.sort((i, j) => (order === "low" ? values[i] - values[j] : values[j] - values[i]));
    }
    return indices;
  }, [values, valid, order, only, marked]);
  useEffect(()=>{
    const position=ordered.indexOf(index);
    showPage(position<0?0:Math.floor(position/100));
  },[ordered,index,showPage]);
  return (
    <>
      {valid && rows.length > 1 && (
        <div className="study-heading table-order">
          <strong>Samples</strong>
          {!!marked.size&&<button aria-pressed={only} onClick={()=>filter(!only)}>Selection only · {marked.size}</button>}
          <select aria-label="Sort samples" value={order} onChange={(e) => sort(e.target.value)}>
            <option value="sample">Run order</option>
            <option value="low">Lowest first</option>
            <option value="high">Highest first</option>
          </select>
        </div>
      )}
      {ordered.length > 100 && (
        <div className="plot-actions">
          <button disabled={!page} onClick={() => showPage(page - 1)}>
            Previous page
          </button>
          <span>
            Page {page + 1} of {Math.ceil(ordered.length / 100)}
          </span>
          <button disabled={page * 100 + 100 >= ordered.length} onClick={() => showPage(page + 1)}>
            Next page
          </button>
        </div>
      )}
      <div className={rows.length ? "study-table" : "study-table empty-table"}>
        <table>
          <thead>
            <tr>
              <th>Sample</th>
              {(plan.verify || !!plan.checks?.length) && <th>Check</th>}
              {axes.map((a) => (
                <th key={a.key}>
                  {a.label} {a.unit}
                </th>
              ))}
              {shown.map((k) => (
                <th key={k}>{readingLabel(plan, k)}</th>
              ))}
            </tr>
          </thead>
          {!!rows.length&&<tbody>
            {ordered.slice(page * 100, (page + 1) * 100).map((i) => {
              const r = rows[i];
              return (
                <tr key={i} aria-selected={i === index} data-marked={marked.has(i)} onClick={e=>{
                  if(e.shiftKey)mark(marked.has(i)?[...marked].filter(j=>j!==i):[...marked,i]);
                  pick(i);
                }}>
                  <td>
                    <button>#{i + 1}</button>
                  </td>
                  {(plan.verify || !!plan.checks?.length) && (
                    <td>
                      {r.metrics["Mesh check"] === 0 || r.metrics["Limits passed"] === 0
                        ? "❌ Failed"
                        : (plan.verify && r.metrics["Mesh check"] !== 1) ||
                            (plan.checks?.length && r.metrics["Limits passed"] !== 1)
                          ? "— Unchecked"
                          : "✅ Passed"}
                    </td>
                  )}
                  {axes.map((a) => (
                    <td key={a.key} title={String(r.point[a.key])}>
                      {numeric(r.point[a.key], 6)}
                    </td>
                  ))}
                  {shown.map((k) => (
                    <td key={k} title={Number.isFinite(r.metrics[k]) ? String(r.metrics[k]) : undefined}>
                      {Number.isFinite(r.metrics[k]) ? numeric(r.metrics[k], 7) : "—"}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>}
        </table>
        {!rows.length && <small>{defining ? "Table preview" : "Start a run to populate the table."}</small>}
      </div>
      {!!rows.length && <button
        onClick={() => {
          const metrics = [...new Set(rows.flatMap((r) => Object.keys(r.metrics)))];
          const linked = plan.links?.map((l) => availableAxes.find((a) => a.key === l.key)!) ?? [];
          const columns = [...axes, ...linked];
          const headers = [
            ...columns.map((a) => a.label + " " + a.unit),
            ...metrics.map(key => readingLabel(plan, key)),
          ].map((k) => '"' + k.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"');
          download(
            [
              headers.join(","),
              ...rows.map((r) =>
                [
                  ...columns.map((a) => r.point[a.key]),
                  ...metrics.map((k) => r.metrics[k]),
                ].join(","),
              ),
            ].join("\n"),
            plan.title + ".csv",
          );
        }}
      >
        Export CSV
      </button>}
    </>
  );
}

export function StudySeries({
  plan, rows, axes, index, pick, values, valid, points, byIndex, total, expand, detailMetric, showDetail,
}: Samples & {
  points: Readings[];
  byIndex: boolean;
  total: number;
  expand: ReactNode;
  detailMetric: string;
  showDetail: (metric: string) => void;
}) {
  const mesh = plan.method === "Mesh convergence";
  const slope = plan.method === "Sensitivity";
  const random = plan.method === "Monte Carlo";
  const rawScale = studyScale(values);
  const detail = rawScale.padded && detailMetric === plan.metric;
  const plotted = detail ? values.map((value) => value - values[0]) : values;
  const scale = detail ? studyScale(plotted, true) : rawScale;
  const yLabels = studyLabels(scale.ticks);
  const xValues = rows.map((r, i) => (byIndex ? i + 1 : r.point[axes[0].key]));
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
    left +
      (right - left) *
        (!byIndex && axes.length === 1 && plan.axes[0].spacing === "Custom" && xValues.length > 1
          ? (xValues[i] - xValues[0]) / (xValues.at(-1)! - xValues[0])
          : i / Math.max(values.length - 1, 1)),
    154 - 134 * scale.fraction(v),
  ]);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return (
    <>
      <div className="study-heading">
        <strong>
          {detail ? "Δ " : ""}
          {readingLabel(plan, plan.metric)}
        </strong>
        <b>{valid ? numeric(plotted[index], 7) : "Unavailable"}</b>
        {expand}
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
              <button
                key={label}
                onClick={() => pick(i)}
                title={String(value)}
                aria-current={index === i}
              >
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
            {readingLabel(plan, plan.metric).match(/ \((.+)\)$/)?.[1]}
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
        (axes.length === 2 && !byIndex && total <= 1024 ? (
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
              (byIndex ? "sample" : axes[0].label)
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
            {!byIndex && (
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
        {byIndex
          ? "Sample order"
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
          {rows[index].metrics.Elements === rows[index - 1].metrics.Elements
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
                Math.sqrt(
                  values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1),
                ),
                5,
              )}
            </>
          )}
        </p>
      )}
    </>
  );
}
