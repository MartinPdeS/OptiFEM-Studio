import { useEffect, useMemo, useRef, useState } from "react";
import { analyze, operations, interpolate, type Curve, type Operation } from "./scientific-plot.js";
import { plotPath, type PlotSeries } from "./plots.js";

const palette = ["#0072b2", "#d55e00", "#009e73", "#8951b7", "#b36800", "#cc79a7"];
type Panel = {
  image?:string;metadata?:unknown;
  title: string;
  kind: string;
  horizontal: string;
  vertical: string;
  lines: Curve[];
  note: string;
  report: string;
};
const kinds = [
  "Lines",
  "Scatter",
  "Bars",
  "Polar (degrees)",
  "Waterfall",
  "Complex plane",
  "Error band",
  "Heatmap",
  "Filled contours",
  "Surface",
  "Vectors",
  "Streamlines",
];
const fmt = (n: number) => String(Number(n.toPrecision(4)));
function save(text: string, name: string, type: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function range(values: number[][]) {
  let lo = Infinity,
    hi = -Infinity;
  for (const row of values)
    for (const v of row)
      if (Number.isFinite(v)) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
  return lo === Infinity ? [0, 1] : lo === hi ? [lo - 1, hi + 1] : [lo, hi];
}
function panelPython(panels: Panel[], columns: number, mm: number, dpi: number, font: number) {
  const payload = JSON.stringify(JSON.stringify(panels));
  return `# Run with Python, NumPy and Matplotlib. Pass an output path to choose the format.
import base64, io, json, sys
import numpy as np
import matplotlib.pyplot as plt

panels = json.loads(${payload})
columns = ${columns}
rows = (len(panels) + columns - 1) // columns
plt.rcParams.update({"font.size": ${font}, "svg.fonttype": "none", "pdf.fonttype": 42})
fig = plt.figure(figsize=(${mm}/25.4, ${mm}/25.4*rows/columns*0.72), layout="constrained")
for i, p in enumerate(panels):
    kind = p["kind"]
    ax = fig.add_subplot(rows, columns, i+1, projection={"Polar (degrees)": "polar", "Surface": "3d"}.get(kind))
    if p.get("image"):
        data = base64.b64decode(p["image"].split(",", 1)[1])
        ax.imshow(plt.imread(io.BytesIO(data), format="png"))
        ax.set_axis_off()
        ax.set_title(f"({chr(97+i)}) {p['title']}")
        continue
    traces = p["lines"]
    x = np.asarray(traces[0]["x"], dtype=float)
    y = np.asarray(traces[0]["y"], dtype=float)
    if kind in ("Heatmap", "Filled contours", "Surface", "Vectors", "Streamlines"):
        z = np.asarray([s["y"] for s in traces], dtype=float)
        r = np.arange(len(traces))
        if kind == "Surface":
            image = ax.plot_surface(*np.meshgrid(x, r), z, cmap="viridis")
        elif kind == "Filled contours":
            image = ax.contourf(x, r, z, levels=12, cmap="viridis")
        elif kind in ("Vectors", "Streamlines"):
            v, u = np.gradient(z, r, x)
            if kind == "Vectors":
                ax.quiver(x, r, u, v)
            else:
                ax.streamplot(x, r, u, v)
            image = None
        else:
            image = ax.pcolormesh(x, r, z, shading="auto", cmap="viridis")
        if image is not None:
            fig.colorbar(image, ax=ax, label=p["vertical"])
    elif kind == "Complex plane":
        ax.plot(y, traces[1]["y"], color=traces[0]["color"])
    elif kind == "Error band":
        error = np.abs(np.asarray(traces[1]["y"], dtype=float))
        ax.fill_between(x, y-error, y+error, alpha=.2, color=traces[0]["color"])
        ax.plot(x, y, color=traces[0]["color"])
    else:
        span = np.ptp(np.concatenate([np.asarray(s["y"], dtype=float) for s in traces])) if kind == "Waterfall" else 0
        for j, s in enumerate(traces):
            t = np.asarray(s["x"], dtype=float)
            values = np.asarray(s["y"], dtype=float) + j*span*.25
            opts = dict(color=s["color"], label=s["name"])
            if kind == "Scatter":
                ax.scatter(t, values, s=8, **opts)
            elif kind == "Bars":
                ax.bar(t, values, width=.8*np.min(np.diff(t)) if len(t)>1 else .8, **opts)
            else:
                ax.plot(np.deg2rad(t) if kind == "Polar (degrees)" else t, values, "--" if s.get("dashed") else "-", **opts)
        ax.legend(frameon=False)
    ax.set_title(f"({chr(97+i)}) {p['title']}")
    ax.set_xlabel(p["horizontal"])
    ax.set_ylabel("Series index" if kind in ("Heatmap","Filled contours","Surface","Vectors","Streamlines") else p["vertical"])
    if p["note"]:
        (ax.text2D if kind == "Surface" else ax.text)(.04, .93, p["note"], transform=ax.transAxes)
fig.savefig(sys.argv[1] if len(sys.argv)>1 else "figure.pdf", dpi=${dpi})
`;
}
export function FigureEditor({
  capturePanel,
  series,
  horizontal,
  vertical,
  close,
}: {
  capturePanel?: import("./plots.js").PlotProps["capturePanel"];
  series: PlotSeries[];
  horizontal: string;
  vertical: string;
  close: () => void;
}) {
  const drawing = useRef<SVGSVGElement>(null);
  const [extra, importData] = useState<Curve[]>([]),
    [index, select] = useState(0),
    [second, reference] = useState(1);
  const [kind, display] = useState(kinds[0]),
    [op, transform] = useState<Operation>("Original"),
    [title, rename] = useState(""),
    [note, annotate] = useState("");
  const [colors, paint] = useState<string[]>([]),
    [saved, store] = useState<Panel[]>([]),
    [columns, layout] = useState(2),
    [width, size] = useState(180),
    [dpi, resolution] = useState(300),
    [font, typeSize] = useState(9);
  const [sync, link] = useState(false),
    [cursor, move] = useState<{ panel: number; x: number }>(),
    [message, notify] = useState(""),
    [only, solo] = useState(false);
  const [floor, setFloor]=useState(0);
  const [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const sources = useMemo(
    () => [...series.map((s) => ({ ...s, x: Array.from(s.x), y: Array.from(s.y, (v) => v ?? NaN) })), ...extra],
    [series, extra],
  );
  const [playing, play] = useState(false),
    [rate, speed] = useState(2);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () => select((i) => (i + sources.length + Math.sign(rate)) % sources.length),
      1000 / Math.abs(rate),
    );
    return () => clearInterval(timer);
  }, [playing, rate, sources.length]);
  const current = useMemo(() => {
    try {
      const all = sources.map((s, i) => ({ ...s, color: colors[i] || s.color || palette[i % palette.length] }));
      const a = all[index],
        b = all[second];
      const lo = from === "" ? -Infinity : Number(from),
        hi = to === "" ? Infinity : Number(to);
      if (!(lo < hi)) throw Error("Choose an increasing X interval.");
      const slice = (c: Curve) => {
        if (!from && !to) return c;
        const x: number[] = [],
          y: number[] = [];
        c.x.forEach((v, j) => {
          if (v >= lo && v <= hi) {
            x.push(v);
            y.push(c.y[j]);
          }
        });
        if (!x.length) throw Error("No samples inside this range.");
        return { ...c, x, y };
      };
      const source = slice(a);
      if (operations.indexOf(op) >= operations.indexOf("Difference") && index === second)
        throw Error("Choose a different reference.");
      const out = analyze(source, op, b, floor);
      const derived = {
        name: op + " · " + a.name,
        x: out.x,
        y: out.y,
        color: out.overlay ? "#d55e00" : a.color,
        dashed: out.overlay,
      };
      let lines: Curve[] =
        op === "Original" ? (only ? [source] : all.map(slice)) : out.overlay ? [source, derived] : [derived];
      let x = horizontal,
        y = vertical;
      if (op.endsWith("spectrum")) {
        x = "1 / (" + horizontal + ")";
        y = op === "Power spectrum" ? "(" + vertical + ")²" : vertical;
      }
      if (op === "Histogram") {
        x = vertical;
        y = "Count";
      }
      if (["Ratio", "Normalize", "Relative error"].includes(op)) y = "Dimensionless";
      if(op==="Convergence order")y="Local order";
      if(op.endsWith(" dB"))y=op+" relative to peak";
      if (op === "Product") y = "(" + vertical + ")²";
      if (op === "Phase" || op.toLowerCase().includes("phase")) y = "Phase (rad)";
      if(op==="Group delay"){ x="Frequency (Hz)"; y="Group delay (s)"; }
      if (op === "Derivative") y = vertical + " / (" + horizontal + ")";
      if (op === "Integral") y = vertical + " × " + horizontal;
      if (kind === "Complex plane" || kind === "Error band") {
        if (!b || second === index || op !== "Original")
          throw Error(
            "Choose Original with two distinct curves. The reference supplies imaginary values or absolute errors.",
          );
        lines = [source, slice(b)];
        if (kind === "Complex plane") {
          x = "Real · " + a.name;
          y = "Imaginary · " + b.name;
        }
      }
      if (kinds.indexOf(kind) >= 5) {
        if (
          lines.length < 2 ||
          lines[0].x.length < 2 ||
          lines.some(
            (s) =>
              s.x.length !== lines[0].x.length ||
              s.x.some((v, i) => v !== lines[0].x[i] || !Number.isFinite(s.y[i])),
          )
        )
          throw Error("Use at least two finite curves sharing the same X grid.");
        if (kinds.indexOf(kind) >= 7) {
          const x = lines[0].x,
            step = x[1] - x[0];
          if (step <= 0 || x.some((v, i) => Math.abs(v - x[0] - i * step) > step * 1e-5))
            throw Error("This view needs a uniform increasing X grid.");
        }
      }
      if (kind === "Polar (degrees)" && lines.some((s) => s.y.some((v) => v < 0)))
        throw Error("Polar radii must be nonnegative.");
      return {
        title: title || (op === "Original" ? vertical : op),
        lines,
        kind: op.startsWith("Pareto") || op === "Peaks" || op === "Valleys" ? "Scatter" : op === "Histogram" ? "Bars" : kind,
        operation: op,
        source: index,
        reference: second, floor,
        from,
        to,
        only,
        horizontal: x,
        vertical: y,
        note,
        report: out.report,
      };
    } catch (e) {
      return String((e as Error).message);
    }
  }, [sources, index, second, floor, op, kind, title, note, only, colors, from, to, horizontal, vertical]);
  const panels:Panel[] = typeof current === "string" ? saved : [...saved, current];
  const cols = Math.min(columns, Math.max(1, panels.length)),
    rows = Math.ceil(panels.length / cols);
  const python = () => panelPython(panels, cols, width, dpi, font);
  const labelSize = (((font * 25.4) / 72) * cols * 500) / width;
  const style = { display: "grid", gap: 6, fontSize: 13, minWidth: 0 } as const;
  return (
    <dialog
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={close}
      aria-label="Scientific Plot"
      style={{
        width: "94vw",
        height: "90vh",
        maxWidth: 1600,
        padding: 0,
        border: "1px solid var(--line,#888)",
        borderRadius: 14,
        background: "var(--panel,#1c232b)",
        color: "inherit",
        overflow: "auto",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: 14,
          borderBottom: "1px solid var(--line,#888)",
          flexWrap: "wrap",
        }}
      >
        <b style={{marginRight:"auto"}}>Scientific Plot</b>
        {capturePanel && <button type="button" disabled={saved.length>=8} onClick={()=>{
          try{
            const panel=capturePanel();
            if(!panel.image.startsWith("data:image/png;base64,"))throw Error("Unable to capture viewport.");
            store([...saved,{...panel,kind:"Viewport",horizontal:"",vertical:"",lines:[],note:"",report:""}]);
          }catch(error){notify((error as Error).message);}
        }}>Add 3D view</button>}
        <button
          type="button"
          disabled={!panels.length}
          onClick={() =>
            save(
              JSON.stringify({ panels, width, dpi, font, cols, sources, op, index, second, floor, from, to }, null, 2),
              "figure.json",
              "application/json",
            )
          }
        >
          Save data
        </button>
        <button type="button" disabled={!panels.length} onClick={() => save(python(), "figure.py", "text/plain")}>
          Python
        </button>
        <button
          type="button"
          disabled={!panels.length}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(python());
              notify("Python copied");
            } catch {
              notify("Clipboard unavailable. Download Python instead.");
            }
          }}
        >
          Copy as Python
        </button>
        <button
          type="button"
          disabled={!panels.length}
          onClick={() => {
            const svg = drawing.current!.cloneNode(true) as SVGSVGElement;
            svg.setAttribute("width", width + "mm");
            svg.setAttribute("height", ((width * rows) / cols) * 0.72 + "mm");
            svg.removeAttribute("style");
            svg.querySelectorAll("[data-crosshair]").forEach((n) => n.remove());
            save(new XMLSerializer().serializeToString(svg), "figure.svg", "image/svg+xml");
          }}
        >
          Figure SVG
        </button>
        <select style={{width:"auto"}} aria-label="Publication format" value="" onChange={e=>{
          const single=e.target.value==="single";
          size(single?85:180);layout(single?1:2);resolution(600);typeSize(9);
        }}><option value="" disabled>Journal presets…</option><option value="single">Single column · 85 mm</option><option value="double">Double column · 180 mm</option></select>
        <button type="button" onClick={close}>
          Done
        </button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 16, padding: 16 }}>
        <div style={{ ...style, flex: "1 0 205px", maxWidth: 280 }}>
          <b>Data &amp; analysis</b>
          <select aria-label="Source curve" value={index} onChange={(e) => select(+e.target.value)}>
            {sources.map((s, i) => (
              <option value={i} key={i}>
                {s.name}
              </option>
            ))}
          </select>
          <label>
            Reference{" "}
            <select aria-label="Reference curve" value={second} onChange={(e) => reference(+e.target.value)}>
              {sources.map((s, i) => (
                <option value={i} key={i}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={only} onChange={(e) => solo(e.target.checked)} /> Source only
          </label>
          {(op==="Ratio" || op==="Relative error") && <label>Exclude |reference| ≤ <input type="number" step="any" min={0} value={floor} onChange={e=>setFloor(Math.max(0,+e.target.value))}/></label>}
          <select aria-label="Curve analysis" value={op} onChange={(e) => transform(e.target.value as Operation)}>
            {operations.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <div style={{ display: "flex", gap: 5 }}>
            {[from, to].map((v, i) => (
              <input
                key={i}
                aria-label={i ? "End X" : "Start X"}
                type="number"
                step="any"
                style={{ minWidth: 0, width: "50%" }}
                placeholder={i ? "End X" : "Start X"}
                value={v}
                onChange={(e) => (i ? setTo : setFrom)(e.target.value)}
              />
            ))}
          </div>
          <label>
            Import X,Y CSV
            <input
              aria-label="Import X,Y CSV"
              type="file"
              accept=".csv,.txt"
              style={{ width: "100%" }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const rows = (await file.text())
                  .trim()
                  .split(/\r?\n/)
                  .map((line) => line.split(/[,;\t]/).map((s) => (s.trim() ? Number(s) : NaN)));
                if (rows[0]?.every(Number.isNaN)) rows.shift();
                if (rows.length < 2 || rows.some((r) => r.length !== 2 || !r.every(Number.isFinite)))
                  return notify("Expected two numeric columns in the current axis units.");
                importData([...extra, { name: file.name, x: rows.map((r) => r[0]), y: rows.map((r) => r[1]) }]);
                reference(sources.length);
                notify("Reference loaded in current axis units.");
              }}
            />
          </label>
          <b style={{ marginTop: 8 }}>Panel {panels.length}</b>
          <select aria-label="Plot type" value={kind} onChange={(e) => display(e.target.value)}>
            {kinds.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          <input
            aria-label="Panel title"
            placeholder="Panel title"
            value={title}
            onChange={(e) => rename(e.target.value)}
          />
          <input
            aria-label="Annotation"
            placeholder="Annotation"
            value={note}
            onChange={(e) => annotate(e.target.value)}
          />
          <label>
            Curve color{" "}
            <input
              type="color"
              aria-label="Curve color"
              value={colors[index] || palette[index % palette.length]}
              onChange={(e) => {
                const c = colors.slice();
                c[index] = e.target.value;
                paint(c);
              }}
            />
          </label>
          <button
            type="button"
            disabled={typeof current === "string" || saved.length >= 8}
            onClick={() => {
              if (typeof current !== "string") {
                store([...saved, current]);
                rename("");
                annotate("");
              }
            }}
          >
            Add panel
          </button>
          {saved.length > 0 && (
            <button type="button" onClick={() => store(saved.slice(0, -1))}>
              Remove last saved panel
            </button>
          )}
          <label>
            <input type="checkbox" checked={sync} onChange={(e) => link(e.target.checked)} /> Link matching X axes
          </label>
          {saved.length > 0 && (
            <div style={style}>
              <small>Drag saved panels to reorder</small>
              {saved.map((item, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    draggable
                    style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", cursor: "grab" }}
                    onDragStart={(e) => e.dataTransfer.setData("text/panel", String(i))}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const raw = e.dataTransfer.getData("text/panel");
                      if (!raw || !saved[+raw]) return;
                      const list = saved.slice();
                      list.splice(i, 0, ...list.splice(+raw, 1));
                      store(list);
                    }}
                  >
                    {String.fromCharCode(i + 97)} · {item.title}
                  </button>
                  <button
                    type="button"
                    aria-label={"Delete panel " + (i + 1)}
                    onClick={() => store(saved.filter((_, k) => k !== i))}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {sources.length > 1 && (
            <details>
              <summary>Series playback</summary>
              <div style={style}>
                <input
                  aria-label="Series frame"
                  type="range"
                  min={0}
                  max={sources.length - 1}
                  value={index}
                  onChange={(e) => {
                    solo(true);
                    select(+e.target.value);
                  }}
                />
                <select aria-label="Playback speed" value={rate} onChange={(e) => speed(+e.target.value)}>
                  {[-5, -2, -1, 1, 2, 5, 10].map((v) => (
                    <option key={v} value={v}>
                      {v} frames/s
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    solo(true);
                    transform("Original");
                    display("Lines");
                    play(!playing);
                  }}
                >
                  {playing ? "Pause series" : "Play series"}
                </button>
              </div>
            </details>
          )}
          <b style={{ marginTop: 8 }}>Publication</b>
          {(
            [
              ["Columns", cols, layout, [1, 2, 3]],
              ["Width (mm)", width, size, [85, 120, 180, 240]],
              ["Font (pt)", font, typeSize, [6, 7, 8, 9, 10, 12]],
              ["Raster DPI", dpi, resolution, [150, 300, 600, 1200]],
            ] as const
          ).map(([name, value, set, list]) => (
            <label key={name} style={{ display: "flex", justifyContent: "space-between" }}>
              {name}
              <select value={name === "Columns" ? columns : value} onChange={(e) => set(+e.target.value)}>
                {list.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <small>
            Python export uses NumPy and Matplotlib. Run python figure.py figure.pdf or choose .eps, .svg, .tiff or
            .png.
          </small>
        </div>
        <div style={{ flex: "5 1 400px", ...style, position: "sticky", top: 10 }}>
          {typeof current === "string" ? (
            <strong role="alert">{current}</strong>
          ) : (
            <div style={{ lineHeight: 1.55 }}>{current.report}</div>
          )}
          {message && <span role="status">{message}</span>}
          {panels.length > 0 && (
            <svg
              ref={drawing}
              xmlns="http://www.w3.org/2000/svg"
              aria-label="Figure preview"
              viewBox={"0 0 " + cols * 500 + " " + rows * 360}
              style={{
                position: "static",
                width: "100%",
                height: "auto",
                maxHeight: "68vh",
                background: "white",
                borderRadius: 5,
              }}
              fontFamily="Arial,sans-serif"
              fontSize={Math.min(labelSize, 18)}
              fill="#1e2b3d"
            >
              <rect width="100%" height="100%" fill="white" />
              {panels.map((p,i)=>p.image?
                <g key={i} transform={"translate("+500*(i%cols)+" "+360*Math.floor(i/cols)+")"}>
                  <text x="20" y="27" fontWeight="bold">({String.fromCharCode(97+i)}) {p.title}</text>
                  <image x="12" y="38" width="476" height="310" href={p.image} preserveAspectRatio="xMidYMid meet"/>
                </g> : (
                <FigurePanel
                  key={i}
                  panel={p}
                  index={i}
                  cols={cols}
                  linked={sync ? panels.filter((s) => s.horizontal === p.horizontal) : []}
                  cursor={
                    cursor && (cursor.panel === i || (sync && panels[cursor.panel]?.horizontal === p.horizontal))
                      ? cursor.x
                      : undefined
                  }
                  move={(x) => move(x == null ? undefined : { panel: i, x })}
                />
              ))}
            </svg>
          )}
          {kind === "Vectors" || kind === "Streamlines" ? (
            <small>
              Gradient of the sampled scalar matrix in X and row index coordinates. Rows correspond to series in
              legend order.
            </small>
          ) : null}
          <small>
            Each added panel freezes the current analysis. Edit the final panel to compare another transformation.
          </small>
        </div>
      </div>
    </dialog>
  );
}
function FigurePanel({
  panel: p,
  index,
  cols,
  linked,
  cursor,
  move,
}: {
  panel: Panel;
  index: number;
  cols: number;
  linked: Panel[];
  cursor?: number;
  move: (n?: number) => void;
}) {
  const { kind, lines } = p;
  const matrix = kinds.indexOf(kind) >= 7;
  const [min, max] = range(lines.map((s) => s.y)),
    span = max - min;
  const [a, b] = range(
    kind === "Complex plane"
      ? [lines[0].y]
      : (linked.length ? linked : [p]).flatMap((q) => q.lines.map((s) => s.x)),
  );
  const band = kind === "Error band",
    complex = kind === "Complex plane",
    polar = kind === "Polar (degrees)",
    water = kind === "Waterfall";
  const lower = band ? lines[0].y.map((v, i) => v - Math.abs(lines[1].y[i])) : [],
    upper = band ? lines[0].y.map((v, i) => v + Math.abs(lines[1].y[i])) : [];
  const [c, d] = matrix
    ? [0, lines.length - 1]
    : complex
      ? range([lines[1].y])
      : band
        ? range([lower, upper])
        : [
            kind === "Bars" ? Math.min(0, min) : min,
            kind === "Bars" ? Math.max(0, max) : max + (water ? (lines.length - 1) * span * 0.25 : 0),
          ];
  const X = (x: number) => 74 + ((x - a) / (b - a)) * 388,
    Y = (y: number) => 290 - ((y - c) / (d - c)) * 224;
  const intensity = (v: number) => {
    const t = (v - min) / span;
    return "hsl(" + (245 - 210 * t) + ",65%," + (30 + 38 * t) + "%)";
  };
  const nx = lines[0].x.length,
    ny = lines.length;
  const samples = useMemo(() => {
    if (!matrix) return [];
    const cells: React.ReactNode[] = [];
    const stride = Math.max(1, Math.ceil((nx * ny) / 8000));
    const dx = 388 / nx,
      dy = 224 / ny;
    const gradient = (i: number, j: number) => {
      const l = Math.max(0, i - 1),
        r = Math.min(nx - 1, i + 1),
        t = Math.max(0, j - 1),
        b = Math.min(ny - 1, j + 1);
      const u = (lines[j].y[r] - lines[j].y[l]) / (lines[j].x[r] - lines[j].x[l]),
        v = (lines[b].y[i] - lines[t].y[i]) / (b - t);
      const length = Math.hypot(u, v) || 1;
      return [u / length, v / length];
    };
    if (kind === "Streamlines") {
      for (let j = 0; j < ny; j += Math.max(1, Math.floor(ny / 9)))
        for (let i = 0; i < nx; i += Math.max(1, Math.floor(nx / 15))) {
          let x = i,
            y = j,
            path = "";
          for (let k = 0; k < 80; k++) {
            if (x < 0 || y < 0 || x > nx - 1 || y > ny - 1) break;
            path += (k ? "L" : "M") + (74 + dx * (x + 0.5)) + "," + (290 - dy * (y + 0.5));
            const [u, v] = gradient(Math.round(x), Math.round(y));
            if (!u && !v) break;
            x += u * 0.35;
            y += v * 0.35;
          }
          cells.push(<path key={j * nx + i} d={path} fill="none" stroke="#0072b2" />);
        }
      return cells;
    }
    for (let j = ny - 1; j >= 0; j--)
      for (let i = 0; i < nx; i += stride) {
        const key = j * nx + i,
          v = lines[j].y[i],
          x = 74 + i * dx,
          y = 290 - (j + 1) * dy;
        if (kind === "Vectors") {
          if (i % Math.max(1, Math.ceil(nx / 30)) || j % Math.max(1, Math.ceil(ny / 16))) continue;
          const [u, w] = gradient(i, j);
          cells.push(
            <path
              key={key}
              transform={
                "translate(" +
                (x + dx / 2) +
                " " +
                (y + dy / 2) +
                ") rotate(" +
                (Math.atan2(-w, u) * 180) / Math.PI +
                ")"
              }
              stroke={intensity(v)}
              fill="none"
              d={u || w ? "M-6 0H6L2 -3M6 0L2 3" : ""}
            />,
          );
        } else if (kind === "Surface") {
          if (i + stride >= nx || !j) continue;
          const points = [
            [i, j],
            [i + stride, j],
            [i + stride, j - 1],
            [i, j - 1],
          ]
            .map(([r, k]) =>
              [
                74 + (315 * r) / (nx - 1) + (70 * k) / (ny - 1),
                290 - (72 * k) / (ny - 1) - (148 * (lines[k].y[r] - min)) / span,
              ].join(","),
            )
            .join(" ");
          cells.push(<polygon key={key} points={points} fill={intensity(v)} stroke={intensity(v)} />);
        } else
          cells.push(
            <rect
              key={key}
              x={x}
              y={y}
              width={Math.min(stride, nx - i) * dx + 0.1}
              height={dy + 0.1}
              fill={intensity(
                kind === "Filled contours" ? min + (Math.floor(((v - min) / span) * 12) / 12) * span : v,
              )}
            >
              <title>{lines[j].name + " · " + fmt(v)}</title>
            </rect>,
          );
      }
    return cells;
  }, [p]);
  return (
    <g transform={"translate(" + (index % cols) * 500 + " " + Math.floor(index / cols) * 360 + ")"}>
      <text x="20" y="23" fontWeight="bold">
        ({String.fromCharCode(97 + index)}) {p.title}
      </text>
      <text x="20" y="44">
        {p.note}
      </text>
      {polar ? (
        <>
          {[30, 60, 90, 112].map((r) => (
            <circle key={r} cx="250" cy="177" r={r} fill="none" stroke="#ced5dd" />
          ))}
          <path d="M138 177H362M250 65V289" stroke="#b3bfcc" />
          <text x="369" y="180">
            0°
          </text>
          <text x="256" y="65">
            90°
          </text>
          <text x="263" y="167">
            {fmt(max)}
          </text>
        </>
      ) : (
        kind !== "Surface" &&
        [0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <path stroke="#d7dee6" d={"M" + (74 + t * 388) + " 66v224M74 " + (290 - t * 224) + "h388"} />
            <text x={74 + t * 388} y="309" textAnchor="middle">
              {fmt(a + (b - a) * t)}
            </text>
            <text x="68" y={294 - t * 224} textAnchor="end">
              {fmt(c + (d - c) * t)}
            </text>
          </g>
        ))
      )}
      {matrix
        ? samples
        : (band || complex ? lines.slice(0, 1) : lines).map((s, j) => {
            const x = complex ? s.y : s.x,
              y = complex ? lines[1].y : water ? s.y.map((v) => v + j * span * 0.25) : s.y;
            const path = polar
              ? plotPath(
                  x.map((t, k) => y[k] * Math.cos((t * Math.PI) / 180)),
                  x.map((t, k) => y[k] * Math.sin((t * Math.PI) / 180)),
                  (t) => 250 + (112 * t) / max,
                  (t) => 177 - (112 * t) / max,
                )
              : plotPath(x, y, X, Y);
            return (
              <g key={j} stroke={s.color} fill={s.color}>
                {band && (
                  <polygon
                    opacity=".18"
                    points={[
                      ...upper.map((v, i) => [X(x[i]), Y(v)]),
                      ...lower.map((v, i) => [X(x[i]), Y(v)]).reverse(),
                    ]
                      .map((q) => q.join(","))
                      .join(" ")}
                  />
                )}
                {kind === "Scatter" || kind === "Bars" ? (
                  x.map(
                    (t, i) =>
                      Number.isFinite(y[i]) &&
                      Number.isFinite(t) &&
                      (kind === "Scatter" ? (
                        <circle key={i} cx={X(t)} cy={Y(y[i])} r="2" />
                      ) : (
                        <rect
                          key={i}
                          x={X(t) - 130 / nx}
                          y={Y(Math.max(y[i], 0))}
                          width={260 / nx}
                          height={Math.abs(Y(y[i]) - Y(0))}
                        />
                      )),
                  )
                ) : (
                  <path d={path} fill="none" strokeWidth="1.8" strokeDasharray={s.dashed ? "5 3" : undefined} />
                )}
                <text x={74 + (j * 388) / lines.length} y="329" stroke="none" fontSize="11">
                  {s.name.slice(0, Math.floor(60 / lines.length))}
                </text>
              </g>
            );
          })}
      {matrix && (
        <text x="74" y="329" fontSize="12">
          {p.vertical} · {fmt(min)} to {fmt(max)}
        </text>
      )}
      <text transform="translate(16 180) rotate(-90)" textAnchor="middle">
        {matrix ? "Series index" : p.vertical}
      </text>
      <text x="268" y="350" textAnchor="middle">
        {p.horizontal}
      </text>
      {!matrix && !polar && !complex && (
        <g data-crosshair="">
          {cursor != null && cursor >= a && cursor <= b && (
            <>
              <line x1={X(cursor)} x2={X(cursor)} y1="66" y2="290" stroke="#526074" strokeDasharray="4 3" />
              <text x="460" y="60" textAnchor="end" fontSize="12">
                {fmt(cursor)} · {lines.map((q) => fmt(interpolate(q, cursor))).join(" / ")}
              </text>
            </>
          )}
          <rect
            x="74"
            y="66"
            width="388"
            height="224"
            fill="transparent"
            onPointerLeave={() => move()}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              move(a + ((b - a) * (e.clientX - box.left)) / box.width);
            }}
          />
        </g>
      )}
    </g>
  );
}

import { calculateField, calculations, type Samples, type Calculation } from "./scientific-plot.js";
export function FieldLab({
  fields,
  apply,
  reset,
  active,
}: {
  fields: Samples[];
  apply: (f: ReturnType<typeof calculateField>) => void;
  reset: () => void;
  active?: string;
}) {
  const [first, select] = useState(0),
    [second, other] = useState(0),
    [op, method] = useState<Calculation>(calculations[0]),
    [constant, scale] = useState("1");
  const [error, warn] = useState("");
  const a = fields[first] ?? fields[0],
    b = fields[second] ?? fields[0];
  if (!a) return null;
  return (
    <details style={{ fontSize: 12, paddingBlock: 6 }}>
      <summary style={{ cursor: "pointer" }}>Field calculator{active ? " · " + active : ""}</summary>
      <div style={{ display: "grid", gap: 6, gridTemplateColumns: "minmax(0,1fr)", marginTop: 8 }}>
        {["A", "B"].map(
          (key, i) =>
            (!i || op.includes("B")) && (
              <label key={key}>
                {key}
                <select
                  style={{ width: "100%" }}
                  aria-label={"Operand " + key}
                  value={i ? second : first}
                  onChange={(e) => (i ? other : select)(+e.target.value)}
                >
                  {fields.map((f, j) => (
                    <option value={j} key={j}>
                      {f.name} ({f.unit})
                    </option>
                  ))}
                </select>
              </label>
            ),
        )}
        <select aria-label="Field operation" value={op} onChange={(e) => method(e.target.value as Calculation)}>
          {calculations.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        {op.includes("constant") && (
          <label>
            Constant ({op.includes("−") ? a.unit : "dimensionless"})
            <input
              aria-label="Field constant"
              type="number"
              step="any"
              value={constant}
              onChange={(e) => scale(e.target.value)}
            />
          </label>
        )}
        <small>Pointwise on the display samples. The original solve stays unchanged.</small>
        {error && <span role="alert">{error}</span>}
        <button
          type="button"
          disabled={op.includes("constant") && !constant}
          onClick={() => {
            try {
              apply(calculateField(a, op, b, Number(constant)));
              warn("");
            } catch (e) {
              warn((e as Error).message);
            }
          }}
        >
          Show derived field
        </button>
        {active && (
          <button
            type="button"
            onClick={() => {
              reset();
              warn("");
            }}
          >
            Restore original field
          </button>
        )}
      </div>
    </details>
  );
}
