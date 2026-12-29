import { useEffect, useState } from "react";
import { NumberBox } from "./controls";
import { customList, sequential } from "./studyAlgorithms";
import type { Plan, Axis, Range } from "./studyPlan";

export function CustomSamples({
  range,
  axis,
  update,
}: {
  range: Range;
  axis: Axis;
  update: (r: Partial<Range>) => void;
}) {
  const [text, edit] = useState(range.values?.join(", ") ?? "");
  const [error, warn] = useState("");
  const valuesText = range.values?.join(", ");
  useEffect(() => {
    if (valuesText) {
      edit(valuesText);
      warn("");
    }
  }, [valuesText]);
  return (
    <>
      <label data-help="Enter increasing values with optional units, separated by commas or new lines.">
        Values · {axis.unit}
        <textarea
          value={text}
          onChange={(e) => edit(e.target.value)}
          onBlur={() => {
            try {
              const values = customList(text, axis);
              update({ values, low: values[0], high: values.at(-1), count: values.length });
              warn("");
            } catch (e) {
              warn((e as Error).message);
              update({ values: [] });
            }
          }}
        />
      </label>
      {error && <small role="alert">{error}</small>}
    </>
  );
}

type Props = { plan: Plan; change: (p: Partial<Plan>) => void };
export function Sampling({ plan, change, parameters }: { parameters: Axis[] } & Props) {
  const methods =
    plan.method === "Monte Carlo"
      ? ["Uniform", "Latin hypercube", "Sobol"]
      : plan.method === "Optimize"
        ? ["Grid", "Gradient", "Bayesian", "Evolutionary"]
        : plan.method === "Sweep"
          ? ["Grid", "Adaptive sweep"]
          : [];
  const links = plan.links ?? [];
  const available = parameters.filter(
    (a) => !plan.axes.some((b) => a.key === b.key) && !links.some((b) => a.key === b.key),
  );
  return (
    <>
      {!!methods.length && (
        <label data-help="Choose how the study generates samples or selects the next design.">
          Sampling
          <select
            value={plan.strategy ?? methods[0]}
            onChange={(e) => {
              const strategy =
                e.target.value === methods[0] ? undefined : (e.target.value as Plan["strategy"]);
              if (strategy && plan.method !== "Monte Carlo") {
                const axes = plan.axes.map((a) => ({
                  ...a,
                  spacing: "Linear" as const,
                  values: undefined,
                  count: Math.min(9, a.count),
                }));
                change({
                  strategy,
                  axes,
                  draws: Math.min(500, Math.max(21, plan.draws, plan.axes[0].count, axes.length + 2)),
                });
              } else change({ strategy });
            }}
          >
            {methods.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      )}
      {sequential(plan) && (
        <>
          <NumberBox
            label="Budget"
            value={plan.draws}
            min={2}
            max={500}
            integer
            onChange={(draws) => change({ draws })}
          />
          <small>
            {plan.strategy === "Adaptive sweep"
              ? "Refine wide intervals with strong changes in the monitor. Samples controls the initial grid."
              : plan.strategy === "Gradient"
                ? "Projected descent with one-sided finite differences."
                : "Start with seeded trials, then choose one new design at a time."}
          </small>
          {plan.method === "Optimize" && (
            <NumberBox
              label="Seed"
              min={0}
              max={4294967295}
              integer
              value={plan.seed}
              onChange={(seed) => change({ seed })}
            />
          )}
        </>
      )}
      {plan.method !== "Mesh convergence" && (!!links.length || !!available.length) && (
        <details className="study-options">
          <summary data-help="Calculate another model input from the varied parameters.">
            Linked inputs · {links.length}
          </summary>
          <small>
            {plan.axes.map((a, i) => "p" + (i + 1) + " = " + a.key).join(" · ")}. Use compatible units, e.g.
            p1 / 2.
          </small>
          {links.map((link, i) => (
            <div className="study-option" key={i}>
              <label>
                p{plan.axes.length + i + 1}
                <select
                  value={link.key}
                  onChange={(e) =>
                    change({ links: links.map((l, j) => (i === j ? { ...l, key: e.target.value } : l)) })
                  }
                >
                  {parameters
                    .filter((a) => a.key === link.key || available.includes(a))
                    .map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label} {a.unit}
                      </option>
                    ))}
                </select>
              </label>
              <input
                aria-label={"Link formula " + (i + 1)}
                value={link.expression}
                maxLength={180}
                onChange={(e) =>
                  change({ links: links.map((l, j) => (i === j ? { ...l, expression: e.target.value } : l)) })
                }
              />
              <button onClick={() => change({ links: links.filter((_, j) => i !== j) })}>Remove link</button>
            </div>
          ))}
          {!!available.length && links.length < 16 && (
            <button
              onClick={() => change({ links: [...links, { key: available[0].key, expression: "p1" }] })}
            >
              Link input
            </button>
          )}
        </details>
      )}
    </>
  );
}

