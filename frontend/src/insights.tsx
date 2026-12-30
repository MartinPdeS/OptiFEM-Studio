import { ScientificPlot } from "../vendor/scientific-studio/plots";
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
  const series = useMemo(() => [{
    name: "Probe",
    x: samples.map((_, i) => duration * i / Math.max(1, samples.length - 1)),
    y: samples.map(row => row[index]),
  }], [samples, index, duration]);
  return (
    <div style={{height:220}} data-help="Select a sample to seek playback. The marker follows the current frame.">
      <ScientificPlot accessibleName="Point probe over time" horizontal="Time (ns)" vertical={"Value ("+unit+")"}
        filename="probe-history" series={series} cursor={frame} onSelect={sample=>seek(sample.index)}/>
    </div>
  );
}
