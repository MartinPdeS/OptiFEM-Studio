import { evaluate, parseQuantity } from "../vendor/scientific-studio";
import type { Axis, Plan, Readings, StudyView } from "./studyPlan";
import { tolerancePairs } from "./designStudy";

export const strategies = [
  "Grid",
  "Adaptive sweep",
  "Latin hypercube",
  "Sobol",
  "Evolutionary",
  "Bayesian",
  "Gradient",
] as const;
export type Strategy = (typeof strategies)[number];
export type Sample = { point: Readings; metrics: Readings; evidence?: import("./delivery").SampleEvidence };
export const plots = [
  "Line",
  "Scatter",
  "Histogram",
  "Box",
  "Pareto",
  "Convergence",
  "Parallel",
  "Heatmap",
  "Contour",
  "Surface",
] as const;
export const layouts = { Grid: 4, Single: 1, Horizontal: 2, Vertical: 2, Focus: 3 } as const;
export type Plot = {
  panelId?: string;
  widget?: "Objective" | "Model" | "Readings" | "Table" | "Best" | "Empty";
  view?: StudyView;
  title?: string;
  expression?: string;
  unit?: string;
  kind: (typeof plots)[number];
  x: string;
  y: string;
  log?: boolean;
  reference?: number;
  band?: number;
  second?: string;
  curve?: string;
  maxX?: boolean;
  maxY?: boolean;
  wide?: boolean;
  tall?: boolean;
  linkCamera?: boolean;
};
export type Settings = {
  strategy?: Strategy;
  workers?: number;
  reuse?: boolean;
  objective?: { key: string; goal: "Minimize" | "Maximize"; weight: number };
  links?: { key: string; expression: string }[];
  formulas?: { name: string; expression: string; inputs: string[] }[];
  checks?: { key: string; bound: number; direction: "≤" | "≥" | "±"; tolerance: number }[];
  verify?: { tolerance: number; levels: number; consecutive?: boolean };
  plots?: Plot[];
  layout?: keyof typeof layouts;
  columns?: 1 | 2 | 3;
  dashboardModel?: boolean;
  dashboardTable?: boolean;
  dashboardReadings?: boolean;
};
export const budget = 10000;
export const sequential = (plan: Plan) =>
  ["Adaptive sweep", "Evolutionary", "Gradient", "Bayesian"].includes(plan.strategy ?? "");
