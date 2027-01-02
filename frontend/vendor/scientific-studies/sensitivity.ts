import type { Axis, Sample } from "./types.js";

export function correlation(xs: number[], ys: number[]) {
  if (xs.length < 3 || xs.length !== ys.length) return;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length,
    my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let xx = 0,
    xy = 0,
    yy = 0;
  xs.forEach((x, i) => {
    xx += (x - mx) ** 2;
    xy += (x - mx) * (ys[i] - my);
    yy += (ys[i] - my) ** 2;
  });
  const r = xy / Math.sqrt(xx * yy);
  return Number.isFinite(r) ? Math.min(1, Math.max(-1, r)) : undefined;
}

// Equal mass on every distinct level, only for a complete Cartesian product.
// The variance of the conditional mean gives the first-order contribution.
export function gridEffects(rows: Sample[], axes: Axis[], key: string) {
  if (!axes.length || !rows.length || rows.some((r) => !Number.isFinite(r.metrics[key]))) return;
  if (new Set(axes.map(a => a.key)).size !== axes.length ||
      rows.some(row => axes.some(a => !Number.isFinite(row.point[a.key])))) return;
  const levels = axes.map((a) => [...new Set(rows.map((r) => r.point[a.key]))].sort((a, b) => a - b));
  if (levels.reduce((n, x) => n * x.length, 1) !== rows.length) return;
  const values = new Map(rows.map((r) => [JSON.stringify(axes.map((a) => r.point[a.key])), r.metrics[key]]));
  if (values.size !== rows.length) return;
  const mean = rows.reduce((s, r) => s + r.metrics[key], 0) / rows.length;
  const variance = rows.reduce((s, r) => s + (r.metrics[key] - mean) ** 2, 0) / rows.length;
  const effects = axes.map((a, i) => {
    const groups = new Map<number, number>();
    for (const row of rows)
      groups.set(row.point[a.key], (groups.get(row.point[a.key]) ?? 0) + (row.metrics[key] - mean));
    const per = rows.length / levels[i].length;
    return variance > 0
      ? [...groups.values()].reduce((s, total) => s + (total / per) ** 2, 0) / levels[i].length / variance
      : 0;
  });
  return {
    effects,
    interaction: variance > 0 ? Math.max(0, 1 - effects.reduce((a, b) => a + b, 0)) : 0,
    levels,
    values,
    variance,
  };
}

export function interpolateGrid(grid: NonNullable<ReturnType<typeof gridEffects>>, at: number[]) {
  if (at.length !== grid.levels.length) return;
  let points: { coords: number[]; weight: number }[] = [{ coords: [], weight: 1 }];
  for (const [j, x] of at.entries()) {
    const levels = grid.levels[j];
    const hi = levels.findIndex((v) => v >= x);
    if (hi < 0 || x < levels[0]) return;
    if (levels[hi] === x) {
      points.forEach((p) => p.coords.push(x));
      continue;
    }
    const t = (x - levels[hi - 1]) / (levels[hi] - levels[hi - 1]);
    points = points.flatMap(({ coords, weight }) => [
      { coords: [...coords, levels[hi - 1]], weight: weight * (1 - t) },
      { coords: [...coords, levels[hi]], weight: weight * t },
    ]);
  }
  return {
    value: points.reduce((sum, p) => sum + grid.values.get(JSON.stringify(p.coords))! * p.weight, 0),
    exact: points.length === 1,
  };
}
