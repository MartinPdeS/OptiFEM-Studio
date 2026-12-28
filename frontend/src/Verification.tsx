import { useEffect, useRef, useState } from "react";
import { AccuracyTarget } from "./controls";
import { Options } from "./options";
import { adaptiveQuantity } from "./model";
import type { Project, Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { runJob } from "./solver";

export type Refinement = {
  quantity: string;
  tolerance: number;
  temporal?: {steps:number; change:number; value:number}[];
  history: { changes?:Record<string,number>; residual?:number; meanSpeed?:number; pathChange?:number; overlap?:number; elements: number; value: number; change: number | null; mismatch?:number; step: string }[];
  reason: string;
  criterion?:string;
  versions?:{engine:string;studio:string};
  passed?:boolean;
};
export type VerifiedRun = { model: Project; data: Result } | { model: Volume; data: VolumeResult };

export function Verification({
  model,
  data,
  complete,
  disabled,
}: {
  model: Project | Volume;
  data: Result | VolumeResult;
  complete: (run: VerifiedRun) => void;
  disabled: boolean;
}) {
  const [selected, select] = useState(data.refinement?.quantity ?? (model.format === 2 ? adaptiveQuantity(model) : ""));
  const [target, setTarget] = useState(() => {
    const study = data.refinement;
    return study?.passed ? Math.max(0.001, study.tolerance / 2) : (study?.tolerance ?? model.adaptiveTarget ?? 1);
  });
  const [stage, show] = useState("");
  const [error, fail] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  if(model.format===2 && model.workbench?.kind==="ports")return null;
  const scattering=model.format===3 && model.physics==="scattering";
  const wave=model.format===3 && model.physics==="wave";
  const quantities = ("volumes" in data ? data.metrics : data.observables)
    .map(([name]) => name)
    .filter(name => model.format !== 3 || (model.equations ? name.startsWith("Mean ") :
      model.physics==="fluid" ? ["Pressure span (Pa)","Outflow (m³/s)","Peak viscosity ratio"].includes(name) :
      model.transient ? ["Final peak temperature (K)", "Peak over time (K)"].includes(name) : true))
    .filter(name => model.format !== 2 || !model.flow || ["Pressure drop (Pa)", "Peak speed (mm/s)", "Peak midplane speed (mm/s)"].includes(name))
    .filter((name) => (!wave || name==="Transmission") && (!scattering || name==="Scattering (µm²)") && !name.includes("defect") && !name.includes("iterations"));
  if ("reading" in data && data.reading && model.format===2 && model.workbench?.reduction!=="observable" && quantities.at(-1)===data.reading[0]) quantities.pop();
  if (!quantities.length) return null;
  const quantity = quantities.includes(selected)
    ? selected
    : (quantities.find(
        (name) =>
          name.startsWith("Peak above sink") || name.startsWith("Joule power") || name.startsWith("Stored energy"),
      ) ?? quantities[0]);
  const study = data.refinement;
  const patches =
    model.format === 3 && Object.values(model.contacts ?? {}).some((c) => typeof c === "object" && "meshId" in c);
  return (
    <section className="verify-study">
      <h4>Adaptive refinement</h4>
      {study && (
        <>
          <strong>
            {study.quantity} · {study.reason}
          </strong>
          <table>
            <thead>
              <tr>
                <th>Step</th>
                <th>Elements</th>
                <th>Value</th>
                <th>Change</th>{scattering && <th>Balance error</th>}
              </tr>
            </thead>
            <tbody>
              {study.history.map((row, index) => (
                <tr key={index}>
                  <td>{row.step}
                    {row.meanSpeed !== undefined && <small> · mean {+row.meanSpeed.toPrecision(4)} mm/s</small>}
                    {row.overlap !== undefined && <small> · overlap {+(100 * row.overlap).toPrecision(3)}%</small>}
                    {row.pathChange !== undefined && <small> · paths {+row.pathChange.toPrecision(3)}%</small>}
                  </td>
                  <td>{row.elements.toLocaleString()}</td>
                  <td>{+row.value.toPrecision(6)}</td>
                  <td>{row.change === null ? "—" : +row.change.toPrecision(3) + "%"}
                    {row.changes && <details><summary>Breakdown</summary>
                      {Object.entries(row.changes).map(([name,value])=><div key={name}>{name} · {+value.toPrecision(3)}%</div>)}
                      {row.residual !== undefined && <div>Residual · {+(100*row.residual).toPrecision(3)}%</div>}
                    </details>}</td>
                  {scattering && <td>{row.mismatch===undefined?"—":+row.mismatch.toPrecision(3)+"%"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {study.temporal?.map(row => <div className="metric" key={row.steps}>Time check · {row.steps} steps<b>{+row.change.toPrecision(3)}%</b></div>)}
          <p>{study.criterion ?? "Relative change (%)"} · target {study.tolerance}% over two changes.</p>

        </>
      )}
      {patches ? (
        <p>Replace triangle selections with named surfaces before remeshing.</p>
      ) : stage ? (
        <button onClick={() => active.current?.abort()}>Cancel · {stage}</button>
      ) : (
        <>
          {scattering && <small>Check each cross section separately, energy balance and solver residual at fixed absorber thickness.</small>}
          {quantity.endsWith(" Re(neff)") && <small>Every tracked real index must meet the target twice. The table shows the selected index and the largest change.</small>}
          {wave && <small>{model.portFaces ? "Track power at every selected face." : model.guidedMode ? "Track total reflected and transmitted power." : model.twoPort ? "Track all four complex TEM coefficients." : "Track complex S11 and S21 relative to the incident wave."}</small>}
          <Options label="Monitor quantity" value={quantity} onPick={select}>
            {quantities.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </Options>
          <AccuracyTarget value={target} onChange={setTarget}/>
          <button
            className="primary"
            disabled={disabled}
            data-help="Solve up to four meshes. Save the last successful refinement as a new run."
            onClick={async () => {
              const job = new AbortController();
              active.current = job;
              show("Preparing");
              fail("");
              try {
                const run = await runJob<VerifiedRun>(
                  { model, quantity, tolerance: target },
                  "refine",
                  job.signal,
                  show,
                );
                if (!job.signal.aborted) complete(run);
              } catch (e) {
                if (!job.signal.aborted) fail((e as Error).message);
              } finally {
                active.current = null;
                show("");
              }
            }}
          >
            Improve accuracy
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
