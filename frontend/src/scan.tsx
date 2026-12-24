import { dispersionRows } from "./designStudy";
import { Options } from "./options";
import { useState } from "react";
import { Download } from "lucide-react";
import { Project, download, numeric } from "./model";
import { Scan, parameterList } from "./solver";
import { Group, NumberBox } from "./controls";

export type SweepPlan = { key: string; start: number; end: number; count: number };

export function sweepPlan(parameter: { key: string; value: number }, count = 5): SweepPlan {
  return { key: parameter.key, start: parameter.value * 0.9, end: parameter.value * 1.1 || 1, count };
}

export function Sweep({ project, plan, change, scan, busy }: {
  project: Project;
  plan: SweepPlan;
  change: (plan: SweepPlan) => void;
  scan: Scan | null;
  busy: boolean;
}) {
  const params = parameterList(project);
  const [series, setSeries] = useState(0);
  const param = params.find((v) => v.key === plan.key) ?? params[0];
  const metric = scan && series < scan.labels.length ? series : 0;
  const ys = scan?.rows.map((r) => r[metric + 1]) ?? [];
  const low = Math.min(...ys),
    high = Math.max(...ys);
  const dispersion = scan && scan.key==="Wavelength" && scan.rows.length>=3 && scan.labels[metric]?.endsWith("Re(neff)")
    ? dispersionRows(scan.rows,metric+1) : [];
  return (
    <>
      <fieldset disabled={busy} className="sweep-inputs">
        <Group help="Each sample solves a copy of the active model. Mode numbers follow solver rank.">
          <Options
            label="Sweep parameter"
            value={param.key}
            onPick={(key) => change(sweepPlan(params.find((item) => item.key === key)!, plan.count))}
          >
            {params.map((x) => (
              <option key={x.key}>{x.key}</option>
            ))}
          </Options>
          <NumberBox label="Start" unit={param.unit} scaleWith={plan.end} value={plan.start} onChange={(start) => change({ ...plan, start })} />
          <NumberBox label="Stop" unit={param.unit} scaleWith={plan.start} value={plan.end} onChange={(end) => change({ ...plan, end })} />
          <NumberBox label="Samples" value={plan.count} min={2} max={41} integer onChange={(count) => change({ ...plan, count })} />
          {plan.start === plan.end && <p role="alert">Choose different start and stop values.</p>}
        </Group>
      </fieldset>
      {scan && ys.length > 0 && (
        <Group name={scan.key === plan.key ? scan.rows.length + " samples" : scan.key}>
          <Options label="Sweep quantity" value={metric} onPick={(nextValue) => setSeries(+nextValue)}>
            {scan.labels.map((text, i) => (
              <option key={text} value={i}>
                {text}
              </option>
            ))}
          </Options>
          <div className="plot">
            <small>{numeric(high, 7)}</small>
            <svg viewBox="0 0 250 120" aria-label="Sweep result">
              <polyline
                stroke="var(--blue)"
                strokeWidth="2"
                fill="none"
                points={ys
                  .map((y, i) =>
                    [
                      6 + (i * 238) / Math.max(1, ys.length - 1),
                      high === low ? 60 : 110 - (100 * (y - low)) / (high - low),
                    ].join(","),
                  )
                  .join(" ")}
              />
              {ys.map((y, i) => (
                <circle
                  key={i}
                  cx={6 + (i * 238) / Math.max(1, ys.length - 1)}
                  cy={high === low ? 60 : 110 - (100 * (y - low)) / (high - low)}
                  r="3"
                  fill="var(--blue)"
                >
                  <title>
                    {scan.rows[i][0]} {scan.unit} · {y}
                  </title>
                </circle>
              ))}
            </svg>
            <small>{numeric(low, 7)}</small>
            <div className="spread">
              <small>{numeric(scan.rows[0][0])}</small>
              <small>{scan.unit}</small>
              <small>{numeric(scan.rows.at(-1)![0])}</small>
            </div>
          </div>
          <button
            onClick={() =>
              download(
                [
                  ["parameter (" + scan.unit + ")", ...scan.labels].join(","),
                  ...scan.rows.map((r) => r.join(",")),
                ].join("\n"),
                "sweep.csv",
              )
            }
          >
            <Download />
            Export sweep
          </button>
          {dispersion.length>0 && <>
            <p>Group index · {numeric(dispersion[Math.floor(dispersion.length/2)][1],6)} at {numeric(dispersion[Math.floor(dispersion.length/2)][0],6)} nm</p>
            <button data-help="Centered differences by mode rank. Check mode identity and wavelength step before interpreting dispersion."
              onClick={()=>download(["wavelength_nm,group_index,D_ps_per_nm_km",...dispersion.map(row=>row.join(","))].join("\n"),"dispersion.csv")}>Export dispersion</button>
          </>}
        </Group>
      )}
    </>
  );
}
