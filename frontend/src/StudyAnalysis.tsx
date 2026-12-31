import { readingLabel } from "./studyPresentation";
import { MeasurementCheck } from "./MeasurementCheck";
import { useDesktop } from "./StudioBar";
import { useMemo, useRef, useState } from "react";
import { downloadBlob } from "./archive";
import { download, numeric } from "./model";
import { passes, type Sample } from "./studyAlgorithms";
import { studyScale, studyLabels } from "./studyScale";
import type { Axis, Plan } from "./studyPlan";
import "./studyAnalysis.css";

const pitch = 183;
const palettes = {
  Paper: ["#ffffff", "#183049", "#dce4ec", "#006aae", "#a64105", "#007857"],
  Midnight: ["#101923", "#dce9f3", "#304052", "#6dbfff", "#ffae6c", "#62d9b2"],
  Monochrome: ["#ffffff", "#111111", "#dadada", "#151515", "#151515", "#151515"],
};

function ticks(values: number[]) {
  const scale = studyScale(values);
  const levels = [...scale.ticks].reverse();
  const labels = studyLabels(levels);
  const offset = levels.length > 1 && labels.some((l) => l.length > 12) ? levels[0] : 0;
  const text = offset
    ? studyLabels(
        levels.map((v) => v - offset),
        4,
      )
    : labels;
  return {
    ...scale,
    offset,
    marks: levels.map((value, i) => ({ at: scale.fraction(value), text: text[i] })),
  };
}

