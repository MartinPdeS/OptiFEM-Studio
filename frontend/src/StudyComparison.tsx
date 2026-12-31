import { subtract, type Pair } from "./fieldDifference";
import { useEffect, useMemo, useState } from "react";
import type { StudioCamera } from "../vendor/scientific-renderer";
import { IndependentModel } from "./StudyModel";
import { savedView } from "./studyRuns";
import { defaultView, type StudyAdapter } from "./studyPlan";
import type { StudyData } from "./studyStorage";
import type { Investigation } from "./DesignSpace";
import { assessment } from "./studySelection";
import { readingLabel } from "./studyPresentation";
import { numeric } from "./model";
import { fieldRange } from "./fieldScale";

export function StudyComparison({
  plan,
  axes,
  rows,
  index,
  pick,
  marked,
  reference,
  pin,
  adapter,
  camera,
  data,
  runId,
  labels,
  solve,
  working,
}: Investigation & {
  solve: () => void;
  working: boolean;
  adapter: StudyAdapter;
  camera: StudioCamera;
  data?: StudyData;
  runId: string;
  labels: string[];
}) {
  const [stored, save] = useState<{ index: number; data?: StudyData }>();
  const referenceData = reference === index ? data : undefined;
  useEffect(() => {
    if (referenceData) {
      save({ index: reference, data: referenceData });
      return;
    }
    let cancelled = false;
    savedView(runId, reference).then(
      (data) => {
        if (!cancelled) save({ index: reference, data });
      },
      () => {
        if (!cancelled) save({ index: reference });
      }
    );
    return () => {
      cancelled = true;
    };
  }, [runId, reference, referenceData]);
  const base = reference === index ? data : stored?.index === reference ? stored.data : undefined;
  const [field, choose] = useState("");
  const [position, slice] = useState(0.5);
  const [axis, setAxis] = useState(2);
  const [relative, percent] = useState(false);
  const [delta, difference] = useState(false);
  const [link, sync] = useState(true);
  const [overlay, superimpose] = useState(false);
  const [opacity, blend] = useState(0.5);
  const [zoom, setZoom] = useState(1);
  const ids = [...new Set([reference, index, ...marked])].slice(0, 12);
  const common =
    data?.fields.filter((f) => base?.fields.some((g) => g.name === f.name && g.unit === f.unit)) ?? [];
  const name = common.some((f) => f.name === field) ? field : "";
  const inputs = useMemo(() => {
    if (!base || !data || !name) return;
    const a = base.fields.find((f) => f.name === name)!,
      b = data.fields.find((f) => f.name === name)!;
    const [al, ah] = fieldRange(("cellValues" in a && a.cellValues) || a.values);
    const [bl, bh] = fieldRange(("cellValues" in b && b.cellValues) || b.values);
    const range: [number, number] = [Math.min(al, bl), Math.max(ah, bh)];
    const aligned =
      base.points.length === data.points.length &&
      base.cells.length === data.cells.length &&
      a.values.length === b.values.length &&
      (base.points === data.points || base.points.every((p, i) =>
        p.length === data.points[i].length && p.every((v, j) => v === data.points[i][j]))) &&
      (base.cells === data.cells || base.cells.every((p, i) =>
        p.length === data.cells[i].length && p.every((v, j) => v === data.cells[i][j])));
    if (
      !aligned ||
      ("imaginary" in a && a.imaginary) ||
      ("imaginary" in b && b.imaginary) ||
      /phase|complex|argument/i.test(name)
    )
      return { range };
    const pair: Pair = {
      before: { values: a.values, cellValues: "cellValues" in a ? a.cellValues : undefined },
      after: { values: b.values, cellValues: "cellValues" in b ? b.cellValues : undefined },
    };
    return { range, pair, unit: b.unit };
  }, [base, data, name]);
  const [computed, finish] = useState<{ pair: Pair; result: ReturnType<typeof subtract> }>();
  const pair = inputs?.pair;
  const large = pair && pair.after.values.length + (pair.after.cellValues?.length ?? 0) >= 50000;
  useEffect(() => {
    if (!pair || !large) return;
    const worker = new Worker("/assets/differenceWorker.js");
    worker.onmessage = e => { finish({ pair, result: e.data }); worker.terminate(); };
    worker.onerror = () => { worker.terminate(); finish({ pair, result: subtract(pair) }); };
    worker.postMessage(pair);
    return () => worker.terminate();
  }, [pair, large]);
  const comparison = useMemo(() => {
    if (!inputs || !data || !pair) return { range: inputs?.range };
    const values = !large ? subtract(pair) : computed?.pair === pair ? computed.result : undefined;
    if (!values) return { range: inputs.range };
    const result = { name: "Δ " + name, unit: inputs.unit!, ...values };
    return { range: inputs.range, change: { ...data, fields: [result], primaryField: result.name } };
  }, [inputs, data, pair, large, computed, name]);
  const models = useMemo(
    () =>
      [reference, index].map((i) => {
        try {
          return adapter.model(rows[i].point);
        } catch {
          return null;
        }
      }),
    [reference, index, adapter, rows]
  );
  const extents = models.map((m) => (m?.format === 3 ? m.size : m?.format === 2 ? [m.w, m.h] : []));
  const sameDomain = JSON.stringify(extents[0]) === JSON.stringify(extents[1]);
  const stacked = sameDomain && !name && overlay;
  return (
    <div className="design-space">
      <div className="lab-card">
        <header>
          <strong>Candidate comparison</strong>
          <small>Changes from #{reference + 1}</small>
        </header>
        <div className="lab-actions">
          <button onClick={() => pin(index)}>Set reference #{index + 1}</button>
          <button
            disabled={reference === index}
            onClick={() => {
              pin(index);
              pick(reference);
            }}
          >
            Swap with reference
          </button>
          <button aria-pressed={relative} onClick={() => percent(!relative)}>
            Relative change
          </button>
        </div>
        <div className="comparison-scroll">
          <table>
            <thead>
              <tr>
                <th>Quantity</th>
                {ids.map((i) => (
                  <th key={i}>
                    <button aria-pressed={i === index} onClick={() => pick(i)}>
                      {i === reference ? "Reference " : ""}#{i + 1}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                ...axes.map((a) => ({
                  label: [a.label, a.unit].filter(Boolean).join(" · "),
                  read: (i: number) => rows[i].point[a.key],
                })),
                ...labels.map((k) => ({
                  label: readingLabel(plan, k),
                  read: (i: number) => rows[i].metrics[k],
                })),
              ].map(({ label, read }, j) => (
                <tr key={j}>
                  <th>{label}</th>
                  {ids.map((i) => {
                    const v = read(i),
                      r = read(reference),
                      d = relative ? (100 * (v - r)) / Math.abs(r) : v - r;
                    return (
                      <td key={i}>
                        {Number.isFinite(v) ? numeric(v, 7) : "—"}
                        {i !== reference && (
                          <small>
                            {Number.isFinite(d)
                              ? "Δ " + (d > 0 ? "+" : "") + numeric(d, 4) + (relative ? "%" : "")
                              : "Δ —"}
                          </small>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {(["feasible", "numerical", "mesh"] as const).map((k, j) => (
                <tr key={k}>
                  <th>{["Design limits", "Numerical checks", "Mesh check"][j]}</th>
                  {ids.map((i) => {
                    const state = assessment(plan, rows[i])[k];
                    return (
                      <td key={i} data-pass={state}>
                        {state === undefined ? "Unchecked" : state ? "Passed" : "Failed"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {new Set([reference, index, ...marked]).size > 12 && (
          <small>Showing the reference, cursor and first selected candidates up to 12 columns.</small>
        )}
      </div>
      {models.every((m) => m && m.format !== "preset") && (
        <div className="lab-card">
          <header>
            <strong>Linked models</strong>
            <small>
              {name
                ? (delta && comparison?.change ? "Independent difference range" : "Shared color range") +
                  " · " +
                  common.find((f) => f.name === name)?.unit
                : "Geometry"}
            </small>
          </header>
          <div className="lab-actions">
            <select
              aria-label="Comparison field"
              value={name}
              onChange={(e) => {
                choose(e.target.value);
                difference(false);
              }}
            >
              <option value="">Geometry</option>
              {common.map((f) => (
                <option key={f.name}>{f.name}</option>
              ))}
            </select>
            {!name && (
              <button
                aria-pressed={stacked}
                disabled={!sameDomain}
                onClick={() => {
                  sync(true);
                  superimpose(!overlay);
                }}
              >
                Overlay geometry
              </button>
            )}
            {stacked && (
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                aria-label="Current geometry opacity"
                value={opacity}
                onChange={(e) => blend(+e.target.value)}
              />
            )}
            {plan.source.format === 3 && (
              <button disabled={stacked} aria-pressed={link} onClick={() => sync(!link)}>
                Sync cameras
              </button>
            )}
            {name && plan.source.format === 3 && (
              <>
                <select
                  aria-label="Comparison slice normal"
                  value={axis}
                  onChange={(e) => setAxis(+e.target.value)}
                >
                  {["X", "Y", "Z"].map((a, i) => (
                    <option key={i} value={i}>
                      {a}
                    </option>
                  ))}
                </select>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  aria-label="Comparison slice position"
                  value={position}
                  onChange={(e) => slice(+e.target.value)}
                />
              </>
            )}
            {name && (
              <button
                aria-pressed={delta && !!comparison?.change}
                disabled={!comparison?.change}
                onClick={() => difference(!delta)}
              >
                Show scalar difference
              </button>
            )}
          </div>
          {!name && !sameDomain && <small>Overlay needs matching domain dimensions.</small>}
          {!common.length && (
            <div className="lab-actions">
              <small>No common field. Load both samples to compare solved fields.</small>
              <button disabled={working} onClick={solve}>
                Compute fields for #{index + 1}
              </button>
              {index !== reference && <button onClick={() => pick(reference)}>Inspect reference</button>}
            </div>
          )}
          {large && computed?.pair !== pair ? <small>Computing field difference…</small> : name && !comparison?.change && (
            <small>
              Subtraction needs matching mesh coordinates and connectivity, and a real scalar field.
            </small>
          )}
          {stacked && (
            <small>
              Current #{index + 1} over reference #{reference + 1} · visual comparison at matching extents
            </small>
          )}
          <div className="lab-pair" data-overlay={stacked}>
            {models.map((m, i) => {
              if (!m || m.format === "preset") return null;
              const change = i === 1 && delta ? comparison?.change : undefined;
              const caption = m.format === 2 ? "Cell" : "Nodal";
              return (
                <div className="comparison-model" key={i} style={stacked && i ? { opacity } : undefined}>
                  <strong hidden={stacked}>
                    {i === 0
                      ? "Reference #" + (reference + 1)
                      : change
                      ? caption + " difference · #" + (index + 1) + " − #" + (reference + 1)
                      : "Current #" + (index + 1)}
                  </strong>
                  <IndependentModel
                    key={String(stacked)}
                    linked={link && m.format === 3 ? camera : undefined}
                    model={m}
                    data={change ?? (i ? data : base)}
                    panel="display"
                    busy
                    load={() => {}}
                    update={(v) => setZoom(v.zoom ?? 1)}
                    sharedRange={change ? undefined : comparison?.range}
                    view={{
                      ...defaultView,
                      mode: name ? "Field" : "Geometry",
                      field: change ? "Δ " + name : name,
                      zoom,
                      axis,
                      position,
                    }}
                  />
                </div>
              );
            })}
          </div>
          {delta && comparison?.change && (
            <small>Current minus reference at matched nodes · independent difference scale</small>
          )}
        </div>
      )}
    </div>
  );
}
