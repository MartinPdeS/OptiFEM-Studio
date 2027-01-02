import { tolerancePairs } from "./sampling.js";
import type { Objectives, Readings, Sample, SearchPlan, Strategy } from "./types.js";

export const sequential = (plan: { strategy?: Strategy }) =>
  ["Adaptive sweep", "Evolutionary", "Gradient", "Bayesian"].includes(plan.strategy ?? "");

export function objectiveScores(plan: Objectives, rows: Sample[]) {
  return rows.map(({ metrics }) => {
    const v = metrics[plan.metric];
    const main = plan.goal === "Target" ? Math.abs(v - plan.target) : plan.goal === "Maximize" ? -v : v;
    const second = plan.objective;
    return second ? main + (second.goal === "Maximize" ? -1 : 1) * second.weight * metrics[second.key] : main;
  });
}

export function passes(plan: Pick<Objectives, "checks">, m: Readings) {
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
export function propose(plan: SearchPlan, rows: Sample[], eligible?: (metrics: Readings) => boolean) {
  if (!sequential(plan) || !plan.axes.length || !rows.length ||
      (plan.strategy === "Adaptive sweep" && (plan.axes.length !== 1 || rows.length < 2)))
    throw Error("A sequential search needs initial samples and a compatible strategy.");
  const dimensions = plan.axes;
  if (dimensions.some(a => !(a.high > a.low) || !Number.isFinite(a.high - a.low)) ||
      rows.some(r => !Number.isFinite(r.metrics[plan.metric]) ||
        dimensions.some(a => !Number.isFinite(r.point[a.key])) ||
        (plan.objective && !Number.isFinite(r.metrics[plan.objective.key]))))
    throw Error("Invalid search bounds or measurements.");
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
        (!eligible || eligible(m)) &&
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
  return Object.fromEntries(dimensions.map((a, i) => [a.key, a.low + next[i] * (a.high - a.low)]));
}

// Sort by losses before the sweep so equal primary values cannot hide a better secondary.
export function designFront(plan: Objectives, rows: Sample[], weight: number, eligible?: (metrics: Readings) => boolean){
  const second=plan.objective;
  const designs=rows.flatMap(({metrics:m},i)=>{
    const x=m[plan.metric], y=second?m[second.key]:0;
    if(!Number.isFinite(x)||!Number.isFinite(y)||!passes(plan,m)|| (eligible && !eligible(m)))return [];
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
