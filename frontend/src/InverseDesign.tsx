import { About } from "./About";
import { ThemeButton, useStudioLight } from "../vendor/scientific-studio/components";
import { SystemFigure } from "./SystemFigure";
import { useState, useEffect } from "react";
import { StudioHome } from "./StudioBar";
import { download } from "./model";

const examples = {
  thermal: ["Heat spreader", "W", "K", "W/(m·K)", "300.01\n1,300.21\n2,300.39\n3,300.62", "0.02"],
  electric: ["Conductor", "A", "V", "S/m", "0.001\n1,0.041\n2,0.080\n3,0.122", "0.002"],
  duct: [
    "Duct flow restrictor",
    "Pa/m",
    "m³/s",
    "Pa·s",
    "0\n1,0.00000110\n2,0.00000224\n3,0.00000332",
    "1e-8",
  ],
  elastic: ["Cantilever", "N", "m", "Pa", "0\n1,2.4e-7\n2,4.9e-7\n3,7.1e-7", "1e-8"],
};
type Kind = keyof typeof examples;
const defaults = { fill: 40, margin: 1, radius: 1, bias: 10, iterations: 8, target: 3, sharpness: 1, feedback: 0, partitions: 0 };
const controls = [
  ["fill", "Material · %", 10, 90, 1],
  ["margin", "Fixed columns per end", 0, 5, 1],
  ["radius", "Filter radius · cells", 0, 3, 1],
  ["bias", "Logit tilt · ×0.01", 0, 20, 1],
  ["iterations", "Step limit", 1, 25, 1],
  ["sharpness", "Projection sharpness", 1, 4, 1],
  ["feedback", "Heater feedback · %/K", 0, 100, 1],
  ["target", "Mesh target · %", 0.1, 20, 0.1],
] as const;
type Design = {
  solver: string;
  materialFraction: number;
  controller?: {power:number; iterations:number; adjointIterations:number};
  estimate?: { reason: string; correction: number | null };
  meshValues?: number[];
  density: number[][];
  initial: number;
  final: number;
  refined: number;
  change: number;
  passed: boolean;
  history: number[];
  status: string;
};
type Fit = {
  coefficient: number;
  standardError: number;
  offset: number;
  condition: number;
  holdoutRMSE: number;
  prediction: number[];
  standardizedResidual: number[];
};
const fmt = (n: number) => Number(n.toPrecision(4)).toString();

