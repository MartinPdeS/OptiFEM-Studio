import { useLayoutEffect, useRef } from "react";
import { Vector3 } from "three";
import { FieldRaster } from "./fieldRaster";
import { crossing, levels } from "./fieldScale";
import type { volumeFigure } from "./volumeView";
import type { Vec } from "./solid";
import { numeric } from "./model";

export function SectionMap({
  domain,
  figure,
  axis,
  normal,
  probes,
  place,
  overlay,
  meshOpacity,
  meshColor,
  contours, intervals,
  log,
}: {
  domain: Vec;
  figure: ReturnType<typeof volumeFigure>;
  axis: number;
  normal?: Vec;
  probes: Vec[];
  place?: (point: Vec) => void;
  overlay: boolean;
  meshOpacity?: number;
  meshColor?: string;
  contours?: boolean; intervals?:number;
  log: boolean;
}) {
  const panel = useRef<HTMLCanvasElement>(null);
  const gpu = useRef<FieldRaster | null>(null);
  useLayoutEffect(
    () => () => {
      gpu.current?.dispose();
      gpu.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    const canvas = panel.current!,
      ctx = canvas.getContext("2d")!;
    const { cut, palette, bottom, top, plane } = figure;
    if (!cut) return;
    const { vertices, triangles, intensity, wire } = cut;
    const n = normal ? new Vector3(...normal) : new Vector3().setComponent(axis, 1);
    const u = new Vector3(0, 0, 1);
    if (Math.abs(n.z) > 0.95) u.set(0, 1, 0);
    u.cross(n).normalize();
    const v = n.clone().cross(u);
    const project = (p: Vec) => [u.dot(new Vector3(...p)), v.dot(new Vector3(...p))];
    const xy = vertices.map(project);
    const samples = triangles.map((tri) => tri.map((i) => intensity[i]));
    const lines = contours ? levels(bottom, top, log,figure.scaleFactor, intervals) : [];
    // Fit the projected domain once per orientation, independent of the moving cut.
    const size = [u, v].map((direction) =>
      domain.reduce((sum, length, i) => sum + Math.abs(direction.getComponent(i)) * length / 2, 0),
    );
    const resize = new ResizeObserver(() => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        dpr = Math.min(devicePixelRatio, 2);
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.scale(dpr, dpr);
      ctx.fillStyle = getComputedStyle(canvas).color;
      ctx.font = "12px system-ui";
      if (!triangles.length) {
        ctx.fillText("No intersection", 14, h / 2);
        canvas.onclick = null;
        return;
      }
      const scale = Math.max(0.001, Math.min((w - 36) / (2 * size[0]), (h - Math.min(114,h*.44)) / (2 * size[1])));
      const pixel = ([x, y]: number[]) => [w / 2 + x * scale, h / 2 - y * scale];
      const points = xy.map(pixel);
      gpu.current ??= new FieldRaster();
      gpu.current.draw(ctx, w, h, points, triangles, samples, palette, bottom, top, log,figure.scaleFactor);
      if (overlay) {
        ctx.beginPath();
        let start = true;
        for (const p of wire) {
          if (!Number.isFinite(p[0])) {
            start = true;
            continue;
          }
          const [x, y] = pixel(project(p));
          if (start) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
          start = false;
        }
        ctx.lineWidth = 0.65;
        ctx.strokeStyle = (meshColor ?? "#d2e6fa") + Math.round(255*(meshOpacity ?? .55)).toString(16).padStart(2,"0");
        ctx.stroke();
      }
      if (lines.length) {
        ctx.beginPath();
        triangles.forEach((tri, i) => {
          const s = samples[i],
            min = Math.min(...s),
            max = Math.max(...s);
          for (const level of lines) {
            if (min >= level || max < level) continue;
            const [a, b] = crossing(
              tri.map((j) => points[j]),
              s,
              level,
            );
            if (b) {
              ctx.moveTo(a[0], a[1]);
              ctx.lineTo(b[0], b[1]);
            }
          }
        });
        ctx.strokeStyle = "#ffffffbf";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillText((normal ? "Oblique" : "XYZ"[axis]) + " · " + numeric(plane) + " µm", 16, 27);
      const length = 10 ** Math.floor(Math.log10((w * 0.32) / scale));
      ctx.fillRect(16, h - 32, length * scale, 2);
      ctx.fillText(numeric(length) + " µm", 16, h - 40);
      ctx.textAlign = "center";
      probes.forEach((p, i) => {
        if (Math.abs(n.dot(new Vector3(...p)) - plane) * scale > 1) return;
        const [x, y] = pixel(project(p));
        ctx.fillStyle = "#ffcb63";
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = "#10192a";
        ctx.fillText(String(i + 1), x, y + 4);
      });
      canvas.onclick = (event) => {
        if (!place) return;
        const x = event.offsetX,
          y = event.offsetY;
        const inside = triangles.some((tri) => {
          const edges = tri.map((id, j) => {
            const a = points[id],
              b = points[tri[(j + 1) % 3]];
            return (x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0]);
          });
          return Math.min(...edges) >= 0 || Math.max(...edges) <= 0;
        });
        if (inside)
          place(
            n
              .clone()
              .multiplyScalar(plane)
              .addScaledVector(u, (x - w / 2) / scale)
              .addScaledVector(v, (h / 2 - y) / scale)
              .toArray(),
          );
      };
    });
    resize.observe(canvas);
    return () => {
      resize.disconnect();
      canvas.onclick = null;
    };
  }, [domain, figure, axis, normal, probes, place, overlay, meshOpacity, meshColor, contours, intervals, log]);
  return (
    <div>
      <canvas
        className="cut-map"
        ref={panel}
        aria-label="Linked section"
        style={{ cursor: place ? "crosshair" : "default" }}
      />
    </div>
  );
}
