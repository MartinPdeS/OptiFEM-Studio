import { useMemo, useId, type PointerEvent } from "react";
import { type ChartConfig, type ChartPanel, projectChart, themes, type Trace } from "./chart.js";
import type { PlotSeries, PlotSample } from "./plots.js";
import { plotPath } from "./paths.js";
import { Accelerated } from "./accelerated.js";

const fmt = (n: number) => String(+n.toPrecision(4));
export type Probe = { axis: string; panel: number; coordinate: number; index: number; trace: number };
type Props = {
  data: PlotSeries[];
  horizontal: string;
  vertical: string;
  config: ChartConfig;
  panel: ChartPanel;
  id: number;
  focus?: Probe;
  inspect?: (p: Probe, pt?: PlotSample, select?: boolean) => void;
};

function TracePath({
  t,
  p,
  color,
  index,
  extent,
  w,
  h,
  logX,
  logY,
  line,
}: {
  t: Trace;
  p: ChartPanel;
  color: string;
  index: number;
  extent: number[][];
  w: number;
  h: number;
  logX: boolean;
  logY: boolean;
  line: number;
}) {
  return useMemo(() => {
    const [a, b] = extent[0],
      [c, d] = extent[t.right ? 2 : 1];
    const X = (x: number) => (w * ((logX ? Math.log10(x) : x) - a)) / (b - a);
    const Y = (y: number) => (h * (d - (logY ? Math.log10(y) : y))) / (d - c);
    const points = t.style === "points";
    const large = t.x.length >= 20000;
    const vertices = large ? new Float32Array(t.x.length * 2) : undefined;
    let markers = "",
      bars = "",
      band = "",
      upper = "",
      lower = "";
    for (let i = 0; i <= t.x.length; i++) {
      const x = X(t.x[i]),
        v = t.y[i] ?? NaN,
        y = Y(v);
      if (vertices && i < t.x.length) {
        vertices[2 * i] = (2 * x) / w - 1;
        vertices[2 * i + 1] = 1 - (2 * y) / h;
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        if (upper) band += upper + lower + "Z";
        upper = lower = "";
        continue;
      }
      if (points || p.markers || t.style === "both" || t.x.length === 1)
        markers += "M" + x.toFixed(2) + " " + y.toFixed(2) + "h0.01";
      if (t.error && p.uncertainty !== "Off") {
        const e = t.error[i],
          hi = Y(v + e),
          lo = Y(v - e);
        if (p.uncertainty === "Bars") bars += "M" + (x - 3) + " " + hi + "h6m-3 0V" + lo + "m-3 0h6";
        else {
          upper += (upper ? "L" : "M") + x + " " + hi;
          lower = "L" + x + " " + lo + lower;
        }
      }
    }
    const path = points ? markers : plotPath(t.x, t.y, X, Y);
    return (
      <g>
        {band && <path d={band} fill={color} fillOpacity={0.16} />}
        {bars && <path d={bars} fill="none" stroke={color} />}
        {vertices && /^#[a-f0-9]{6}$/i.test(color) && !t.dashed && index === 0 ? (
          <Accelerated
            vertices={vertices}
            color={color}
            width={w}
            height={h}
            path={path}
            points={points}
            weight={line}
          />
        ) : (
          !points && (
            <path
              d={path}
              stroke={color}
              strokeWidth={line}
              strokeDasharray={t.dashed || index % 2 ? "7 4" : undefined}
              fill="none"
            />
          )
        )}
        {markers && !(points && vertices && index === 0 && !t.dashed && /^#[a-f0-9]{6}$/i.test(color)) && (
          <path d={markers} stroke={color} strokeWidth={line + 3} strokeLinecap="round" />
        )}
      </g>
    );
  }, [t, p, color, index, extent, w, h, logX, logY, line]);
}

