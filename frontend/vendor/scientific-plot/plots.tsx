import { PlotWorkspace } from "./workspace.js";
import type { ChartConfig } from "./chart.js";
import { plotPath } from "./paths.js";
export { plotPath } from "./paths.js";
import { download } from "./output.js";
import { FigureEditor } from "./figures.js";
import { measureCurve, fitInterval } from "./measurements.js";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

export type PlotSeries = {
  name: string;
  horizontal?: string;
  unit?: string;
  error?: ArrayLike<number>;
  x: ArrayLike<number>;
  y: ArrayLike<number | null>;
  color?: string;
  dashed?: boolean;
  style?: "line" | "points" | "both";
};
export type PlotSample = { series: number; index: number; x: number; y: number };
export type PlotProps = {
  configuration?: ChartConfig;
  onConfigure?: (value: ChartConfig) => void;
  allowStyleSaving?: boolean;
  figureEditor?: boolean;
  capturePanel?: () => { title: string; image: string; metadata?: unknown };
  horizontal: string;
  vertical: string;
  series: PlotSeries[];
  cursor?: number | null;
  cursorSeries?: number;
  onSample?: (point: PlotSample | null) => void;
  onSelect?: (point: PlotSample) => void;
  accessibleName?: string;
  filename?: string;
};
type Domain = [number, number, number, number];
const colors = ["#358ad4", "#d87a35", "#269d89", "#ae75d1", "#c85c7c"];
const label = (n: number) => Number(n.toPrecision(5)).toString();
const quoted = (s: string) => '"' + s.replaceAll('"', '""') + '"';

