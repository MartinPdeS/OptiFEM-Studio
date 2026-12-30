import { measureCurve } from "./measurements";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

export type PlotSeries = {
  name: string;
  x: ArrayLike<number>;
  y: ArrayLike<number | null>;
  color?: string;
  dashed?: boolean;
  style?: "line" | "points" | "both";
};
export type PlotSample = { series: number; index: number; x: number; y: number };
export type PlotProps = {
  horizontal: string;
  vertical: string;
  series: PlotSeries[];
  cursor?: number | null;
  onSample?: (point: PlotSample | null) => void;
  onSelect?: (point: PlotSample) => void;
  accessibleName?: string;
  filename?: string;
};
type Domain = [number, number, number, number];
const colors = ["#358ad4", "#d87a35", "#269d89", "#ae75d1", "#c85c7c"];
const label = (n: number) => Number(n.toPrecision(5)).toString();
const quoted = (s: string) => '"' + s.replaceAll('"', '""') + '"';

function download(data: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Keep the first, last and both extremes of each consecutive pixel column.
// Null samples split the path even inside one column. Picking uses the original samples.
export function plotPath(
  x: ArrayLike<number>,
  y: ArrayLike<number | null>,
  X: (n: number) => number,
  Y: (n: number) => number,
) {
  let path = "",
    start = true;
  for (let i = 0; i < x.length; ) {
    const column = Math.floor(X(x[i]));
    const v = y[i];
    if (!Number.isFinite(column) || v == null || !Number.isFinite(Y(v))) {
      start = true;
      i++;
      continue;
    }
    let low = i,
      high = i,
      end = i + 1;
    while (end < x.length && Math.floor(X(x[end])) === column) {
      const value = y[end];
      if (value == null || !Number.isFinite(Y(value))) break;
      if (value < y[low]!) low = end;
      if (value > y[high]!) high = end;
      end++;
    }
    for (const index of new Set([i, Math.min(low, high), Math.max(low, high), end - 1])) {
      path += (start ? "M" : "L") + X(x[index]).toFixed(2) + "," + Y(y[index]!).toFixed(2);
      start = false;
    }
    i = end;
  }
  return path;
}

export function ScientificPlot({
  horizontal,
  vertical,
  series,
  cursor,
  onSample,
  onSelect,
  accessibleName,
  filename = "profile",
}: PlotProps) {
  const clip = "plot-" + useId().replace(/:/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const [[width, height], resize] = useState([480, 220]);
  const [hidden, hide] = useState<number[]>([]);
  const [showStats, stats] = useState(false);
  const metrics = useMemo(() => (showStats ? series.map((s) => measureCurve(s.x, s.y)) : []), [showStats, series]);
  const [log, setLog] = useState(false);
  const [windowed, zoom] = useState<Domain>();
  const [hover, point] = useState<PlotSample | null>(null);
  const [pins, pin] = useState<PlotSample[]>([]);
  const drag = useRef<{ x: number; y: number; range: Domain; moved: boolean } | null>(null);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (w && h) resize([Math.max(210, Math.round(w)), Math.max(110, Math.round(h))]);
    });
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    zoom(undefined);
    point(null);
    pin([]);
    hide([]);
    setLog(false);
  }, [series]);
  const { bounds, positive } = useMemo(() => {
    let a = Infinity,
      b = -Infinity,
      c = Infinity,
      d = -Infinity,
      positive = true;
    series.forEach(({ x, y }, s) => {
      if (hidden.includes(s)) return;
      for (let i = 0; i < x.length; i++) {
        const v = y[i];
        if (v == null || !Number.isFinite(v) || !Number.isFinite(x[i])) continue;
        if (v <= 0) positive = false;
        if (log && v <= 0) continue;
        const value = log ? Math.log10(v) : v;
        a = Math.min(a, x[i]);
        b = Math.max(b, x[i]);
        c = Math.min(c, value);
        d = Math.max(d, value);
      }
    });
    if (a === b) {
      const pad = Math.abs(a) * 0.05 || 1;
      a -= pad;
      b += pad;
    }
    const pad = (d - c) * 0.055 || Math.abs(c) * 0.05 || 1;
    return { bounds: [a, b, c - pad, d + pad] as Domain, positive };
  }, [series, hidden, log]);
  const domain = windowed ?? bounds;
  const [a, b, c, d] = domain;
  const left = 66,
    top = 21,
    w = width - left - 29,
    h = height - top - 37;
  const X = (x: number) => left + (w * (x - a)) / (b - a);
  const Y = (y: number) => top + (h * (d - (log ? Math.log10(y) : y))) / (d - c);
  const traces = useMemo(
    () =>
      series.map(({ x, y, style }, i) => (hidden.includes(i) || style === "points" ? "" : plotPath(x, y, X, Y))),
    [series, hidden, log, a, b, c, d, w, h],
  );
  const available = Number.isFinite(bounds[0]);
  const external = cursor == null || hidden.includes(0) ? null : series[0]?.y[cursor];
  const active =
    hover ??
    (cursor != null && external != null && Number.isFinite(external)
      ? { series: 0, index: cursor, x: series[0].x[cursor], y: external }
      : null);
  const changeZoom = (scale: number, fx = 0.5, fy = 0.5) => {
    if (!available) return;
    const dx = (b - a) * (1 - scale),
      dy = (d - c) * (1 - scale);
    const next: Domain = [a + dx * fx, b - dx * (1 - fx), c + dy * fy, d - dy * (1 - fy)];
    if (next[0] < next[1] && next[2] < next[3] && next.every(Number.isFinite)) zoom(next);
  };
  useLayoutEffect(() => {
    const node = svg.current!;
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = node.getBoundingClientRect();
      changeZoom(
        event.deltaY > 0 ? 1.2 : 1 / 1.2,
        (event.clientX - box.left - left) / w,
        1 - (event.clientY - box.top - top) / h,
      );
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [a, b, c, d, w, h, available]);
  const measure = (sample: PlotSample) => {
    pin((old) => (old.length === 1 ? [old[0], sample] : [sample]));
    onSelect?.(sample);
  };
  const sample = (p: PlotSample | null) => {
    point(p);
    onSample?.(p);
  };
  const nearest = (px: number, py: number) => {
    let best: PlotSample | null = null,
      distance = Infinity;
    series.forEach(({ x, y }, s) => {
      if (hidden.includes(s)) return;
      for (let i = 0; i < x.length; i++) {
        const v = y[i];
        if (v == null) continue;
        const u = X(x[i]),
          t = Y(v);
        if (u < left || u > left + w || t < top || t > top + h) continue;
        const delta = (px - u) ** 2 + (py - t) ** 2;
        if (delta < distance) {
          distance = delta;
          best = { series: s, index: i, x: x[i], y: v };
        }
      }
    });
    return best;
  };
  const ticks = width < 380 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
  const exportImage = async (png: boolean) => {
    const copy = svg.current!.cloneNode(true) as SVGSVGElement;
    copy.querySelector("[data-hover]")?.remove();
    const ink = getComputedStyle(svg.current!).color;
    copy.setAttribute("color", ink);
    copy.style.cssText = "font:12px system-ui;color:" + ink;
    const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    background.setAttribute("width", "100%");
    background.setAttribute("height", "100%");
    let parent: HTMLElement | null = svg.current!.parentElement;
    while (parent && getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)") parent = parent.parentElement;
    background.setAttribute("fill", parent ? getComputedStyle(parent).backgroundColor : "#fff");
    copy.prepend(background);
    const visible = series.map((s, i) => ({ ...s, i })).filter((s) => !hidden.includes(s.i));
    const total = height + visible.length * 19;
    copy.setAttribute("width", String(width));
    copy.setAttribute("height", String(total));
    copy.setAttribute("viewBox", "0 0 " + width + " " + total);
    visible.forEach(({ name, i, dashed }, j) => {
      const key = document.createElementNS("http://www.w3.org/2000/svg", "text");
      key.setAttribute("x", "12");
      key.setAttribute("y", String(height + 14 + j * 19));
      key.setAttribute("fill", series[i].color ?? colors[i % colors.length]);
      key.textContent = (dashed ? "┄ " : "━ ") + name;
      copy.append(key);
    });
    const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" });
    if (!png) return download(blob, filename + ".svg");
    const image = new Image();
    image.src = URL.createObjectURL(blob);
    try {
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width * 3;
      canvas.height = total * 3;
      canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((file) => {
        if (file) download(file, filename + ".png");
      });
    } finally {
      URL.revokeObjectURL(image.src);
    }
  };
  return (
    <div
      className="scientific-plot"
      style={{
        height: "100%",
        minWidth: 0,
        display: "grid",
        gridTemplateColumns: "minmax(0,1fr)",
        gridTemplateRows: "auto minmax(110px,1fr) auto",
        gap: 3,
      }}
    >
      <div style={{ display: "flex", gap: 4, overflowX: "auto", alignItems: "center", whiteSpace: "nowrap" }}>
        {series.map((s, i) => (
          <button
            type="button"
            key={i}
            aria-pressed={!hidden.includes(i)}
            style={{
              fontSize: 12,
              flexShrink: 0,
              borderBottom: "2px " + (s.dashed ? "dashed " : "solid ") + (s.color ?? colors[i % colors.length]),
              opacity: hidden.includes(i) ? 0.55 : 1,
            }}
            onClick={() => {
              hide((old) => (old.includes(i) ? old.filter((k) => k !== i) : [...old, i]));
              zoom(undefined);
              setLog(false);
              pin([]);
              sample(null);
            }}
          >
            {s.name}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <button type="button" aria-label="Zoom plot in" onClick={() => changeZoom(0.7)}>
          +
        </button>
        <button type="button" aria-label="Zoom plot out" onClick={() => changeZoom(1 / 0.7)}>
          −
        </button>
        <button type="button" onClick={() => zoom(undefined)}>
          Fit
        </button>
        <button
          type="button"
          disabled={!positive || !available}
          aria-pressed={log}
          title="Logarithmic Y requires positive samples"
          onClick={() => {
            setLog(!log);
            zoom(undefined);
          }}
        >
          Log Y
        </button>
        <button type="button" aria-pressed={showStats} onClick={() => stats(!showStats)}>
          Measure
        </button>
        <button type="button" onClick={() => exportImage(false)}>
          SVG
        </button>
        <button type="button" onClick={() => exportImage(true)}>
          PNG
        </button>
        <button
          type="button"
          title="All original samples"
          onClick={() => {
            const rows = [["Series", horizontal, vertical].map(quoted).join(",")];
            for (const s of series)
              for (let i = 0; i < s.x.length; i++) {
                rows.push(
                  [
                    quoted(s.name),
                    Number.isFinite(s.x[i]) ? s.x[i] : "",
                    Number.isFinite(s.y[i]) ? s.y[i] : "",
                  ].join(","),
                );
              }
            download(new Blob([rows.join("\r\n")], { type: "text/csv" }), filename + ".csv");
          }}
        >
          CSV
        </button>
      </div>
      <svg
        ref={svg}
        role="img"
        aria-label={accessibleName ?? vertical + " versus " + horizontal}
        tabIndex={0}
        viewBox={"0 0 " + width + " " + height}
        preserveAspectRatio="none"
        fill="currentColor"
        style={{
          width: "100%",
          height: "100%",
          position: "static",
          touchAction: "none",
          cursor: "crosshair",
          fontSize: 11,
        }}
        onBlur={() => sample(null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            pin([]);
            sample(null);
            zoom(undefined);
            return;
          }
          if (e.key === "Enter" && active) {
            measure(active);
            return;
          }
          if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
          e.preventDefault();
          const s = active?.series ?? series.findIndex((_, i) => !hidden.includes(i));
          const trace = series[s];
          if (!trace) return;
          const step = e.key === "ArrowLeft" ? -1 : 1;
          for (
            let i = (active?.index ?? (step > 0 ? -1 : trace.x.length)) + step;
            i >= 0 && i < trace.x.length;
            i += step
          ) {
            const y = trace.y[i];
            if (y != null && Number.isFinite(Y(y)) && Number.isFinite(X(trace.x[i]))) {
              sample({ series: s, index: i, x: trace.x[i], y });
              break;
            }
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !available) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, range: domain, moved: false };
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (start) {
            const dx = e.clientX - start.x,
              dy = e.clientY - start.y;
            if (!start.moved && Math.hypot(dx, dy) < 4) return;
            start.moved = true;
            const [l, r, u, v] = start.range;
            zoom([l - (dx * (r - l)) / w, r - (dx * (r - l)) / w, u + (dy * (v - u)) / h, v + (dy * (v - u)) / h]);
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          sample(nearest(e.clientX - rect.left, e.clientY - rect.top));
        }}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved) {
            const rect = e.currentTarget.getBoundingClientRect();
            const hit = nearest(e.clientX - rect.left, e.clientY - rect.top);
            if (hit) {
              sample(hit);
              measure(hit);
            }
          }
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
          sample(null);
        }}
        onPointerLeave={() => sample(null)}
      >
        <text x="5" y="13">
          {vertical}
          {log ? " · log₁₀" : ""}
        </text>
        <text x={left + w / 2} y={height - 3} textAnchor="middle">
          {horizontal}
        </text>
        {!available ? (
          <text x="50%" y="50%" textAnchor="middle">
            No visible samples
          </text>
        ) : (
          <>
            <defs>
              <clipPath id={clip}>
                <rect x={left - 2} y={top - 2} width={w + 4} height={h + 4} />
              </clipPath>
            </defs>
            {ticks.map((t) => (
              <g key={t}>
                <path
                  stroke="currentColor"
                  opacity=".16"
                  d={`M${left + t * w},${top}v${h}M${left},${top + (1 - t) * h}h${w}`}
                />
                <text x={left + t * w} y={height - 20} textAnchor="middle">
                  {label(a + t * (b - a))}
                </text>
                <text x={left - 6} y={top + (1 - t) * h + 4} textAnchor="end">
                  {label(log ? 10 ** (c + t * (d - c)) : c + t * (d - c))}
                </text>
              </g>
            ))}
            <g clipPath={"url(#" + clip + ")"}>
              {series.map(
                (s, i) =>
                  !hidden.includes(i) && (
                    <g key={i} color={s.color ?? colors[i % colors.length]}>
                      <path
                        d={traces[i]}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeDasharray={s.dashed ? "5 4" : undefined}
                      />
                      {(s.x.length <= 100 || s.style === "points" || s.style === "both") &&
                        Array.from(s.x, (x, j) => {
                          const v = s.y[j];
                          return v != null && Number.isFinite(X(x)) && Number.isFinite(Y(v)) ? (
                            <circle key={j} cx={X(x)} cy={Y(v)} r="2.6" fill="currentColor" />
                          ) : null;
                        })}
                    </g>
                  ),
              )}
              {pins.map((p, i) => (
                <g key={i}>
                  <line x1={X(p.x)} x2={X(p.x)} y1={top} y2={top + h} stroke="currentColor" strokeDasharray="3 3" />
                  <text x={X(p.x) + (i ? -4 : 4)} textAnchor={i ? "end" : "start"} y={top + 12 + i * 13}>
                    {i ? "B" : "A"}
                  </text>
                </g>
              ))}
              {active && available && Number.isFinite(Y(active.y)) && (
                <g data-hover="">
                  <path
                    stroke="currentColor"
                    opacity=".6"
                    d={`M${X(active.x)},${top}v${h}M${left},${Y(active.y)}h${w}`}
                  />
                  <circle cx={X(active.x)} cy={Y(active.y)} r="4" fill="currentColor" />
                </g>
              )}
            </g>
          </>
        )}
      </svg>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          minHeight: 22,
          fontSize: 12,
          fontVariantNumeric: "tabular-nums",
          gap: 8,
          overflowX: "auto",
          whiteSpace: "nowrap",
        }}
      >
        {showStats ? (
          metrics.map(
            (m, i) =>
              m &&
              !hidden.includes(i) && (
                <span
                  key={i}
                  title="All source samples. Area uses trapezoids in x and y units. FWHM uses linear crossings around the largest peak at half height above zero."
                >
                  <b>{series[i].name}</b> · Peak {label(m.maximum)} at x = {label(m.peakX)}
                  {m.fwhm != null && " · FWHM " + label(m.fwhm)}
                  {m.area != null && " · Area " + label(m.area)}
                </span>
              ),
          )
        ) : active ? (
          <span>
            {series[active.series]?.name} · {label(active.x)} , {label(active.y)}
          </span>
        ) : !pins.length ? (
          "Drag to pan · Click two samples to measure"
        ) : null}
        {pins.map((p, i) => (
          <span key={i}>
            {i ? "B" : "A"} ({label(p.x)}, {label(p.y)})
          </span>
        ))}
        {pins.length === 2 && (
          <b>
            Δx {label(pins[1].x - pins[0].x)} · Δy {label(pins[1].y - pins[0].y)}
          </b>
        )}
        {!!pins.length && (
          <button type="button" onClick={() => pin([])}>
            Clear cursors
          </button>
        )}
      </div>
    </div>
  );
}