export function ChartPane({ data, horizontal, vertical, config, panel: p, id, focus, inspect }: Props) {
  const clip = useId().replace(/:/g, "");
  const chart = useMemo(() => {
    try {
      return projectChart(data, p, horizontal, vertical);
    } catch (e) {
      return String((e as Error).message);
    }
  }, [data, p, horizontal, vertical]);
  if (typeof chart === "string")
    return (
      <text data-chart-error="" x="380" y="215" textAnchor="middle" fill="#993c21">
        {chart}
      </text>
    );
  const { extent, traces, round, radius, logX, logY, stats, xLabel, yLabel, rightLabel } = chart;
  const right = traces.some((t) => t.right);
  const keyRows = config.legend ? Math.ceil(traces.length / 3) : 0;
  const top = 48 + keyRows * 23;
  const h = Math.max(130, 382 - top);
  const w = round ? h : right ? 560 : 614;
  const left = round ? (760 - w) / 2 : 103;
  const scale = (i: number, n: number) => {
    const [lo, hi] = extent[i];
    return (((i === 0 ? logX : logY) ? Math.log10(n) : n) - lo) / (hi - lo);
  };
  const X = (v: number) => w * scale(0, v),
    Y = (v: number, second = false) => h * (1 - scale(second ? 2 : 1, v));
  const ticks = extent.map(([lo, hi], i) => {
    const raw = (hi - lo) / (config.ticks - 1);
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10]
      .map((v) => v * power)
      .reduce((a, b) => (Math.abs(a - raw) < Math.abs(b - raw) ? a : b));
    const start = Math.ceil(lo / step);
    const marks = [];
    for (let k = 0; k < 12; k++) {
      const n = (start + k) * step;
      if (n > hi) break;
      marks.push({ t: (n - lo) / (hi - lo), label: fmt((i === 0 ? logX : logY) ? 10 ** n : n) });
    }
    return marks;
  });
  const palette = themes[config.palette];
  const color = (i: number) => traces[i].color ?? palette[i % palette.length];
  const linked =
    focus &&
    (id === focus.panel ||
      (config.linked &&
        focus.axis === (data[p.primary]?.horizontal ?? horizontal) &&
        Number.isFinite(focus.coordinate) &&
        traces[0].source !== -1));
  const traceIndex = focus?.panel === id ? focus.trace : 0;
  const trace = traces[traceIndex] ?? traces[0];
  const coords = complexCoordinates(trace, data, p);
  let cursor = -1;
  if (linked && focus) {
    if (id === focus.panel) cursor = focus.index;
    else {
      let best = Infinity;
      for (let i = 0; i < coords.length; i++) {
        const d = Math.abs(coords[i] - focus.coordinate);
        if (d < best && Number.isFinite(trace.y[i])) {
          best = d;
          cursor = i;
        }
      }
    }
  }
  const cx = X(trace.x[cursor]),
    cy = Y(trace.y[cursor] ?? NaN, trace.right);
  const locate = (event: PointerEvent<SVGRectElement>, select = false) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) * w) / box.width,
      y = ((event.clientY - box.top) * h) / box.height;
    let best = Infinity,
      index = -1,
      k = 0;
    traces.forEach((s, j) => {
      for (let i = 0; i < s.x.length; i++) {
        const d = (X(s.x[i]) - x) ** 2 + (Y(s.y[i] ?? NaN, s.right) - y) ** 2;
        if (d < best) {
          best = d;
          index = i;
          k = j;
        }
      }
    });
    if (index < 0) return;
    const chosen = traces[k],
      coordinate = complexCoordinates(chosen, data, p)[index],
      source = data[chosen.source];
    let sample: PlotSample | undefined;
    if (source) {
      let origin = index;
      if (source.x[origin] !== coordinate) {
        origin = -1;
        for (let i = 0; i < source.x.length; i++)
          if (source.x[i] === coordinate) {
            origin = i;
            break;
          }
      }
      if (origin >= 0 && Number.isFinite(source.y[origin]))
        sample = { series: chosen.source, index: origin, x: coordinate, y: source.y[origin]! };
    }
    inspect?.(
      {
        axis: source?.horizontal ?? horizontal,
        coordinate: chosen.source === -1 ? NaN : coordinate,
        index,
        panel: id,
        trace: k,
      },
      sample,
      select
    );
  };
  const grid = "#dbe3eb";
  const ref = p.format === "Cartesian" && p.reference !== "" ? Number(p.reference) : NaN;
  const noteX = p.noteX !== "" ? Number(p.noteX) : stats?.peakX,
    noteY = p.noteY !== "" ? Number(p.noteY) : stats?.maximum;
  const title =
    p.title || (p.format === "Cartesian" ? yLabel + " vs " + xLabel : p.format + " · " + traces[0].name);
  return (
    <g>
      <text x="32" y="29" fontSize={config.size + 4} fontWeight="bold">
        {title.slice(0, 62)}
      </text>
      {config.legend &&
        traces.map((s, i) => (
          <g key={i} transform={`translate(${32 + (i % 3) * 238} ${53 + 23 * Math.floor(i / 3)})`}>
            <path
              d="M0 -4h24"
              stroke={color(i)}
              strokeWidth={config.line}
              strokeDasharray={s.dashed || i % 2 ? "6 3" : undefined}
            />
            <text x="31" fontSize={Math.min(config.size, 14)}>
              {(s.right ? "R · " : "") + s.name.slice(0, 22)}
              {s.error && p.uncertainty !== "Off" ? " ±" : ""}
            </text>
          </g>
        ))}
      <g transform={`translate(${left} ${top})`}>
        <defs>
          <clipPath id={clip}>
            <rect width={w} height={h} />
          </clipPath>
        </defs>
        {!round && (
          <>
            {ticks[0].map(({ t, label }) => (
              <g key={t}>
                {config.grid && <path d={`M${t * w} 0v${h}`} stroke={grid} />}
                <text x={t * w} y={h + 22} textAnchor="middle">
                  {label}
                </text>
              </g>
            ))}
            {ticks[1].map(({ t, label }) => (
              <g key={t}>
                {config.grid && <path d={`M0 ${h * (1 - t)}h${w}`} stroke={grid} />}
                <text x={-10} y={h * (1 - t) + 5} textAnchor="end">
                  {label}
                </text>
              </g>
            ))}
            {right &&
              ticks[2].map(({ t, label }) => (
                <g key={t}>
                  <path d={`M${w} ${h * (1 - t)}h5`} stroke={color(1)} />
                  <text x={w + 9} y={h * (1 - t) + 5} fill={color(1)}>
                    {label}
                  </text>
                </g>
              ))}
            <path d={`M0 0v${h}h${w}${right ? "V0" : ""}`} fill="none" stroke="#718291" />
          </>
        )}
        {round && (
          <g transform={`translate(${w / 2} ${h / 2})`}>
            {p.format === "Polar" ? (
              <>
                {[0.25, 0.5, 0.75, 1].map((f) => (
                  <g key={f}>
                    <circle r={(f * w) / 2.08} fill="none" stroke="#b3c2d0" />
                    <text x={(f * w) / 2.08} y="-5" fontSize="12">
                      {fmt(f * radius)}
                    </text>
                  </g>
                ))}
                {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => {
                  const r = (angle * Math.PI) / 180;
                  return (
                    <g key={angle}>
                      <line x2={(w * Math.cos(r)) / 2.08} y2={(-w * Math.sin(r)) / 2.08} stroke={grid} />
                      <text
                        x={(w / 2 + 14) * Math.cos(r)}
                        y={-(h / 2 + 10) * Math.sin(r) + 5}
                        textAnchor="middle"
                        fontSize="12"
                      >
                        {angle}°
                      </text>
                    </g>
                  );
                })}
              </>
            ) : (
              <g transform={`scale(${w / 2.08 / radius})`}>
                <defs>
                  <clipPath id={clip + "unit"}>
                    <circle r="1" />
                  </clipPath>
                </defs>
                <circle r="1" fill="none" stroke="#738896" vectorEffect="non-scaling-stroke" />
                <g clipPath={`url(#${clip}unit)`} fill="none" stroke="#bfcedb">
                  <path d="M-1 0H1" vectorEffect="non-scaling-stroke" />
                  {[0.2, 0.5, 1, 2, 5].map((r) => (
                    <g key={r}>
                      <circle cx={r / (1 + r)} r={1 / (1 + r)} vectorEffect="non-scaling-stroke" />
                      {[-1, 1].map((s) => (
                        <circle key={s} cx="1" cy={s / r} r={1 / r} vectorEffect="non-scaling-stroke" />
                      ))}
                    </g>
                  ))}
                </g>
                {[0, 0.5, 1, 2, 5].map((r) => (
                  <text key={r} x={(r - 1) / (r + 1)} y="-.03" fontSize=".08">
                    {r}
                  </text>
                ))}
              </g>
            )}
          </g>
        )}
        <text x={w / 2} y={h + 48} textAnchor="middle">
          {xLabel}
        </text>
        {!round && (
          <text transform={`translate(-78 ${h / 2}) rotate(-90)`} textAnchor="middle">
            {yLabel}
          </text>
        )}
        {right && (
          <text transform={`translate(${w + 79} ${h / 2}) rotate(90)`} textAnchor="middle" fill={color(1)}>
            {rightLabel}
          </text>
        )}
        <g clipPath={`url(#${clip})`}>
          {traces.map((t, i) => (
            <TracePath
              key={i}
              t={t}
              p={p}
              index={i}
              color={color(i)}
              extent={extent}
              w={w}
              h={h}
              logX={logX}
              logY={logY}
              line={config.line}
            />
          ))}
          {Number.isFinite(Y(ref)) && (
            <g>
              <path d={`M0 ${Y(ref)}h${w}`} stroke="#92551c" strokeDasharray="3 4" />
              <text x={5} y={Y(ref) - 4}>
                {fmt(ref)}
              </text>
            </g>
          )}
          {p.showPeaks && stats && (
            <g>
              {chart.crossings.length === 2 && (
                <path
                  d={`M${X(chart.crossings[0])} ${Y(stats.maximum / 2)}H${X(chart.crossings[1])}`}
                  stroke={color(0)}
                  strokeDasharray="4 3"
                  strokeWidth="2"
                />
              )}
              <circle cx={X(stats.peakX)} cy={Y(stats.maximum)} r="5" fill={color(0)} stroke="white" />
              <text
                x={Math.max(4, Math.min(w - 165, X(stats.peakX) + 9))}
                y={Math.max(14, Y(stats.maximum) - 8)}
                stroke="white"
                strokeWidth="4"
                paintOrder="stroke"
              >
                Peak {fmt(stats.maximum)}
              </text>
            </g>
          )}
          {p.note && noteX != null && noteY != null && Number.isFinite(X(noteX) + Y(noteY)) && (
            <g transform={`translate(${X(noteX)} ${Y(noteY)})`}>
              <path d="M0 0v25" stroke="#303846" />
              <text x={X(noteX) > w / 2 ? -5 : 5} textAnchor={X(noteX) > w / 2 ? "end" : "start"} y="36">
                {p.note}
              </text>
            </g>
          )}
        </g>
        {Number.isFinite(cx + cy) && (
          <g data-interactive="">
            <path d={`M${cx} 0v${h} M0 ${cy}h${w}`} stroke="#677484" strokeDasharray="3 4" />
            <circle cx={cx} cy={cy} r="5" stroke="white" fill={color(traceIndex)} />
            <g
              transform={`translate(${Math.min(w - 190, Math.max(0, cx - 95))} ${
                cy > 45 ? cy - 38 : cy + 12
              })`}
            >
              <rect width="190" height="25" rx="5" fill="#15293b" />
              <text x="95" y="17" fontSize="13" textAnchor="middle" fill="white">
                {fmt(trace.x[cursor])} · {fmt(trace.y[cursor]!)}
              </text>
            </g>
          </g>
        )}
        <rect
          data-interactive=""
          width={w}
          height={h}
          fill="transparent"
          cursor="crosshair"
          onPointerMove={(e) => locate(e)}
          onPointerDown={(e) => locate(e, true)}
        />
      </g>
      <text x="380" y="457" textAnchor="middle" fontSize="12" fill="#495d70">
        {(p.showPeaks && stats
          ? "Peak X " +
            fmt(stats.peakX) +
            (stats.fwhm != null ? " · FWHM " + fmt(stats.fwhm) : "") +
            (stats.area != null ? " · Area " + fmt(stats.area) : "") +
            "   "
          : "") +
          (p.uncertainty !== "Off" && traces.some((t) => t.error)
            ? "± " + (p.interval || "supplied error") + " · "
            : "") +
          chart.report.slice(0, 73)}
      </text>
    </g>
  );
}
function complexCoordinates(t: Trace, data: PlotSeries[], p: ChartPanel) {
  return p.format === "Cartesian" || p.format === "Waterfall" ? t.x : data[t.source].x;
}
