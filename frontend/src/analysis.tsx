import { RegionSummary, Trace } from "./insights";
import { useState, useMemo } from "react";
import { Camera, Columns2, Trash2, ChevronDown, ChevronUp, Download, Pin, LocateFixed } from "lucide-react";
import { Result, Point, Project, Curve, pathSample, onPath, sample, numeric, download } from "./model";
import { NumberBox, Group, ResultFields } from "./controls";

export type Reference = { timeNs?: number; project: Project; data: Result; run: number };
export const palettes = {
  Ocean: ["#0c182c", "#153c78", "#2271b5", "#20bdcd", "#bcf2cf", "#fffaae"],
  Thermal: ["#100828", "#48216e", "#942c68", "#db503b", "#fd9d23", "#fcffa4"],
  Viridis: ["#440154", "#443983", "#31688e", "#21918c", "#35b779", "#90d743", "#fde725"],
  Balance: ["#204fa1","#469ad3","#b6dce9","#f6f6ed","#fac090","#da5c44","#962844"],
  Gray: ["#111111", "#ffffff"],
};
export type Palette = keyof typeof palettes;
export function cellAt(data: Result, [x, y]: Point) {
  return data.cells.findIndex(([i, j, k]) => {
    const a = data.points[i],
      b = data.points[j],
      c = data.points[k];
    const cross = (u: Point, v: Point) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]);
    const ab = cross(a, b),
      bc = cross(b, c),
      ca = cross(c, a);
    return Math.min(ab, bc, ca) >= -1e-14 || Math.max(ab, bc, ca) <= 1e-14;
  });
}
export function Results({
  frame, region, difference,
  current,
  reference,
  store,
  compare,
  toggle,
  field,
  select,
  other,
  point,
  probe,
}: {
  frame: number;
  region: number;
  difference: (relative:boolean)=>void;
  current: Reference;
  reference: Reference | null;
  store: (r: Reference | null) => void;
  compare: boolean;
  toggle: (v: boolean) => void;
  field: number;
  select: (next: number) => void;
  other: number;
  point: Point | null;
  probe: (v: Point | null) => void;
}) {
  const { data, project, run } = current;
  const f = data.fields[field];
  const pos = point ?? [0, 0];
  const i = cellAt(data, pos),
    j = reference && compare ? cellAt(reference.data, pos) : -1;
  const a = f.values[i],
    b = reference?.data.fields[other]?.values[j];
  return (
    <>
      <ResultFields
        fields={data.fields}
        label="Field"
        run={run}
        index={field}
        select={select}
        field={f}
        locate={value => {
          const nodes = data.cells[f.values.indexOf(value)];
          if (nodes) probe([0,1].map(k => nodes.reduce((sum,id) => sum + data.points[id][k]/3, 0)) as Point);
        }}
        min={Math.min(...f.values)}
        max={Math.max(...f.values)}
      />
      <Group name="Point probe" help="Choose Place probe and click the field, or enter coordinates here.">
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
          <b>{a == null ? "—" : numeric(a, 7) + " " + f.unit}</b>
        </div>
        {data.timeline?.samples[field] && i >= 0 && <Trace samples={data.timeline.samples[field]} index={i}
          frame={frame} duration={data.timeline.duration} unit={f.unit} />}
        {b != null && a != null && (
          <>
            <div className="metric">
              Reference
              <b>
                {numeric(b, 7)} {f.unit}
              </b>
            </div>
            <div className="metric">
              Current − reference
              <b>
                {numeric(a - b)} {f.unit}
              </b>
            </div>
          </>
        )}
      </Group>
      <RegionSummary data={data} project={project} region={region} field={field} />
      <section className="capture">
        {!reference ? (
          <button className="outline" onClick={() => store(current)}>
            <Camera />
            Keep as reference
          </button>
        ) : (
          <>
            <div className="spread">
              <span>Reference · Run {reference.run}{reference.timeNs !== undefined && " · "+numeric(reference.timeNs)+" ns"}</span>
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
            {compare && other >= 0 && <div className="row compare-fields">
              <button onClick={()=>difference(false)} data-help="Add the displayed frame minus the stored reference, sampled at triangle centres.">Δ field</button>
              <button onClick={()=>difference(true)} data-help="Add the difference as a percentage of the peak absolute reference value.">Δ / peak (%)</button>
            </div>}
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
      <Group name="Solution metrics">
        {data.metrics.map(([name, v]) => (
          <div className="metric" key={name}>
            {name}
            <b>{v}</b>
          </div>
        ))}
      </Group>
    </>
  );
}
export function Profile({
  path,
  drawPath,
  expanded,
  expand,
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
  expanded: boolean;
  expand: (b: boolean) => void;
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
  const x = hover ?? (custom ? 0.5 : (point?.[vertical ? 1 : 0] ?? 0) / curve.length + 0.5);
  const coordinate = (x - 0.5) * curve.length;
  const value = curve.segments.find(([a, b]) => a <= coordinate && b >= coordinate)?.[2];
  return (
    <section className="profile">
      <header>
        <button title="Toggle profile" aria-expanded={expanded} onClick={() => expand(!expanded)}>
          {expanded ? <ChevronDown /> : <ChevronUp />}Line profile
        </button>
        <button
          aria-pressed={!!path}
          onClick={() => {
            drawPath(path ? null : []);
            expand(true);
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
      {expanded && (
        <div className="graph">
          <div
            className="trace"
            onPointerLeave={() => read(null)}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              read(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)));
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
              <small>{numeric(high, 4)}</small>
              <small>{f.unit}</small>
              <small>{numeric(low, 4)}</small>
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
                {numeric(custom ? coordinate + curve.length / 2 : coordinate)} µm · {numeric(value)} {f.unit}
              </span>
            )}
          </div>
          <div className="spread">
            <small>{custom ? 0 : -curve.length / 2}</small>
            <small>{custom ? "Distance" : vertical ? "y" : "x"} (µm)</small>
            <small>{custom ? numeric(curve.length, 5) : curve.length / 2}</small>
          </div>
        </div>
      )}
    </section>
  );
}
