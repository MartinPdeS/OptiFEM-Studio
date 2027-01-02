import { budget, passes, type Sample } from "./studyAlgorithms";
import type { Axis, Plan } from "./studyPlan";

export function assessment(plan: Plan, row: Sample) {
  const m = row.metrics;
  const hasLimits = !!(plan.checks?.length || plan.constraint);
  const known =
    (!plan.constraint || Number.isFinite(m[plan.constraint])) &&
    (plan.checks ?? []).every((c) => Number.isFinite(m[c.key]));
  const feasible =
    !hasLimits || !known
      ? undefined
      : passes(plan, m) &&
        (!plan.constraint ||
          (plan.direction === "≤" ? m[plan.constraint] <= plan.limit : m[plan.constraint] >= plan.limit));
  const evidence = row.evidence?.verification;
  const numerical =
    evidence && Object.keys(evidence.checks).length
      ? evidence.passed
      : m["Numerical checks"] === 1
      ? true
      : m["Numerical checks"] === 0
      ? false
      : undefined;
  const mesh = m["Mesh check"] === 1 ? true : m["Mesh check"] === 0 ? false : undefined;
  const review = feasible === false || numerical === false || mesh === false;
  return { feasible, numerical, mesh, review, verified: numerical === true && mesh === true && !review };
}

export const refinements = [
  "Uniform",
  "Steepest change",
  "Peak or dip",
  "Limit crossings",
  "Near cursor",
  "Largest gap",
  "Interpolation error",
] as const;
export type Refinement = typeof refinements[number];

// Subdivide the actual sampled coordinates. Preserve exact endpoints for the run cache.
export function refineStudy(
  plan: Plan,
  rows: Sample[],
  axes: Axis[],
  selection: number[],
  index: number,
  strategy: Refinement
): Plan {
  if (!["Sweep", "Design grid", "Optimize"].includes(plan.method) || !rows.length)
    throw Error("Refinement needs a sweep, design grid or optimization run.");
  if (strategy !== "Uniform" && axes.length !== 1)
    throw Error("Choose uniform refinement for multiple inputs.");
  const region = selection.length ? selection.map((i) => rows[i]) : rows;
  const ranges = plan.axes.map((a, dimension) => {
    const all = [...new Set(rows.map((r) => r.point[a.key]))].sort((a, b) => a - b);
    const chosen = region.map((r) => r.point[a.key]);
    const low = all.indexOf(Math.min(...chosen)),
      high = all.indexOf(Math.max(...chosen));
    const xs = all.slice(Math.max(0, low - Number(low === high)), high + 1 + Number(low === high));
    if (xs.length < 2) throw Error("At least two distinct inputs are needed per axis.");
    const byX = new Map(rows.map((r) => [r.point[a.key], r]));
    const y = xs.map((v) => byX.get(v)!.metrics[plan.metric]);
    const gaps = xs.slice(1).map((x, i) => x - xs[i]);
    const slopes = gaps.map((gap, i) => Math.abs(y[i + 1] - y[i]) / gap);
    const largest = Math.max(...gaps),
      steepest = Math.max(...slopes);
    const residuals = xs.map((x, j) =>
      j === 0 || j === xs.length - 1
        ? 0
        : Math.abs(y[j] - y[j - 1] - ((y[j + 1] - y[j - 1]) * (x - xs[j - 1])) / (xs[j + 1] - xs[j - 1]))
    );
    const largestError = Math.max(...residuals);
    const next = new Set(xs);
    gaps.forEach((gap, i) => {
      const x = xs[i],
        end = xs[i + 1];
      if (strategy === "Steepest change" && slopes[i] !== steepest) return;
      if (
        strategy === "Interpolation error" &&
        (!(largestError > 0) || (residuals[i] !== largestError && residuals[i + 1] !== largestError))
      )
        return;
      if (strategy === "Largest gap" && gap !== largest) return;
      if (strategy === "Near cursor" && ![x, end].includes(rows[index].point[a.key])) return;
      if (strategy === "Limit crossings") {
        const first = assessment(plan, byX.get(x)!).feasible,
          last = assessment(plan, byX.get(end)!).feasible;
        if (first === undefined || last === undefined || first === last) return;
      }
      if (strategy === "Peak or dip" && ![i, i + 1].some((j) => (y[j] - y[j - 1]) * (y[j + 1] - y[j]) < 0))
        return;
      const v = a.spacing === "Log" ? Math.exp((Math.log(x) + Math.log(end)) / 2) : x + gap / 2;
      if (Number.isFinite(v)) next.add(axes[dimension].integer ? Math.round(v) : v);
    });
    const values = [...next].sort((x, y) => x - y);
    return {
      ...a,
      values,
      low: values[0],
      high: values.at(-1)!,
      count: values.length,
      spacing: "Custom" as const,
    };
  });
  const count = ranges.reduce((n, r) => n * r.count, 1);
  if (count > budget) throw Error("Select a smaller region to stay within " + budget + " combinations.");
  if (
    rows.filter((r) => ranges.every((a) => r.point[a.key] >= a.low && r.point[a.key] <= a.high)).length >=
    count
  )
    throw Error("No additional values here. Try a wider region or another strategy.");
  return {
    ...plan,
    title: plan.title.slice(0, 89) + " · refined",
    axes: ranges,
    strategy: undefined,
    reuse: true,
  };
}

export { correlation, gridEffects, interpolateGrid } from "../vendor/scientific-studies";

export type XY = { x: number; y: number };
export function insideBrush(point: XY, path: XY[], lasso: boolean) {
  const a = path[0],
    b = path.at(-1)!;
  if (!lasso) return (point.x - a.x) * (point.x - b.x) <= 0 && (point.y - a.y) * (point.y - b.y) <= 0;
  let inside = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const p = path[i],
      q = path[j];
    if (p.y > point.y !== q.y > point.y && point.x < p.x + ((point.y - p.y) * (q.x - p.x)) / (q.y - p.y))
      inside = !inside;
  }
  return inside;
}

// Minimax over discrete tolerance windows. Exclude edges with no data on both sides.
export function robustCandidate(plan: Plan, rows: Sample[], radius: number, key: string, goal: Plan["goal"]) {
  if (plan.axes.length !== 1 || radius < 1 || radius > 50) return;
  const input = plan.axes[0].key;
  const ordered = rows
    .map((r, i) => ({ i, x: r.point[input], y: r.metrics[key], status: assessment(plan, r) }))
    .sort((a, b) => a.x - b.x);
  let best: { index: number; worst: number; low: number; high: number } | undefined;
  for (let i = radius; i < ordered.length - radius; i++) {
    const window = ordered.slice(i - radius, i + radius + 1);
    if (
      window.some(
        ({ y, status }) =>
          !Number.isFinite(y) ||
          status.review ||
          ((plan.constraint || plan.checks?.length) && status.feasible !== true) ||
          (plan.verify && !status.mesh)
      )
    )
      continue;
    const worst = Math.max(
      ...window.map(({ y }) =>
        goal === "Minimize" ? y : goal === "Maximize" ? -y : Math.abs(y - plan.target)
      )
    );
    if (!best || worst < best.worst)
      best = { index: ordered[i].i, worst, low: window[0].x, high: window.at(-1)!.x };
  }
  return best;
}
