import { measureCurve } from "./measurements.js";
export type Curve = { name: string; x: number[]; y: number[]; color?: string; dashed?: boolean };
export const operations = [
  "Original",
  "Normalize",
  "Remove linear baseline",
  "Unwrap phase",
  "Group delay",
  "Resonance Q",
  "Amplitude dB",
  "Power dB",
  "Convergence order",
  "Pareto minimum",
  "Pareto maximum",
  "Derivative",
  "Integral",
  "Amplitude spectrum",
  "Power spectrum",
  "Histogram",
  "Peaks",
  "Valleys",
  "Linear",
  "Quadratic",
  "Exponential",
  "Gaussian",
  "Lorentzian",
  "Difference",
  "Absolute error",
  "Wrapped phase difference",
  "Aligned phase difference",
  "Ratio",
  "Relative error",
  "Sum",
  "Product",
  "Magnitude",
  "Phase",
] as const;
export type Operation = (typeof operations)[number];

export function interpolate(s: Pick<Curve,"x"|"y">, x: number) {
  let l = 0,
    r = s.x.length - 1;
  if (x < s.x[l] || x > s.x[r]) return NaN;
  while (r - l > 1) {
    const m = (l + r) >> 1;
    if (s.x[m] <= x) l = m;
    else r = m;
  }
  if (s.x[l] === x) return s.y[l];
  if (s.x[r] === x) return s.y[r];
  return s.y[l] + ((s.y[r] - s.y[l]) * (x - s.x[l])) / (s.x[r] - s.x[l]);
}
function solve(matrix: number[][], rhs: number[]) {
  const a = matrix.map((row, i) => [...row, rhs[i]]);
  for (let j = 0; j < a.length; j++) {
    let pivot = j;
    for (let i = j + 1; i < a.length; i++) if (Math.abs(a[i][j]) > Math.abs(a[pivot][j])) pivot = i;
    [a[j], a[pivot]] = [a[pivot], a[j]];
    const q = a[j][j];
    if (!Number.isFinite(q) || !q) throw Error("Singular fit. Select a wider range.");
    a[j] = a[j].map((v) => v / q);
    for (let i = 0; i < a.length; i++)
      if (i !== j) {
        const f = a[i][j];
        a[i] = a[i].map((v, k) => v - f * a[j][k]);
      }
  }
  return a.map((row) => row[a.length]);
}
export function analyze(source: Curve, op: Operation, ref?: Curve, floor = 0): {x:number[]; y:number[]; report:string; overlay:boolean} {
  const { x, y } = source,
    n = x.length;
  let u = x,
    v = y,
    report = "",
    overlay = false;
  if (n !== y.length || !n) throw Error("Select a nonempty curve.");
  if (op === "Original") return { x, y, report, overlay };
  const valid = (s: Curve) =>
    s.x.every((t, i) => Number.isFinite(t) && Number.isFinite(s.y[i]) && (!i || t > s.x[i - 1]));
  if (n < 2 || !valid(source)) throw Error("Use at least two finite samples in increasing X order without gaps.");
  const m = measureCurve(x, y)!;
  const peak = Math.max(Math.abs(m.minimum), Math.abs(m.maximum));
  if(op==="Amplitude dB" || op==="Power dB"){
    if(!peak || (op==="Power dB" && m.minimum<0)) throw Error("Use nonnegative power and a nonzero peak.");
    const factor=op==="Power dB"?10:20;
    v=y.map(value=>value===0 ? NaN : factor*Math.log10(Math.abs(value)/peak));
    report=factor+" log₁₀(|Y| / peak) · zero samples omitted · 0 dB = "+peak.toPrecision(5);
  } else if(op==="Convergence order"){
    if(x[0]<=0 || m.minimum<=0) throw Error("Use positive mesh spacing and positive error.");
    u=x.slice(1).map((value,i)=>Math.sqrt(value*x[i]));
    v=y.slice(1).map((value,i)=>Math.log(value/y[i])/Math.log(x[i+1]/x[i]));
    report="Local slope Δlog(error) / Δlog(spacing) at geometric midpoints";
  } else if(op==="Pareto minimum" || op==="Pareto maximum"){
    u=[];v=[];
    const direction=op==="Pareto minimum"?1:-1;
    let best=Infinity;
    for(let i=0;i<n;i++){
      if(y[i]*direction>=best)continue;
      best=y[i]*direction;u.push(x[i]);v.push(y[i]);
    }
    report=u.length+" nondominated designs · minimize X and "+(direction===1?"minimize":"maximize")+" Y";
  } else if (op === "Remove linear baseline") {
    v=y.map((a,i)=>a-y[0]-(y[n-1]-y[0])*(x[i]-x[0])/(x[n-1]-x[0]));
    report="Linear baseline through selected endpoints";
  } else if (op==="Unwrap phase" || op==="Group delay"){
    v=[y[0]];
    for(let i=1;i<n;i++){
      const delta=y[i]-y[i-1];
      v.push(v[i-1]+Math.atan2(Math.sin(delta),Math.cos(delta)));
    }
    report="Input radians · adjacent phase changes must be smaller than π";
    if(op==="Group delay"){
      v=analyze({...source,y:v},"Derivative").y.map(a=>-a/(2*Math.PI));
      report+=" · −dφ/dω · frequency in Hz · exp(+iωt) convention";
    }
  } else if(op==="Resonance Q"){
    if(!m.fwhm || m.peakX<=0 || m.minimum<0) throw Error("Select an isolated positive power peak with both half-maximum crossings.");
    report="Q ≈ "+(m.peakX/m.fwhm).toPrecision(5)+" · peak "+m.peakX.toPrecision(5)+" · FWHM "+m.fwhm.toPrecision(5)+" · assumes power vs frequency and zero baseline";
  } else if (op === "Normalize") {
    if (!peak) throw Error("Cannot normalize a zero curve.");
    v = y.map((value) => value / peak);
  } else if (op === "Derivative") {
    v = x.map((t, i) => {
      const l = Math.max(0, i - 1),
        r = Math.min(n - 1, i + 1);
      if (!i || i === n - 1) return (y[r] - y[l]) / (x[r] - x[l]);
      const a = t - x[l],
        b = x[r] - t;
      return ((b * (y[i] - y[l])) / a + (a * (y[r] - y[i])) / b) / (a + b);
    });
  } else if (op === "Integral") {
    let total = 0;
    v = y.map((value, i) => (i ? (total += ((value + y[i - 1]) * (x[i] - x[i - 1])) / 2) : 0));
  } else if (op.endsWith("spectrum")) {
    const dt = (x[n - 1] - x[0]) / (n - 1);
    if (x.some((t, i) => Math.abs(t - x[0] - i * dt) > dt * 1e-5))
      throw Error("Spectra require uniformly spaced X samples.");
    const length = 2 ** Math.ceil(Math.log2(n));
    const re = new Float64Array(length),
      im = new Float64Array(length);
    re.set(y);
    for (let i = 1, j = 0; i < length; i++) {
      let bit = length >> 1;
      while (j & bit) {
        j ^= bit;
        bit >>= 1;
      }
      j ^= bit;
      if (i < j) [re[i], re[j]] = [re[j], re[i]];
    }
    for (let size = 2; size <= length; size *= 2)
      for (let k = 0; k < size / 2; k++) {
        const angle = (-2 * Math.PI * k) / size,
          c = Math.cos(angle),
          s = Math.sin(angle);
        for (let i = k; i < length; i += size) {
          const j = i + size / 2,
            a = re[j] * c - im[j] * s,
            b = re[j] * s + im[j] * c;
          re[j] = re[i] - a;
          im[j] = im[i] - b;
          re[i] += a;
          im[i] += b;
        }
      }
    u = Array.from({ length: length / 2 + 1 }, (_, i) => i / (length * dt));
    v = u.map((_, i) => {
      const a = Math.hypot(re[i], im[i]) / n,
        k = i && i < length / 2 ? 2 : 1;
      return op === "Amplitude spectrum" ? a * k : (a * a * k * n) / length;
    });
    report =
      "One-sided · rectangular window · " +
      length +
      " FFT points · " +
      (op === "Power spectrum" ? "mean-square per bin" : "peak amplitude");
  } else if (op === "Histogram") {
    const bins = m.maximum === m.minimum ? 1 : Math.min(100, Math.ceil(Math.sqrt(n))),
      step = (m.maximum - m.minimum) / bins;
    u = Array.from({ length: bins }, (_, i) => m.minimum + step * (i + 0.5));
    v = u.map(() => 0);
    for (const z of y) v[step ? Math.min(bins - 1, Math.floor((z - m.minimum) / step)) : 0]++;
  } else if (op === "Peaks" || op === "Valleys") {
    const sign = op === "Peaks" ? 1 : -1;
    const ids = x
      .map((_, i) => i)
      .filter((i) => i > 0 && i < n - 1 && sign * y[i] > sign * y[i - 1] && sign * y[i] >= sign * y[i + 1]);
    if (!ids.length) throw Error("No interior extrema detected.");
    u = ids.map((i) => x[i]);
    v = ids.map((i) => y[i]);
    report = ids.length + " local extrema";
    if (op === "Peaks" && m.fwhm)
      report +=
        " · FWHM " + m.fwhm.toPrecision(5) + " · |Xpeak| / FWHM " + (Math.abs(m.peakX) / m.fwhm).toPrecision(5);
  } else if (["Linear", "Quadratic", "Exponential", "Gaussian", "Lorentzian"].includes(op)) {
    const span = x[n - 1] - x[0],
      mid = x[0] + span / 2,
      z = x.map((t) => (t - mid) / span);
    const amplitude = m.maximum - m.minimum;
    const poly = op === "Linear" || op === "Quadratic";
    let p = poly
      ? op === "Linear"
        ? [y[0], 0]
        : [y[0], 0, 0]
      : op === "Exponential"
        ? [y[0], Math.log(Math.abs(y[n - 1] / y[0])) || 0]
        : [m.minimum, amplitude, (m.peakX - mid) / span, Math.log((m.fwhm ?? span * 0.25) / span)];
    if (n <= p.length || !amplitude || !p.every(Number.isFinite))
      throw Error("Need more varying samples for this fit.");
    const model = (t: number, a: number[]) => {
      if (poly) return a[0] + a[1] * t + (a[2] ?? 0) * t * t;
      if (op === "Exponential") return a[0] * Math.exp(a[1] * (t + 0.5));
      const q = (t - a[2]) / Math.exp(a[3]);
      return a[0] + a[1] * (op === "Gaussian" ? Math.exp(-4 * Math.LN2 * q * q) : 1 / (1 + 4 * q * q));
    };
    const error = (a: number[]) => z.reduce((s, t, i) => s + (y[i] - model(t, a)) ** 2, 0);
    let cost = error(p),
      lambda = 0.001,
      converged = false;
    const normal = () => {
      const h = p.map(() => p.map(() => 0)),
        g = p.map(() => 0);
      z.forEach((t, i) => {
        const f = model(t, p);
        const grad = p.map((q, j) => {
          const step = (Math.abs(q) || 1) * 1e-6;
          const a = p.slice();
          a[j] += step;
          return (model(t, a) - f) / step;
        });
        grad.forEach((r, j) => {
          g[j] += r * (y[i] - f);
          grad.forEach((b, k) => (h[j][k] += r * b));
        });
      });
      return { h, g };
    };
    for (let iter = 0; iter < 60; iter++) {
      const { h, g } = normal();
      h.forEach((row, i) => (row[i] *= 1 + lambda));
      const dp = solve(h, g),
        next = p.map((a, i) => a + dp[i]),
        sse = error(next);
      if (sse <= cost) {
        converged = cost - sse <= 1e-10 * Math.max(cost, amplitude ** 2 * 1e-16);
        p = next;
        cost = sse;
        lambda /= 4;
        if (converged || cost < n * amplitude ** 2 * 1e-24) {
          converged = true;
          break;
        }
      } else lambda *= 8;
    }
    if (!converged) throw Error("Fit did not converge. Narrow the interval or choose another model.");
    v = z.map((t) => model(t, p));
    overlay = true;
    const { h } = normal(),
      fmt = (a: number) => Number(a.toPrecision(5));
    const names = poly
      ? ["a", "b", "c"]
      : op === "Exponential"
        ? ["A", "rate"]
        : ["baseline", "height", "center", "FWHM"];
    const values = poly
      ? p
      : op === "Exponential"
        ? [p[0], p[1] / span]
        : [p[0], p[1], mid + p[2] * span, Math.exp(p[3]) * span];
    const factors = poly ? [1, 1, 1] : op === "Exponential" ? [1, 1 / span] : [1, 1, span, values[3]];
    report =
      (poly
        ? "a + b·t" + (p.length === 3 ? " + c·t²" : "") + ", t = (X − " + fmt(mid) + ") / " + fmt(span)
        : op === "Exponential"
          ? "A·exp(rate·(X − X₀))"
          : "") +
      " · " +
      values
        .map((a, i) => {
          const variance =
            (solve(
              h,
              p.map((_, j) => Number(j === i)),
            )[i] *
              cost) /
            (n - p.length);
          if (!(variance >= 0)) throw Error("Unidentifiable parameters.");
          return names[i] + " " + fmt(a) + " ± " + fmt(factors[i] * Math.sqrt(variance));
        })
        .join(" · ") +
      " · local standard errors · RMS " +
      fmt(Math.sqrt(cost / n));
  } else {
    if (!ref || ref.x.length < 2 || !valid(ref)) throw Error("Select a reference with increasing coordinates.");
    if(!Number.isFinite(floor) || floor<0) throw Error("Invalid denominator threshold.");
    const angular=op==="Wrapped phase difference" || op==="Aligned phase difference";
    const reference=angular ? analyze(ref,"Unwrap phase") : ref;
    let offset=0;
    if(op==="Aligned phase difference"){
      let re=0, im=0, count=0;
      x.forEach((t,i)=>{
        const delta=y[i]-interpolate(reference,t);
        if(Number.isFinite(delta)){re+=Math.cos(delta);im+=Math.sin(delta);count++;}
      });
      if(Math.hypot(re,im)<=1e-10*count) throw Error("No common phase offset resolved.");
      offset=Math.atan2(im,re);
      report="Removed circular mean "+offset.toPrecision(5)+" rad · "+count+" common samples · linear interpolation of unwrapped reference";
    } else if(angular) report="Wrapped to ±π · linear interpolation of unwrapped reference";
    else if(op==="Relative error" || op==="Ratio") report="Omitted |reference| ≤ "+floor+" and samples outside the common domain";
    let sum = 0,
      squares = 0,
      max = 0,
      count = 0;
    v = x.map((t, i) => {
      const a = y[i],
        b = interpolate(reference, t);
      if (!Number.isFinite(b)) return NaN;
      const d = a - b;
      if(angular) return Math.atan2(Math.sin(d-offset),Math.cos(d-offset));
      if(op==="Absolute error") return Math.abs(d);
      if (op === "Relative error" || op === "Ratio") return Math.abs(b)>floor ? (op === "Ratio" ? a / b : d / Math.abs(b)) : NaN;
      sum += Math.abs(d);
      squares += d * d;
      max = Math.max(max, Math.abs(d));
      count++;
      return op === "Sum"
        ? a + b
        : op === "Product"
          ? a * b
          : op === "Magnitude"
            ? Math.hypot(a, b)
            : op === "Phase"
              ? Math.atan2(b, a)
              : d;
    });
    if (!v.some(Number.isFinite)) throw Error("No valid overlap with the reference.");
    if (op === "Difference")
      report =
        "Sample norms · L¹ " +
        sum.toPrecision(5) +
        " · L² " +
        Math.sqrt(squares).toPrecision(5) +
        " · L∞ " +
        max.toPrecision(5) +
        " · " +
        count +
        " matched samples";
  }
  return { x: u, y: v, report, overlay };
}

