import type { Axis, Range, Readings, SamplingPlan } from "./types.js";

export const budget = 10000;

// Fixed seed and independent uniform draws make tolerance studies replayable.
export function tolerancePairs(bounds: number[][], count: number, seed: number) {
  let state = seed >>> 0;
  return Array.from({ length: count }, () =>
    bounds.map((axis) => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return axis[0] + (axis.at(-1)! - axis[0]) * (state / 2 ** 32);
    }),
  );
}

export function sweep(range: Range, integer = false, endpointsOnly = false) {
  const a = range;
  if (!Number.isInteger(a.count) || a.count < 2 || a.count > budget ||
      !Number.isFinite(a.low) || !Number.isFinite(a.high) || a.low >= a.high ||
      (integer && (!Number.isInteger(a.low) || !Number.isInteger(a.high))))
    throw Error("Choose valid bounds with minimum below maximum.");
  if (a.spacing === "Custom" && !endpointsOnly) {
    if (
      !Array.isArray(a.values) ||
      a.values.length !== a.count ||
      a.values[0] !== a.low ||
      a.values.at(-1) !== a.high ||
      a.values.some(
        (v, i, list) =>
          !Number.isFinite(v) || (integer && !Number.isInteger(v)) || (i > 0 && v <= list[i - 1]),
      )
    )
      throw Error("Check custom samples.");
    return a.values;
  }
  if (a.spacing === "Log" && a.low <= 0) throw Error("Log spacing requires positive bounds.");
  const n = endpointsOnly ? 2 : a.count;
  const points = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const v =
      i === 0
        ? a.low
        : i === n - 1
          ? a.high
          : a.spacing === "Log"
            ? Math.exp(Math.log(a.low) * (1 - t) + Math.log(a.high) * t)
            : a.low + (a.high - a.low) * t;
    return integer ? Math.round(v) : v;
  });
  if (new Set(points).size !== n) throw Error("Reduce samples to avoid repeated settings.");
  return points;
}

// The first input varies fastest, including when a run is resumed.
export function grid(keys: string[], lists: number[][]): Readings[] {
  if (!keys.length || keys.length !== lists.length || new Set(keys).size !== keys.length ||
      lists.some(list => !list.length || !list.every(Number.isFinite))) throw Error("Invalid grid axes.");
  if (lists.reduce((n, list) => n * list.length, 1) > budget)
    throw Error("Choose at most 10,000 combinations.");
  let points: Readings[] = [{}];
  lists.forEach((list, i) => {
    points = list.flatMap(value => points.map(point => ({ ...point, [keys[i]]: value })));
  });
  return points;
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
export function samples(plan: SamplingPlan, axes: Axis[], count: number) {
  if (!Number.isInteger(count) || count < 1 || count > budget || !Number.isInteger(plan.seed))
    throw Error("Invalid sample count or seed.");
  if (!plan.axes.length || new Set(plan.axes.map(a => a.key)).size !== plan.axes.length)
    throw Error("Choose distinct inputs for each axis.");
  const u = tolerancePairs(
    plan.axes.map(() => [0, 1]),
    count,
    plan.seed,
  );
  plan.axes.forEach((a, i) => {
    const domain = axes.find((axis) => axis.key === a.key);
    if (!domain || !Number.isFinite(a.low) || !Number.isFinite(a.high) || a.low >= a.high ||
        (domain.integer && (!Number.isInteger(a.low) || !Number.isInteger(a.high))))
      throw Error("Invalid sampling axis: " + a.key);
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