export function checkSettings(p: Plan) {
  const method = p.method;
  if (
    p.strategy !== undefined &&
    (!strategies.includes(p.strategy) ||
      (p.strategy === "Adaptive sweep" && method !== "Sweep") ||
      (["Latin hypercube", "Sobol"].includes(p.strategy) && method !== "Monte Carlo") ||
      (["Gradient", "Evolutionary", "Bayesian"].includes(p.strategy) && method !== "Optimize"))
  )
    throw Error("Choose a sampling strategy for this study type.");
  if (p.reuse !== undefined && typeof p.reuse !== "boolean") throw Error("Check reuse settings.");
  if (
    p.objective !== undefined &&
    (!p.objective ||
      typeof p.objective.key !== "string" ||
      !p.objective.key ||
      p.objective.key === p.metric ||
      !["Minimize", "Maximize"].includes(p.objective.goal) ||
      !Number.isFinite(p.objective.weight) ||
      p.objective.weight <= 0 ||
      p.method !== "Optimize")
  )
    throw Error("Choose a distinct second objective and a positive weight.");
  if (p.workers !== undefined && ![1, 2].includes(p.workers)) throw Error("Select one or two workers.");
  if (
    p.verify !== undefined &&
    (!p.verify ||
      p.source.format === "preset" ||
      method === "Mesh convergence" ||
      (p.verify.consecutive !== undefined && typeof p.verify.consecutive !== "boolean") ||
      (p.verify.consecutive && p.verify.levels < 2) ||
      ![1, 2, 3].includes(p.verify.levels) ||
      !Number.isFinite(p.verify.tolerance) ||
      p.verify.tolerance < 0)
  )
    throw Error("Check refinement settings.");
  for (const list of [p.links, p.formulas, p.checks, p.plots])
    if (list !== undefined && (!Array.isArray(list) || list.length > 16))
      throw Error("Use up to 16 entries per group.");
  const text = (s: string) => typeof s === "string" && s.length <= 255;
  if (
    [p.dashboardModel, p.dashboardReadings, p.dashboardTable].some(
      (v) => v !== undefined && typeof v !== "boolean",
    )
  )
    throw Error("Check dashboard panels.");
  if (p.columns !== undefined && ![1, 2, 3].includes(p.columns)) throw Error("Check dashboard layout.");
  if (p.layout !== undefined && (typeof p.layout !== "string" || !Object.hasOwn(layouts, p.layout)))
    throw Error("Invalid dashboard layout.");
  for (const plot of p.plots ?? [])
    if (
      !plot ||
      (plot.panelId !== undefined && !text(plot.panelId)) ||
      (plot.widget !== undefined &&
        !["Objective", "Model", "Readings", "Table", "Best", "Empty"].includes(plot.widget)) ||
      (plot.view !== undefined && plot.widget !== "Model") ||
      (plot.title !== undefined && !text(plot.title)) ||
      (plot.expression !== undefined && (!text(plot.expression) || plot.expression.length > 180)) ||
      (plot.unit !== undefined && (!text(plot.unit) || plot.unit.length > 32)) ||
      (plot.curve !== undefined && !text(plot.curve)) ||
      (plot.second !== undefined && !text(plot.second)) ||
      [plot.maxX, plot.maxY, plot.wide, plot.tall, plot.linkCamera].some((v) => v !== undefined && typeof v !== "boolean") ||
      (plot.band !== undefined && plot.band < 0) ||
      !plots.includes(plot.kind) ||
      !text(plot.x) ||
      !text(plot.y) ||
      (plot.log !== undefined && typeof plot.log !== "boolean") ||
      [plot.reference, plot.band].some((v) => v !== undefined && !Number.isFinite(v))
    )
      throw Error("Check dashboard axes.");
  for (const c of p.checks ?? [])
    if (
      !text(c.key) ||
      !c.key ||
      !["≤", "≥", "±"].includes(c.direction) ||
      ![c.bound, c.tolerance].every(Number.isFinite) ||
      c.tolerance < 0
    )
      throw Error("Check measurement limits.");
  const names = new Set<string>();
  for (const f of p.formulas ?? []) {
    if (
      [
        "Elements",
        "Mesh change (%)",
        "Refined elements",
        "Refined reading",
        "Mesh check",
        "Limits passed",
        "Numerical checks",
        "Field monitor",
      ].includes(f.name) ||
      !text(f.name) ||
      !f.name.trim() ||
      !text(f.expression) ||
      !f.expression.trim() ||
      !Array.isArray(f.inputs) ||
      !f.inputs.length ||
      f.inputs.length > 16 ||
      !f.inputs.every(text) ||
      names.has(f.name) ||
      Object.hasOwn(Object.prototype, f.name)
    )
      throw Error("Choose unique measurement names and valid inputs.");
    names.add(f.name);
  }
  for (const l of p.links ?? []) if (!text(l.key) || !text(l.expression)) throw Error("Check linked inputs.");
}

