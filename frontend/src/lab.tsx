import { ResultSlot } from "./ResultsPanel";
import { ViewportToolbar } from "./StudioControls";
import { fieldRange, peakMagnitude } from "./fieldScale";
import { AnimationOptions, type ExportFrames } from "./AnimationOptions";
import { downloadCanvas } from "../vendor/scientific-studio";
import { captureScene } from "../vendor/scientific-renderer";
import { Options } from "./options";
import { ExportMenu } from "./ExportMenu";
import { useEffect, useMemo, useRef, useState } from "react";
import { Project, Result, Point, numeric, download } from "./model";
import { palettes, Reference, Palette } from "./analysis";
import { FieldMap } from "./FieldPlots";

import { FileImage, Film, Printer, Play, Pause } from "lucide-react";

// Rasterize the triangles on an equal-spacing physical grid. No nearest-centroid lookup across interfaces.
function raster(p: Project, data: Result, values: number[], smooth: boolean) {
  const step = Math.max(p.w, p.h) / 224;
  const nx = Math.max(2, Math.round(p.w / step)),
    ny = Math.max(2, Math.round(p.h / step));
  const xs = Array.from({ length: nx }, (_, i) => p.w * ((i + 0.5) / nx - 0.5)),
    ys = Array.from({ length: ny }, (_, i) => p.h * ((i + 0.5) / ny - 0.5));
  const z = ys.map(() => xs.map(() => NaN));
  const nodes = new Float64Array(data.points.length),
    weights = new Float64Array(nodes.length);
  if (smooth)
    data.cells.forEach(([a, b, c], i) => {
      const [x, y] = data.points[a],
        [u, v] = data.points[b],
        [m, n] = data.points[c];
      const area = Math.abs((u - x) * (n - y) - (v - y) * (m - x));
      for (const j of [a, b, c]) {
        weights[j] += area;
        nodes[j] += values[i] * area;
      }
    });
  const range = (a: number, b: number, c: number, n: number, l: number) => [
    Math.max(0, Math.floor((Math.min(a, b, c) / l + 0.5) * n)),
    Math.min(n - 1, Math.ceil((Math.max(a, b, c) / l + 0.5) * n)),
  ];
  data.cells.forEach(([a, b, c], i) => {
    const [x, y] = data.points[a],
      [u, v] = data.points[b],
      [m, n] = data.points[c];
    const [left, right] = range(x, u, m, nx, p.w),
      [bottom, top] = range(y, v, n, ny, p.h);
    const det = (u - x) * (n - y) - (v - y) * (m - x);
    for (let row = bottom; row <= top; row++)
      for (let col = left; col <= right; col++) {
        const r = ((xs[col] - x) * (n - y) - (ys[row] - y) * (m - x)) / det,
          s = ((u - x) * (ys[row] - y) - (v - y) * (xs[col] - x)) / det;
        if (r >= -1e-10 && s >= -1e-10 && r + s <= 1 + 1e-10)
          z[row][col] = smooth
            ? ((1 - r - s) * nodes[a]) / weights[a] + (r * nodes[b]) / weights[b] + (s * nodes[c]) / weights[c]
            : values[i];
      }
  });
  return { x: xs, y: ys, z };
}
export function Lab({
  p,
  data,
  field,
  refRun,
  other = -1,
  vectorField,
  style, frames, animated,
  limits,
  map,
}: {
  p: Project;
  data: Result;
  field: number;
  refRun?: Reference;
  other?: number;
  vectorField?: {value:string;select:(value:string)=>void};
  limits?: [number,number] | null;
  frames?: ExportFrames;
  animated?: boolean;
  style: "Surface"|"Phase"|"Relative";
  map: Palette;
}) {
  const lab = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const preparePrint = () => {
      const element = lab.current;
      if (!element) return;
      // Preserve the screen dimensions of the SVG and WebGL layers.
      element.style.setProperty("--plot-width", element.clientWidth + "px");
      element.style.setProperty("--plot-height", element.clientHeight + "px");
      element.style.setProperty(
        "--print-scale",
        String(Math.min(980 / element.clientWidth, 690 / element.clientHeight)),
      );
    };
    window.addEventListener("beforeprint", preparePrint);
    return () => window.removeEventListener("beforeprint", preparePrint);
  }, []);
  const [zoom, setZoom] = useState(1);
  const [smooth, interpolate] = useState(false);
  const [lines, contour] = useState(false);
  const [phase, rotate] = useState(0),
    [animate, play] = useState(false),
    [freq, speed] = useState(1);
  const surface = style==="Surface", vectors = style==="Phase", delta = style==="Relative";
  const f = data.fields[field],
    mode = Math.max(0, Number(f.name.match(/Mode (\d+)/)?.[1] ?? 1) - 1),
    phasors = data.phasors?.[mode];

  const [low, high] = useMemo(() => fieldRange(f.values), [f]);
  const grid = useMemo(() => {
    if(vectors)return {x:[],y:[],z:[]};
    const g = raster(p, data, f.values, smooth && f.unit!=="rad");
    if (delta && refRun && other >= 0) {
      const ref = raster(p, refRun.data, refRun.data.fields[other].values, smooth);
      const max = peakMagnitude(refRun.data.fields[other].values);
      g.z = g.z.map((row, i) =>
        row.map((v, j) => {
          const a = ref.z[i][j];
          return Math.abs(a) > max * 1e-9 ? (100 * (v - a)) / Math.abs(a) : NaN;
        }),
      );
    }
    return g;
  }, [data, p, f, smooth, refRun, other, vectors, delta]);
  const unit = delta ? "%" : f.unit;
  const fig = useMemo(() => {
    const max = delta ? Math.max(1e-30, ...grid.z.flat().filter(Number.isFinite).map(Math.abs)) : 0;
    const [min, upper] = delta ? [-max, max] : limits ?? [low, high];
    const colors = delta ? ["#215baa", "#eef2f6", "#be3837"] : palettes[map];
    return {...grid,unit,limits:[min,upper],colors,surface,contours:lines?10:0,
      bounds:[[-p.w/2,-p.h/2],[p.w/2,p.h/2]] as [Point,Point]};
  }, [grid, limits, low, high, lines, surface, map, delta, unit, p.w, p.h]);
  const frame = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!animate || !vectors) return;
    const t = setInterval(() => rotate((v) => (v + 12 * freq) % 360), 60);
    return () => clearInterval(t);
  }, [animate, vectors, freq]);
  useEffect(()=>{ if(!vectors) play(false); },[vectors]);
  const component = vectorField?.value ?? "E";
  const offset = component === "E" ? 0 : 6;
  const scale = useMemo(
    () => (vectors && phasors ? phasors : []).reduce((peak,v)=>Math.max(peak, Math.hypot(v[offset], v[offset + 1], v[offset + 3], v[offset + 4])),1e-30),
    [phasors, offset, vectors],
  );
  const [exportError, setExportError] = useState("");
  const exporting = frames && frames.exportIndex !== null;
  const angle = exporting ? 2 * Math.PI * frames.exportIndex! / frames.exportCount : (phase * Math.PI) / 180;
  async function capture(video: boolean) {
    const scene = lab.current?.querySelector<HTMLCanvasElement>(".scene-view canvas");
    if (scene) return captureScene(scene, video ? 1440 : 900);
    const source = frame.current ?? lab.current!.querySelector<SVGSVGElement>(".field-map svg")!;
    const svg = source.cloneNode(true) as SVGSVGElement;
    const canvas = document.createElement("canvas");
    const size = video ? 1440 : 900;
    const {width, height} = svg.viewBox.baseVal;
    canvas.width = Math.max(1, Math.round(size * width / Math.max(width, height)));
    canvas.height = Math.max(1, Math.round(size * height / Math.max(width, height)));
    svg.setAttribute("width", String(canvas.width));
    svg.setAttribute("height", String(canvas.height));
    svg.setAttribute("color", getComputedStyle(source).color);
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await image.decode();
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    return canvas;
  }
  function animation() {
    if (!frame.current || !phasors) return;
    const image = frame.current.cloneNode(true) as SVGSVGElement;
    const paths = image.querySelectorAll("path[data-cell]");
    for (const path of paths) {
      const v = phasors[Number(path.getAttribute("data-cell"))];
      const frames = Array.from({ length: 37 }, (_, step) => {
        const t = (step * Math.PI) / 18;
        const [x, y] = [offset, offset + 1].map(
          (k) => ((v[k] * Math.cos(t) + v[k + 3] * Math.sin(t)) * Math.max(p.w, p.h)) / (20 * scale),
        );
        return (
          "M0 0L" +
          x +
          " " +
          -y +
          "M" +
          (0.7 * x + 0.2 * y) +
          " " +
          (-0.7 * y + 0.2 * x) +
          "L" +
          x +
          " " +
          -y +
          "M" +
          (0.7 * x - 0.2 * y) +
          " " +
          (-0.7 * y - 0.2 * x) +
          "L" +
          x +
          " " +
          -y
        );
      });
      path.setAttribute("transform", path.getAttribute("transform")!.split(" rotate")[0]);
      path.setAttribute("d", frames[0]);
      const motion = document.createElementNS(image.namespaceURI, "animate");
      motion.setAttribute("attributeName", "d");
      motion.setAttribute("dur", 1.8 / freq + "s");
      motion.setAttribute("repeatCount", "indefinite");
      motion.setAttribute("values", frames.join(";"));
      path.appendChild(motion);
    }
    image.querySelector("title")!.textContent = p.name + " · " + component + " transverse field · mode " + (mode + 1);
    download(new XMLSerializer().serializeToString(image), p.name + "-phase.svg");
  }
  async function save() {
    if (vectors && frame.current) {
      download(new XMLSerializer().serializeToString(frame.current), p.name + ".svg");
      return;
    }
    const svg=lab.current?.querySelector(".field-map svg");
    const canvas=lab.current?.querySelector<HTMLCanvasElement>(".scene-view canvas");
    if(svg){
      const clone=svg.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("color","#253449");
      download(new XMLSerializer().serializeToString(clone),p.name+".svg");
    }else if(canvas){
      const width=canvas.width,height=canvas.height;
      const image=document.createElement("canvas");
      image.width=width;image.height=height+46;
      const ctx=image.getContext("2d")!;
      ctx.drawImage(canvas,0,0);
      ctx.fillStyle="#23354c";ctx.font="18px system-ui";
      ctx.fillText(fig.limits.map(n=>numeric(n)).join(" – ")+" "+unit,16,height+30);
      download(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${image.height}"><image width="${width}" height="${image.height}" href="${image.toDataURL()}"/></svg>`,p.name+".svg");
    }
  }
  const exports = <ExportMenu exportIndex={frames?.exportIndex ?? null} exportCount={frames?.exportCount ?? 0}
    cancel={() => frames?.setExportIndex(null)} png={async () => {
      try { downloadCanvas(await capture(true), p.name + "-" + style + ".png"); }
      catch { setExportError("Could not export this plot."); }
    }}>
    {frames && ((vectors && phasors) || (surface && animated)) &&
      <AnimationOptions frames={frames} capture={capture} fail={setExportError} filename={p.name + "-" + style}/>}
    <button onClick={save} data-help="Download the current view as an SVG figure."><FileImage /> SVG</button>
    {vectors && phasors && <button onClick={animation} data-help="Download one repeating cycle at the selected playback speed."><Film /> Animated SVG</button>}
    <button onClick={() => window.print()} data-help="Choose Save as PDF in the browser print dialog."><Printer /> Print / PDF</button>
  </ExportMenu>;
  return (
    <div ref={lab} className="field-lab">
      {vectors && <ViewportToolbar zoom={{value:zoom,set:setZoom,fit:()=>setZoom(1)}}>{exports}</ViewportToolbar>}
      <ResultSlot name="plane" enabled={!delta}><div className="lab-tools">
        {vectors ? (
          <>
            <Options label="Vector field" value={component} onPick={nextValue => vectorField?.select(nextValue)}>
              <option>E</option>
              <option>H</option>
            </Options>
            <button aria-label={animate?"Pause phase":"Play phase"} onClick={() => play(!animate)}>{animate ? <Pause /> : <Play />}</button>
            <input
              type="range"
              min={0}
              max={359}
              aria-label="Phase"
              value={phase}
              onChange={(e) => {play(false);rotate(+e.target.value)}}
            />
            <output>{Math.round(phase)}°</output>
            <select aria-label="Speed" value={freq} onChange={(e) => speed(+e.target.value)}>
              <option value=".5">½×</option>
              <option value="1">1×</option>
              <option value="2">2×</option>
            </select>
          </>
        ) : (
          <>
            <button aria-pressed={smooth} onClick={()=>interpolate(!smooth)} data-help="Average adjacent cells at each node. This can soften jumps at interfaces.">Interpolate</button>
            <button aria-pressed={lines} onClick={()=>contour(!lines)} data-help="Draw lines of equal field value.">Contours</button>
          </>
        )}
        <div className="grow"/>
        {exportError && <span role="alert">{exportError}</span>}
        {delta && exports}
      </div></ResultSlot>
      <small className="field-caption">{vectors
        ? "Mode "+(mode+1)+" · "+component+"⊥ · arrow scale "+numeric(scale)+(component==="E"?" V/m":" A/m")
        : delta ? "100 × (current − reference) / |reference| · masked below 10⁻⁹ of peak" : f.name+" · "+unit}</small>
      {vectors && phasors ? (
        <svg
          className="vector-view"
          xmlns="http://www.w3.org/2000/svg"
          ref={frame}
          viewBox={[-p.w / 2, -p.h / 2, p.w, p.h].map(value=>value/zoom).join(" ")}
        >
          <title>
            {p.name + " · Mode " + (mode + 1) + " · " + component + " · " + phase + "° · " + p.w + " × " + p.h + " µm"}
          </title>
          <rect x={-p.w / 2} y={-p.h / 2} width={p.w} height={p.h} fill="#111e30" />
          <g fill="none" stroke="#68849e" strokeWidth={p.w / 900}>
            {p.items.map((s, i) =>
              s.kind === "rectangle" ? (
                <rect key={i} x={s.x - s.w / 2} y={-s.y - s.h / 2} width={s.w} height={s.h} />
              ) : s.kind === "polygon" ? (
                <polygon
                  key={i}
                  points={s.points.map(([x, y]) => [s.x + x * s.w, -s.y - y * s.h].join(",")).join(" ")}
                />
              ) : (
                <ellipse key={i} cx={s.x} cy={-s.y} rx={s.w / 2} ry={s.h / 2} />
              ),
            )}
          </g>
          {phasors.map((v, i) => {
            if (i % Math.ceil(phasors.length / 600)) return null;
            const [x, y] = [0, 1].map((k) => data.cells[i].reduce((a, j) => a + data.points[j][k] / 3, 0));
            const [u, w] = [offset, offset + 1].map(
              (k) => (v[k] * Math.cos(angle) + v[k + 3] * Math.sin(angle)) / scale,
            );
            const l = (Math.hypot(u, w) * Math.max(p.w, p.h)) / 20;
            return (
              <path
                key={i}
                fill="none"
                data-cell={i}
                stroke="#77e1f4"
                strokeWidth={p.w / 800}
                transform={"translate(" + x + " " + -y + ") rotate(" + (-Math.atan2(w, u) * 180) / Math.PI + ")"}
                d={"M0 0H" + l + "l" + -l * 0.3 + " " + l * 0.2 + "M" + l + " 0l" + -l * 0.3 + " " + -l * 0.2}
              />
            );
          })}
        </svg>
      ) : (
        <FieldMap field={fig} cameraTools={surface && exports} />
      )}
    </div>
  );
}
