import { ViewportToolbar } from "../vendor/scientific-studio/components";
import { useLayoutEffect, useMemo, useRef, useState, useId } from "react";
import { StudioCamera } from "../vendor/scientific-renderer";
import { SceneView, type SceneData } from "./SceneView";
import { palettes, crossing } from "./fieldScale";
import type { Vec } from "./solid";
import { numeric } from "./model";
import type { Point } from "./model";
import type { Layer, Scale } from "../vendor/scientific-renderer";

type Samples = (number | null)[];
export type FieldMapData = {
  x: number[];
  y: number[];
  z: Samples[];
  unit: string;
  phase?: boolean;
  bounds: [Point, Point];
  mesh?: Point[][];
  outlines?: ({ radius: number } | { center: number; width: number; height: number })[];
  cut?: { x?: number; y?: number };
  segment?: Point[];
  colors?: string[];
  limits?: number[];
  contours?: number;
  surface?: boolean;
};
export type Curve = { x: number[]; y: Samples; name: string };
export type ProfileData = { horizontal: string; vertical: string; curves: Curve[] };

function usePlotSize(surface = false) {
  const ref = useRef<HTMLDivElement>(null);
  const [[w, h], resize] = useState([640, 360]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) resize([width, height]);
    });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [surface]);
  return { ref, w, h };
}
const ticks = [0, 0.25, 0.5, 0.75, 1];
export function Profile({ profile, reference = [] }: { profile: ProfileData; reference?: Curve[] }) {
  const { ref, w, h } = usePlotSize();
  const curves = [...profile.curves, ...reference];
  const x = curves.flatMap((c) => c.x),
    y = curves.flatMap((c) => c.y).filter((v): v is number => v !== null && Number.isFinite(v));
  const left = Math.min(...x),
    right = Math.max(...x),
    low = Math.min(...y),
    high = Math.max(...y);
  const X = (x: number) => 72 + ((w - 92) * (x - left)) / (right - left || 1),
    Y = (y: number) => h - 38 - (h - 64) * (high > low ? (y - low) / (high - low) : 0.5);
  return (
    <div ref={ref} className="chart profile-plot">
      <svg viewBox={`0 0 ${w} ${h}`} fill="currentColor" fontSize="11">
        <text x="5" y="13">
          {profile.vertical}
        </text>
        <text x={w / 2} y={h - 3}>
          {profile.horizontal}
        </text>
        {ticks.map((t) => {
          const a = left + t * (right - left),
            b = low + t * (high - low);
          return (
            <g key={t}>
              <path stroke="currentColor" opacity=".14" d={`M${X(a)},26V${h - 38}M72,${Y(b)}H${w - 20}`} />
              <text x={X(a)} y={h - 21} textAnchor="middle">
                {numeric(a)}
              </text>
              {high > low || t === 0.5 ? (
                <text x={66} y={Y(b) + 4} textAnchor="end">
                  {numeric(b)}
                </text>
              ) : null}
            </g>
          );
        })}
        {curves.map((c, i) => {
          const color = ["#429ce2", "#e48a42", "#47bda7", "#bf83ec"][i % 4];
          const points = c.y
            .map((v, j) =>
              v === null || !Number.isFinite(v) ? "" : (!j || c.y[j - 1] === null ? "M" : "L") + X(c.x[j]) + "," + Y(v),
            )
            .join("");
          return (
            <g key={i} fill={color}>
              {i < profile.curves.length && (
                <text x={w - 12 - i * 110} y="14" textAnchor="end">
                  {c.name}
                </text>
              )}
              <path
                d={points}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeDasharray={i >= profile.curves.length ? "5 4" : undefined}
              />
              {c.y.map((v, j) =>
                v === null ? null : (
                  <circle key={j} cx={X(c.x[j])} cy={Y(v)} r="5" fill="transparent">
                    <title>{c.name + " · " + numeric(c.x[j]) + " · " + numeric(v) + " " + profile.vertical}</title>
                  </circle>
                ),
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function FieldMap({ field, click, cameraTools }: { cameraTools?: React.ReactNode; field: FieldMapData; click?: (p: { x: number; y: number }) => void }) {
  const { ref, w, h } = usePlotSize(!!field.surface),
    id = useId();
  const [rig] = useState(() => new StudioCamera("iso"));
  useLayoutEffect(() => rig.dispose, [rig]);
  const {
    x,
    y,
    z,
    unit,
    bounds: [[xmin, ymin], [xmax, ymax]],
  } = field;
  const nx = x.length,
    ny = y.length,
    dx = xmax - xmin,
    dy = ymax - ymin;
  const plot = useMemo(() => {
    let min = Infinity,
      max = -Infinity;
    for (const row of z)
      for (const v of row)
        if (v !== null && Number.isFinite(v)) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
    const signed = min < 0 && !unit.startsWith("log");
    const colors = field.colors ?? (field.phase ? palettes.Phase : signed ? palettes.Balance : palettes.Viridis);
    if (field.limits) [min, max] = field.limits;
    else if (field.phase) {
      min = -Math.PI;
      max = Math.PI;
    } else if (signed) {
      max = Math.max(-min, max);
      min = -max;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      min = 0;
      max = 1;
    }
    const scale: Scale = { stops: colors.map((c, i) => [i / (colors.length - 1), c]), min, max, unit, log: false };
    const canvas = document.createElement("canvas");
    canvas.width = nx;
    canvas.height = ny;
    const ctx = canvas.getContext("2d")!,
      image = ctx.createImageData(nx, ny);
    const rgb = colors.map((c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)));
    const points: Vec[] = [],
      triangles: number[][] = [],
      values: number[] = [],
      lines: Vec[] = [];
    const height = Math.max(dx, dy) * 0.44;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const v = z[j][i] ?? NaN;
        const t = max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0.5;
        const n = j * nx + i;
        values.push(v);
        points.push([x[i], y[j], height * (t - 0.5)]);
        if (!Number.isFinite(v)) continue;
        const q = t * (colors.length - 1),
          a = Math.floor(q),
          b = Math.ceil(q);
        const offset = 4 * ((ny - 1 - j) * nx + i);
        for (let k = 0; k < 3; k++) image.data[offset + k] = rgb[a][k] + (q - a) * (rgb[b][k] - rgb[a][k]);
        image.data[offset + 3] = 255;
        if (i && j)
          for (const tri of [
            [n - nx - 1, n - 1, n],
            [n - nx - 1, n, n - nx],
          ]) {
            if (!tri.every((k) => Number.isFinite(values[k]))) continue;
            if (field.surface) triangles.push(tri);
            if (field.contours && max > min) {
              const samples = tri.map((k) => values[k]);
              const step = (max - min) / (field.contours + 1);
              for (
                let m = Math.max(1, Math.ceil((Math.min(...samples) - min) / step));
                m <= field.contours && min + m * step <= Math.max(...samples);
                m++
              ) {
                const cut = crossing(
                  tri.map((k) => points[k]),
                  samples,
                  min + m * step,
                );
                if (cut.length === 2) lines.push(cut[0] as Vec, cut[1] as Vec, [NaN, NaN, NaN]);
              }
            }
          }
      }
    ctx.putImageData(image, 0, 0);
    const data: Layer[] = [{ type: "surface", points, triangles, intensity: values, scale }];
    if (lines.length) data.push({ type: "lines", points: lines, line: { color: "#ffffff", width: 1 } });
    const scene: SceneData = {
      domain: [dx, dy, height],
      heightMap: true,
      ink: "#889bad",
      grid: false,
      marks: [],
      data,
    };
    return { src: canvas.toDataURL(), lines, scene, colors, min, max };
  }, [field]);
  const k = Math.max(0.001, Math.min((w - 165) / dx, (h - 54) / dy));
  const left = (w - 50 - dx * k) / 2,
    top = (h - 24 - dy * k) / 2;
  const X = (x: number) => left + k * (x - xmin),
    Y = (y: number) => top + k * (ymax - y);
  const [hover, setHover] = useState("");
  const location = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - rect.left) * nx) / rect.width),
      j = ny - 1 - Math.floor(((e.clientY - rect.top) * ny) / rect.height);
    const v = z[j]?.[i];
    return v != null && Number.isFinite(v) ? { x: x[i], y: y[j], v } : null;
  };
  if (field.surface) return <>
    {cameraTools && <ViewportToolbar focus={key=>rig.focus(key)}>{cameraTools}</ViewportToolbar>}
    <SceneView fig={plot.scene} rig={rig} />
  </>;
  return (
    <div ref={ref} className="chart field-map">
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} fill="currentColor" fontSize="11" fontFamily="system-ui">
        <defs>
          <linearGradient id={id} x2="0" y1="100%" y2="0">
            {plot.colors.map((c, i) => (
              <stop key={i} offset={i / (plot.colors.length - 1)} stopColor={c} />
            ))}
          </linearGradient>
          <clipPath id={id + "clip"}>
            <rect x={left} y={top} width={dx * k} height={dy * k} />
          </clipPath>
        </defs>
        <image
          href={plot.src}
          x={left}
          y={top}
          width={dx * k}
          height={dy * k}
          preserveAspectRatio="none"
          style={{ imageRendering: "pixelated", cursor: click ? "crosshair" : "default" }}
          onClick={(e) => {
            const p = location(e);
            if (p) click?.({ x: p.x, y: p.y });
          }}
          onMouseMove={(e) => {
            const p = location(e);
            setHover(p ? [p.x, p.y].map((n) => numeric(n)).join(", ") + " µm · " + numeric(p.v) + " " + unit : "");
          }}
          onMouseLeave={() => setHover("")}
        />
        <g clipPath={`url(#${id}clip)`} pointerEvents="none" fill="none" stroke="white">
          {field.mesh && (
            <path
              opacity=".45"
              strokeWidth=".6"
              d={field.mesh.map((tri) => "M" + tri.map(([a, b]) => X(a) + "," + Y(b)).join("L")).join("")}
            />
          )}
          {field.outlines?.map((shape, i) =>
            "radius" in shape ? (
              <circle key={i} cx={X(0)} cy={Y(0)} r={k * shape.radius} />
            ) : (
              <rect
                key={i}
                x={X(shape.center - shape.width / 2)}
                y={Y(shape.height / 2)}
                width={k * shape.width}
                height={k * shape.height}
              />
            ),
          )}
          {field.cut && (
            <path
              strokeDasharray="3 3"
              d={field.cut.x !== undefined ? `M${X(field.cut.x)},0V${h}` : `M0,${Y(field.cut.y!)}H${w}`}
            />
          )}
          {field.segment && (
            <polyline
              stroke="#f09538"
              strokeWidth="3"
              points={field.segment.map(([a, b]) => X(a) + "," + Y(b)).join(" ")}
            />
          )}
          <path
            opacity=".75"
            d={plot.lines.map(([a, b], i) => (i % 3 === 2 ? "" : (i % 3 ? "L" : "M") + X(a) + "," + Y(b))).join("")}
          />
        </g>
        <rect x={w - 90} y={top} width="12" height={dy * k} fill={`url(#${id})`} />
        <text x={w - 65} y={top - 5} textAnchor="middle">
          {unit}
        </text>
        {ticks.map((t) => (
          <g key={t}>
            <text x={left + t * dx * k} y={top + dy * k + 16} textAnchor="middle">
              {numeric(xmin + dx * t)}
            </text>
            <text x={left - 6} y={top + (1 - t) * dy * k + 4} textAnchor="end">
              {numeric(ymin + dy * t)}
            </text>
            <text x={w - 73} y={top + (1 - t) * dy * k + 4}>
              {numeric(plot.min + t * (plot.max - plot.min))}
            </text>
          </g>
        ))}
        <text x={left + (dx * k) / 2} y={top + dy * k + 32}>
          x (µm)
        </text>
        <text x={left - 5} y={top - 5} textAnchor="end">
          y (µm)
        </text>
      </svg>
      {hover && (
        <output className="field-tip" style={{ top: 0, left: 0 }}>
          {hover}
        </output>
      )}
    </div>
  );
}