export type Samples = { name: string; unit: string; values: ArrayLike<number> };
export const calculations = [
  "A / max|A|",
  "|A|",
  "A²",
  "A − B",
  "A + B",
  "A / B",
  "(A − B) / |B|",
  "A × B",
  "hypot(A, B)",
  "atan2(B, A)",
  "A − constant",
  "A × constant",
  "10 log₁₀(A / max A)",
] as const;
export type Calculation = (typeof calculations)[number];
export function calculateField(a: Samples, op: Calculation, b: Samples, constant: number) {
  const same = a.unit === b.unit;
  if (a.values.length !== b.values.length) throw Error("Sample locations must match.");
  if (!same && ["A − B", "A + B", "(A − B) / |B|", "hypot(A, B)", "atan2(B, A)"].includes(op))
    throw Error("Choose fields with identical units.");
  let scale = 0;
  for (let i = 0; i < a.values.length; i++) scale = Math.max(scale, Math.abs(a.values[i]));
  const unit =
    op === "A²"
      ? "(" + a.unit + ")²"
      : op === "A × B"
        ? "(" + a.unit + ")·(" + b.unit + ")"
        : op === "A / B" && !same
          ? "(" + a.unit + ")/(" + b.unit + ")"
          : op.startsWith("atan")
            ? "rad"
            : op.startsWith("10")
              ? "dB"
              : op.includes("/")
                ? "dimensionless"
                : a.unit;
  const values = Array.from(a.values, (v, i) => {
    const w = b.values[i];
    const r =
      op === "A / max|A|"
        ? v / scale
        : op === "|A|"
          ? Math.abs(v)
          : op === "A²"
            ? v * v
            : op === "A − B"
              ? v - w
              : op === "A + B"
                ? v + w
                : op === "A / B"
                  ? v / w
                  : op === "(A − B) / |B|"
                    ? (v - w) / Math.abs(w)
                    : op === "A × B"
                      ? v * w
                      : op === "hypot(A, B)"
                        ? Math.hypot(v, w)
                        : op === "atan2(B, A)"
                          ? !w && !v
                            ? NaN
                            : Math.atan2(w, v)
                          : op === "A − constant"
                            ? v - constant
                            : op === "A × constant"
                              ? v * constant
                              : 10 * Math.log10(v / scale);
    if (!Number.isFinite(r))
      throw Error("Undefined result at sample " + (i + 1) + ". Check zeros, signs and field limits.");
    return r;
  });
  return {
    name: op.replace(/A|B|constant/g, (k) => (k === "A" ? a.name : k === "B" ? b.name : String(constant))),
    values,
    unit,
  };
}
