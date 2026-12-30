import { TemplateButton, type CreateProject } from "./TemplateButton";
import { useEffect, useRef, useState } from "react";
import { download } from "./model";
import { runJob } from "./solver";

type Spec = {
  title: string;
  observable: string;
  unit: string;
  control: string;
  axis: string;
  low: number;
  high: number;
  step: number;
  default: number;
  target: number;
};
export type FlagshipCatalog = Record<string, Spec>;
type Checkpoint = { format: "router-1"; variables: number[]; loss?: number[] };
type Profile = { points: [number, number][]; label: string; x: string };
type Report = {
  control: number;
  seconds: number;
  peakBytes?: number;
  passed: boolean;
  profile: Profile;
  layout?: number[][];
  note: string;
  metrics: Record<string, number>;
  levels: { resolution: number; value: number; change: number | null; seconds: number | null }[];
  checks: { label: string; passed: boolean; error: number; limit: number; unit: string; advice: string }[];
  files: { html: string; python: string; csv: string };
  checkpoint?: Checkpoint;
};
const fmt = (n: number) => String(Number(n.toPrecision(5)));

function ProfilePlot({ data }: { data: Profile }) {
  const [probe, inspect] = useState<number>();
  const xs = data.points.map((p) => p[0]),
    ys = data.points.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const x = (v: number) => 10 + (460 * (v - x0)) / (x1 - x0 || 1);
  const y = (v: number) => 116 - (102 * (v - y0)) / (y1 - y0 || 1);
  const point = data.points[probe ?? -1];
  return (
    <figure>
      <figcaption>
        {data.label} · {point ? fmt(point[1]) : fmt(y0) + " – " + fmt(y1)}
      </figcaption>
      <svg
        viewBox="0 0 480 130"
        role="img"
        aria-label={data.label}
        onPointerLeave={() => inspect(undefined)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const pos = x0 + ((((e.clientX - box.left) * 480) / box.width - 10) * (x1 - x0)) / 460;
          inspect(xs.reduce((i, v, j) => (Math.abs(v - pos) < Math.abs(xs[i] - pos) ? j : i), 0));
        }}
      >
        {[14, 65, 116].map((v) => (
          <path key={v} d={`M10 ${v}H470`} stroke="currentColor" opacity=".18" />
        ))}
        <polyline
          stroke="#149d94"
          strokeWidth="2.5"
          fill="none"
          points={data.points.map(([a, b]) => x(a) + "," + y(b)).join(" ")}
        />
        {data.points.length < 40 &&
          data.points.map(([a, b], i) => <circle key={i} cx={x(a)} cy={y(b)} r={3} fill="#149d94" />)}
        {point && <circle cx={x(point[0])} cy={y(point[1])} r={5} fill="currentColor" />}
      </svg>
      <small>
        {data.x} · {point ? fmt(point[0]) : fmt(x0) + " – " + fmt(x1)}
      </small>
    </figure>
  );
}

function Layout({ grid }: { grid: number[][] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    grid.forEach((row, j) =>
      row.forEach((v, i) => {
        ctx.fillStyle = `hsl(${223 - v * 57} 65% ${15 + 58 * v}%)`;
        ctx.fillRect(i, grid.length - 1 - j, 1, 1);
      }),
    );
  }, [grid]);
  return (
    <figure>
      <figcaption>Dielectric distribution · 2 × 1.2 µm</figcaption>
      <canvas width={grid[0].length} height={grid.length} ref={ref} aria-label="Filtered dielectric fill" />
      <small>Navy 0% · mint 100% fill</small>
    </figure>
  );
}

export function Flagships({ catalog, createProject,id,select }: { catalog: FlagshipCatalog; createProject: CreateProject;id:string;select:(id:string)=>void }) {
  return (
    <section className="flagship">
      <h2>Flagship studies</h2>
      <label>
        Study
        <select value={id} onChange={(e) => select(e.target.value)}>
          {Object.entries(catalog).map(([key, item]) => (
            <option key={key} value={key}>
              {item.title}
            </option>
          ))}
        </select>
      </label>
      {catalog[id] && <Experiment createProject={createProject} key={id} id={id} spec={catalog[id]} />}
    </section>
  );
}