export function Measurements({ plan, labels, change }: { labels: string[] } & Props) {
  const formulas = plan.formulas ?? [],
    checks = plan.checks ?? [];
  const base = labels.filter((k) => !formulas.some((f) => f.name === k));
  return (
    <>
      {!!base.length && (
        <details className="study-options">
          <summary data-help="Combine scalar readings into a new measurement using a formula.">
            Derived measurements · {formulas.length}
          </summary>
          <small>
            Use f1, f2, … in order. Supports arithmetic, abs, sqrt and log10. Include the output unit in the
            name.
          </small>
          {formulas.map((f, i) => {
            const patch = (p: Partial<typeof f>) =>
              change({ formulas: formulas.map((item, j) => (i === j ? { ...item, ...p } : item)) });
            return (
              <div key={i} className="study-option">
                <input
                  aria-label="Measurement name"
                  value={f.name}
                  maxLength={80}
                  onChange={(e) => patch({ name: e.target.value })}
                />
                {f.inputs.map((key, j) => (
                  <label key={j}>
                    f{j + 1}
                    <select
                      value={key}
                      onChange={(e) =>
                        patch({ inputs: f.inputs.map((k, n) => (n === j ? e.target.value : k)) })
                      }
                    >
                      {[...new Set([key, ...base])].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {f.inputs.length < 16 && (
                  <button onClick={() => patch({ inputs: [...f.inputs, base[0]] })}>Add operand</button>
                )}
                <input
                  aria-label="Measurement formula"
                  value={f.expression}
                  maxLength={180}
                  onChange={(e) => patch({ expression: e.target.value })}
                />
                <button onClick={() => change({ formulas: formulas.filter((_, j) => i !== j) })}>
                  Remove measurement
                </button>
              </div>
            );
          })}
          {formulas.length < 16 && (
            <button
              onClick={() =>
                change({
                  formulas: [
                    ...formulas,
                    { name: "Derived " + (formulas.length + 1), expression: "f1", inputs: [base[0]] },
                  ],
                })
              }
            >
              Add measurement
            </button>
          )}
        </details>
      )}
      <details className="study-options">
        <summary data-help="Check measurement limits or compare each sample with a finer mesh.">
          Verification · {checks.length + Number(!!plan.verify)}
        </summary>
        {plan.source.format !== "preset" && !plan.topology && plan.method!=="Port optimization" && plan.method !== "Mesh convergence" && (
          <>
            <label>
              <input
                type="checkbox"
                checked={!!plan.verify}
                onChange={(e) =>
                  change({ verify: e.target.checked ? { tolerance: 1, levels: 1 } : undefined })
                }
              />
              Mesh check per sample
            </label>
            {plan.verify && (
              <>
                <NumberBox
                  label="Change %"
                  value={plan.verify.tolerance}
                  min={0}
                  onChange={(tolerance) => change({ verify: { ...plan.verify!, tolerance } })}
                />
                <NumberBox
                  label="Levels"
                  min={plan.verify.consecutive ? 2 : 1}
                  max={3}
                  integer
                  value={plan.verify.levels}
                  onChange={(levels) => change({ verify: { ...plan.verify!, levels } })}
                />
                <label>
                  Evidence
                  <select aria-label="Evidence" value={plan.verify.consecutive ? "two" : "one"} onChange={e=>{
                    const consecutive = e.target.value === "two";
                    change({verify:{...plan.verify!,consecutive,levels:Math.max(consecutive?2:1,plan.verify!.levels)}});
                  }}>
                    <option value="one">Quick check · one change</option>
                    <option value="two">Convergence · two consecutive changes</option>
                  </select>
                </label>
                <small>
                  Increase resolution by 1.5× per level and check the primary reading against the relative change target.
                  Original readings stay in the plot.
                </small>
              </>
            )}
          </>
        )}
        {plan.source.format!=="preset" && !checks.some(c=>c.key==="Numerical checks") &&
          checks.length<16 && <button onClick={()=>change({checks:[...checks,
            {key:"Numerical checks",direction:"≥",bound:1,tolerance:0}]})}>
            Require numerical checks
          </button>}
        {checks.some(c=>c.key==="Numerical checks") && <small>
          1 means all reported numerical limits passed, 0 indicates a failure and −1 means no evidence.
          Add a mesh check separately.
        </small>}
        {checks.map((c, i) => {
          const patch = (p: Partial<typeof c>) =>
            change({ checks: checks.map((item, j) => (i === j ? { ...item, ...p } : item)) });
          return (
            <div className="study-option" key={i}>
              <select
                aria-label="Checked measurement"
                value={c.key}
                onChange={(e) => patch({ key: e.target.value })}
              >
                {[...new Set([c.key, ...labels])].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <select
                aria-label="Check direction"
                value={c.direction}
                onChange={(e) => patch({ direction: e.target.value as typeof c.direction })}
              >
                <option>≤</option>
                <option>≥</option>
                <option value="±">Reference ±</option>
              </select>
              <NumberBox
                label={c.direction === "±" ? "Reference" : "Threshold"}
                value={c.bound}
                onChange={(bound) => patch({ bound })}
              />
              {c.direction === "±" && (
                <NumberBox
                  label="Tolerance"
                  min={0}
                  value={c.tolerance}
                  onChange={(tolerance) => patch({ tolerance })}
                />
              )}
              <button onClick={() => change({ checks: checks.filter((_, j) => i !== j) })}>
                Remove check
              </button>
            </div>
          );
        })}
        {!!labels.length && checks.length < 16 && (
          <button
            onClick={() =>
              change({
                checks: [
                  ...checks,
                  { key: plan.metric || labels[0], direction: "≤", bound: 0, tolerance: 0 },
                ],
              })
            }
          >
            Add limit
          </button>
        )}
        <small>Limits also restrict feasible designs during optimization.</small>
      </details>
    </>
  );
}
