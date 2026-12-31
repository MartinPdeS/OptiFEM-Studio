import { useMemo, type PointerEvent } from "react";
import { assessment } from "./studySelection";
import { InspectorCard } from "./InspectorCard";
import { Tradeoffs } from "./Tradeoffs";
import { numeric } from "./model";
import { formatQuantity } from "./quantities";
import type { Sample } from "./studyAlgorithms";
import type { Axis, Plan, Readings } from "./studyPlan";
import type { Run } from "./studyRuns";
import { studyScale } from "./studyScale";

type Navigation = {
  rows: Sample[];
  index: number;
  pick: (index: number) => void;
  pause: () => void;
  busy: boolean;
};

type Props = Navigation & {
  baseline?: number;
  setBaseline:(index?:number)=>void;
  checkSample:()=>void;
  batchCheck? :()=>void;
  selectedCount:number;
  tracking:React.ReactNode;
  verification?:Readings;
  tolerance:number;
  setTolerance:(n:number)=>void;
  resize:React.ReactNode;
  hidden:boolean;
  axes: Axis[];
  plan: Plan;
  point: Readings;
  move: (point: Readings) => void;
  labels: string[];
  label: (key: string) => string;
  execution?: Run;
  progress: string;
  warning: string;
  error: string;
  issue: string;
};

export function StudyInspector({
  axes, plan, point, move, labels, label, execution, progress, warning, error, issue, baseline, setBaseline, checkSample, batchCheck, selectedCount, tracking, verification, tolerance, setTolerance, resize, hidden, ...navigation
}: Props) {
  const { rows, index, pick, pause, busy } = navigation;
  const reference = baseline??-1;
  const row=rows[index];
  const checks=row&&assessment(plan,row);
  const mesh=verification??row?.metrics;
  return (
    <aside className="study-inspector" hidden={hidden}>
      {resize}
      {row&&<div className="sample-strip"><strong>Sample {index+1}</strong><small>of {rows.length}</small></div>}
      <InspectorCard title="Parameters" tone="field">
        {axes.map((axis, i) => {
          const range = plan.axes[i];
          return (
            <section key={axis.key}>
              <div className="study-heading">
                <strong>{axis.label}</strong>
                <b>{formatQuantity(point[axis.key], axis.unit, 6)}</b>
              </div>
              <input
                type="range"
                aria-label={axis.label + " preview"}
                disabled={busy || (!!execution && !rows.length)}
                min={range.low}
                max={range.high}
                step={axis.integer ? 1 : "any"}
                value={point[axis.key]}
                onChange={event => {
                  const target = { ...point, [axis.key]: event.target.valueAsNumber };
                  if (!rows.length) return move(target);
                  // Compare in units of each axis span. Retain the earliest sample on a tie.
                  let best = 0;
                  let minimum = Infinity;
                  rows.forEach((row, sample) => {
                    let distance = 0;
                    for (const { key, low, high } of plan.axes) {
                      distance += ((row.point[key] - target[key]) / (high - low || 1)) ** 2;
                    }
                    if (distance < minimum) {
                      best = sample;
                      minimum = distance;
                    }
                  });
                  pause();
                  pick(best);
                }}
              />
              <div className="parameter-scale">
                <small>{numeric(range.low, 6)}</small>
                <small>{numeric(range.high, 6)}</small>
              </div>
            </section>
          );
        })}
      </InspectorCard>
      <InspectorCard title="Measurements" tone="measurement">
        {rows.length > 1 && !busy && (
          <button aria-pressed={reference >= 0} onClick={() => setBaseline(reference >= 0 ? undefined : index)}>
            {reference >= 0 ? "Clear baseline · sample " + (reference + 1) : "Use sample " + (index + 1) + " as baseline"}
          </button>
        )}
        {labels.map(key => (
          <SampleTrend key={key} metric={key} title={label(key)} reference={reference} {...navigation} />
        ))}
      </InspectorCard>
      {row&&<InspectorCard title="Verification" tone="measurement">
        {([["Numerical checks",checks.numerical],["Design limits",checks.feasible],
          ["Mesh sensitivity",verification?mesh["Mesh check"]===1?true:mesh["Mesh check"]===0?false:undefined:checks.mesh]] as const).map(([label,state])=>
          <div className="lab-status" key={label}><span>{label}</span><b data-pass={state}>{state===undefined?"Unchecked":state?"Passed":"Failed"}</b></div>)}
        {row.evidence&&<details><summary>Residuals and limits</summary>{Object.entries(row.evidence.verification.checks).map(([k,v])=>
          <div key={k} className="lab-status"><span>{k}</span><span>{numeric(v.value,4)} / {numeric(v.limit,4)}</span></div>)}</details>}
        {Number.isFinite(mesh["Mesh change (%)"])&&<small>Last mesh change · {numeric(mesh["Mesh change (%)"],4)}%</small>}
        {verification&&<p>Local check at {verification["Tolerance (%)"]}% · {verification["Mesh check"]===-1?"inconclusive":numeric(verification["Refined reading"],6)+" refined"} · original readings retained</p>}
        {plan.source.format!=="preset"&&!["Mesh convergence","Topology optimization","Port optimization"].includes(plan.method)&&!!plan.metric&&<>
          <label>Mesh tolerance (%)
            <input aria-label="Mesh tolerance (%)" type="number" min={0} step="any" value={Number.isFinite(tolerance)?tolerance:""}
              onChange={e=>setTolerance(e.target.valueAsNumber)}/></label>
          <button disabled={busy||!!progress||!Number.isFinite(tolerance)||tolerance<0} onClick={checkSample}>Verify sample #{index+1}</button>
          {batchCheck&&<button disabled={busy||!!progress||!Number.isFinite(tolerance)||tolerance<0} onClick={batchCheck}>Verify selection · {selectedCount} samples</button>}
          <small>Up to two finer solves per sample. This check stays separate from the run.</small>
        </>}
        {row.evidence&&<p>{numeric(row.evidence.profile.executionMs,4)} ms · {row.evidence.profile.elements.toLocaleString()} elements</p>}
      </InspectorCard>}
      {tracking}
      {rows.length > 1 && !busy && !progress && (
        <Tradeoffs key={execution?.id ?? plan.metric} rows={rows} plan={plan} axes={axes} pick={pick} label={label} />
      )}
      <section>
        {!!execution?.reused && <small>Reused {execution.reused} readings</small>}
        {execution?.viewsIncomplete && !warning && <small>Some sample views were not saved. Check browser storage.</small>}
        {warning && <small>{warning}</small>}
        {error && <p role="alert">{error}</p>}
        {issue && <p role="alert">{issue}</p>}
      </section>
    </aside>
  );
}

