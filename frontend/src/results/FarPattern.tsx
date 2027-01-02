import { formatQuantity } from "../quantities";
import { Vector3 } from "three";
import { useLayoutEffect, useRef, useState } from "react";
import { mountViewport, captureScene } from "../../vendor/scientific-renderer";
import { palettes } from "../fieldScale";
import { ResultSlot } from "../ResultsPanel";
import { download, numeric } from "../model";
import type { VolumeResult, Vec } from "../solid";

export function FarPattern({
  name,
  rows,
  angles,
  elliptical,
}: {
  name: string;
  elliptical: boolean;
  angles?: Vec;
  rows: NonNullable<VolumeResult["farField"]>;
}) {
  const [a, e] = (angles ?? [0, 0, 0]).map((v) => (v * Math.PI) / 180);
  const direction = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
  const peak = Math.max(...rows.map((row) => row[3]));
  const n = Math.sqrt(rows.length / 2);
  const target = useRef<HTMLDivElement>(null);
  const drawable = peak > 0 && Number.isInteger(n) && n >= 2;
  const [root, setRoot] = useState(false);
  const [selected, select] = useState(0);
  const integrated = rows.reduce((s, r) => s + r[3] * r[4], 0);
  useLayoutEffect(() => {
    if (!drawable || !target.current) return;
    const plot = mountViewport(target.current, { size: 1.75, label: "3D differential scattering" });
    const radius = (value: number) => (root ? Math.sqrt(value / peak) : value / peak);
    const points = rows.map(([x, y, z, value]) => [x, y, z].map((c) => c * radius(value)) as Vec);
    // Each polar quadrature ring has 2n directions. Only azimuth is periodic.
    const triangles: Vec[] = [];
    for (let i = 0; i < n - 1; i++)
      for (let j = 0; j < 2 * n; j++) {
        const a = i * 2 * n + j,
          b = i * 2 * n + ((j + 1) % (2 * n));
        triangles.push([a, b, a + 2 * n], [b, b + 2 * n, a + 2 * n]);
      }
    // Close the two unsampled polar caps with ring means for display only.
    // Probe and integrate the measured directions exclusively.
    const intensity = rows.map((r) => r[3]);
    for (const start of [0, rows.length - 2 * n]) {
      const ring = rows.slice(start, start + 2 * n);
      const pole = new Vector3();
      ring.forEach((r) => pole.add(new Vector3(r[0], r[1], r[2])));
      const mean = ring.reduce((s, r) => s + r[3], 0) / ring.length;
      const end = points.length;
      points.push(pole.normalize().multiplyScalar(radius(mean)).toArray());
      intensity.push(mean);
      for (let j = 0; j < 2 * n; j++) triangles.push([start + j, start + ((j + 1) % (2 * n)), end]);
    }
    const lut = palettes.Inferno;
    plot.add(
      {
        type: "surface",
        points,
        triangles,
        intensity,
        scale: {
          min: 0,
          max: peak,
          unit: "µm²/sr",
          log: false,
          stops: lut.map((c, i) => [i / (lut.length - 1), c]),
        },
      },
      [2, 2, 2],
    );
    plot.add(
      {
        type: "lines",
        points: [[0, 0, 0], direction.map((c) => c * 1.12) as Vec],
        line: { color: "#48b6bf", width: 1 },
      },
      [2, 2, 2],
    );
    plot.draw();
    const hover = (event: PointerEvent) => {
      if (event.buttons) return;
      const rect = plot.canvas.getBoundingClientRect();
      let nearest = Infinity,
        index = 0;
      const probe = new Vector3();
      points.forEach((point, i) => {
        if (i >= rows.length) return;
        probe.set(...point).project(plot.camera);
        const dx = ((probe.x + 1) * rect.width) / 2 - event.clientX + rect.left;
        const dy = ((1 - probe.y) * rect.height) / 2 - event.clientY + rect.top;
        const distance = dx * dx + dy * dy;
        if (distance < nearest) {
          nearest = distance;
          index = i;
        }
      });
      select(index);
    };
    plot.canvas.addEventListener("pointermove", hover);
    return () => {
      plot.canvas.removeEventListener("pointermove", hover);
      plot.dispose();
    };
  }, [drawable, rows, root, peak, n, a, e]);
  const sample = rows[selected] ?? rows[0];
  return (
    <>
      <div className="far-scene" role="region" aria-label="Far-field radiation pattern">
        {drawable ? (
          <div ref={target} className="far-surface" />
        ) : (
          <p>
            {peak === 0
              ? "No scattered power in the sampled directions."
              : "This sampling grid supports angular data only."}
          </p>
        )}
      </div>
      <ResultSlot name="field">
        {drawable && (
          <label className="far-radius">
            Radius mapping
            <select
              aria-label="Radius mapping"
              value={root ? "sqrt" : "linear"}
              onChange={(event) => setRoot(event.target.value === "sqrt")}
            >
              <option value="linear">Radius ∝ dσ/dΩ</option>
              <option value="sqrt">Radius ∝ √(dσ/dΩ)</option>
            </select>
          </label>
        )}
        <section className="result-readout far-readout">
          <strong>Differential scattering</strong>
          <div className="range-summary">
            <span
              className="range-gradient"
              style={{ background: "linear-gradient(90deg," + palettes.Inferno.join(",") + ")" }}
            />
            <span>
              <span>0</span>
              <span>{formatQuantity(peak, "µm²/sr", 4)}</span>
            </span>
          </div>
          <div>
            Integrated scattering <b>{formatQuantity(integrated, "µm²", 4)}</b>
          </div>
          <small>{rows.length} directions · Cyan marks incidence</small>
          {drawable && (
            <>
              <div>
                Nearest sample <b>{formatQuantity(sample[3], "µm²/sr", 4)}</b>
              </div>
              <small>
                Direction (
                {sample
                  .slice(0, 3)
                  .map((v) => numeric(v, 3))
                  .join(", ")}
                ) · Polar caps interpolated
              </small>
            </>
          )}
        </section>
        {drawable && n % 2 === 0 && (
          <section className="result-readout far-cuts">
            <strong>Angular cuts · Linear radius</strong>
            <svg
              role="img"
              aria-label="Differential scattering in electric and magnetic planes"
              viewBox="0 0 260 218"
              style={{ width: "100%" }}
            >
              {[30, 60, 90].map((r) => (
                <circle key={r} cx="130" cy="109" r={r} fill="none" stroke="currentColor" opacity=".24" />
              ))}
              <path d="M40 109h180 M130 19v180" stroke="currentColor" opacity=".3" />
              <g fontSize="11" fill="currentColor" textAnchor="middle">
                <text x="237" y="113">
                  0°
                </text>
                <text x="19" y="113">
                  180°
                </text>
                <text x="130" y="13">
                  90°
                </text>
                <text x="130" y="213">
                  270°
                </text>
              </g>
              {[0, n / 2].map((offset, i) => {
                const pairs = Array.from({ length: n }, (_, j) => [
                  rows[2 * n * j + offset],
                  rows[2 * n * j + offset + n],
                ]);
                const points = [
                  ...pairs.map((pair) => pair[0]),
                  ...pairs.reverse().map((pair) => pair[1]),
                ].map((row, j) => {
                  const c = Math.max(
                    -1,
                    Math.min(1, row[0] * direction[0] + row[1] * direction[1] + row[2] * direction[2]),
                  );
                  const radius = peak ? (90 * row[3]) / peak : 0;
                  return [130 + radius * c, 109 + (j < n ? -1 : 1) * radius * Math.sqrt(1 - c * c)].join(",");
                });
                return (
                  <polygon
                    key={offset}
                    points={points.join(" ")}
                    fill="none"
                    stroke={i ? "#48b6bf" : "#ad8df4"}
                    strokeWidth="2"
                  >
                    <title>{elliptical ? (i ? "90° cut" : "0° cut") : i ? "H plane" : "E plane"}</title>
                  </polygon>
                );
              })}
            </svg>
            <p>
              <span style={{ color: "#ad8df4" }}>{elliptical ? "0° cut" : "E plane"}</span> ·{" "}
              <span style={{ color: "#48b6bf" }}>{elliptical ? "90° cut" : "H plane"}</span> · 0° forward
              <br />
              Outer ring {formatQuantity(peak, "µm²/sr", 4)}
            </p>
          </section>
        )}
      </ResultSlot>
      <ResultSlot name="export">
        <div className="result-files">
          <strong>Far field</strong>
          {drawable && (
            <button
              onClick={() => {
                const canvas = target.current?.querySelector("canvas");
                if (!canvas) return;
                const a = document.createElement("a");
                const plot = captureScene(canvas, 2200);
                const output = document.createElement("canvas");
                output.width = plot.width;
                output.height = plot.height + 200;
                const ctx = output.getContext("2d")!;
                ctx.fillStyle = "#101927";
                ctx.fillRect(0, 0, output.width, output.height);
                ctx.drawImage(plot, 0, 70);
                ctx.fillStyle = "#e5f1ff";
                ctx.font = "36px system-ui";
                ctx.fillText(
                  "Differential scattering · radius ∝ " + (root ? "√(dσ/dΩ)" : "dσ/dΩ"),
                  32,
                  48,
                  output.width - 64,
                );
                ctx.fillText(
                  "0 – " +
                    numeric(peak, 4) +
                    " µm²/sr · ∫ dσ = " +
                    numeric(integrated, 4) +
                    " µm² · " +
                    rows.length +
                    " samples",
                  32,
                  output.height - 34,
                  output.width - 64,
                );
                const gradient = ctx.createLinearGradient(32, 0, output.width - 32, 0);
                palettes.Inferno.forEach((color, i, colors) =>
                  gradient.addColorStop(i / (colors.length - 1), color),
                );
                ctx.fillStyle = gradient;
                ctx.fillRect(32, output.height - 116, output.width - 64, 18);
                a.href = output.toDataURL();
                a.download = "far-field.png";
                a.click();
              }}
            >
              Far-field image <span>PNG</span>
            </button>
          )}
          <button
            onClick={() =>
              download(
                ["sx,sy,sz,differential_um2_per_sr,weight_sr", ...rows.map((row) => row.join(","))].join(
                  "\n",
                ),
                name + "-far-field.csv",
              )
            }
          >
            Angular data <span>CSV</span>
          </button>
        </div>
      </ResultSlot>
    </>
  );
}