export function StudyAnalysis({
  plan,
  rows,
  axes,
  index,
  pick,
}: {
  plan: Plan;
  rows: Sample[];
  axes: Axis[];
  index: number;
  pick: (n: number) => void;
}) {
  const keys = useMemo(
    () => Object.keys(rows[0].metrics).filter((k) => rows.every((r) => Number.isFinite(r.metrics[k]))),
    [rows],
  );
  const [chosen, choose] = useState([plan.metric]);
  const metrics = useMemo(() => {
    const next = chosen.filter((k) => keys.includes(k));
    return next.length ? next : keys.slice(0, 1);
  }, [chosen, keys]);
  const [axis, setAxis] = useState(axes.length === 1 ? axes[0].key : "");
  const [bounds, zoom] = useState<number[]>();
  const [hover, inspect] = useState<number>();
  const [drag, start] = useState<number>();
  const [theme, color] = useState<keyof typeof palettes>("Paper");
  const [filter, show] = useState("All");
  const [trend, fit] = useState(false);
  const [delta, anchor] = useState<number>();
  const [error, fail] = useState("");
  const ref = useRef<SVGSVGElement>(null);
  const [paper, ink, grid, ...colors] = palettes[theme];
  const label = axes.find((a) => a.key === axis);
  const xLabel = label ? [label.label, label.unit].filter(Boolean).join(" · ") : "Sample";
  const compact = !useDesktop();
  const figureWidth = compact ? 450 : 920;
  const left = compact ? 95 : 120;
  const width = figureWidth - left - (compact ? 20 : 42);
  const height = 94 + pitch * metrics.length;
  const points = useMemo(
    () =>
      rows
        .map((row, i) => ({
          i,
          x: axis ? row.point[axis] : i + 1,
          passed: passes(plan, row.metrics),
        }))
        .filter(
          (p) =>
            Number.isFinite(p.x) &&
            (!bounds || (p.x >= bounds[0] && p.x <= bounds[1])) &&
            (filter === "All" || p.passed === (filter === "Passing")),
        )
        .sort((a, b) => a.x - b.x),
    [rows, axis, plan, bounds, filter],
  );
  const xScale = useMemo(() => ticks(points.map((p) => p.x)), [points]);
  const x = (v: number) => left + width * xScale.fraction(v);
  const active = points.find((p) => p.i === (hover ?? index)) ?? points[0];
  const baseline = points.find((p) => p.i === index)?.i ?? points[0]?.i;
  const line = useMemo(
    () =>
      filter === "All" &&
      new Set(points.map((p) => p.x)).size === points.length &&
      (!axis || (plan.method !== "Monte Carlo" && axes.length === 1)),
    [points, axis, plan.method, axes.length, filter],
  );
  const name = plan.title + "-analysis";
  const tracks = useMemo(() => {
    if (!points.length) return [];
    const meanX = points[0].x + points.reduce((s, p) => s + (p.x - points[0].x) / points.length, 0);
    const xx = points.reduce((s, p) => s + (p.x - meanX) ** 2, 0);
    return metrics.map((key) => {
      const offset = delta === undefined ? 0 : rows[delta].metrics[key];
      const values = points.map((p) => rows[p.i].metrics[key] - offset);
      const sorted = [...values].sort((a, b) => a - b);
      function quantile(q: number) {
        const at = (sorted.length - 1) * q;
        return sorted[Math.floor(at)] + (at % 1) * (sorted[Math.ceil(at)] - sorted[Math.floor(at)]);
      }
      const mean = values[0] + values.reduce((s, v) => s + (v - values[0]) / values.length, 0);
      const yy = values.reduce((s, v) => s + (v - mean) ** 2, 0);
      const xy = values.reduce((s, v, j) => s + (points[j].x - meanX) * (v - mean), 0);
      const slope = xx ? xy / xx : undefined;
      const limits = (plan.checks ?? [])
        .filter((c) => c.key === key)
        .flatMap((c) =>
          c.direction === "±"
            ? [c.bound - c.tolerance - offset, c.bound + c.tolerance - offset]
            : [c.bound - offset],
        );
      const scale = ticks(values);
      return {
        key,
        values,
        mean,
        meanX,
        slope,
        scale,
        limits,
        offset,
        sd: values.length > 1 ? Math.sqrt(yy / (values.length - 1)) : undefined,
        r: xx && yy && sorted[0] !== sorted.at(-1) ? xy / Math.sqrt(xx) / Math.sqrt(yy) : undefined,
        low: quantile(0.05),
        median: quantile(0.5),
        high: quantile(0.95),
        min: sorted[0],
        max: sorted.at(-1)!,
      };
    });
  }, [points, rows, delta, plan, metrics]);
  async function save(format: "svg" | "png") {
    const svg = ref.current!.cloneNode(true) as SVGSVGElement;
    svg.querySelectorAll("[data-cursor]").forEach((el) => el.remove());
    const data = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    if (format === "svg") return downloadBlob(data, name + ".svg");
    const url = URL.createObjectURL(data);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 920 * 3;
      canvas.height = Math.round((canvas.width * height) / figureWidth);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? downloadBlob(blob, name + ".png") : fail("PNG encoding failed.")));
    } catch {
      fail("Could not render PNG. Try SVG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function locate(e: React.PointerEvent<SVGSVGElement>) {
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    const track = tracks[Math.min(tracks.length - 1, Math.max(0, Math.floor((at.y - 27) / pitch)))];
    let best = Infinity,
      hit = 0;
    for (let j = 0; j < points.length; j++) {
      const dx = x(points[j].x) - at.x;
      const dy =
        62 + tracks.indexOf(track) * pitch + 126 * (1 - track.scale.fraction(track.values[j])) - at.y;
      const distance = dx * dx + (line ? 0 : dy * dy);
      if (distance < best) {
        best = distance;
        hit = j;
      }
    }
    return points[hit];
  }
  const format = (v?: number) => (v !== undefined && Number.isFinite(v) ? numeric(v, 7) : "—");
  return (
    <section className="study-analysis">
      <div className="analysis-select">
        <label>
          Horizontal axis
          <select
            value={axis}
            onChange={(e) => {
              setAxis(e.target.value);
              zoom(undefined);
              inspect(undefined);
            }}
          >
            <option value="">Sample</option>
            {axes.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label} {a.unit}
              </option>
            ))}
          </select>
        </label>
        {metrics.map((key, i) => (
          <label key={i}>
            Reading {i + 1}
            <select
              value={key}
              onChange={(e) => choose(metrics.map((k, j) => (i === j ? e.target.value : k)).filter(Boolean))}
            >
              {i > 0 && <option value="">Remove reading</option>}
              {keys
                .filter((k) => k === key || !metrics.includes(k))
                .map((k) => (
                  <option key={k} value={k}>
                    {readingLabel(plan, k)}
                  </option>
                ))}
            </select>
          </label>
        ))}
        {metrics.length < Math.min(3, keys.length) && (
          <button onClick={() => choose([...metrics, keys.find((k) => !metrics.includes(k))!])}>
            + Reading
          </button>
        )}
      </div>
      {axes.length===1 && label && metrics[0] && <MeasurementCheck key={label.key+metrics[0]} rows={rows} axis={label} metric={metrics[0]}/>}
      <div className="analysis-line">
        <strong>
          {points.length} / {rows.length} samples
        </strong>
        {!!plan.checks?.length && (
          <label>
            Limits{" "}
            <select
              value={filter}
              onChange={(e) => {
                show(e.target.value);
                zoom(undefined);
              }}
            >
              <option>All</option>
              <option>Passing</option>
              <option>Failing</option>
            </select>
          </label>
        )}
        <label>
          <input type="checkbox" checked={trend} onChange={(e) => fit(e.target.checked)} /> Linear fit
        </label>
        <button
          aria-pressed={delta !== undefined}
          disabled={delta === undefined && !active}
          onClick={() => anchor(delta === undefined ? baseline : undefined)}
        >
          {delta === undefined ? "Δ from #" + ((baseline ?? index) + 1) : "Clear Δ from #" + (delta + 1)}
        </button>
        <button disabled={!bounds} onClick={() => zoom(undefined)}>
          Reset range
        </button>
        <select
          aria-label="Figure palette"
          value={theme}
          onChange={(e) => color(e.target.value as keyof typeof palettes)}
        >
          {Object.keys(palettes).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      {!active || !tracks.length ? (
        <p>No samples match this selection. Reset the range or change the limits filter.</p>
      ) : (
        <>
          <div className="analysis-canvas">
            <svg
              ref={ref}
              xmlns="http://www.w3.org/2000/svg"
              width={figureWidth}
              height={height}
              viewBox={"0 0 " + figureWidth + " " + height}
              role="img"
              aria-label="Linked measurement plots"
              fontFamily="Arial, sans-serif"
              fontSize="13"
              fill={ink}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                const p = locate(e);
                start(p.x);
                inspect(p.i);
              }}
              onPointerMove={(e) => inspect(locate(e).i)}
              onPointerLeave={() => inspect(undefined)}
              onPointerCancel={() => {
                start(undefined);
                inspect(undefined);
              }}
              onPointerUp={(e) => {
                const p = locate(e);
                if (drag !== undefined && p.x !== drag && Math.abs(x(p.x) - x(drag)) > 5)
                  zoom([Math.min(p.x, drag), Math.max(p.x, drag)]);
                else pick(p.i);
                start(undefined);
                inspect(undefined);
              }}
            >
              <rect width="100%" height="100%" fill={paper} />
              <text x="16" y={compact ? 16 : 23} fontWeight="bold" fontSize={compact ? 14 : 16}>
                {plan.title.slice(0, compact ? 47 : 60)}
              </text>
              <text x={figureWidth - 16} y={compact ? 34 : 23} textAnchor="end">
                {points.length} samples · {filter}
                {delta !== undefined && " · Δ vs #" + (delta + 1)}
              </text>
              {tracks.map(({ key, values, mean, meanX, slope, limits, scale }, n) => {
                const y = (v: number) => 126 * (1 - scale.fraction(v));
                const color = colors[n];
                const title = (delta !== undefined ? "Δ " : "") + readingLabel(plan, key);
                return (
                  <g key={key} transform={"translate(0 " + (62 + n * pitch) + ")"}>
                    <text x={compact ? 14 : left} y="-14" fontWeight="bold" fill={color}>
                      {title.slice(0, compact ? (scale.offset ? 27 : 50) : 65)}
                      {scale.offset !== 0 && "  ·  offset " + scale.offset}
                    </text>
                    {scale.marks.map((m) => (
                      <g key={m.text} transform={"translate(0 " + 126 * (1 - m.at) + ")"}>
                        <line x1={left} x2={left + width} stroke={grid} />
                        <text x={left - 12} y="4" fontSize={compact ? 11 : 13} textAnchor="end">
                          {m.text}
                        </text>
                      </g>
                    ))}
                    {xScale.marks.map((m) => (
                      <line
                        key={m.text}
                        x1={left + m.at * width}
                        x2={left + m.at * width}
                        y2="126"
                        stroke={grid}
                      />
                    ))}
                    <clipPath id={"analysis-track-" + n}>
                      <rect x={left - 4} y="-4" width={width + 8} height="134" />
                    </clipPath>
                    <g clipPath={"url(#analysis-track-" + n + ")"}>
                      {limits.map((v, i) => (
                        <line
                          key={i}
                          x1={left}
                          x2={left + width}
                          y1={y(v)}
                          y2={y(v)}
                          stroke="#bf4848"
                          strokeDasharray="2 3"
                        />
                      ))}
                      {line ? (
                        <polyline
                          fill="none"
                          stroke={color}
                          strokeLinejoin="round"
                          strokeWidth="2.2"
                          points={points.map((p, j) => x(p.x) + "," + y(values[j])).join(" ")}
                        />
                      ) : (
                        <path
                          fill={color}
                          fillOpacity=".75"
                          d={points
                            .map((p, j) => "M" + x(p.x) + " " + y(values[j]) + "m-2 -2h4v4h-4z")
                            .join("")}
                        />
                      )}
                      {line &&
                        points.length < 50 &&
                        points.map((p, j) => (
                          <circle key={p.i} cx={x(p.x)} cy={y(values[j])} r="3" fill={color} />
                        ))}
                      {trend && slope !== undefined && (
                        <line
                          x1={x(points[0].x)}
                          x2={x(points.at(-1)!.x)}
                          y1={y(mean + slope * (points[0].x - meanX))}
                          y2={y(mean + slope * (points.at(-1)!.x - meanX))}
                          stroke={ink}
                          strokeDasharray="7 4"
                          strokeWidth="1.6"
                        />
                      )}
                    </g>
                    <g data-cursor="">
                      <line x1={x(active.x)} x2={x(active.x)} y2="126" stroke={ink} strokeDasharray="3 4" />
                      <circle
                        cx={x(active.x)}
                        cy={y(values[points.indexOf(active)])}
                        r="5"
                        stroke={color}
                        strokeWidth="2"
                        fill={paper}
                      />
                      {drag !== undefined && (
                        <rect
                          x={Math.min(x(active.x), x(drag))}
                          width={Math.abs(x(active.x) - x(drag))}
                          height="126"
                          fill={color}
                          opacity=".14"
                        />
                      )}
                    </g>
                  </g>
                );
              })}
              {xScale.marks.map((m) => (
                <text
                  key={m.text}
                  x={left + m.at * width}
                  y={height - 53}
                  textAnchor={m.at === 1 ? "end" : "middle"}
                >
                  {m.text}
                </text>
              ))}
              <text x={left + width / 2} y={height - 30} textAnchor="middle">
                {xLabel}
                {xScale.offset !== 0 && " · offset " + xScale.offset}
              </text>
              <text x="18" y={height - 9} fontSize="11">
                {[
                  trend && "Dashed · linear fit",
                  !!plan.checks?.length && "Dotted · limits",
                  tracks.some((t) => t.scale.padded) && "Expanded axis range",
                ]
                  .filter(Boolean)
                  .join("   ·   ")}
              </text>
            </svg>
          </div>
          <div className="analysis-line">
            <button
              aria-label="Previous visible sample"
              disabled={active === points[0]}
              onClick={() => pick(points[points.indexOf(active) - 1].i)}
            >
              ‹
            </button>
            <strong>
              #{active.i + 1} · {label?.label ?? "Sample"} {format(active.x)} {label?.unit}
            </strong>
            <button
              aria-label="Next visible sample"
              disabled={active === points.at(-1)}
              onClick={() => pick(points[points.indexOf(active) + 1].i)}
            >
              ›
            </button>
            <small>Hover to inspect · Click to select · Drag across the plot to zoom</small>
          </div>
          <div className="analysis-stats">
            <table>
              <thead>
                <tr>
                  {[
                    "Reading",
                    "Cursor",
                    "Min",
                    "P05",
                    "Median",
                    "P95",
                    "Max",
                    "Mean",
                    "SD",
                    "Slope",
                    "Pearson r",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tracks.map((t) => (
                  <tr key={t.key}>
                    <td>
                      {delta !== undefined && "Δ "}
                      {readingLabel(plan, t.key)}
                    </td>
                    {[
                      t.values[points.indexOf(active)],
                      t.min,
                      t.low,
                      t.median,
                      t.high,
                      t.max,
                      t.mean,
                      t.sd,
                      t.slope,
                      t.r,
                    ].map((v, i) => (
                      <td key={i}>{format(v)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="analysis-line">
            <button onClick={() => save("svg")}>Save SVG</button>
            <button onClick={() => save("png")}>Save PNG</button>
            <button
              onClick={() => {
                const columns = [
                  "Sample",
                  ...axes.map((a) => "Input · " + a.label + " " + a.unit),
                  ...tracks.map(
                    (t) =>
                      (delta !== undefined ? "Δ from #" + (delta + 1) + " · " : "Reading · ") +
                      readingLabel(plan, t.key),
                  ),
                ];
                download(
                  [
                    columns.map((c) => '"' + c.replaceAll('"', '""') + '"').join(","),
                    ...points.map((p, j) =>
                      [
                        p.i + 1,
                        ...axes.map((a) => rows[p.i].point[a.key]),
                        ...tracks.map((t) => t.values[j]),
                      ].join(","),
                    ),
                  ].join("\r\n"),
                  name + ".csv",
                );
              }}
            >
              Save visible CSV
            </button>
            <small>Statistics use visible samples · SD is sample standard deviation</small>
          </div>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
