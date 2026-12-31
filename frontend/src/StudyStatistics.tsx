import { useMemo, useState } from "react";
import { assessment, gridEffects, interpolateGrid, robustCandidate } from "./studySelection";
import { numeric } from "./model";
import type { Investigation } from "./DesignSpace";
import { studyScale } from "./studyScale";

export function StudyStatistics({
  plan,
  axes,
  rows,
  index,
  pick,
  metric,
  metrics,
  marked,
}: Pick<Investigation, "plan" | "axes" | "rows" | "index" | "pick" | "marked"> & {
  metric: string;
  metrics: string[];
}) {
  const grid = useMemo(() => gridEffects(rows, axes, metric), [rows, axes, metric]);
  const [radius, width] = useState(1);
  const [goal, choose] = useState(plan.goal === "Target" && metric !== plan.metric ? "Minimize" : plan.goal);
  const [horizontal, setHorizontal] = useState(0);
  const [vertical, setVertical] = useState(1);
  const [coord, update] = useState<number[]>();
  const [matrix, toggle] = useState(false);
  const robust = useMemo(
    () => robustCandidate(plan, rows, radius, metric, goal),
    [plan, rows, radius, metric, goal]
  );
  const at = coord ?? axes.map((a) => rows[index].point[a.key]);
  const predicted = grid && interpolateGrid(grid, at);
  const plane = useMemo(() => {
    if (!grid || axes.length < 2) return [];
    return rows.flatMap((row, i) => {
      if (
        axes.some(
          (a, j) => j !== horizontal && j !== vertical && row.point[a.key] !== rows[index].point[a.key]
        )
      )
        return [];
      return [
        {
          i,
          x: row.point[axes[horizontal].key],
          y: row.point[axes[vertical].key],
          value: row.metrics[metric],
          failed: assessment(plan, row).feasible === false,
        },
      ];
    });
  }, [axes, grid, rows, horizontal, vertical, index, metric, plan]);
  const planeX = studyScale(plane.map((p) => p.x)),
    planeY = studyScale(plane.map((p) => p.y)),
    color = studyScale(plane.map((p) => p.value));
  const variables = [
    ...axes.slice(0, 3).map((a) => ({ label: a.label, series: rows.map((r) => r.point[a.key]) })),
    ...[...new Set([metric, ...metrics])]
      .slice(0, 3)
      .map((k) => ({ label: k, series: rows.map((r) => r.metrics[k]) })),
  ];
  const step = Math.max(1, Math.ceil(rows.length / 350));
  const indices = [
    ...new Set([index, ...marked.slice(0, 50), ...rows.map((_, i) => i).filter((i) => i % step === 0)]),
  ];
  return (
    <div className="lab-card">
      <header>
        <strong>Response analysis</strong>
        <small>All recorded samples · {metric}</small>
      </header>
      {grid ? (
        <div className="lab-pair">
          <div>
            <strong>Variance contributions</strong>
            {grid.variance > 0 ? (
              [...axes.map((a) => a.label), "Interactions"].map((label, i) => {
                const fraction = grid.effects[i] ?? grid.interaction;
                return (
                  <div className="effect-bar" key={i}>
                    <span>{label}</span>
                    <meter min={0} max={1} value={fraction} />
                    <b>{numeric(fraction * 100, 4)}%</b>
                  </div>
                );
              })
            ) : (
              <p>Constant response</p>
            )}
            <small>
              First-order effects with equally weighted input levels. Interactions contain all higher orders.
            </small>
          </div>
          <div>
            <strong>
              {predicted?.exact ? "Recorded" : "Interpolated"} ·{" "}
              {predicted ? numeric(predicted.value, 7) : "—"}
            </strong>
            {axes.map((a, j) => (
              <label key={j}>
                {a.label} · {numeric(at[j], 6)} {a.unit}
                <input
                  type="range"
                  min={grid.levels[j][0]}
                  max={grid.levels[j].at(-1)}
                  step={a.integer ? 1 : "any"}
                  value={at[j]}
                  onChange={(e) => update(at.map((v, k) => (k === j ? e.target.valueAsNumber : v)))}
                />
              </label>
            ))}
            <small>
              Multilinear estimate inside the sampled grid. Confirm intermediate values with a solve.
            </small>
            {coord && <button onClick={() => update(undefined)}>Follow cursor</button>}
          </div>
        </div>
      ) : (
        <small>Complete a rectangular grid for variance contributions and interpolation.</small>
      )}
      {!!plane.length && (
        <details>
          <summary>Response slice and feasibility map</summary>
          <div className="lab-actions">
            <select
              aria-label="Slice horizontal axis"
              value={horizontal}
              onChange={(e) => setHorizontal(+e.target.value)}
            >
              {axes.map((a, j) => (
                <option key={j} value={j} disabled={j === vertical}>
                  {a.label} {a.unit}
                </option>
              ))}
            </select>
            <select
              aria-label="Slice vertical axis"
              value={vertical}
              onChange={(e) => setVertical(+e.target.value)}
            >
              {axes.map((a, j) => (
                <option key={j} value={j} disabled={j === horizontal}>
                  {a.label} {a.unit}
                </option>
              ))}
            </select>
          </div>
          <small>Other inputs follow the current sample. Red rings mark violated design limits.</small>
          <svg viewBox="0 0 640 256" className="brush-map" aria-label="Measured response slice">
            {planeX.ticks.map((x) => (
              <text key={x} textAnchor="middle" x={80 + 500 * planeX.fraction(x)} y="246">
                {numeric(x, 5)}
              </text>
            ))}
            {planeY.ticks.map((y) => (
              <text key={y} textAnchor="end" x="58" y={216 - 192 * planeY.fraction(y)}>
                {numeric(y, 5)}
              </text>
            ))}
            {plane.map((p) => (
              <circle
                key={p.i}
                data-index={p.i}
                cx={80 + 500 * planeX.fraction(p.x)}
                cy={212 - 192 * planeY.fraction(p.y)}
                r={Math.max(2, Math.min(11, 170 / Math.sqrt(plane.length)))}
                fill={"hsl(" + (220 - 185 * color.fraction(p.value)) + " 75% 55%)"}
                stroke={p.failed ? "#f05458" : p.i === index ? "var(--ink)" : "none"}
                strokeWidth={3}
                onClick={() => pick(p.i)}
              >
                <title>
                  #{p.i + 1} · {p.x}, {p.y} · {metric} {p.value}
                </title>
              </circle>
            ))}
          </svg>
          <div className="scale-strip">
            {numeric(color.ticks.at(-1)!, 5)}
            <i />
            {numeric(color.ticks[0], 5)} · {metric}
          </div>
        </details>
      )}
      {axes.length === 1 && rows.length >= 3 && (
        <div className="lab-actions">
          <strong>Robust candidate</strong>
          <select
            aria-label="Robust objective"
            value={goal}
            onChange={(e) => choose(e.target.value as typeof goal)}
          >
            <option>Minimize</option>
            <option>Maximize</option>
            {metric === plan.metric && <option value="Target">Target {plan.target}</option>}
          </select>
          <label>
            Neighbors per side{" "}
            <input
              type="number"
              min={1}
              max={50}
              value={radius}
              onChange={(e) => width(Math.max(1, Math.min(50, Math.round(+e.target.value))))}
            />
          </label>
          {robust ? (
            <button onClick={() => pick(robust.index)}>
              Inspect #{robust.index + 1} · worst {goal === "Target" ? "error " : ""}
              {numeric(robust.worst * (goal === "Maximize" ? -1 : 1), 5)}
            </button>
          ) : (
            <small>No eligible window</small>
          )}
          {robust && (
            <small>
              Best worst case among consecutive recorded values, from {numeric(robust.low, 5)} to{" "}
              {numeric(robust.high, 5)} {axes[0].unit}. Windows with failed checks are excluded.
            </small>
          )}
        </div>
      )}
      <details onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>Scatterplot matrix</summary>
        {matrix && (
          <>
            <small>
              Up to three inputs and three measurements · {indices.length} of {rows.length} points displayed.
              Click to inspect.
            </small>
            <div className="comparison-scroll">
              <table className="matrix-mini">
                <thead>
                  <tr>
                    <th />
                    {variables.map((v, j) => (
                      <th key={j}>{v.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {variables.map((v, j) => (
                    <tr key={j}>
                      <th>{v.label}</th>
                      {variables.map((u, k) => {
                        const sx = studyScale(u.series.filter(Number.isFinite)),
                          sy = studyScale(v.series.filter(Number.isFinite));
                        return (
                          <td key={k}>
                            {k === j ? (
                              "—"
                            ) : (
                              <svg viewBox="0 0 110 75" aria-label={v.label + " by " + u.label}>
                                {indices
                                  .slice()
                                  .reverse()
                                  .map(
                                    (i) =>
                                      Number.isFinite(u.series[i]) &&
                                      Number.isFinite(v.series[i]) && (
                                        <circle
                                          key={i}
                                          cx={6 + 98 * sx.fraction(u.series[i])}
                                          cy={69 - 63 * sy.fraction(v.series[i])}
                                          r={i === index ? 4 : 2}
                                          fill={
                                            i === index
                                              ? "var(--ink)"
                                              : marked.includes(i)
                                              ? "#29b994"
                                              : "var(--blue)"
                                          }
                                          onClick={() => pick(i)}
                                        >
                                          <title>#{i + 1}</title>
                                        </circle>
                                      )
                                  )}
                              </svg>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </details>
    </div>
  );
}
