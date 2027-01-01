export type Interval = [number, number];

// Values are displayed samples, so each node or cell counts once. The
// horizontal domain stays fixed when the user narrows the color window.
export function plotHistogram(values: number[], reference?: number[]) {
  const sources = reference ? [values, reference] : [values];
  let min = Infinity,
    max = -Infinity,
    count = 0;
  for (const series of sources)
    for (const value of series) {
      if (!Number.isFinite(value)) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
      count++;
    }
  if (!count || min === max) return;
  const bins = new Uint32Array(96);
  for (const series of sources)
    for (const value of series) {
      if (Number.isFinite(value))
        bins[Math.min(95, Math.floor(((value - min) / (max - min)) * 96))]++;
    }
  return { min, max, count, bins, peak: Math.max(...bins) };
}

// Sort only on explicit request. Never reorder the FEM values in place.
export function percentileRange(
  values: number[],
  reference?: number[],
): Interval | undefined {
  const data = new Float64Array(values.length + (reference?.length ?? 0));
  let n = 0;
  for (const series of [values, reference ?? []])
    for (const v of series) if (Number.isFinite(v)) data[n++] = v;
  if (n < 2) return;
  const sorted = data.subarray(0, n).sort();
  const ends = [0.02, 0.98].map((q) => {
    const rank = q * (n - 1),
      i = Math.floor(rank);
    return sorted[i] + (rank - i) * (sorted[Math.ceil(rank)] - sorted[i]);
  });
  return ends[1] > ends[0] ? [ends[0], ends[1]] : undefined;
}
