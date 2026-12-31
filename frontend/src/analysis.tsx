import { displayRange, formatQuantity } from "./quantities";
import { ResultSlot } from "./ResultsPanel";
import { FieldReadout, Measurements } from "./ResultReadings";

import type {EMControls} from "./results/EMControls";
import { wakeReading } from "./engineering";
import { cellAt } from "./planarIndex";
import { fieldRange, palettes, type Palette } from "./fieldScale";
import { MeasurementSummary } from "./ResultTools";
import { useState, useMemo, useEffect, useRef } from "react";
import { Camera, Columns2, Trash2, Download, Pin, LocateFixed } from "lucide-react";
import { Result, Point, Project, Curve, pathSample, onPath, sample, numeric, download } from "./model";
import { NumberBox, Group, ProbeActions, ResultFields } from "./controls";

export type Reference = { timeNs?: number; project: Project; data: Result; run: number };
export { palettes, type Palette };
export { cellAt };
export function Results({
  streamlineControls, series, frame, history, probe,
  optics,
  swipe,
  split,
  localDifference,
  difference,
  current,
  reference,
  store,
  compare,
  toggle,
  field,
  select,
  other,
}: {
  series?:number[]; frame:number; history:()=>void; probe?:string;
  streamlineControls?: React.ReactNode;
  optics: EMControls;
  swipe: boolean;
  split: (v: boolean) => void;
  localDifference: ()=>void;
  difference: (relative: boolean) => void;
  current: Reference;
  reference: Reference | null;
  store: (r: Reference | null) => void;
  compare: boolean;
  toggle: (v: boolean) => void;
  field: number;
  select: (next: number) => void;
  other: number;
}) {
  const { data, project, run } = current;
  const f = data.fields[field];
  const wake = useMemo(()=>wakeReading(project,data.channel,data),[project,data.channel,data.points,data.cells]);
  const [low, high] = fieldRange(f.values);
  return (
    <>
      <ResultSlot name="measure"><FieldReadout field={f} series={series} frame={frame} history={history} probe={probe}/>
      </ResultSlot><ResultSlot name="overview"><MeasurementSummary data={data} field={f} min={low} max={high}/></ResultSlot>
      <ResultFields balances={data} optics={optics} model={project} points={data.points} cells={data.cells}
        fields={data.fields}
        label="Field"
        run={run}
        index={field}
        select={select}
        field={f}
        min={low}
        max={high}
      />
      {streamlineControls}
      <ResultSlot name="measure"><Measurements rows={data.metrics.filter(([name])=>!/residual|imbalance|error|mismatch/i.test(name)).filter(([name])=>!optics.mode || !name.startsWith("Mode ") || (name.startsWith("Mode "+optics.mode+" ") &&
          (!name.endsWith(" attenuation") || !data.metrics.some(([key])=>key==="Mode "+optics.mode+" · loss")))).map(([name,display])=>{
          const before=reference?.run!==run ? reference?.data.metrics.find(([key])=>key===name)?.[1] : undefined;
          const baseline=Number(before);
          const change=Number.isFinite(baseline) && Number.isFinite(Number(display)) ? Number(display)-baseline : undefined;
          const unit = name.match(/ \(([^)]+)\)$/)?.[1];
          if(unit && Number.isFinite(Number(display))) return {key:name,label:name.replace(/ \([^)]+\)$/,""),display:formatQuantity(Number(display),unit,7),baseline,change,
            difference:change===undefined?undefined:formatQuantity(change,unit,4)};
          return {key:name,display,baseline,change,difference:change===undefined?undefined:numeric(change,4),
            label:name==="Peak temperature"?"Nodal peak":optics.mode?name.replace(/^Mode \d+ · /,""):name};
        })}>
      {wake && <div className="reading" data-help="Estimated from rising mean crossings of downstream transverse speed. Strouhal uses cylinder diameter and peak inlet speed. Confirm on a finer grid and another recording window.">
        {wake.warning ?? <>Shedding ≈ {formatQuantity(wake.hz!,"Hz",4)} · St ≈ {numeric(wake.strouhal!,3)}<br/><small>{wake.cycles} complete cycles · peak inlet speed</small></>}
      </div>}
      </Measurements></ResultSlot>
      <ResultSlot name="compare">
      <section className="capture">
        {!reference ? (
          <button className="outline" onClick={() => store(current)}>
            <Camera />
            Keep as reference
          </button>
        ) : (
          <>
            <div className="spread">
              <span>
                Reference · Run {reference.run}
                {reference.timeNs !== undefined && " · " + formatQuantity(reference.timeNs,"ns",5)}
              </span>
              <button title="Clear reference" onClick={() => store(null)}>
                <Trash2 />
              </button>
            </div>
            {reference.run !== run && (
              <button
                className={"outline " + (compare ? "active" : "")}
                aria-pressed={compare}
                disabled={other < 0}
                onClick={() => toggle(!compare)}
              >
                <Columns2 />
                {compare ? "Show current only" : "Compare fields"}
              </button>
            )}
            {compare && other >= 0 && (
              <div className="row compare-fields">
                <button aria-pressed={swipe} onClick={() => split(!swipe)}>
                  Swipe
                </button>
                <button
                  onClick={() => difference(false)}
                  data-help="Add the displayed frame minus the stored reference, sampled at triangle centres."
                >
                  Δ field
                </button>
                <button
                  onClick={() => difference(true)}
                  data-help="Add the difference as a percentage of the peak absolute reference value."
                >
                  Δ / peak (%)
                </button>
                <button onClick={localDifference} data-help="Divide the difference by the local absolute reference. Values near zero are masked.">Δ / local (%)</button>
              </div>
            )}
            {other < 0 ? (
              <p>Choose a shared field on the same domain.</p>
            ) : reference.run === run ? (
              <p>Edit the model and run again to compare.</p>
            ) : (
              <button className="replace" onClick={() => store(current)}>
                Replace with run {run}
              </button>
            )}
          </>
        )}
      </section>
      {compare && reference && (
        <Group name="Change from reference">
          {data.observables.map(([name, value]) => {
            const prior = reference.data.observables.find(([key]) => key === name)?.[1];
            if (prior === undefined) return null;
            return (
              <div key={name} className="metric">
                {name}
                <b>
                  {value > prior ? "+" : ""}
                  {numeric(value - prior, 6)}
                </b>
              </div>
            );
          })}
          {project.physics.optical && <p>Modes are compared by solver rank.</p>}
        </Group>
      )}

      </ResultSlot>
    </>
  );
}
export function PointReading({
  data,
  project,
  field,
  reference,
  other,
  point,
  placing,
  togglePlacement,
  probe,
}: {
  data: Result;
  project: Project;
  field: number;
  reference: Reference | null;
  other: number;
  point: Point | null;
  placing: boolean;
  togglePlacement: () => void;
  probe: (v: Point) => void;
}) {
  const f = data.fields[field];
  const pos = point ?? [0, 0];
  const i = cellAt(data, pos),
    j = reference ? cellAt(reference.data, pos) : -1;
  const a = f.values[i],
    b = reference?.data.fields[other]?.values[j];
  return (
    <Group name="Point probe" help="Choose Place probe and click the field, or enter coordinates here.">
      <ProbeActions active={placing} toggle={togglePlacement}/>
      <div className="probe-location">
        {(["x", "y"] as const).map((axis, k) => {
          const half = (k ? project.h : project.w) / 2;
          return (
            <NumberBox
              key={axis}
              label={axis}
              unit="µm"
              min={-half}
              max={half}
              value={+numeric(pos[k], 7)}
              onChange={(v) => probe(k ? [pos[0], v] : [v, pos[1]])}
            />
          );
        })}
        <button aria-label="Center probe" onClick={() => probe([0, 0])}>
          <LocateFixed />
        </button>
      </div>
      <div className="metric">
        {project.items[data.labels[i] - 1]?.name ?? "Background"}
        <b>{a == null ? "—" : formatQuantity(a,f.unit,7)}</b>
      </div>
      {b != null && a != null && (
        <>
          <div className="metric">
            Reference
            <b>
              {formatQuantity(b,f.unit,7)}
            </b>
          </div>
          <div className="metric">
            Current − reference
            <b>
              {formatQuantity(a-b,f.unit,5)}
            </b>
          </div>
        </>
      )}
    </Group>
  );
}

