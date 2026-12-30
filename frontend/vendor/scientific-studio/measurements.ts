/** Measurements on the original samples in increasing physical coordinates.
 * The width uses the nearest half-height crossings surrounding the highest
 * sample, with a zero baseline. Area uses contiguous trapezoids only.
 */
export function measureCurve(x: ArrayLike<number>, y: ArrayLike<number | null>) {
  let peak = -1,
    minimum = Infinity,
    area = 0,
    complete = true,
    ascending = true;
  for (let i = 0; i < x.length; i++) {
    const value = y[i];
    if (!Number.isFinite(x[i]) || (i > 0 && x[i] <= x[i - 1])) ascending = false;
    if (value == null || !Number.isFinite(value) || !Number.isFinite(x[i])) {
      complete = false;
      continue;
    }
    if (peak < 0 || value > y[peak]!) peak = i;
    minimum = Math.min(minimum, value);
    if (i > 0 && complete) area += ((x[i] - x[i - 1]) * (value + y[i - 1]!)) / 2;
  }
  if (peak < 0) return null;
  const maximum = y[peak]!;
  const result = {
    peakX: x[peak],
    maximum,
    minimum,
    area: ascending && complete && x.length > 1 && Number.isFinite(area) ? area : null,
    fwhm: null as number | null,
  };
  if (!ascending || maximum <= 0 || minimum < 0) return result;
  const half = maximum / 2;
  const crossing = (step: number) => {
    for (let i = peak + step; i >= 0 && i < x.length; i += step) {
      const value = y[i];
      if (value == null || !Number.isFinite(value)) return null;
      if (value <= half) {
        const j = i - step;
        return x[i] + ((x[j] - x[i]) * (half - value)) / (y[j]! - value);
      }
    }
    return null;
  };
  const lower = crossing(-1),
    upper = crossing(1);
  if (lower != null && upper != null) result.fwhm = upper - lower;
  return result;
}