function Experiment({ id, spec, createProject }: { id: string; spec: Spec; createProject: CreateProject }) {
  const [value, set] = useState(spec.default),
    [target, aim] = useState(spec.target);
  const [report, show] = useState<Report>(),
    [pinned, pin] = useState<Report>();
  const [stage, update] = useState(""),
    [error, warn] = useState("");
  const [snapshot, save] = useState<Checkpoint>();
  const active = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );
  const router = id === "router",
    unit = router ? "pp" : "%";
  async function run(checkpoint?: Checkpoint) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    update("Waiting for worker…");
    warn("");
    show(undefined);
    save(checkpoint);
    try {
      const result = await runJob<Report, Checkpoint>(
        { study: id, value, target, checkpoint },
        "flagship",
        controller.signal,
        update,
        save,
      );
      show(result);
      save(result.checkpoint);
    } catch (e) {
      if (!controller.signal.aborted) warn(String(e));
    } finally {
      active.current = null;
      update("");
    }
  }
  const last = report?.levels.at(-1),
    baseline = pinned?.levels.at(-1);
  return (
    <>
      <fieldset disabled={!!stage}>
        <div className="flagship-controls">
          <label>
            {spec.control} · {value}
            <input
              type="range"
              min={spec.low}
              max={spec.high}
              step={spec.step}
              value={value}
              onChange={(e) => {
                set(+e.target.value);
                show(undefined);
              }}
            />
          </label>
          <label>
            Mesh target · {unit}
            <input
              type="number"
              min=".001"
              max="50"
              step="any"
              value={target || ""}
              onChange={(e) => {
                aim(+e.target.value);
                show(undefined);
              }}
            />
          </label>
        </div>
        <div className="inverse-actions">
          <button className="primary" disabled={target < 0.001 || target > 50} onClick={() => run()}>
            Run study
          </button>
          <TemplateButton id={id} inputs={{value,target}} createProject={createProject} />
          {router && snapshot && (
            <button disabled={target < 0.001 || target > 50} onClick={() => run(snapshot)}>
              Resume design
            </button>
          )}
          {report && <button onClick={() => pin(report)}>Pin comparison</button>}
          {pinned && <button onClick={() => pin(undefined)}>Clear comparison</button>}
        </div>
        {router && (
          <details>
            <summary>Restore checkpoint</summary>
            <input
              type="file"
              accept=".json"
              aria-label="Load router checkpoint"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  if (file.size > 131072) throw Error();
                  const data = JSON.parse(await file.text());
                  if (
                    data?.format !== "router-1" ||
                    !Array.isArray(data.variables) ||
                    !data.variables.every((v: unknown) => typeof v === "number" && v >= 0 && v <= 1)
                  )
                    throw Error();
                  save({ format: "router-1", variables: data.variables });
                  warn("");
                  show(undefined);
                } catch {
                  warn("Choose a saved router checkpoint.");
                }
              }}
            />
          </details>
        )}
      </fieldset>
      {stage && (
        <p role="status">
          {stage} <button onClick={() => active.current?.abort()}>Cancel</button>
        </p>
      )}
      {snapshot && (
        <button
          onClick={() =>
            download(
              JSON.stringify({ format: snapshot.format, variables: snapshot.variables }),
              "router-checkpoint.json",
            )
          }
        >
          Save checkpoint
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {stage && snapshot?.loss && (
        <ProfilePlot
          data={{ label: "Accepted objective", x: "Step", points: snapshot.loss.map((v, i) => [i, v]) }}
        />
      )}
      {report && last && (
        <>
          <h3>
            {spec.observable} · {fmt(last.value)} {spec.unit}
          </h3>
          <p role="status">
            {report.passed ? "✅ Checks passed" : "❌ Review required"} · {report.seconds.toFixed(3)} s{" "}
            {report.peakBytes ? `· ${(report.peakBytes / 1048576).toFixed(0)} MiB worker peak` : ""}
          </p>
          {pinned && baseline && (
            <p>
              At {pinned.control} the result was {fmt(baseline.value)} {spec.unit}. Change ·{" "}
              {fmt(last.value - baseline.value)} {spec.unit}
            </p>
          )}
          <div className="flagship-visual">
            {report.layout && <Layout grid={report.layout} />}
            <ProfilePlot data={report.profile} />
          </div>
          <div className="flagship-table">
            <table>
              <thead>
                <tr>
                  <th>Measurement</th>
                  {pinned && <th>Pinned</th>}
                  <th>Current</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(report.metrics).map(([key, v]) => (
                  <tr key={key}>
                    <td>{key}</td>
                    {pinned && <td>{fmt(pinned.metrics[key])}</td>}
                    <td>{fmt(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h4>Verification</h4>
          {report.checks.map((c) => (
            <p key={c.label}>
              {c.passed ? "✅" : "❌"} {c.label} · {fmt(c.error)} {c.unit} / limit {c.limit} {c.unit}{" "}
              {!c.passed && <strong>{c.advice}</strong>}
            </p>
          ))}
          <details>
            <summary>Refinement history</summary>
            <div className="flagship-table">
              <table>
                <thead>
                  <tr>
                    <th>{spec.axis}</th>
                    <th>{spec.unit}</th>
                    <th>Change · {unit}</th>
                    <th>Time · s</th>
                  </tr>
                </thead>
                <tbody>
                  {report.levels.map((l) => (
                    <tr key={l.resolution}>
                      <td>{l.resolution}</td>
                      <td>{fmt(l.value)}</td>
                      <td>{l.change === null ? "—" : fmt(l.change)}</td>
                      <td>{l.seconds === null ? "—" : fmt(l.seconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <p>{report.note}</p>
          <div className="inverse-actions">
            <button onClick={() => download(report.files.html, id + ".html")}>HTML report</button>
            <button onClick={() => download(report.files.python, id + ".py")}>Python script</button>
            <button onClick={() => download(report.files.csv, id + ".csv")}>CSV</button>
            <button
              onClick={() => download(JSON.stringify({ ...report, files: undefined }, null, 2), id + ".json")}
            >
              Study JSON
            </button>
          </div>
        </>
      )}
    </>
  );
}