function SampleTrend({
  rows, metric, index, reference, title, pick, pause, busy,
}: Navigation & { metric: string; title: string; reference: number }) {
  // Moving the cursor only changes the markers. Keep the path and sample coordinates stable.
  const { points, path } = useMemo(() => {
    if (busy || rows.length < 2) return {};
    const values = rows.map(row => row.metrics[metric]);
    const valid = values.filter(Number.isFinite);
    if (!valid.length) return {};
    const scale = studyScale(valid);
    const points = values.map((value, i) => Number.isFinite(value)
      ? { x: 3 + 194 * i / (rows.length - 1), y: 28 - 24 * scale.fraction(value) }
      : undefined);
    const path = points.map((point, i) =>
      point ? (points[i - 1] ? "L" : "M") + point.x + " " + point.y : ""
    ).join(" ");
    return { points, path };
  }, [busy, rows, metric]);

  const value = rows[index]?.metrics[metric];
  const delta = value - rows[reference]?.metrics[metric];
  function scrub(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const fraction = ((event.clientX - box.left) * 200 / box.width - 3) / 194;
    pick(Math.round((rows.length - 1) * Math.max(0, Math.min(1, fraction))));
  }

  return (
    <div>
      <small>{title}</small><br />
      <b>{Number.isFinite(value) ? numeric(value, 7) : "—"}</b>
      {Number.isFinite(delta) && (
        <small className="sample-difference">Δ {delta > 0 ? "+" : ""}{numeric(delta, 5)}</small>
      )}
      {points && (
        <svg
          className="sample-trend"
          role="slider"
          tabIndex={0}
          aria-label={title + " by sample"}
          aria-valuemin={1}
          aria-valuemax={rows.length}
          aria-valuenow={index + 1}
          viewBox="0 0 200 32"
          preserveAspectRatio="none"
          onKeyDown={event => {
            const keys: Record<string, number> = {
              ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1,
              ArrowUp: index + 1, Home: 0, End: rows.length - 1,
            };
            if (!Object.hasOwn(keys, event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            pause();
            pick(Math.max(0, Math.min(rows.length - 1, keys[event.key])));
          }}
          onPointerDown={event => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pause();
            scrub(event);
          }}
          onPointerMove={event => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event);
          }}
        >
          <title>Sample order · drag to inspect recorded values</title>
          <path fill="none" stroke="currentColor" strokeWidth="1.25" d={path} />
          {points.map((point, i) => point && (
            <circle key={i} cx={point.x} cy={point.y} r={i === index ? 3 : i === reference ? 2.5 : 1}
              fill={i === reference ? "var(--ink)" : "currentColor"} />
          ))}
        </svg>
      )}
    </div>
  );
}