export function ScientificPlot({
  configuration,
  onConfigure,
  allowStyleSaving,
  figureEditor = true,
  capturePanel,
  horizontal,
  vertical,
  series,
  cursor,
  cursorSeries = 0,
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
  const metrics = useMemo(
    () =>
      showStats
        ? series.map((s) => {
            let span: number[] = [];
            const stats = measureCurve(s.x, s.y, (left, right) => {
              span = [left, right];
            });
            return stats && { ...stats, span };
          })
        : [],
    [showStats, series]
  );
  const [log, setLog] = useState(false);
  const [more, toggleMore] = useState(false);
  const [editor, editFigure] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const [expanded, expand] = useState(false);
  useLayoutEffect(() => {
    const sync = () => expand(document.fullscreenElement === panel.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const settings = useRef<HTMLDialogElement>(null);
  const [logX, setLogX] = useState(false);
  const [boxMode, setBoxMode] = useState(false);
  const [box, setBox] = useState<Domain>();
  const [grid, setGrid] = useState(true);
  const [markers, setMarkers] = useState("Auto");
  const [weight, setWeight] = useState(2);
  const [resolution, setResolution] = useState(3);
  const [paper, setPaper] = useState("Screen");
  const [fitLine, setFitLine] = useState(false);
  const [windowed, zoom] = useState<Domain>();
  const [hover, point] = useState<PlotSample | null>(null);
  const [marks, mark] = useState<(PlotSample & { name: string })[]>([]);
  const [pins, pin] = useState<PlotSample[]>([]);
  const interval = useMemo(() => {
    if (pins.length !== 2 || pins[0].series !== pins[1].series) return null;
    const trace = series[pins[0].series];
    return trace && fitInterval(trace.x, trace.y, pins[0].index, pins[1].index);
  }, [series, pins]);
  const drag = useRef<{ box: boolean; x: number; y: number; range: Domain; moved: boolean } | null>(null);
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
    mark([]);
    hide([]);
    setLogX(false);
    setLog(false);
  }, [series]);
  const { bounds, positive, positiveX, ordered } = useMemo(() => {
    const ordered = series.map(() => true);
    let a = Infinity,
      b = -Infinity,
      c = Infinity,
      d = -Infinity,
      positiveX = true,
      positive = true;
    series.forEach(({ x, y }, s) => {
      if (hidden.includes(s)) return;
      for (let i = 0; i < x.length; i++) {
        if (!Number.isFinite(x[i]) || (i > 0 && x[i] < x[i - 1])) ordered[s] = false;
        const v = y[i];
        if (v == null || !Number.isFinite(v) || !Number.isFinite(x[i])) continue;
        if (x[i] <= 0) positiveX = false;
        if (v <= 0) positive = false;
        if ((logX && x[i] <= 0) || (log && v <= 0)) continue;
        const value = log ? Math.log10(v) : v;
        const u = logX ? Math.log10(x[i]) : x[i];
        a = Math.min(a, u);
        b = Math.max(b, u);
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
    return { bounds: [a, b, c - pad, d + pad] as Domain, positive, positiveX, ordered };
  }, [series, hidden, log, logX]);
  const domain = windowed ?? bounds;
  const [a, b, c, d] = domain;
  const limits = domain.map((n, i) => ((i < 2 ? logX : log) ? 10 ** n : n));
  const left = 66,
    top = 21,
    w = width - left - 29,
    h = height - top - 37;
  const X = (x: number) => left + (w * ((logX ? Math.log10(x) : x) - a)) / (b - a);
  const Y = (y: number) => top + (h * (d - (log ? Math.log10(y) : y))) / (d - c);
  const traces = useMemo(
    () =>
      series.map(({ x, y, style }, i) =>
        hidden.includes(i) || style === "points" ? "" : plotPath(x, y, X, Y)
      ),
    [series, hidden, log, logX, a, b, c, d, w, h]
  );
  const available = Number.isFinite(bounds[0]);
  const external = cursor == null || hidden.includes(cursorSeries) ? null : series[cursorSeries]?.y[cursor];
  const active =
    hover ??
    (cursor != null && external != null && Number.isFinite(external)
      ? { series: cursorSeries, index: cursor, x: series[cursorSeries].x[cursor], y: external }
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
        1 - (event.clientY - box.top - top) / h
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
      let lo = 0,
        hi = x.length;
      if (ordered[s]) {
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (X(x[mid]) < px) lo = mid + 1;
          else hi = mid;
        }
      }
      // Walk outwards on sorted data. Horizontal distance bounds the full
      // screen-space distance, including for nonuniform and logarithmic axes.
      for (const step of ordered[s] ? [-1, 1] : [1]) {
        for (let i = step < 0 ? lo - 1 : lo; i >= 0 && i < x.length; i += step) {
          const u = X(x[i]),
            dx = (px - u) ** 2;
          if (ordered[s] && (dx > distance || (step < 0 ? u < left : u > left + w))) break;
          const v = y[i];
          if (v == null || u < left || u > left + w) continue;
          const t = Y(v);
          if (t < top || t > top + h) continue;
          const delta = dx + (py - t) ** 2;
          if (delta < distance) {
            distance = delta;
            best = { series: s, index: i, x: x[i], y: v };
          }
        }
      }
    });
    return best;
  };
  const fitPath = useMemo(() => {
    if (!fitLine || !interval) return "";
    const x = Array.from({ length: 65 }, (_, i) => pins[0].x + ((pins[1].x - pins[0].x) * i) / 64);
    return plotPath(x, x.map(interval.predict), X, Y);
  }, [fitLine, interval, pins, a, b, c, d, log, logX, w, h]);
  const ticks = width < 380 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
  const exportImage = async (png: boolean) => {
    const copy = svg.current!.cloneNode(true) as SVGSVGElement;
    copy.querySelector("[data-hover]")?.remove();
    const ink = paper === "Screen" ? getComputedStyle(svg.current!).color : "#17212c";
    copy.setAttribute("color", ink);
    copy.style.cssText = "font:12px system-ui;color:" + ink;
    const background = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    background.setAttribute("width", "100%");
    background.setAttribute("height", "100%");
    let parent: HTMLElement | null = svg.current!.parentElement;
    while (parent && getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)")
      parent = parent.parentElement;
    background.setAttribute("fill", parent ? getComputedStyle(parent).backgroundColor : "#fff");
    if (paper === "White") background.setAttribute("fill", "#fff");
    if (paper !== "Transparent") copy.prepend(background);
    copy.querySelector("[data-box]")?.remove();
    const visible = series.map((s, i) => ({ ...s, i })).filter((s) => !hidden.includes(s.i));
    const total = height + (visible.length + (fitPath ? 1 : 0)) * 19;
    if (fitPath && interval) {
      const key = document.createElementNS("http://www.w3.org/2000/svg", "text");
      key.setAttribute("x", "12");
      key.setAttribute("y", String(total - 5));
      key.textContent =
        "┄ A–B fit · slope " +
        label(interval.slope) +
        (interval.r2 == null ? "" : " · R² " + label(interval.r2));
      copy.append(key);
    }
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
      canvas.width = width * resolution;
      canvas.height = total * resolution;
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
      ref={panel}
      style={{
        ...(expanded
          ? { background: "var(--panel,#202832)", padding: 20, boxSizing: "border-box" as const }
          : {}),
        height: "100%",
        minWidth: 0,
        display: "grid",
        gridTemplateColumns: "minmax(0,1fr)",
        gridTemplateRows: "auto minmax(110px,1fr) auto",
        gap: 3,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", flex: "1 1 92px", minWidth: 0, gap: 3, overflowX: "auto" }}>
            {series.map((s, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={!hidden.includes(i)}
                style={{
                  fontSize: 12,
                  flexShrink: 0,
                  borderBottom:
                    "2px " + (s.dashed ? "dashed " : "solid ") + (s.color ?? colors[i % colors.length]),
                  opacity: hidden.includes(i) ? 0.55 : 1,
                }}
                onClick={() => {
                  hide((old) => (old.includes(i) ? old.filter((k) => k !== i) : [...old, i]));
                  zoom(undefined);
                  setLogX(false);
                  setLog(false);
                  pin([]);
                  sample(null);
                }}
              >
                {s.name}
              </button>
            ))}
          </div>
          {figureEditor && (
            <button type="button" onClick={() => editFigure(true)}>
              Figure editor
            </button>
          )}

          {typeof document !== "undefined" && document.fullscreenEnabled && (
            <button
              type="button"
              aria-label={expanded ? "Exit full plot" : "Expand plot"}
              title="Fullscreen plot"
              onClick={() => (expanded ? document.exitFullscreen() : panel.current?.requestFullscreen())}
            >
              {expanded ? "Exit" : "⛶"}
            </button>
          )}
          <button
            type="button"
            disabled={!available}
            aria-label="Plot axes and appearance"
            onClick={() => settings.current?.showModal()}
          >
            Axes
          </button>
          <button type="button" onClick={() => zoom(undefined)}>
            Fit
          </button>
          <button type="button" aria-pressed={showStats} onClick={() => stats(!showStats)}>
            Measure
          </button>
          <PlotWorkspace
            {...{ series, horizontal, vertical, filename, configuration, onConfigure, onSample, onSelect, allowStyleSaving }}
          />
          <button
            type="button"
            aria-label="More plot tools"
            title="Zoom and export"
            aria-expanded={more}
            onClick={() => toggleMore(!more)}
          >
            •••
          </button>
        </div>
        <div
          style={{
            display: more ? "flex" : "none",
            flexWrap: "wrap",
            gap: 4,
            justifyContent: "flex-end",
            marginTop: 3,
          }}
        >
          <button
            type="button"
            aria-pressed={boxMode}
            onClick={() => setBoxMode(!boxMode)}
            title="Drag to zoom a region. Shift-drag also works in pan mode."
          >
            Box zoom
          </button>
          <button type="button" aria-label="Zoom plot in" onClick={() => changeZoom(0.7)}>
            +
          </button>
          <button type="button" aria-label="Zoom plot out" onClick={() => changeZoom(1 / 0.7)}>
            −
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
                    ].join(",")
                  );
                }
              download(new Blob([rows.join("\r\n")], { type: "text/csv" }), filename + ".csv");
            }}
          >
            CSV
          </button>
        </div>
      </div>
      {figureEditor && editor && (
        <FigureEditor
          capturePanel={capturePanel}
          series={series}
          horizontal={horizontal}
          vertical={vertical}
          close={() => editFigure(false)}
        />
      )}
      <dialog
        ref={settings}
        onClose={(e) => {
          e.currentTarget.querySelector("form")?.reset();
          e.currentTarget.querySelectorAll("input").forEach((i) => i.setCustomValidity(""));
        }}
        aria-label="Plot axes and appearance"
        style={{
          background: "var(--panel,#202832)",
          color: "inherit",
          border: "1px solid var(--line,#667)",
          borderRadius: 12,
          width: "min(360px,92vw)",
          padding: 18,
          maxHeight: "90vh",
          overflow: "auto",
        }}
      >
        <form
          key={limits.join() + logX + log}
          style={{ display: "grid", gap: 12, fontSize: 13 }}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const values = new FormData(form);
            const lx = values.has("logX"),
              ly = values.has("logY");
            const next = limits.map((_, i) => Number(values.get("limit" + i))) as Domain;
            for (const i of [0, 2]) {
              const scale = i === 0 ? lx : ly;
              const input = form.elements.namedItem("limit" + i) as HTMLInputElement;
              if (scale && next[i] <= 0) {
                input.setCustomValidity("Use a positive minimum for a log axis.");
                input.reportValidity();
                return;
              }
              if (scale) {
                next[i] = Math.log10(next[i]);
                next[i + 1] = Math.log10(next[i + 1]);
              }
              if (!(next[i + 1] > next[i]) || !Number.isFinite(next[i + 1] - next[i])) {
                input.setCustomValidity("Choose a finite range with minimum below maximum.");
                input.reportValidity();
                return;
              }
            }
            setLogX(lx);
            setLog(ly);
            zoom(next);
            setGrid(values.has("grid"));
            setWeight(Number(values.get("weight")));
            setMarkers(String(values.get("markers")));
            setResolution(Number(values.get("resolution")));
            setPaper(String(values.get("paper")));
            settings.current?.close();
          }}
          onInput={(e) => e.currentTarget.querySelectorAll("input").forEach((i) => i.setCustomValidity(""))}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <strong>Axes &amp; appearance</strong>
            <button type="button" aria-label="Close axes" onClick={() => settings.current?.close()}>
              ×
            </button>
          </div>
          {["X", "Y"].map((axis, i) => (
            <div key={axis} style={{ display: "grid", gap: 6, gridTemplateColumns: "1fr 1fr" }}>
              <b>{axis} range</b>
              <label
                style={{ display: "flex", alignItems: "center", gap: 6 }}
                title="Log axes require positive samples"
              >
                <input
                  name={"log" + axis}
                  type="checkbox"
                  disabled={i ? !positive : !positiveX}
                  defaultChecked={i ? log : logX}
                />{" "}
                Log {axis}
              </label>
              {["minimum", "maximum"].map((side, j) => (
                <input
                  key={side}
                  aria-label={axis + " " + side}
                  type="number"
                  step="any"
                  required
                  style={{ minWidth: 0, width: "100%" }}
                  name={"limit" + (2 * i + j)}
                  defaultValue={Number(limits[2 * i + j].toPrecision(14))}
                />
              ))}
            </div>
          ))}
          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input type="checkbox" name="grid" defaultChecked={grid} /> Grid lines
          </label>
          {(
            [
              ["Line width", "weight", weight, [1, 1.5, 2, 3, 4]],
              ["Markers", "markers", markers, ["Auto", "Show", "Hide"]],
              ["Export background", "paper", paper, ["Screen", "White", "Transparent"]],
              ["PNG scale", "resolution", resolution, [1, 2, 3, 4]],
            ] as const
          ).map(([name, key, value, options]) => (
            <label
              key={key}
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
            >
              {name}
              <select name={key} defaultValue={value}>
                {options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                    {key === "resolution" ? "×" : ""}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button type="submit">Apply settings</button>
        </form>
      </dialog>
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
        onDoubleClick={() => zoom(undefined)}
        onBlur={() => sample(null)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setBox(undefined);
            drag.current = null;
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
          drag.current = {
            box: boxMode || e.shiftKey,
            x: e.clientX,
            y: e.clientY,
            range: domain,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (start) {
            const dx = e.clientX - start.x,
              dy = e.clientY - start.y;
            if (!start.moved && Math.hypot(dx, dy) < 4) return;
            start.moved = true;
            if (start.box) {
              const rect = e.currentTarget.getBoundingClientRect();
              const px = (v: number) => Math.max(left, Math.min(left + w, v - rect.left));
              const py = (v: number) => Math.max(top, Math.min(top + h, v - rect.top));
              setBox([px(start.x), px(e.clientX), py(start.y), py(e.clientY)]);
              return;
            }
            const [l, r, u, v] = start.range;
            zoom([
              l - (dx * (r - l)) / w,
              r - (dx * (r - l)) / w,
              u + (dy * (v - u)) / h,
              v + (dy * (v - u)) / h,
            ]);
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          sample(nearest(e.clientX - rect.left, e.clientY - rect.top));
        }}
        onPointerUp={(e) => {
          if (drag.current?.box && box) {
            const [x0, x1, y0, y1] = box;
            const x = (p: number) => a + ((p - left) / w) * (b - a);
            const y = (p: number) => d - ((p - top) / h) * (d - c);
            const across = Math.abs(x1 - x0) > 5,
              down = Math.abs(y1 - y0) > 5;
            const next: Domain = [
              across ? x(Math.min(x0, x1)) : a,
              across ? x(Math.max(x0, x1)) : b,
              down ? y(Math.max(y0, y1)) : c,
              down ? y(Math.min(y0, y1)) : d,
            ];
            if (next[0] < next[1] && next[2] < next[3]) zoom(next);
            setBox(undefined);
          }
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
          setBox(undefined);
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
          {logX ? " · log₁₀" : ""}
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
                  opacity={grid ? ".16" : "0"}
                  d={`M${left + t * w},${top}v${h}M${left},${top + (1 - t) * h}h${w}`}
                />
                <text x={left + t * w} y={height - 20} textAnchor="middle">
                  {label(logX ? 10 ** (a + t * (b - a)) : a + t * (b - a))}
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
                        strokeWidth={weight}
                        strokeDasharray={s.dashed ? "5 4" : undefined}
                      />
                      {(s.style === "points" ||
                        markers === "Show" ||
                        (markers === "Auto" &&
                          (s.style === "both" || (s.style == null && s.x.length <= 100)))) &&
                        Array.from(s.x, (x, j) => {
                          const v = s.y[j];
                          return v != null && Number.isFinite(X(x)) && Number.isFinite(Y(v)) ? (
                            <circle key={j} cx={X(x)} cy={Y(v)} r="2.6" fill="currentColor" />
                          ) : null;
                        })}
                    </g>
                  )
              )}
              {box && (
                <rect
                  data-box=""
                  x={Math.min(box[0], box[1])}
                  y={Math.min(box[2], box[3])}
                  width={Math.abs(box[1] - box[0])}
                  height={Math.abs(box[3] - box[2])}
                  fill="#459af5"
                  fillOpacity=".18"
                  stroke="#459af5"
                />
              )}
              {fitPath && (
                <path
                  aria-label="Linear fit"
                  d={fitPath}
                  stroke="currentColor"
                  fill="none"
                  strokeWidth="2"
                  strokeDasharray="6 3"
                />
              )}
              {metrics.map(
                (m, i) =>
                  m &&
                  !hidden.includes(i) &&
                  m.span.length === 2 &&
                  [X(m.span[0]), X(m.span[1]), Y(m.maximum / 2)].every(Number.isFinite) && (
                    <path
                      key={i}
                      stroke={series[i].color ?? colors[i % colors.length]}
                      strokeWidth={2}
                      fill="none"
                      strokeDasharray="5 2"
                      d={`M${X(m.span[0])},${Y(m.maximum / 2) - 5}v10m0,-5H${X(m.span[1])}m0,-5v10`}
                    />
                  )
              )}
              {marks.map(
                (m, i) =>
                  !hidden.includes(m.series) &&
                  Number.isFinite(X(m.x) + Y(m.y)) && (
                    <g key={i} transform={`translate(${X(m.x)} ${Y(m.y)})`}>
                      <circle r="4" fill={series[m.series].color ?? colors[m.series % colors.length]} />
                      <text
                        x={X(m.x) > left + w / 2 ? -6 : 6}
                        textAnchor={X(m.x) > left + w / 2 ? "end" : "start"}
                        y={Y(m.y) < top + 16 ? 15 : -6}
                      >
                        {m.name}
                      </text>
                    </g>
                  )
              )}
              {pins.map((p, i) => (
                <g key={i}>
                  <circle cx={X(p.x)} cy={Y(p.y)} r="4" fill="none" stroke="currentColor" strokeWidth="2" />
                  <line
                    x1={X(p.x)}
                    x2={X(p.x)}
                    y1={top}
                    y2={top + h}
                    stroke="currentColor"
                    strokeDasharray="3 3"
                  />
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
          flexWrap: "wrap",
          maxHeight: 76,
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
              )
          )
        ) : active && pins.length < 2 ? (
          <span>
            {series[active.series]?.name} · {label(active.x)} , {label(active.y)}
          </span>
        ) : !pins.length ? (
          boxMode ? (
            "Drag a box to zoom · Double-click to fit"
          ) : (
            "Drag to pan · Shift-drag to zoom · Click two samples to measure"
          )
        ) : null}
        {pins.map((p, i) => (
          <span key={i}>
            {i ? "B" : "A"} ({label(p.x)}, {label(p.y)})
          </span>
        ))}
        {!!pins.length && (
          <button
            type="button"
            onClick={() => mark([...marks, { ...pins[pins.length - 1], name: "P" + (marks.length + 1) }])}
          >
            Keep point
          </button>
        )}
        {marks.map(
          (m, i) =>
            !hidden.includes(m.series) && (
              <span key={i}>
                <input
                  aria-label={"Point " + (i + 1) + " name"}
                  style={{ width: 78 }}
                  value={m.name}
                  maxLength={60}
                  onChange={(e) => mark(marks.map((v, j) => (i === j ? { ...v, name: e.target.value } : v)))}
                />{" "}
                ({label(m.x)}, {label(m.y)}){" "}
                <button
                  type="button"
                  aria-label={"Remove " + m.name}
                  onClick={() => mark(marks.filter((_, j) => i !== j))}
                >
                  ×
                </button>
              </span>
            )
        )}
        {pins.length === 2 && (
          <b>
            Δx {label(pins[1].x - pins[0].x)} · Δy {label(pins[1].y - pins[0].y)}
          </b>
        )}
        {interval && (
          <>
            <button type="button" aria-pressed={fitLine} onClick={() => setFitLine(!fitLine)}>
              Linear fit
            </button>
            <button
              type="button"
              title="Selected samples, fitted values and residuals"
              onClick={() => {
                const trace = series[pins[0].series];
                const first = Math.min(pins[0].index, pins[1].index);
                const rows = [
                  [
                    "Series",
                    horizontal,
                    vertical,
                    "Linear fit (" + vertical + ")",
                    "Residual (" + vertical + ")",
                  ]
                    .map(quoted)
                    .join(","),
                ];
                for (let i = first; i < first + interval.count; i++) {
                  const x = trace.x[i],
                    y = trace.y[i]!,
                    predicted = interval.predict(x);
                  rows.push([quoted(trace.name), x, y, predicted, y - predicted].join(","));
                }
                download(new Blob([rows.join("\r\n")], { type: "text/csv" }), filename + "-interval.csv");
              }}
            >
              A–B CSV
            </button>
            <span title="Trapezoidal integral and unweighted least squares on original samples between cursors">
              A–B · {interval.count} samples · Area {label(interval.area)} · Mean {label(interval.mean)}
              {fitLine && (
                <>
                  {" "}
                  · Slope {label(interval.slope)}
                  {interval.r2 != null && " · R² " + label(interval.r2)}
                </>
              )}
            </span>
          </>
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
