import { useMemo } from "react";
import { numeric, triangleArea, type Project, type Result } from "./model";

export function RegionSummary({
  data,
  project,
  region,
  field,
  select,
}: {
  data: Result;
  project: Project;
  region: number;
  field: number;
  select: (region: number) => void;
}) {
  const quantity = data.fields[field];
  const totals = useMemo(() => {
    let area = 0,
      integral = 0;
    for (let i = 0; i < data.cells.length; i++) {
      if (region >= 0 && data.labels[i] !== region) continue;
      const weight = triangleArea(data, i);
      area += weight;
      integral += weight * quantity.values[i];
    }
    return { area, integral };
  }, [data, quantity, region]);

  return (
    <div className="region-summary">
      <div className="row">
        {[-1, ...new Set(data.labels)].map((i) => (
          <button key={i} aria-pressed={i === region} onClick={() => select(i)}>
            {i < 0 ? "Domain" : (project.items[i - 1]?.name ?? "Background")}
          </button>
        ))}
      </div>
      <div className="metric">
        Area <b>{numeric(totals.area)} µm²</b>
      </div>
      <div className="metric">
        Mean{" "}
        <b>
          {totals.area ? numeric(totals.integral / totals.area) : "—"} {quantity.unit}
        </b>
      </div>
      <div className="metric">
        Integral{" "}
        <b>
          {numeric(totals.integral * 1e-12)} ({quantity.unit}) m²
        </b>
      </div>
    </div>
  );
}

export function Trace({
  samples,
  index,
  frame,
  duration,
  unit,
  seek,
}: {
  samples: number[][];
  index: number;
  frame: number;
  duration: number;
  unit: string;
  seek: (i: number) => void;
}) {
  const values = samples.map((row) => row[index]);
  const low = Math.min(...values),
    high = Math.max(...values);
  const x = (i: number) => (i * 240) / (values.length - 1);
  const y = (v: number) => (high === low ? 32 : 60 - (56 * (v - low)) / (high - low));
  return (
    <div className="history-trace" data-help="Probe history over the full study. The marker follows playback.">
      <div className="spread">
        <span>0 – {numeric(duration)} ns</span>
        <span>
          {numeric(low)} – {numeric(high)} {unit}
        </span>
      </div>
      <svg
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          seek(
            Math.round(
              Math.min(1, Math.max(0, (((event.clientX - rect.left) * 248) / rect.width - 4) / 240)) *
                (values.length - 1),
            ),
          );
        }}
        viewBox="-4 0 248 66"
        role="img"
        aria-label="Point probe over time"
      >
        <path d="M0 4H240M0 32H240M0 60H240" stroke="var(--line)" />
        <polyline
          points={values.map((v, i) => x(i) + "," + y(v)).join(" ")}
          fill="none"
          stroke="var(--blue)"
          strokeWidth={2}
        />
        <path d={"M" + x(frame) + " 0v64"} stroke="var(--mute)" strokeDasharray="3 3" />
        <circle cx={x(frame)} cy={y(values[frame])} r={3.5} fill="var(--blue)" />
      </svg>
    </div>
  );
}
