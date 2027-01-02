import { profileOptions } from "./plotOptions";
import { useLayoutEffect, useMemo, useState, useRef } from "react";
import * as T from "three";
import type { mountViewport } from "../vendor/scientific-renderer";
import { ScientificPlot } from "../vendor/scientific-plot/plots";
import { apertureArea } from "./waveLayers";
import { opticalProfile } from "../vendor/scientific-plot/measurements";
import { displayField, interpolate, locate, section } from "./tetra";
import { powerFlow, projectField, modeSummary } from "./results/electromagnetics";
import type { Vec, VolumeResult } from "./solid";
import { volumeFrame } from "./publication";
import { formatQuantity } from "./quantities";

type Props = {
  collapsed: boolean;
  source: string;
  view: ReturnType<typeof mountViewport>;
  result: VolumeResult;
  rows: number[][];
  size: Vec;
  axis: number;
  offset: number;
};

export function OpticalProbe({ collapsed, source, view, result, rows, size, axis, offset }: Props) {
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  const [line, setLine] = useState<Vec[]>(() =>
    [-0.5, 0.5].map((t) => {
      const point: Vec = [0, 0, 0];
      point[u] = t * size[u];
      return point;
    }),
  );
  const drag = useRef<Vec | undefined>(undefined);
  const [position, point] = useState(0.5);
  const [areaMode, measureArea] = useState(false);
  const [aperture, setAperture] = useState<[Vec, Vec]>();
  const [baseline, hold] = useState<{ name: string; x: number[]; y: number[] }>();
  const [resolution, sampling] = useState(0);
  const field = useMemo(
    () =>
      displayField(
        result,
        projectField(result, rows, "|E|", { quantity: "Intensity", axis: "Total", display: "Magnitude" }, 0),
        "material",
      ),
    [result, rows],
  );
  const summary = useMemo(() => modeSummary(result, rows), [rows, result]);
  const profile = useMemo(() => {
    const distance = Math.hypot(...line[1].map((c, k) => (k === axis ? 0 : c - line[0][k])));
    const sample = (t: number) => {
      const p = line[0].map((c, k) => (k === axis ? offset : c + (line[1][k] - c) * t)) as Vec;
      const cell = locate(result, p)?.cell;
      return { p, t, cell, material: cell === undefined ? undefined : result.labels[cell] };
    };
    const count = resolution || 64;
    const samples = [sample(0)];
    // A segment with both endpoints inside one convex tetrahedron is inside
    // that element. Bisect crossings to resolve the piecewise-linear field.
    const add = (a: ReturnType<typeof sample>, b: ReturnType<typeof sample>, depth: number) => {
      if (!resolution && depth < 8 && a.cell !== b.cell) {
        const m = sample((a.t + b.t) / 2);
        add(a, m, depth + 1);
        add(m, b, depth + 1);
      } else samples.push(b);
    };
    for (let i = 1; i <= count; i++) add(samples[samples.length - 1], sample(i / count), 0);
    const points = samples.map((s) => s.p);
    const x = samples.map((s) => s.t * distance);
    const y = points.map((p) => interpolate(result, field.values, p, field.corner));
    const interfaces = samples.flatMap((s, i) => (i && s.material !== samples[i - 1].material ? [i] : []));
    return { points, x, y, interfaces, series: [{ name: source + " |E|²", x, y }], stats: opticalProfile(x, y) };
  }, [line, axis, offset, field, result, source, resolution]);
  const traces = useMemo(() => (baseline ? [...profile.series, baseline] : profile.series), [profile, baseline]);
  const cursor = Math.min(profile.points.length - 1, Math.round(position * (profile.points.length - 1)));
  const marker = useRef<T.Mesh | null>(null);
  const cut = useMemo(
    () => section(result, [], axis, offset, offset === -size[axis] / 2),
    [result, axis, offset, size],
  );
  const plane = useMemo(() => {
    let flux = 0,
      a = 0,
      b = 0,
      re = 0,
      im = 0,
      area = 0,
      paired = 0;
    cut.triangles.forEach(([i, j, k], t) => {
      const [p, q, r] = [cut.vertices[i], cut.vertices[j], cut.vertices[k]];
      const weight = 0.5 * Math.abs((q[u] - p[u]) * (r[v] - p[v]) - (q[v] - p[v]) * (r[u] - p[u]));
      const f = rows[cut.owners[t]];
      if (f.length === 12) flux += weight * powerFlow(f)[axis] * 1e-12;
      area += weight;
      const at = p.map((c, d) => (d === axis ? -size[axis] / 2 : (c + q[d] + r[d]) / 3)) as Vec;
      const hit = locate(result, at);
      if (!hit) return;
      paired += weight;
      const ref = rows[hit.cell];
      for (const d of [u, v]) {
        a += weight * (f[d] ** 2 + f[d + 3] ** 2);
        b += weight * (ref[d] ** 2 + ref[d + 3] ** 2);
        re += weight * (f[d] * ref[d] + f[d + 3] * ref[d + 3]);
        im += weight * (f[d + 3] * ref[d] - f[d] * ref[d + 3]);
      }
    });
    return { flux, overlap: a * b > 0 && paired >= 0.999 * area ? (re * re + im * im) / (a * b) : undefined };
  }, [axis, cut, rows, result, size, u, v]);
  const windowFlux = useMemo(() => {
    if (!aperture || !areaMode) return;
    let watts = 0,
      area = 0;
    cut.triangles.forEach((tri, i) => {
      const weight = apertureArea(
        tri.map((id) => cut.vertices[id]),
        aperture[0],
        aperture[1],
        axis,
      );
      if (weight > 0) {
        watts += weight * powerFlow(rows[cut.owners[i]])[axis] * 1e-12;
        area += weight;
      }
    });
    return { watts, area };
  }, [cut, aperture, areaMode, axis, rows]);
  useLayoutEffect(() => {
    if (collapsed || !aperture || !areaMode) return;
    const points = [0, 1, 3, 2].map((n) =>
      new T.Vector3()
        .setComponent(axis, offset)
        .setComponent(u, aperture[n & 1][u])
        .setComponent(v, aperture[n >> 1][v]),
    );
    const box = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(points),
      new T.LineBasicMaterial({ color: 0xffc257, depthTest: false, transparent: true }),
    );
    box.renderOrder = 52;
    view.scene.add(box);
    view.draw();
    return () => {
      view.scene.remove(box);
      box.geometry.dispose();
      box.material.dispose();
      view.draw();
    };
  }, [collapsed, view, axis, offset, aperture, u, v, areaMode]);
  useLayoutEffect(() => {
    if (collapsed) return;
    const path = new T.Line(
      new T.BufferGeometry().setFromPoints(profile.points.map((p) => new T.Vector3(...p))),
      new T.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }),
    );
    const ring = new T.Mesh(
      new T.SphereGeometry(Math.max(...size) * 0.012, 16, 12),
      new T.MeshBasicMaterial({ color: 0x50fff1, depthTest: false, transparent: true }),
    );
    path.renderOrder = 50;
    ring.renderOrder = 51;
    marker.current = ring;
    view.scene.add(path, ring);
    view.draw();
    return () => {
      marker.current = null;
      for (const item of [path, ring]) {
        view.scene.remove(item);
        item.geometry.dispose();
        item.material.dispose();
      }
      view.draw();
    };
  }, [collapsed, view, profile, size]);
  useLayoutEffect(() => {
    marker.current?.position.set(...profile.points[cursor]);
    view.draw();
  }, [collapsed, view, profile, cursor, size]);
  useLayoutEffect(() => {
    if (collapsed) return;
    const canvas = view.canvas;
    const plane = new T.Plane(new T.Vector3().setComponent(axis, 1), -offset);
    const ray = new T.Raycaster();

    const move = (event: PointerEvent) => {
      const start = drag.current;
      if (!start && !event.shiftKey) return;
      const box = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          (2 * (event.clientX - box.left)) / box.width - 1,
          1 - (2 * (event.clientY - box.top)) / box.height,
        ),
        view.camera,
      );
      const target = ray.ray.intersectPlane(plane, new T.Vector3());
      if (!target) return;
      const p = target.toArray().map((n, k) => Math.max(-size[k] / 2, Math.min(size[k] / 2, n))) as Vec;
      if (event.type === "pointerdown") {
        drag.current = p;
        canvas.setPointerCapture(event.pointerId);
        event.stopImmediatePropagation();
      } else if (start && Math.hypot(...start.map((c, k) => c - p[k])) > 1e-6) {
        if (areaMode) {
          setAperture([start, p]);
          return;
        }
        setLine([start, p]);
        point(1);
      } else {
        let best = Infinity,
          index = 0;
        profile.points.forEach((q, i) => {
          const d = Math.hypot(...q.map((c, k) => c - p[k]));
          if (d < best) {
            best = d;
            index = i;
          }
        });
        point(index / (profile.points.length - 1));
      }
    };
    const stop = () => {
      drag.current = undefined;
    };
    canvas.addEventListener("pointerdown", move, true);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("lostpointercapture", stop);
    return () => {
      drag.current = undefined;
      canvas.removeEventListener("pointerdown", move, true);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("lostpointercapture", stop);
    };
  }, [collapsed, axis, offset, size, view, profile, areaMode]);
  const hit = locate(result, profile.points[cursor]);
  const row = hit && rows[hit.cell];
  return (
    <section className="optical-profile" data-collapsed={collapsed}>
      <div className="probe-summary">
        {rows[0].length === 12 && (
          <button
            type="button"
            aria-pressed={areaMode}
            title="Shift-drag a rectangle on the section to integrate signed normal power"
            onClick={() => measureArea(!areaMode)}
          >
            Power area
          </button>
        )}
        <button
          type="button"
          title="Overlay this intensity trace at its original distances along the line"
          onClick={() =>
            hold(
              baseline
                ? undefined
                : {
                    ...profile.series[0],
                    name: "Reference · " + "xyz"[axis] + "=" + offset.toPrecision(4) + " µm",
                  },
            )
          }
        >
          {baseline ? "Clear reference" : "Hold trace"}
        </button>
        <select
          aria-label="Profile sampling"
          value={resolution}
          onChange={(e) => {
            sampling(+e.target.value);
            point(0.5);
          }}
        >
          <option value="0">Mesh adaptive</option>
          {[128, 512, 2048].map((n) => (
            <option key={n} value={n}>
              {n + 1} uniform
            </option>
          ))}
        </select>
        <span>{profile.x.length} samples</span>
        {profile.interfaces.length > 0 && (
          <select
            aria-label="Inspect material boundary"
            value=""
            onChange={(e) => point(+e.target.value / (profile.points.length - 1))}
          >
            <option value="" disabled>
              {profile.interfaces.length} boundaries
            </option>
            {profile.interfaces.map((i) => (
              <option value={i} key={i}>
                ≈ {profile.x[i].toPrecision(4)} µm
              </option>
            ))}
          </select>
        )}
        <b>|E|² {formatQuantity(profile.y[cursor], "V²/m²", 4)}</b>
      </div>
      <div className="probe-chart">
        <ScientificPlot {...profileOptions}
          capturePanel={() => ({
            image: volumeFrame(2400, 1600, true).toDataURL(),
            title: "Wavefield · " + "xyz"[axis] + " = " + offset.toPrecision(4) + " µm",
            metadata: {
              size,
              axis,
              offset,
              source,
              positionUnit: "µm",
              line: [profile.points[0], profile.points[profile.points.length - 1]],
              camera: view.rig.pose,
            },
          })}
          horizontal="Distance (µm)"
          vertical="|E|² (V²/m²)"
          series={traces}
          cursor={cursor}
          onSample={(sample) => {
            if (sample && sample.series === 0) point(sample.index / (profile.points.length - 1));
          }}
          accessibleName="Linked intensity profile"
          filename="optical-line"
        />
      </div>
      <details className="probe-details">
        <summary>Measurements and probe details</summary>
        <div>
          {areaMode && windowFlux && (
            <b>
              Area {windowFlux.area.toPrecision(4)} µm² · Power +{"xyz"[axis]}{" "}
              {formatQuantity(windowFlux.watts, "W", 4)} ·{" "}
            </b>
          )}
          Shift-drag {areaMode ? "rectangle" : "line"} on {"xyz"[axis]} = {offset.toPrecision(3)} µm · Shift-hover to
          inspect · {profile.points[cursor].map((x) => +x.toPrecision(3)).join(", ")} µm
        </div>
        <div>
          {profile.stats?.fwhm != null && <>FWHM {profile.stats.fwhm.toPrecision(3)} µm · </>}
          {profile.stats?.radius != null && <>1/e² radius {profile.stats.radius.toPrecision(3)} µm · </>}
          {profile.stats?.decay != null && <>1/e fall {profile.stats.decay.toPrecision(3)} µm · </>}
          {rows[0].length === 12 && (
            <>
              Flux +{"xyz"[axis]} {formatQuantity(plane.flux, "W", 3)}
            </>
          )}
          {summary.confinement != null && <> · |E|² in solids {(summary.confinement * 100).toFixed(1)}%</>}
          {plane.overlap != null && (
            <span title="Normalized squared transverse E overlap with the negative face, using cell values at triangle centroids. This is a shape comparison, not transmitted power.">
              {" "}
              · E overlap (−{"xyz"[axis]} face) {(100 * plane.overlap).toFixed(1)}%
            </span>
          )}
        </div>
        {row && (
          <div>
            Cell {hit.cell} ·{" "}
            {(row.length === 12 ? ["E", "H"] : ["E"]).map((kind, i) => (
              <span key={kind}>
                {kind} ({i ? "A/m" : "V/m"}) [
                {row
                  .slice(i * 6, i * 6 + 3)
                  .map((r, k) => [+r.toPrecision(3), +row[i * 6 + k + 3].toPrecision(3)].join(" + i "))
                  .join(", ")}
                ]{" "}
              </span>
            ))}
          </div>
        )}
      </details>
    </section>
  );
}
