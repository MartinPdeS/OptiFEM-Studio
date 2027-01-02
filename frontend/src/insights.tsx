import { profileOptions } from "./plotOptions";
import { formatIntegral, formatQuantity } from "./quantities";
import { ScientificPlot } from "../vendor/scientific-plot/plots";
import { useLayoutEffect, useMemo, useRef } from "react";
import { triangleArea, type Project, type Result } from "./model";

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

  const selected = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const button = selected.current;
    const list = button?.parentElement;
    if (!button || !list) return;
    const top = button.offsetTop;
    if (top < list.scrollTop || top + button.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = top;
  }, [region, data.labels]);
  const name = region < 0 ? "Domain" : project.items[region - 1]?.name ?? "Background";
  return (
    <div className="region-summary">
      <div className="integral-regions" role="group" aria-label="Integration region">
        {[-1, ...new Set(data.labels)].map((i) => (
          <button type="button" key={i} ref={i === region ? selected : undefined}
            aria-pressed={i === region} onClick={() => select(i)}>
            {i < 0 ? "Domain" : (project.items[i - 1]?.name ?? "Background")}
          </button>
        ))}
      </div>
      <div className="integral-values" role="status" aria-atomic="true">
        <strong>{name}</strong>
        <div className="metric">
          Area <b>{formatQuantity(totals.area,"µm²",5)}</b>
        </div>
        <div className="metric">
          Mean{" "}
          <b>
            {totals.area ? formatQuantity(totals.integral / totals.area,quantity.unit,5) : "—"}
          </b>
        </div>
        <div className="metric">
          Integral{" "}
          <b>
            {formatIntegral(totals.integral,quantity.unit,2)}
          </b>
        </div>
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
      <ScientificPlot {...profileOptions} accessibleName="Point probe over time" horizontal="Time (ns)" vertical={"Value ("+unit+")"}
        filename="probe-history" series={series} cursor={frame} onSelect={sample=>seek(sample.index)}/>
    </div>
  );
}