export function linkInputs(plan: Plan, available: Axis[], point: Readings) {
  if (!plan.links?.length) return point;
  if (plan.method === "Mesh convergence") throw Error("Remove links before a mesh study.");
  const result = { ...point };
  const known = plan.axes.map((a) => a.key);
  for (const { key, expression } of plan.links) {
    const target = available.find((a) => a.key === key);
    if (!target || key === "$mesh" || known.includes(key)) throw Error("Choose a distinct linked input.");
    const vars = new Map<string, [number, number]>();
    known.forEach((name, i) => {
      const unit = available.find((a) => a.key === name)!.unit;
      const ratio = unit === target.unit ? 1 : parseQuantity("1 " + unit, unit, target.unit);
      if (Number.isFinite(ratio) && !!unit === !!target.unit)
        vars.set("p" + (i + 1), [result[name] * ratio, unit ? 1 : 0]);
    });
    const [value, power] = evaluate(expression, vars, target.unit ? { [target.unit]: 1 } : {});
    if (
      power !== (target.unit ? 1 : 0) ||
      value < target.min ||
      value > target.max ||
      (target.integer && !Number.isInteger(value))
    )
      throw Error("Check linked input dimensions and bounds for " + key + ".");
    result[key] = value;
    known.push(key);
  }
  return result;
}

export function customList(text: string, axis: Axis) {
  const list = text.split(",").map((token) => parseQuantity(token.trim(), axis.unit, axis.unit));
  if (
    list.length < 2 ||
    list.length > budget ||
    list.some(
      (v, i) =>
        !Number.isFinite(v) ||
        (axis.integer && !Number.isInteger(v)) ||
        v < axis.min ||
        v > axis.max ||
        (i > 0 && v <= list[i - 1]),
    )
  )
    throw Error("Enter increasing, comma-separated values in compatible units.");
  return list;
}

