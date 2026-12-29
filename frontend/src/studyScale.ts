// Display limits only. Keep the original samples for selection, analysis and export.
export function studyScale(values: number[], changes = false) {
  if (!values.length) values = [0];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  // Keep the zero reference centered for changes of both signs.
  const symmetric = changes && min < 0 && max > 0;
  const center = symmetric ? 0 : min + span / 2;
  // A nearly constant nonzero signal should not fill the plot with solver jitter.
  // This is a visual scale floor, not an estimate of numerical uncertainty.
  const half = Math.abs(center) * 0.00005;
  const padded = span > 0 && span < 2 * half && Number.isFinite(center + half) && Number.isFinite(center - half);
  const high = symmetric ? Math.max(-min, max) : padded ? center + half : max;
  const low = symmetric ? -high : padded ? center - half : min;
  const ticks = [...new Set([high, center, low])];
  const fraction = (value: number) => (high === low ? 0.5 : (value - low) / (high - low));
  return { span, padded, ticks, fraction };
}

// Choose precision for the whole axis so neighboring labels stay distinguishable.
export function studyLabels(values: number[], digits = 5) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const tolerance = Math.min(...sorted.slice(1).map((value, i) => value - sorted[i])) / 40;
  for (let precision = digits; precision <= 17; precision++) {
    const labels = values.map((value) => {
      const rounded = Number(value.toPrecision(precision));
      return String(rounded).length > 9 ? rounded.toExponential().replace("e+", "e") : String(rounded);
    });
    if (labels.every((label, i) => Math.abs(Number(label) - values[i]) <= tolerance)) return labels;
  }
  return values.map(String);
}

// Reserve half an interval at either end of a heatmap. Keep physical spacing
// for nonuniform sweeps and use the planned coordinates even during a run.
export function gridAxis(grid: number[], start: number, end: number, cells: boolean, horizontal: boolean) {
  if (grid.length < 2) return { position: () => (start + end) / 2, edges: [start, end], ticks: [] };
  const last = grid.length - 1;
  const low = grid[0] - (cells ? (grid[1] - grid[0]) / 2 : 0);
  const high = grid[last] + (cells ? (grid[last] - grid[last - 1]) / 2 : 0);
  const position = (v: number) => start + ((v - low) / (high - low)) * (end - start);
  const points = grid.map(position);
  const edges = [start, ...points.slice(1).map((v, i) => (points[i] + v) / 2), end];
  const labels = studyLabels(grid, 4);
  const ticks: { at: number; text: string }[] = [];
  let previous = -Infinity;
  for (const [i, text] of labels.entries()) {
    const distance = Math.abs(points[i] - start);
    const half = horizontal ? Math.min(37, text.length * 5) : 10;
    const finalHalf = horizontal ? Math.min(37, labels[last].length * 5) : 10;
    if (i !== last && (distance - half < previous || distance + half + 6 > Math.abs(points[last] - start) - finalHalf)) continue;
    ticks.push({ at: points[i], text });
    previous = distance + half + 6;
  }
  return { position, edges, ticks };
}
