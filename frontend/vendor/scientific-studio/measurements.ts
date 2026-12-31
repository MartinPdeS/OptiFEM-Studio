/** Measurements on the original samples in increasing physical coordinates.
 * The width uses the nearest half-height crossings surrounding the highest
 * sample, with a zero baseline. Area uses contiguous trapezoids only.
 */
export function measureCurve(x: ArrayLike<number>, y: ArrayLike<number | null>, span?: (left:number,right:number)=>void) {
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
  if (lower != null && upper != null) { result.fwhm = upper - lower; span?.(lower,upper); }
  return result;
}

// Inclusive source indices, independent of screen zoom or axis transforms.
// Require one contiguous, strictly increasing trace for quadrature and fitting.
export function fitInterval(x: ArrayLike<number>, y: ArrayLike<number | null>, a: number, b: number) {
  const start = Math.min(a, b),
    end = Math.max(a, b);
  if (start < 0 || end >= x.length || start === end) return null;
  let mx = 0,
    my = 0,
    xx = 0,
    xy = 0,
    yy = 0,
    area = 0;
  for (let i = start; i <= end; i++) {
    const v = y[i];
    if (v == null || !Number.isFinite(v) || !Number.isFinite(x[i])) return null;
    if (i > start) {
      const step = x[i] - x[i - 1];
      if (step <= 0) return null;
      area += step * (v / 2 + y[i - 1]! / 2);
    }
    const n = i - start + 1,
      dx = x[i] - mx,
      dy = v - my;
    mx += dx / n;
    my += dy / n;
    xx += dx * (x[i] - mx);
    xy += dx * (v - my);
    yy += dy * (v - my);
  }
  const slope = xy / xx;
  const r2 = yy > 0 ? Math.min(1, Math.max(0, (xy / xx) * (xy / yy))) : null;
  if (![area, slope, mx, my, r2 ?? 0].every(Number.isFinite)) return null;
  return { area, slope, r2, mean: my, count: end - start + 1, predict: (u: number) => my + slope * (u - mx) };
}

/** Width around the dominant lobe and first post-peak exponential crossing.
 * A one-sided decay distance is not a fitted attenuation coefficient.
 */
export function opticalProfile(x: ArrayLike<number>, y: ArrayLike<number | null>) {
  if (x.length !== y.length || x.length < 2) return;
  let peak = 0;
  for (let i=0;i<x.length;i++) {
    if (!Number.isFinite(x[i]) || (i && x[i]<=x[i-1]) || !Number.isFinite(y[i]) || y[i]!<0) return;
    if (y[i]!>y[peak]!) peak=i;
  }
  if (!(y[peak]!>0)) return;
  const crossing = (direction: number, ratio: number) => {
    const target = y[peak]! * ratio;
    for (let i=peak+direction;i>=0 && i<x.length;i+=direction) {
      const j=i-direction;
      if (y[i]!<=target) return x[j]+(x[i]-x[j])*(target-y[j]!)/(y[i]!-y[j]!);
    }
  };
  const left=crossing(-1,.5), right=crossing(1,.5), decay=crossing(1,1/Math.E);
  const a=crossing(-1,Math.exp(-2)), b=crossing(1,Math.exp(-2));
  return {peak, fwhm:left==null || right==null ? undefined : right-left,
    radius:a==null || b==null ? undefined : (b-a)/2,
    decay:decay==null ? undefined : decay-x[peak]};
}