export function InverseDesign({ splitter, available, advanced }: { advanced?:boolean; splitter: () => void; available: boolean }) {
  const [kind, pick] = useState<Kind>("thermal");
  const [fit, mode] = useState(false);
  const [restored, restore] = useState<{ kind: Kind; csv?: string; params?: typeof defaults }>();
  const [problem, report] = useState("");
  const [revision, reset] = useState(0);
  async function reopen(file: File) {
    try {
      if (file.size > 500000) throw Error();
      const saved = JSON.parse(await file.text());
      const input = saved.schema === "studio-run/1" && saved.study?.operation === "inverse"
        ? {...saved.study.controls, kind: saved.inputs.kind} : saved.input;
      if (typeof input.kind !== "string" || !Object.hasOwn(examples, input.kind)) throw Error();
      if (input.csv !== undefined) {
        if (typeof input.csv !== "string" || input.csv.length > 60000) throw Error();
        restore({ kind: input.kind, csv: input.csv });
      } else {
        const params = { ...defaults };
        for (const [key, , min, max, step] of controls) {
          const value = input[key] === undefined && (key === "sharpness" || key === "feedback") ? defaults[key] : input[key];
          if (
            !Number.isFinite(value) ||
            value < min ||
            value > max ||
            Math.abs(value / step - Math.round(value / step)) > 1e-7
          )
            throw Error();
          params[key] = value;
        }
        params.partitions = input.partitions === undefined ? 0 : input.partitions;
        if (![0, 2, 3, 4, 5, 6, 7, 8].includes(params.partitions) ||
          (params.partitions && input.kind === "elastic") || (params.feedback && input.kind !== "thermal") ||
          (!advanced && (params.feedback || params.partitions || params.sharpness !== 1))) throw Error();
        restore({ kind: input.kind, params });
      }
      report("");
      pick(input.kind);
      mode(input.csv !== undefined);
      reset((n) => n + 1);
    } catch {
      report("Choose a saved inverse study JSON with valid inputs.");
    }
  }
  if (!available)
    return (
      <section className="inverse">
        <SystemFigure id={kind === "duct" ? "inverse-duct" : kind} />
        <h2>Inverse design</h2>
        <p>
          Material allocation and measurement fitting require an OptiFEM engine with material_response.
          Install the matching development build and restart Studio.
        </p>
        <button onClick={splitter}>Photonic splitter ↗</button>
      </section>
    );
  return (
    <section className="inverse">
      <SystemFigure id={kind === "duct" ? "inverse-duct" : kind} />
      <h2>Inverse design</h2>
      <div className="inverse-actions">
        <button aria-pressed={!fit} onClick={() => mode(false)}>
          Allocate material
        </button>
        <button aria-pressed={fit} onClick={() => mode(true)}>
          Fit measurements
        </button>
        <button onClick={splitter}>Photonic splitter ↗</button>
      </div>
      <label>
        Specimen
        <select value={kind} onChange={(e) => pick(e.target.value as Kind)}>
          {Object.entries(examples).map(([id, [label]]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <details>
        <summary>Reopen saved inputs</summary>
        <p>Load a saved JSON and rerun to calculate fresh results.</p>
        <input
          aria-label="Load inverse study"
          type="file"
          accept=".json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void reopen(file);
            e.target.value = "";
          }}
        />
        {problem && <p role="alert">{problem}</p>}
      </details>
      <Study
        key={kind + fit + revision}
        advanced={advanced}
        kind={kind}
        fit={fit}
        saved={restored?.kind === kind ? restored : undefined}
      />
    </section>
  );
}

function Study({
  advanced,
  kind,
  fit,
  saved,
}: {
  advanced?:boolean;
  kind: Kind;
  fit: boolean;
  saved?: { csv?: string; params?: typeof defaults };
}) {
  const [, load, response, unit, sample, sigma] = examples[kind];
  const [csv, edit] = useState(
    saved?.csv ??
      "load,response,sigma,set\n" +
        ("0," + sample)
          .split("\n")
          .map((line, i) => line + "," + sigma + "," + (i === 3 ? "test" : "fit"))
          .join("\n"),
  );
  const [params, change] = useState(saved?.params ?? defaults);
  const [result, set] = useState<Design | Fit>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const input = fit ? { kind, csv } : { kind, ...params };
  const [record, keep] = useState<object>();
  async function run() {
    warn("");
    wait(true);
    set(undefined);
    try {
      const r = await fetch("/api/section/study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: {kind}, study: {operation: "inverse", controls: fit ? {csv} : params} }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? "Check inputs");
      keep(body);
      set(body.data);
    } catch (e) {
      warn(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <p>
        20 × 10 mm ·{" "}
        {kind === "duct"
          ? "no-slip walls, fully developed axial flow"
          : kind === "elastic"
            ? "2 mm thick, clamped left, downward end load"
            : "unit depth, left edge fixed, " + (fit ? "full" : "upper half of") + " right edge loaded"}
      </p>
      <fieldset disabled={busy}>
        {fit ? (
          <>
            <p>
              Example data are synthetic. Replace with CSV. Load in {load}, response and known standard
              deviation in {response}. Test rows stay out of the fit.
            </p>
            <input
              aria-label="Import measurements"
              type="file"
              accept=".csv"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (file.size > 60000) {
                  warn("Choose a CSV under 60 kB.");
                  return;
                }
                wait(true);
                set(undefined);
                warn("");
                try {
                  edit(await file.text());
                } catch {
                  warn("Could not read CSV.");
                } finally {
                  wait(false);
                }
              }}
            />
            <textarea
              rows={6}
              aria-label="Measurements CSV"
              value={csv}
              onChange={(e) => {
                edit(e.target.value);
                set(undefined);
              }}
            />
          </>
        ) : (
          <>
            <p>
              Minimize {kind === "duct" ? "volume flow" : "end response"} at {params.feedback ? "up to " : ""}1 {load} under nominal and
              opposite vertical biases. Fixed columns retain the starting fraction.
            </p>
            <div className="inverse-grid">
              {advanced && kind !== "elastic" && (
                <label>Linear solver
                  <select value={params.partitions} onChange={(e) => {
                    change({...params, partitions: Number(e.target.value)});
                    set(undefined);
                  }}>
                    <option value={0}>Direct</option>
                    {[2,3,4,5,6,7,8].map(n => <option key={n} value={n}>Schwarz CG · {n} regions</option>)}
                  </select>
                </label>
              )}
              {controls.filter(([key]) => key === "feedback" ? advanced && kind === "thermal" : key !== "sharpness" || advanced).map(([key, label, min, max, step]) => (
                <label key={key}>
                  {label} · {params[key]}
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={params[key]}
                    onChange={(e) => {
                      change({ ...params, [key]: +e.target.value });
                      set(undefined);
                    }}
                  />
                </label>
              ))}
            </div>
            {advanced && <p>Higher sharpness favors solid and empty cells while preserving the material budget.
              {kind === "thermal" && " Feedback reduces the 1 W heater power as the sensor temperature rises. Set zero for constant power."}
            </p>}
          </>
        )}
        <button className="primary" onClick={run}>
          {busy ? "Solving…" : fit ? "Fit coefficient" : "Optimize material"}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div aria-live="polite">
          {"density" in result ? (
            <>
              <h3>
                {kind === "duct" ? "Volume flow" : "End response"} · {fmt(result.initial)} →{" "}
                {fmt(result.final)} {response}
              </h3>
              <svg
                viewBox="0 0 360 112"
                role="img"
                aria-label="Optimized material distribution and worst case loss"
              >
                {result.density.map((row, j) =>
                  row.map((v, i) => (
                    <rect
                      key={12 * j + i}
                      x={16 * i}
                      y={16 * (5 - j) + 8}
                      width="15.5"
                      height="15.5"
                      fill={`hsl(${210 - 45 * v} 72% ${17 + 58 * v}%)`}
                    >
                      <title>{(100 * v).toFixed(1)}% material</title>
                    </rect>
                  )),
                )}
                <path d="M210 8V104H358" fill="none" stroke="currentColor" opacity=".35" />
                <polyline
                  stroke="#13a98c"
                  strokeWidth="2"
                  fill="none"
                  points={result.history
                    .map((v, i, a) =>
                      [
                        212 + (144 * i) / Math.max(1, a.length - 1),
                        10 + (90 * (a[0] - v)) / Math.max(1e-9, a[0] - a[a.length - 1]),
                      ].join(","),
                    )
                    .join(" ")}
                />
              </svg>
              <p>
                Dark 0% → light 100% · Worst normalized loss {fmt(result.history[0])} →{" "}
                {fmt(result.history[result.history.length - 1])} in {result.history.length - 1} steps ·{" "}
                {result.status}
              </p>
              <p>
                ✅ Gradient checks · {result.passed ? "✅ Mesh target met" : "❌ Mesh target missed"} ·{" "}
                {result.change.toFixed(2)}% maximum recent change · finest grid {fmt(result.refined)}{" "}
                {response}
              </p>
              {advanced && <p>{result.solver} · {fmt(100 * result.materialFraction)}% material
                {result.controller && <> · Regulated power {fmt(result.controller.power)} W · {result.controller.iterations} forward and {result.controller.adjointIterations} adjoint iterations on the finest grid</>}
              </p>}
              {result.estimate && (
                <details>
                  <summary>Mesh history · {result.estimate.reason}</summary>
                  <p>
                    Coarse to fine · {result.meshValues?.map(fmt).join(" → ")} {response}
                  </p>
                  {result.estimate.correction != null && (
                    <p>
                      Estimated absolute Richardson correction · {fmt(result.estimate.correction)} {response}
                    </p>
                  )}
                </details>
              )}
            </>
          ) : (
            <>
              <h3>
                Fitted coefficient · {fmt(result.coefficient)} {unit}
              </h3>
              <p>
                Standard error {fmt(result.standardError)} {unit} · Offset {fmt(result.offset)} {response} ·
                Scaled condition number {fmt(result.condition)}
              </p>
              <p>
                Held-out RMSE · {fmt(result.holdoutRMSE)} {response}
              </p>
              <details>
                <summary>Predictions and residuals</summary>
                <table>
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Prediction · {response}</th>
                      <th>Residual / σ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.prediction.map((v, i) => (
                      <tr key={i}>
                        <td>{i + 1}</td>
                        <td>{fmt(v)}</td>
                        <td>{fmt(result.standardizedResidual[i])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          )}
          <button
            onClick={() => download(JSON.stringify({ ...record, input, result }, null, 2), "inverse-" + kind + ".json")}
          >
            Save inputs and results
          </button>
        </div>
      )}
    </>
  );
}

export function MaterialDesign() {
  const light = useStudioLight();
  const [capabilities, setCapabilities] = useState<{materialResponse:boolean; projectedDesign?:boolean}>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    document.title = "Material design · OptiFEM Studio";
    const controller = new AbortController();
    fetch("/api/devices", {signal: controller.signal})
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(setCapabilities)
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  const back = () => location.assign("/?gallery=studies");
  return (
    <main className="material-workspace">
      <header className="bar studio-bar">
        <StudioHome light={light} onHome={back} label="Return to Studies" />
        <strong>Material design</strong>
        <button onClick={back}>Back to Studies</button>
        <div className="grow" /><div className="bar-settings"><About /><ThemeButton /></div>
      </header>
      <article className="study-lab">
        {failed ? <p role="alert">Could not load the solver information. Check the Studio server.</p>
          : capabilities ?
          <InverseDesign available={capabilities.materialResponse} advanced={capabilities.projectedDesign}
            splitter={() => location.assign("/?study=adjoint-splitter")} />
          : <p role="status">Loading design tools…</p>}
      </article>
    </main>
  );
}