// Direction numbers for the first six Sobol dimensions. A digital shift preserves stratification.
const parameters = [
  [0, 0],
  [1, 0, 1],
  [2, 1, 1, 3],
  [3, 1, 1, 3, 1],
  [3, 2, 1, 1, 1],
  [4, 1, 1, 3, 5, 13],
];
export function samples(plan: Plan, axes: Axis[], count: number) {
  const u = tolerancePairs(
    plan.axes.map(() => [0, 1]),
    count,
    plan.seed,
  );
  plan.axes.forEach((a, i) => {
    const domain = axes.find((axis) => axis.key === a.key)!;
    if (plan.strategy === "Latin hypercube") {
      const order = u.map((_, j) => j);
      const mix = tolerancePairs([[0, 1]], count, (plan.seed ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0);
      for (let j = count - 1; j > 0; j--) {
        const k = Math.floor(mix[j][0] * (j + 1));
        [order[j], order[k]] = [order[k], order[j]];
      }
      u.forEach((row, j) => (row[i] = (row[i] + order[j]) / count));
    }
    if (plan.strategy === "Sobol") {
      if (i >= parameters.length) throw Error("Sobol supports up to six inputs.");
      const [s, poly, ...m] = parameters[i],
        v: number[] = [];
      for (let j = 0; j < 32; j++) {
        if (!s) v[j] = 1 << (31 - j);
        else if (j < s) v[j] = m[j] << (31 - j);
        else {
          v[j] = v[j - s] ^ (v[j - s] >>> s);
          for (let k = 1; k < s; k++) if ((poly >> (s - 1 - k)) & 1) v[j] ^= v[j - k];
        }
      }
      let state = Math.floor(u[0][i] * 2 ** 32);
      u.forEach((row, j) => {
        if (j) state ^= v[31 - Math.clz32(j & -j)];
        row[i] = (state >>> 0) / 2 ** 32;
      });
    }
    for (const row of u) {
      let t = row[i];
      if (a.distribution === "Triangular") t = t < 0.5 ? Math.sqrt(t / 2) : 1 - Math.sqrt((1 - t) / 2);
      if (a.distribution === "Log uniform") {
        if (a.low <= 0) throw Error("Log uniform requires a positive minimum.");
        row[i] = Math.exp(Math.log(a.low) + t * Math.log(a.high / a.low));
        if (domain.integer) row[i] = Math.round(row[i]);
      } else
        row[i] = domain.integer ? a.low + Math.floor(t * (a.high - a.low + 1)) : a.low + t * (a.high - a.low);
    }
  });
  return u.map((row) => Object.fromEntries(plan.axes.map((a, i) => [a.key, row[i]])));
}

export function objectiveScores(plan: Plan, rows: Sample[]) {
  return rows.map(({ metrics }) => {
    const v = metrics[plan.metric];
    const main = plan.goal === "Target" ? Math.abs(v - plan.target) : plan.goal === "Maximize" ? -v : v;
    const second = plan.objective;
    return second ? main + (second.goal === "Maximize" ? -1 : 1) * second.weight * metrics[second.key] : main;
  });
}

export function passes(plan: Plan, m: Readings) {
  return (plan.checks ?? []).every(
    (c) =>
      Number.isFinite(m[c.key]) &&
      (c.direction === "±"
        ? Math.abs(m[c.key] - c.bound) <= c.tolerance
        : c.direction === "≤"
          ? m[c.key] <= c.bound
          : m[c.key] >= c.bound),
  );
}

// Choose in normalized input coordinates. Append-only order keeps interrupted runs reproducible.
export function propose(plan: Plan, rows: Sample[], axes: Axis[]) {
  const dimensions = plan.axes;
  const normalized = rows.map((r) => dimensions.map((a) => (r.point[a.key] - a.low) / (a.high - a.low)));
  const y = rows.map((r) => r.metrics[plan.metric]);
  let next: number[];
  if (plan.strategy === "Adaptive sweep") {
    const order = y.map((_, i) => i).sort((a, b) => normalized[a][0] - normalized[b][0]);
    const span = Math.max(...y) - Math.min(...y) || 1;
    let score = -1,
      mid = 0;
    for (let i = 1; i < order.length; i++) {
      const l = order[i - 1],
        r = order[i],
        w = normalized[r][0] - normalized[l][0];
      const priority = w * (0.1 + Math.abs(y[l] - y[r]) / span);
      if (priority > score) {
        score = priority;
        mid = normalized[l][0] + w / 2;
      }
    }
    next = [mid];
  } else {
    const losses = objectiveScores(plan, rows);
    const feasible = rows.map(
      ({ metrics: m }) =>
        (!plan.verify || m["Mesh check"] === 1) &&
        passes(plan, m) &&
        (!plan.constraint ||
          (plan.direction === "≤" ? m[plan.constraint] <= plan.limit : m[plan.constraint] >= plan.limit)),
    );
    const lo = Math.min(...losses),
      span = Math.max(...losses) - lo || 1;
    const scores = losses.map((v, i) => (v - lo) / span + (feasible[i] ? 0 : 2));
    const order = y.map((_, i) => i).sort((a, b) => scores[a] - scores[b]);
    const best = normalized[order[0]],
      n = rows.length;
    const candidates = tolerancePairs(
      dimensions.map(() => [0, 1]),
      64,
      plan.seed + Math.imul(n, 2654435761),
    );
    const distance = (x: number[], z: number[]) => x.reduce((s, v, k) => s + (v - z[k]) ** 2, 0);
    if (plan.strategy === "Evolutionary") {
      // Truncation selection, uniform crossover and bounded mutation.
      const parents = order.slice(0, Math.max(2, Math.ceil(n / 3)));
      next = best.map((v, i) =>
        Math.min(
          1,
          Math.max(
            0,
            (candidates[1][i] < 0.5
              ? v
              : normalized[parents[Math.floor(candidates[2][i] * parents.length)]][i]) +
              (candidates[0][i] - 0.5) * Math.max(0.02, 1 / Math.sqrt(n)),
          ),
        ),
      );
    } else if (plan.strategy === "Gradient") {
      // Probe coordinates around the incumbent before taking a projected descent step.
      const d = best.length,
        h = 0.1 / Math.sqrt(1 + Math.floor(n / (d + 1)));
      const probes = best.map((v, i) => best.map((x, j) => (j === i ? v + (v > 0.5 ? -h : h) : x)));
      const ids = probes.map((x) => normalized.findIndex((z) => distance(x, z) < 1e-22));
      if (ids.includes(-1)) next = probes[ids.indexOf(-1)];
      else {
        const g = ids.map((k, i) => (scores[k] - scores[order[0]]) / (probes[i][i] - best[i]));
        const norm = Math.hypot(...g) || 1;
        next = best.map((v, i) => Math.min(1, Math.max(0, v - (h * g[i]) / norm)));
      }
    } else {
      // Gaussian process with RBF covariance and lower confidence bound acquisition.
      const ids = order.slice(0, 64);
      const kernel = (x: number[], z: number[]) => Math.exp(-distance(x, z) / 0.18);
      const L = ids.map(() => new Float64Array(ids.length));
      for (let i = 0; i < ids.length; i++)
        for (let j = 0; j <= i; j++) {
          let v = kernel(normalized[ids[i]], normalized[ids[j]]) + (i === j ? 1e-7 : 0);
          for (let k = 0; k < j; k++) v -= L[i][k] * L[j][k];
          L[i][j] = i === j ? Math.sqrt(v) : v / L[j][j];
        }
      const forward = (b: number[]) => {
        for (let i = 0; i < b.length; i++) {
          for (let j = 0; j < i; j++) b[i] -= L[i][j] * b[j];
          b[i] /= L[i][i];
        }
        return b;
      };
      const target = forward(ids.map((i) => scores[i] - 0.5));
      let low = Infinity;
      next = candidates[0];
      for (const x of candidates) {
        const weights = forward(ids.map((i) => kernel(x, normalized[i])));
        const mean = weights.reduce((s, v, j) => s + v * target[j], 0);
        const variance = 1 - weights.reduce((s, v) => s + v * v, 0);
        const acquisition = mean - 1.5 * Math.sqrt(Math.max(0, variance));
        if (acquisition < low) {
          low = acquisition;
          next = x;
        }
      }
    }
    if (normalized.some((z) => distance(next, z) < 1e-22)) next = candidates[3];
  }
  return linkInputs(
    plan,
    axes,
    Object.fromEntries(dimensions.map((a, i) => [a.key, a.low + next[i] * (a.high - a.low)])),
  );
}

// Sort by losses before the sweep so equal primary values cannot hide a better secondary.
export function designFront(plan:Plan,rows:Sample[],weight:number){
  const second=plan.objective;
  const designs=rows.flatMap(({metrics:m},i)=>{
    const x=m[plan.metric], y=second?m[second.key]:0;
    if(!Number.isFinite(x)||!Number.isFinite(y)||!passes(plan,m)|| (plan.verify && m["Mesh check"]!==1))return [];
    if(plan.constraint && (!Number.isFinite(m[plan.constraint]) ||
      (plan.direction==="≤"?m[plan.constraint]>plan.limit:m[plan.constraint]<plan.limit)))return [];
    const a=plan.goal==="Target"?Math.abs(x-plan.target):plan.goal==="Maximize"?-x:x;
    return [{i,a,b:second?.goal==="Maximize"?-y:y,front:false,score:0}];
  }).sort((u,v)=>u.a-v.a || u.b-v.b);
  if(!designs.length)return designs;
  const lo=designs[0].a, span=designs.at(-1)!.a-lo || 1;
  const low=Math.min(...designs.map(d=>d.b)), range=Math.max(...designs.map(d=>d.b))-low || 1;
  let best=Infinity,at=Infinity;
  for(const d of designs){
    if(d.b<best){best=d.b;at=d.a}
    d.front=d.b===best && d.a===at;
    d.score=(second?weight:1)*(d.a-lo)/span+(second?1-weight:0)*(d.b-low)/range;
  }
  return designs.sort((u,v)=>u.score-v.score || Number(v.front)-Number(u.front) || u.i-v.i);
}
