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

export function rankDesigns(values: number[], maximize: boolean, constraint: number[], upper: boolean, limit: number) {
  const objective = values.map((v) => (maximize ? -v : v));
  const penalty = constraint.map((v) => (upper ? v : -v));
  const available = values
    .map((_, i) => i)
    .filter((i) => Number.isFinite(values[i]) && (!constraint.length || penalty[i] <= (upper ? limit : -limit)));
  available.sort((a, b) => objective[a] - objective[b] || (penalty[a] ?? 0) - (penalty[b] ?? 0));
  const frontier = new Set<number>();
  let lowest = Infinity;
  for (const index of available) {
    if (penalty[index] < lowest) {
      lowest = penalty[index];
      frontier.add(index);
    }
  }
  return { available, frontier };
}

// Derivatives use the interior of a uniform wavelength sweep. Mode identity
// must be checked separately at crossings.
export function dispersionRows(rows: number[][], index: number) {
  return rows.slice(1, -1).map((row, i) => {
    const wavelength = row[0],
      left = rows[i],
      right = rows[i + 2];
    const step = (right[0] - left[0]) / 2;
    const derivative = (right[index] - left[index]) / (2 * step);
    const curvature = (right[index] - 2 * row[index] + left[index]) / (step * step);
    return [wavelength, row[index] - wavelength * derivative, (-wavelength * curvature * 1e15) / 299792458];
  });
}
