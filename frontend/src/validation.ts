import type { Sample } from "./studyAlgorithms";

// Compare the first reading of a one-dimensional sweep in its displayed units.
// The fitted offset estimates a constant instrument bias. Keep raw errors intact.
export function compareMeasurements(rows: Sample[], axis: string, metric: string, csv: string) {
  const curve = rows.map((r) => [r.point[axis], r.metrics[metric]]).sort((a, b) => a[0] - b[0]);
  if (
    curve.length < 2 ||
    curve.some(([x, y], i) => !Number.isFinite(x) || !Number.isFinite(y) || (i > 0 && x === curve[i - 1][0]))
  )
    throw Error("Use at least two unique, finite sweep coordinates.");
  const lines = csv.trim().split(/\r?\n/);
  const header = lines.shift()?.toLowerCase().replace(/\s/g, "");
  if (header !== "x,measured" && header !== "x,measured,sigma")
    throw Error("Use x,measured or x,measured,sigma as the first row.");
  const weighted = header.endsWith(",sigma");
  if (lines.length < 2 || lines.length > 10000) throw Error("Supply 2–10,000 measurements.");
  const readings = lines.map((line, i) => {
    const cells = line.split(",").map((s) => s.trim());
    const [x, measured, sigma = 1] = cells.map(Number);
    if (cells.length !== (weighted ? 3 : 2) || cells.some((s) => !s || !Number.isFinite(Number(s))) || sigma <= 0)
      throw Error("Check values and positive uncertainties on line " + (i + 2) + ".");
    if (x < curve[0][0] || x > curve[curve.length - 1][0])
      throw Error("Line " + (i + 2) + " is outside the simulated range.");
    let lo = 0,
      hi = curve.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (curve[mid][0] < x) lo = mid;
      else hi = mid;
    }
    const [a, u] = curve[lo],
      [b, v] = curve[hi];
    const predicted = u + (v - u) * ((x - a) / (b - a));
    return { x, measured, predicted, sigma, residual: measured - predicted };
  });
  const n = readings.length;
  const weight = readings.reduce((sum, r) => sum + 1 / r.sigma ** 2, 0);
  const offset = readings.reduce((sum, r) => sum + r.residual / r.sigma ** 2, 0) / weight;
  const rmse = Math.sqrt(readings.reduce((sum, r) => sum + r.residual ** 2, 0) / n);
  const corrected = Math.sqrt(readings.reduce((sum, r) => sum + (r.residual - offset) ** 2, 0) / n);
  const reduced = readings.reduce((sum, r) => sum + ((r.residual - offset) / r.sigma) ** 2, 0) / (n - 1);
  if (![offset, rmse, corrected, reduced, weight].every(Number.isFinite))
    throw Error("Rescale the measurements or uncertainties.");
  return { readings, offset, rmse, corrected, weighted, reduced };
}
