import { formatQuantity } from "./quantities";
import studyLimits from "../../optifem_studio/limits.json";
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
  const branch = Number(scan?.labels[metric]?.match(/^Mode (\d+) Re/)?.[1]) - 1;
  const matches = scan?.tracking;
  const score = matches && matches.length > 1 && branch >= 0 ? Math.min(...matches.slice(1).map(m => m.confidence[branch])) : undefined;
  const uncertain = score !== undefined && (score < 0.8 || matches?.some(m=>m.degenerate[branch]));
  const dispersion = !busy && scan && scan.rows[0]?.[0] !== scan.rows.at(-1)?.[0] && matches?.length === scan.rows.length && !uncertain && scan.key==="Wavelength" && scan.rows.length>=3 && scan.labels[metric]?.endsWith("Re(neff)")
    ? dispersionRows(scan.rows,metric+1) : [];
  return (
    <>
      <fieldset disabled={busy} className="sweep-inputs">
        <Group help="Each sample solves a copy of the active model. Optical branches follow field overlap between consecutive samples.">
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
          <NumberBox label="Samples" value={plan.count} min={2} max={studyLimits.sweepMax} integer onChange={(count) => change({ ...plan, count })} />
          {plan.start === plan.end && <p role="alert">Choose different start and stop values.</p>}
        </Group>
      </fieldset>
      {scan && ys.length > 0 && (
        <Group name={scan.key === plan.key ? scan.rows.length + (scan.rows.length === 1 ? " sample" : " samples") : scan.key}>
          <Options label="Sweep quantity" value={metric} onPick={(nextValue) => setSeries(+nextValue)}>
            {scan.labels.map((text, i) => (
              <option key={text} value={i}>
                {text}
              </option>
            ))}
          </Options>
          {ys.length === 1 ? <p>{numeric(scan.rows[0][0])} {scan.unit} · {numeric(ys[0], 7)}</p> : <div className="plot">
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
          </div>}
          <button
            onClick={() =>
              download(
                [
                  ["parameter (" + scan.unit + ")", ...scan.labels, ...(matches?.[0]?.confidence.map((_,i)=>"Mode "+(i+1)+" overlap")??[])].join(","),
                  ...scan.rows.map((r,i) => [...r,...(matches?.[i]?.confidence.map(value => i === 0 ? "" : value) ?? [])].join(",")),
                ].join("\n"),
                "sweep.csv",
              )
            }
          >
            <Download />
            Export sweep
          </button>
          {score !== undefined && <p data-help="Minimum overlap with the preceding sample. Dispersion requires at least 80% overlap and distinct modes.">
            Minimum overlap · {(score*100).toFixed(1)}%{uncertain && " · ambiguous branch, dispersion withheld"}
          </p>}
          {dispersion.length>0 && <>
            <p>Group index · {numeric(dispersion[Math.floor(dispersion.length/2)][1],6)} at {formatQuantity(dispersion[Math.floor(dispersion.length/2)][0],"nm",6)}</p>
            <p>Dispersion · {numeric(dispersion[Math.floor(dispersion.length/2)][2],6)} ps/(nm km)</p>
            <button data-help="Centered differences along the tracked branch. Check mode identity and wavelength step before interpreting dispersion."
              onClick={()=>download(["wavelength_nm,group_index,D_ps_per_nm_km",...dispersion.map(row=>row.join(","))].join("\n"),"dispersion.csv")}>Export dispersion</button>
          </>}
        </Group>
      )}
    </>
  );
}
