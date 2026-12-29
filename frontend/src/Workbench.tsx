import { useEffect, useRef, useState } from "react";
import {
  download,
  numeric,
  parse,
  studyDefaults,
  type Project,
  type Recipe,
  type Result,
  type SearchRow,
} from "./model";
import { newPlan, studyAdapter, designPlan, type Plan } from "./studyPlan";
import { planarSolver } from "./solver";
import { studyReading } from "./measureStudy";
import "./studyWorkbench.css";

type Output = { model: Project; data: Result };

type Props = {
  model: Project;
  launch:(plan:Plan)=>void;
  result: Result | null;
  selected: number;
  apply: (p: Project) => void;
  accept: (run: Output) => void;
};

export function Workbench({ model, result, selected, apply, accept, launch }: Props) {
  const [draft, set] = useState(() => structuredClone(model));
  const axes = studyAdapter(draft).axes.filter(a=>a.key!=="$mesh");
  const [plan, change] = useState<Recipe>(
    () =>
      model.workbench ?? {
        ...studyDefaults,
        region: model.items[selected]?.name ?? model.items.find((s) => s.op === "layer")?.name ?? "",
        axis: axes[0]?.key ?? "",
        low: (axes[0]?.value ?? 1) * 0.8,
        high: axes[0]?.value ? axes[0].value * 1.2 : 1,
        end: model.study.wavelength + 100,
        observable: result?.observables[0]?.[0] ?? "",
      },
  );
  const axis = axes.find((a) => a.key === plan.axis);
  const [rows, list] = useState<SearchRow[]>(() => result?.searchRows ?? []),
    [best, keep] = useState<Output>(),
    [stage, status] = useState(""),
    [error, warn] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const ports = plan.kind === "ports",
    search = plan.kind === "search";
  const [readout, inspect] = useState("");
  const config = { ...draft, workbench: ports ? {...plan,steps:0} : plan };
  const fixed = !!(model.flow || model.equations || model.transient);
  const { heat, electric, optical } = draft.physics;
  const links = draft.coupling ?? { joule: true, thermal: true, pockels: true };
  const data = best?.data ?? result;
  const limits = rows.map((r) => r.value);
  const min = Math.min(...limits),
    max = Math.max(...limits);
  const options = Array.from(
    new Set([...(data?.observables.map(([k]) => k) ?? []), plan.observable, plan.limit]),
  ).filter(Boolean);
  function reset() {
    inspect("");
    list([]);
    keep(undefined);
    warn("");
  }
  function patch(changes: Partial<Recipe>) {
    reset();
    change({ ...plan, ...changes });
  }
  function number(key: keyof typeof studyDefaults, label: string, min?: number, max?: number, step: number | "any" = "any") {
    return (
      <label>
        {label}
        <input
          type="number"
          step={step}
          value={Number.isNaN(plan[key]) ? "" : plan[key]}
          min={min}
          max={max}
          required
          onChange={(e) => patch({ [key]: e.target.valueAsNumber })}
        />
      </label>
    );
  }
  function link(key: keyof typeof links, name: string, enabled: boolean) {
    return (
      <label className="wb-link">
        <input
          type="checkbox"
          checked={enabled && links[key]}
          disabled={!enabled}
          onChange={() => {
            reset();
            set({ ...draft, coupling: { ...links, [key]: !links[key] } });
          }}
        />
        {name}
      </label>
    );
  }
  async function run() {
    if (controller.current) return;
    const job = (controller.current = new AbortController());
    reset();
    status("Preparing model");
    try {
      if (search && (!axis || plan.low === plan.high)) throw Error("Choose a variable and two different bounds.");
      const model = parse(structuredClone(config));
      if(search || ports){
        if(ports){
          launch(designPlan(model,plan.steps||10));
        } else {
          const study=newPlan(model,studyAdapter(model));
          launch({...study,method:"Optimize",title:model.name+" · Parameter search",
            axes:[{key:axis!.key,low:Math.min(plan.low,plan.high),high:Math.max(plan.low,plan.high),count:plan.count,spacing:"Linear"}],
            metric:plan.reduction==="observable"?plan.observable:"Workbench measurement",
            goal:plan.goal==="min"?"Minimize":plan.goal==="max"?"Maximize":"Target",target:plan.target,
            constraint:plan.limit,limit:plan.ceiling});
        }
        return;
      }
      const data=await planarSolver.run(model,"solve",job.signal,status);
      if(!job.signal.aborted)keep({model,data});
    } catch (e) {
      if (!job.signal.aborted) warn((e as Error).message);
    } finally {
      status("");
      controller.current = null;
    }
  }
  return (
    <form
      className="wb-study"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <fieldset disabled={!!stage}>
        <div className="wb-switch">
          {Object.entries({
            measure: "Measure",
            search: "Parameter search",
            ports: "Port design",
          }).map(([key, title]) => (
            <button
              key={key}
              type="button"
              aria-pressed={plan.kind === key}
              disabled={key === "ports" && fixed}
              onClick={() => patch({ kind: key })}
            >
              {title}
            </button>
          ))}
        </div>
        <div className="wb-grid">
          <section>
            <h3>01 · {draft.name}</h3>
            <p>
              {draft.w} × {draft.h} µm · {draft.items.length} shapes · resolution {draft.study.res}
            </p>
            {ports ? (
              <>
                <label>
                  Design layer
                  <select
                    required
                    value={draft.items.some((s) => s.name === plan.region && s.op === "layer") ? plan.region : ""}
                    onChange={(e) => patch({ region: e.target.value })}
                  >
                    <option value="">Select a layer</option>
                    {draft.items.map(
                      (s, i) =>
                        s.op === "layer" && (
                          <option key={i} value={s.name}>
                            {s.name} · n {numeric(s.mat.n, 6)}
                          </option>
                        ),
                    )}
                  </select>
                </label>
                <p>
                  Draw the layer in Geometry. Fill interpolates from the background permittivity to the layer material.
                  Leave fixed leads at both ends.
                </p>
                <div className="wb-pair">
                  {number("incident", "Left input mode", 1, 16, 1)}

                  {number("radius", "Filter radius · nm", 0, 1e5)}
                  {number("fill", "Max mean fill · %", 1, 100)}
                  {number("offset", "Permittivity ±", 0, 10)}
                  {number("accuracy", "Target miss · pp", 0.0001, 100)}
                  {number("meshLimit", "Mesh change · pp", 0.0001, 100)}
                </div>
                <label className="wb-link"><input type="checkbox" checked={!!plan.dualGrid}
                  onChange={event=>patch({dualGrid:event.target.checked})}/>Optimize on two meshes</label>
                {plan.dualGrid&&<small>The refined nominal power contributes to the objective. Validate the design on a separate mesh.</small>}
              </>
            ) : fixed ? (
              <p>Physics follows this drawing’s specialized solver. Change its inputs in Physics.</p>
            ) : (
              <>
                <div className="wb-chain">
                  <label>
                    Electrical
                    <select
                      value={electric}
                      onChange={(e) => {
                        reset();
                        set({
                          ...draft,
                          physics: {
                            ...draft.physics,
                            electric: e.target.value as typeof electric,
                          },
                        });
                      }}
                    >
                      <option value="off">Off</option>
                      <option value="current">DC conduction</option>
                      <option value="static">Electrostatics</option>
                    </select>
                  </label>
                  {link("joule", "↓ Joule heating", electric === "current" && heat)}
                  <label>
                    <input
                      type="checkbox"
                      checked={heat}
                      onChange={() => {
                        reset();
                        set({
                          ...draft,
                          physics: { ...draft.physics, heat: !heat },
                        });
                      }}
                    />{" "}
                    Heat transfer
                  </label>
                  {link("thermal", "↓ Thermo-optic shift", heat && optical)}
                  <label>
                    <input
                      type="checkbox"
                      checked={optical}
                      onChange={() => {
                        reset();
                        set({
                          ...draft,
                          physics: { ...draft.physics, optical: !optical },
                        });
                      }}
                    />{" "}
                    Optical modes
                  </label>
                  {link("pockels", "Electrical → Pockels shift", electric !== "off" && optical)}
                </div>
                <p>Set material coefficients and boundary values in the drawing. A link needs both physics enabled.</p>
              </>
            )}
            {search && (
              <>
                <h3>02 · Variable</h3>
                <label>
                  Vary
                  <select
                    required
                    value={axis?.key ?? ""}
                    onChange={(e) => {
                      const a = axes.find((a) => a.key === e.target.value)!;
                      patch({
                        axis: a.key,
                        low: a.value * 0.8,
                        high: a.value ? a.value * 1.2 : 1,
                      });
                    }}
                  >
                    <option value="" disabled>
                      Choose an input
                    </option>
                    {axes.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.key} · {a.unit}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="wb-pair">
                  {number("low", "From")}
                  {number("high", "To")}
                </div>
                {number("count", "Uniform samples", 2, 25, 1)}
              </>
            )}
          </section>
          <section>
            <h3>
              {search ? "03" : "02"} · {ports ? "Transmission targets" : "Measurement"}
            </h3>
            {ports ? (
              <>
                <p>
                  Planar Ez · left to right · conducting side walls. Mode B receives the remaining target power. Targets
                  interpolate across the band.
                </p>
                {(heat || electric !== "off" || !optical) && (
                  <button
                    type="button"
                    onClick={() => {
                      reset();
                      set({
                        ...draft,
                        physics: {
                          electric: "off",
                          heat: false,
                          optical: true,
                        },
                      });
                    }}
                  >
                    Use optical physics alone
                  </button>
                )}
                <div className="wb-pair">
                  {number("modeA", "Output A mode", 1, 16, 1)}
                  {number("modeB", "Output B mode", 1, 16, 1)}
                  <label>
                    Start · nm
                    <input
                      required
                      type="number"
                      min="1"
                      step="any"
                      value={draft.study.wavelength || ""}
                      onChange={(e) => {
                        reset();
                        set({
                          ...draft,
                          study: {
                            ...draft.study,
                            wavelength: +e.target.value,
                          },
                        });
                      }}
                    />
                  </label>
                  {number("samples", "Wavelengths", 1, 7, 1)}
                  {number("first", "Start A · %", 0, 100)}
                  {plan.samples > 1 && (
                    <>
                      {number("end", "End · nm", 1)}
                      {number("last", "End A · %", 0, 100)}
                    </>
                  )}
                </div>
                <p>
                  The filter smooths continuous fill. It cannot certify printable features. Compare target miss and mesh
                  change separately, both in percentage points (pp).
                </p>
              </>
            ) : (
              <>
                <label>
                  Readout
                  <select value={plan.reduction} onChange={(e) => patch({ reduction: e.target.value })}>
                    {Object.entries({
                      mean: "Area mean",
                      integral: "Area integral",
                      min: "Minimum",
                      max: "Maximum",
                      probe: "Point probe",
                      line: "Line integral",
                      observable: "Solver observable",
                    }).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                {plan.reduction === "observable" ? (
                  <label>
                    Observable
                    <select required value={plan.observable} onChange={(e) => patch({ observable: e.target.value })}>
                      <option value="">Solve once to list observables</option>
                      {options.map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <>
                    <label>
                      Field expression
                      <input
                        required
                        value={plan.expression}
                        maxLength={100}
                        onChange={(e) => patch({ expression: e.target.value })}
                      />
                    </label>
                    <small>
                      {data?.fields.map((f, i) => "f" + (i + 1) + " " + f.name).join(" · ") ||
                        "Solve to list fields. Try f1 or abs(f1)."}{" "}
                      · Cell values in drawing coordinates
                    </small>
                    <label>
                      Expression unit
                      <input
                        maxLength={30}
                        value={plan.unit}
                        placeholder="Auto for a single field"
                        onChange={(e) => patch({ unit: e.target.value })}
                      />
                    </label>
                    {["probe", "line"].includes(plan.reduction) ? (
                      <div className="wb-pair">
                        {number("x", "X · µm")}
                        {number("y", "Y · µm")}
                        {plan.reduction === "line" && (
                          <>
                            {number("x2", "End X · µm")}
                            {number("y2", "End Y · µm")}
                          </>
                        )}
                      </div>
                    ) : (
                      <label>
                        Measure over
                        <select value={plan.scope} onChange={(e) => patch({ scope: e.target.value })}>
                          <option value="">Entire section</option>
                          {draft.items.map((s, i) => (
                            <option key={i}>{s.name}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </>
                )}
                {search && (
                  <>
                    <label>
                      Objective
                      <select value={plan.goal} onChange={(e) => patch({ goal: e.target.value })}>
                        <option value="min">Minimize</option>
                        <option value="max">Maximize</option>
                        <option value="match">Match target</option>
                      </select>
                    </label>
                    {plan.goal === "match" && number("target", "Desired value")}
                    <label>
                      Upper bound on
                      <select value={plan.limit} onChange={(e) => patch({ limit: e.target.value })}>
                        <option value="">No constraint</option>
                        {options.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    {plan.limit && number("ceiling", "Maximum allowed")}
                  </>
                )}
              </>
            )}
          </section>
        </div>
      </fieldset>
      {rows.length > 0 && (
        <div className="wb-output">
          <strong>
            {plan.reduction === "observable" ? plan.observable : plan.reduction + " · " + plan.expression} by{" "}
            {plan.axis}
          </strong>
          <svg className="wb-chart" role="img" aria-label="Sampled response" viewBox="0 0 640 90">
            <path stroke="var(--line)" d="M12 12 H628 M12 45 H628 M12 78 H628" />
            {rows.map((r, i) => {
              const x = 12 + (616 * i) / (plan.count - 1),
                y = 78 - (66 * (r.value - min)) / (max - min || 1);
              return (
                <g key={i}>
                  {i > 0 && (
                    <line
                      x1={12 + (616 * (i - 1)) / (plan.count - 1)}
                      x2={x}
                      y1={78 - (66 * (rows[i - 1].value - min)) / (max - min || 1)}
                      y2={y}
                      stroke="var(--blue)"
                      strokeWidth={2}
                    />
                  )}
                  <circle cx={x} cy={y} r={5} fill={r.ok ? "var(--blue)" : "var(--mute)"}>
                    <title>
                      {numeric(r.input)} → {numeric(r.value)}
                    </title>
                  </circle>
                </g>
              );
            })}
          </svg>
          <table>
            <thead>
              <tr>
                <th>
                  {plan.axis} · {axis?.unit}
                </th>
                <th>Readout</th>
                <th>{plan.limit || "Feasible"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{numeric(r.input)}</td>
                  <td>{numeric(r.value)}</td>
                  <td>
                    {r.ok ? "✓" : "✗"} {r.limit !== undefined && numeric(r.limit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            onClick={() =>
              download(
                [
                  "input,reading,constraint,feasible",
                  ...rows.map((r) => [r.input, r.value, r.limit, r.ok].join(",")),
                ].join("\n"),
                "search.csv",
              )
            }
          >
            Export search CSV
          </button>
        </div>
      )}
      {best && (
        <div className="wb-output" role="status">
          {search
            ? best.data.metrics.slice(-1).map(([k, v]) => (
                <b key={k}>
                  {k} · {v}
                </b>
              ))
            : ports
              ? best.data.metrics.map(([k, v]) => (
                  <div key={k}>
                    {k} · {v}
                  </div>
                ))
              : best.data.reading!.join(" · ")}
        </div>
      )}
      {readout && <p role="status">{readout}</p>}
      {error && <p role="alert">{error}</p>}
      <footer>
        {stage ? (
          <>
            <span>{stage}</span>
            <button type="button" onClick={() => controller.current?.abort()}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                try {
                  apply(parse(structuredClone(config)));
                } catch (e) {
                  warn((e as Error).message);
                }
              }}
            >
              Apply settings
            </button>
            {result?.fields.length && !ports && !search && (
              <button
                type="button"
                onClick={() => {
                  reset();
                  try {
                    inspect("Current result · " + studyReading(config, result).join(" · "));
                  } catch (e) {
                    warn((e as Error).message);
                  }
                }}
              >
                Measure current result
              </button>
            )}
            <button type="submit" className="primary">
              {ports || search ? "Open study" : "Solve and measure"}
            </button>
            {best && (
              <button type="button" className="primary" onClick={() => accept(best)}>
                {search ? "Apply best design" : "Open in Results"}
              </button>
            )}
          </>
        )}
      </footer>
    </form>
  );
}
