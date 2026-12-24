import { useEffect, useRef, useState } from "react";
import { NumberBox } from "./controls";
import { Options } from "./options";
import type { Project, Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { runJob } from "./solver";

export type Refinement = {
  quantity: string;
  tolerance: number;
  history: { elements: number; value: number; change: number | null; step: string }[];
  reason: string;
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
  const [selected, select] = useState(data.refinement?.quantity ?? "");
  const [target, setTarget] = useState(data.refinement?.tolerance ?? 1);
  const [stage, show] = useState("");
  const [error, fail] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  if (
    model.equations || model.transient ||
    (model.format === 2 ? model.physics.optical : ["scattering", "wave"].includes(model.physics))
  )
    return null;
  const quantities = ("volumes" in data ? data.metrics : data.observables)
    .map(([name]) => name)
    .filter((name) => !name.includes("defect") && !name.includes("iterations"));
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
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {study.history.map((row) => (
                <tr key={row.elements}>
                  <td>{row.step}</td>
                  <td>{row.elements.toLocaleString()}</td>
                  <td>{+row.value.toPrecision(6)}</td>
                  <td>{row.change === null ? "—" : +row.change.toPrecision(3) + "%"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Target {study.tolerance}% over two changes. This measures sensitivity, not absolute error.</p>
        </>
      )}
      {patches ? (
        <p>Replace triangle selections with named surfaces before remeshing.</p>
      ) : stage ? (
        <button onClick={() => active.current?.abort()}>Cancel · {stage}</button>
      ) : (
        <>
          <Options label="Monitor quantity" value={quantity} onPick={select}>
            {quantities.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </Options>
          <NumberBox
            label="Change target"
            value={target}
            min={0.001}
            max={25}
            unit="%"
            fixedUnit
            onChange={setTarget}
          />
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
            Refine and verify
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