export function Profile({
  path,
  drawPath,
  data,
  project,
  field,
  reference,
  other,
  point,
  probe,
  vertical,
  direction,
  pin,
  setPin,
}: {
  path: Point[] | null;
  drawPath: (path: Point[] | null) => void;
  data: Result;
  project: Project;
  field: number;
  reference: Reference | null;
  other: number;
  point: Point | null;
  probe: (v: Point) => void;
  vertical: boolean;
  direction: (v: boolean) => void;
  pin: Curve | null;
  setPin: (v: Curve | null) => void;
}) {
  const [hover, read] = useState<number | null>(null);
  const f = data.fields[field];
  const custom = path && path.length > 1 ? path : null;
  const curve = useMemo(
    () => (custom ? pathSample(data, field, custom) : sample(data, project, field, vertical, point)),
    [data, project, field, vertical, point, custom],
  );
  const matching =
    !custom && pin && pin.vertical === vertical && pin.field === curve.field && pin.length === curve.length
      ? pin
      : null;
  const before = useMemo(
    () =>
      reference
        ? custom
          ? pathSample(reference.data, other, custom)
          : sample(reference.data, reference.project, other, vertical, point)
        : null,
    [reference, other, vertical, point, custom],
  );
  const second = before || matching;
  const [low, high] = useMemo(() => {
    let lo = Infinity,
      hi = -Infinity;
    for (const c of [curve, second])
      if (c)
        for (const [, , v] of c.segments) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
    return [lo, hi];
  }, [curve, second]);
  const verticalRange = displayRange(low,high,f.unit);
  const horizontalRange = displayRange(custom?0:-curve.length/2,custom?curve.length:curve.length/2,"µm");
  const traces = useMemo(
    () =>
      [curve, second].map((c) =>
        c?.segments
          .map(([a, b, v], i) => {
            const y = high === low ? 50 : 98 - (96 * (v - low)) / (high - low);
            return (i ? "L" : "M") + (a / c.length + 0.5) * 1000 + " " + y + " H" + (b / c.length + 0.5) * 1000;
          })
          .join(" "),
      ),
    [curve, second, low, high],
  );
  const chart = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = chart.current!.closest(".work2")!;
    const sample = (event: Event) => {
      const pos = (event as CustomEvent).detail.position;
      if (!pos) return read(null);
      if (!custom) return read(Math.max(0, Math.min(1, pos[vertical ? 1 : 0] / curve.length + 0.5)));
      let distance = Infinity,
        along = 0,
        total = 0;
      for (let i = 1; i < custom.length; i++) {
        const [x, y] = custom[i - 1],
          dx = custom[i][0] - x,
          dy = custom[i][1] - y;
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const t = Math.max(0, Math.min(1, ((pos[0] - x) * dx + (pos[1] - y) * dy) / (length * length)));
        const gap = Math.hypot(pos[0] - x - t * dx, pos[1] - y - t * dy);
        if (gap < distance) {
          along = total + t * length;
          distance = gap;
        }
        total += length;
      }
      read(along / curve.length);
    };
    root.addEventListener("field-sample", sample);
    return () => root.removeEventListener("field-sample", sample);
  }, [custom, vertical, curve.length]);
  const x = hover ?? (custom ? 0.5 : (point?.[vertical ? 1 : 0] ?? 0) / curve.length + 0.5);
  const coordinate = (x - 0.5) * curve.length;
  const value = curve.segments.find(([a, b]) => a <= coordinate && b >= coordinate)?.[2];
  return (
    <section ref={chart} className="profile">
      <header>
        <button
          aria-pressed={!!path}
          onClick={() => {
            drawPath(path ? null : []);
          }}
        >
          Draw path
        </button>
        {path ? (
          <button onClick={() => drawPath([])}>Restart</button>
        ) : (
          <button onClick={() => direction(!vertical)}>{vertical ? "Vertical" : "Horizontal"} ↔</button>
        )}
        <small>{path && !custom ? "Pick two or more points" : curve.caption}</small>
        <div className="grow" />
        {second ? (
          <span className="reference-note">┄ {before ? "Run " + reference!.run : second.caption}</span>
        ) : (
          pin && <small>Pin hidden</small>
        )}
        {!before && !path && (
          <button title={pin ? "Unpin" : "Pin profile"} onClick={() => setPin(pin ? null : curve)}>
            <Pin />
            {pin ? "Unpin" : "Pin profile"}
          </button>
        )}
        <button
          title="Download profile CSV"
          onClick={() =>
            download(
              [
                "series,start_um,end_um,value_" + f.unit,
                ...[curve, second].flatMap((c, i) =>
                  c
                    ? c.segments.map((row) =>
                        [
                          i ? "reference" : "current",
                          ...(custom ? [row[0] + c.length / 2, row[1] + c.length / 2, row[2]] : row),
                        ].join(","),
                      )
                    : [],
                ),
              ].join("\n"),
              project.name + "-profile.csv",
            )
          }
        >
          <Download />
        </button>
      </header>
      <div className="graph">
        <div
          className="trace"
          onPointerLeave={() => {
            read(null);
            chart.current?.closest(".work2")?.dispatchEvent(new CustomEvent("trace-point"));
          }}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const t = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
            read(t);
            const v = (t - 0.5) * curve.length;
            const detail = custom
              ? onPath(custom, t * curve.length)
              : vertical
                ? [point?.[0] ?? 0, v]
                : [v, point?.[1] ?? 0];
            chart.current?.closest(".work2")?.dispatchEvent(new CustomEvent("trace-point", { detail }));
          }}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const v = ((e.clientX - box.left) / box.width - 0.5) * curve.length;
            probe(
              custom ? onPath(custom, v + curve.length / 2) : vertical ? [point?.[0] ?? 0, v] : [v, point?.[1] ?? 0],
            );
          }}
        >
          <div className="limits">
            <small>{numeric(verticalRange.high, 4)}</small>
            <small>{verticalRange.unit}</small>
            <small>{numeric(verticalRange.low, 4)}</small>
          </div>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" fill="none" aria-label="Line profile">
            {traces.map(
              (path, i) =>
                path && (
                  <path
                    key={i}
                    d={path}
                    vectorEffect="non-scaling-stroke"
                    strokeWidth="1.7"
                    stroke={i ? "#e99e42" : "var(--blue)"}
                    strokeDasharray={i ? "5 3" : undefined}
                  />
                ),
            )}
          </svg>
          {(!custom || hover !== null) && <div className="hair" style={{ left: x * 100 + "%" }} />}
          {hover !== null && value != null && (
            <span className="readout" style={x < 0.5 ? { left: x * 100 + "%" } : { right: (1 - x) * 100 + "%" }}>
              {formatQuantity(custom ? coordinate + curve.length / 2 : coordinate,"µm",5)} · {formatQuantity(value,f.unit,5)}
            </span>
          )}
        </div>
        <div className="spread">
          <small>{numeric(horizontalRange.low,5)}</small>
          <small>{custom ? "Distance" : vertical ? "y" : "x"} ({horizontalRange.unit})</small>
          <small>{numeric(horizontalRange.high,5)}</small>
        </div>
      </div>
    </section>
  );
}
