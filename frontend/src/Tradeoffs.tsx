import { useState } from "react";
import { download, numeric } from "./model";
import type { Plan, Axis } from "./studyPlan";
import { designFront, type Sample } from "./studyAlgorithms";

export function Tradeoffs({
  rows,
  plan,
  axes,
  pick,
  label,
}: {
  rows: Sample[];
  plan: Plan;
  axes: Axis[];
  pick: (i: number) => void;
  label: (key: string) => string;
}) {
  const [open, toggle] = useState(false);
  return (
    <details className="study-options" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Optimize recorded samples</summary>
      {open && <Ranking rows={rows} plan={plan} axes={axes} pick={pick} label={label} />}
    </details>
  );
}

function Ranking({ rows, plan, axes, pick, label }: Parameters<typeof Tradeoffs>[0]) {
  const keys = [...new Set(rows.flatMap(r=>Object.keys(r.metrics)))].filter(k=>rows.some(r=>Number.isFinite(r.metrics[k])));
  const [metric, primary] = useState(plan.metric);
  const [goal, choose] = useState(plan.goal);
  const [target, aim] = useState(String(plan.target ?? 0));
  const [secondary, other] = useState(plan.objective?.key ?? "");
  const [maximize, reverse] = useState(plan.objective?.goal === "Maximize");
  const [weight, balance] = useState(50);
  const [only, filter] = useState(true);
  const [constraint, limitBy] = useState(plan.constraint);
  const [bound, limit] = useState(String(plan.limit ?? 0));
  const [upper, direct] = useState(plan.direction !== "≥");
  const valid =
    (!constraint || (bound.trim() && Number.isFinite(+bound))) &&
    (goal !== "Target" || (target.trim() && Number.isFinite(+target)));
  const designs = valid
    ? designFront(
        {
          ...plan,
          metric,
          goal,
          target: +target,
          constraint,
          limit: +bound,
          direction: upper ? "≤" : "≥",
          objective: secondary
            ? { key: secondary, goal: maximize ? "Maximize" : "Minimize", weight: 1 }
            : undefined,
        },
        rows,
        weight / 100,
      )
    : [];
  const options = keys.map((k) => (
    <option key={k} value={k}>
      {label(k)}
    </option>
  ));
  const visible = designs.filter((d) => !only || !secondary || d.front);
  return (
    <div className="tradeoffs">
      <small>
        Compare completed samples without changing the study. Missing measurements are excluded. Saved checks and mesh criteria still apply.
      </small>
      <label>
        Rank by
        <select
          value={metric}
          onChange={(e) => {
            primary(e.target.value);
            if (e.target.value === secondary) other("");
          }}
        >
          {options}
        </select>
      </label>
      <label>
        Primary goal
        <select value={goal} onChange={(e) => choose(e.target.value as Plan["goal"])}>
          <option>Minimize</option>
          <option>Maximize</option>
          <option>Target</option>
        </select>
      </label>
      {goal === "Target" && (
        <label>
          Desired value
          <input type="number" step="any" value={target} onChange={(e) => aim(e.target.value)} />
        </label>
      )}
      <label>
        Trade-off
        <select aria-label="Trade-off" value={secondary} onChange={(e) => other(e.target.value)}>
          <option value="">None</option>
          {options.filter((o) => o.key !== metric)}
        </select>
      </label>
      {secondary && (
        <>
          <label>
            Secondary goal
            <select
              value={maximize ? "Maximize" : "Minimize"}
              onChange={(e) => reverse(e.target.value === "Maximize")}
            >
              <option>Minimize</option>
              <option>Maximize</option>
            </select>
          </label>
          <label>
            Primary weight · {weight}%
            <input type="range" min="0" max="100" value={weight} onChange={(e) => balance(+e.target.value)} />
          </label>
          <label>
            Only Pareto designs
            <input type="checkbox" checked={only} onChange={(e) => filter(e.target.checked)} />
          </label>
        </>
      )}
      <label>
        Constraint
        <select value={constraint} onChange={(e) => limitBy(e.target.value)}>
          <option value="">None</option>
          {options}
        </select>
      </label>
      {constraint && (
        <label>
          <select
            aria-label="Constraint direction"
            value={upper ? "≤" : "≥"}
            onChange={(e) => direct(e.target.value === "≤")}
          >
            <option>≤</option>
            <option>≥</option>
          </select>
          <input
            aria-label="Constraint bound"
            type="number"
            step="any"
            value={bound}
            onChange={(e) => limit(e.target.value)}
          />
        </label>
      )}
      {!valid ? (
        <p role="alert">Enter a finite target and bound.</p>
      ) : (
        <>
          <strong>
            {designs.length} of {rows.length} feasible
            {secondary ? " · " + designs.filter((d) => d.front).length + " Pareto" : ""}
          </strong>
          <small>
            Lower scores are better. Each loss is scaled to its feasible range. Select a row to inspect that
            sample.
          </small>
          {visible.length > 0 && (
            <>
              <div className="rank-table">
                <table>
                  <thead>
                    <tr>
                      <th>Sample</th>
                      <th>Primary</th>
                      {secondary && <th>Second</th>}
                      <th>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.slice(0, 20).map((d) => (
                      <tr key={d.i}>
                        <td>
                          <button type="button" onClick={() => pick(d.i)}>
                            #{d.i + 1}
                          </button>
                        </td>
                        <td>{numeric(rows[d.i].metrics[metric])}</td>
                        {secondary && <td>{numeric(rows[d.i].metrics[secondary])}</td>}
                        <td>{numeric(d.score, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                type="button"
                onClick={() =>
                  download(
                    JSON.stringify(
                      {
                        metric,
                        goal,
                        target: goal === "Target" ? +target : undefined,
                        secondary,
                        maximize,
                        primaryWeight: secondary ? weight / 100 : 1,
                        constraint: constraint ? { key: constraint, upper, bound: +bound } : undefined,
                        axes: axes.map((a) => [a.key, a.unit]),
                        checks: plan.checks,
                        verify: plan.verify,
                        ranking: designs.map(({ i, score, front }) => ({
                          sample: i + 1,
                          score,
                          front,
                          ...rows[i],
                        })),
                      },
                      null,
                      2,
                    ),
                    "design-ranking.json",
                  )
                }
              >
                Export all feasible designs
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
