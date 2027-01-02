import type { PlotSeries } from "./plots.js";
import { analyze, type Operation, type Curve } from "./scientific-plot.js";
import { measureCurve } from "./measurements.js";

export const formats = ["Cartesian", "Polar", "Waterfall", "Bode", "Nyquist", "Smith"] as const;
export type Format = typeof formats[number];
export const themes = {
  Journal: ["#1260a6", "#b54717", "#14735f", "#7d409c", "#9a3052"],
  Contrast: ["#111111", "#005da3", "#cb4a00", "#7849a0", "#008864"],
  Ocean: ["#073e60", "#097d83", "#826018", "#704e99", "#b14e48"],
};
export type ChartPanel = {
  format: Format;
  title: string;
  xLabel: string;
  yLabel: string;
  rightLabel: string;
  primary: number;
  secondary: number;
  right: boolean;
  operation: Operation;
  reference: string;
  note: string;
  noteX: string;
  noteY: string;
  uncertainty: "Off" | "Bars" | "Band";
  interval: string;
  markers: boolean;
  showPeaks: boolean;
  angle: "Degrees" | "Radians";
  smith: "Reflection" | "Impedance";
  impedance: number;
  logX: boolean;
  logY: boolean;
};
export type ChartConfig = {
  panels: ChartPanel[];
  columns: 1 | 2;
  linked: boolean;
  palette: keyof typeof themes;
  font: string;
  size: number;
  ticks: number;
  grid: boolean;
  legend: boolean;
  line: number;
};
export const defaultPanel: ChartPanel = {
  format: "Cartesian",
  title: "",
  xLabel: "",
  yLabel: "",
  rightLabel: "",
  primary: 0,
  secondary: -1,
  right: false,
  operation: "Original",
  reference: "",
  note: "",
  noteX: "",
  noteY: "",
  uncertainty: "Band",
  interval: "",
  markers: false,
  showPeaks: false,
  angle: "Degrees",
  smith: "Reflection",
  impedance: 50,
  logX: false,
  logY: false,
};
export function chartConfig(): ChartConfig {
  return {
    panels: [{ ...defaultPanel }],
    columns: 1,
    linked: true,
    palette: "Journal",
    font: "Arial",
    size: 14,
    ticks: 5,
    grid: true,
    legend: true,
    line: 2,
  };
}
export function readDataset(text: string, name: string): PlotSeries {
  const x: number[] = [],
    y: number[] = [],
    error: number[] = [];
  let cols = 0,
    horizontal: string | undefined,
    unit: string | undefined;
  for (const line of text.trim().split(/\r?\n/)) {
    if (!line.trim()) continue;
    const fields = line
      .trim()
      .split(/[,;\t]/)
      .map((s) => s.trim());
    const values = fields.map(Number);
    if (!cols && /^(x|time|distance|frequency|angle)(\s*\(.*\))?$/i.test(fields[0])) {
      cols = fields.length;
      if (fields[0].toLowerCase() !== "x") horizontal = fields[0];
      if (fields[1] && fields[1].toLowerCase() !== "y") unit = fields[1];
      continue;
    }
    if (!cols) cols = fields.length;
    if (
      (cols !== 2 && cols !== 3) ||
      values.length !== cols ||
      fields.includes("") ||
      !values.every(Number.isFinite) ||
      values[2] < 0
    )
      throw Error("Expected numeric X, Y and optionally a nonnegative ± error per row.");
    x.push(values[0]);
    y.push(values[1]);
    if (cols === 3) error.push(values[2]);
  }
  if (!x.length) throw Error("No numeric samples.");
  return { name, x, y, horizontal, unit, error: error.length ? error : undefined };
}
export type Trace = {
  name: string;
  x: ArrayLike<number>;
  y: ArrayLike<number | null>;
  source: number;
  right: boolean;
  error?: ArrayLike<number>;
  dashed?: boolean;
  style?: PlotSeries["style"];
  color?: string;
};
export function projectChart(data: PlotSeries[], p: ChartPanel, horizontal: string, vertical: string) {
  const first = data[p.primary],
    second = data[p.secondary];
  if (!first || (p.secondary >= 0 && !second)) throw Error("Select an available dataset.");
  const format = p.format;
  const round = format === "Polar" || format === "Smith";
  const complex = format === "Smith" || format === "Bode" || format === "Nyquist";
  const traces: Trace[] = [];
  const fallbackX = horizontal;
  horizontal = first.horizontal ?? fallbackX;
  if (second && (complex || format === "Cartesian") && (second.horizontal ?? fallbackX) !== horizontal)
    throw Error("Match the X labels and units before combining datasets.");
  if (
    second &&
    format === "Cartesian" &&
    !p.right &&
    p.operation === "Original" &&
    (second.unit ?? vertical) !== (first.unit ?? vertical)
  )
    throw Error("Use a right Y axis for different quantities.");
  let xLabel = horizontal,
    yLabel = first.unit ?? vertical,
    rightLabel = second?.unit ?? vertical,
    report = "";
  const original = (s: PlotSeries, source: number, right = false): Trace => ({ ...s, source, right });
  if (complex) {
    if (!second || p.primary === p.secondary) throw Error("Choose separate real and imaginary datasets.");
    if (first.x.length !== second.x.length || Array.from(first.x).some((x, i) => x !== second.x[i]))
      throw Error("Real and imaginary data need identical X samples.");
    const re: number[] = [],
      im: number[] = [],
      phase: number[] = [];
    let last = NaN;
    for (let i = 0; i < first.x.length; i++) {
      const a = first.y[i] ?? NaN,
        b = second.y[i] ?? NaN,
        f = first.x[i];
      if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(f)) {
        re.push(NaN);
        im.push(NaN);
        phase.push(NaN);
        last = NaN;
        continue;
      }
      if (format === "Bode") {
        if (f <= 0) throw Error("Bode requires strictly positive frequencies.");
        const mag = Math.hypot(a, b),
          theta = mag ? Math.atan2(b, a) : NaN;
        last = Number.isFinite(last)
          ? last + Math.atan2(Math.sin(theta - last), Math.cos(theta - last))
          : theta;
        re.push(f);
        im.push(mag ? 20 * Math.log10(mag) : NaN);
        phase.push((last * 180) / Math.PI);
      } else if (format === "Smith" && p.smith === "Impedance") {
        const z = p.impedance,
          den = (a + z) ** 2 + b * b;
        if (!(z > 0) || !den) throw Error("Check reference impedance and input values.");
        re.push((a * a + b * b - z * z) / den);
        im.push((2 * z * b) / den);
      } else {
        re.push(a);
        im.push(b);
      }
    }
    if (format === "Bode") {
      yLabel = "Magnitude (dB)";
      rightLabel = "Phase (°)";
      traces.push(
        { source: p.primary, x: re, y: im, right: false, name: yLabel },
        { source: p.primary, x: re, y: phase, right: true, name: rightLabel, dashed: true }
      );
      report = "20 log₁₀ |H| · unwrapped phase · zero magnitude breaks the trace";
    } else {
      xLabel = format === "Smith" ? "Re Γ" : "Real";
      yLabel = format === "Smith" ? "Im Γ" : "Imaginary";
      traces.push({
        source: p.primary,
        x: re,
        y: im,
        right: false,
        name: first.name + " + i · " + second.name,
      });
      if (format === "Smith")
        report =
          (p.smith === "Impedance" ? "Z₀ = " + p.impedance + " Ω" : "Reflection coefficient") +
          " · normalized resistance and reactance grid";
    }
  } else if (format === "Polar") {
    const x: number[] = [],
      y: number[] = [];
    for (let i = 0; i < first.x.length; i++) {
      const t = first.x[i] * (p.angle === "Degrees" ? Math.PI / 180 : 1),
        r = first.y[i] ?? NaN;
      if (r < 0) throw Error("Use nonnegative radial values.");
      x.push(r * Math.cos(t));
      y.push(r * Math.sin(t));
    }
    traces.push({ name: first.name, x, y, source: p.primary, right: false });
    xLabel = "Radius · " + yLabel;
    yLabel = "";
    report = "Input angle in " + p.angle.toLowerCase() + " · counterclockwise from +X";
  } else if (format === "Waterfall") {
    const group = data
      .map((s, source) => ({ s, source }))
      .filter(({ s }) => (s.horizontal ?? fallbackX) === horizontal && (s.unit ?? vertical) === yLabel);
    if (group.length < 2) throw Error("Add a second trace with matching X and Y labels and units.");
    let min = Infinity,
      max = -Infinity;
    for (const { s } of group)
      for (let i = 0; i < s.y.length; i++) {
        const v = s.y[i];
        if (v != null && Number.isFinite(v)) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
    const delta = (max - min || 1) * 1.12;
    group.forEach(({ s, source }, i) =>
      traces.push({
        ...original(s, source),
        name: s.name + " (+" + Number((i * delta).toPrecision(4)) + ")",
        y: Array.from(s.y, (v) => (v == null ? null : v + i * delta)),
        error: undefined,
      })
    );
    yLabel += " + offset";
    report = group.length + " compatible traces · display offset " + delta.toPrecision(4) + " per trace";
  } else if (p.operation !== "Original") {
    const convert = (s: PlotSeries): Curve => ({
      name: s.name,
      x: Array.from(s.x),
      y: Array.from(s.y, (v) => v ?? NaN),
    });
    const result = analyze(convert(first), p.operation, second && convert(second));
    const changesX = p.operation.endsWith("spectrum") || p.operation === "Histogram";
    if (changesX) xLabel = p.operation === "Histogram" ? yLabel : "1 / " + horizontal;
    const units: Partial<Record<Operation, string>> = {
      Normalize: "Normalized",
      "Amplitude dB": "Amplitude (dB)",
      "Power dB": "Power (dB)",
      Ratio: "Ratio",
      "Relative error": "Relative error",
      Derivative: yLabel + " / " + horizontal,
      Integral: yLabel + " × " + horizontal,
      Histogram: "Count",
      "Group delay": "Delay (s)",
      Phase: "Phase (rad)",
      "Power spectrum": yLabel + "²",
      Product: yLabel + " × " + rightLabel,
    };
    yLabel = units[p.operation] ?? p.operation + " · " + yLabel;
    report = result.report;
    traces.push({
      name: p.operation + " · " + first.name,
      x: result.x,
      y: result.y,
      source: changesX ? -1 : p.primary,
      right: false,
    });
  } else {
    traces.push(original(first, p.primary));
    if (second) traces.push(original(second, p.secondary, p.right));
  }
  const logX = format === "Bode" || (format === "Cartesian" && p.logX),
    logY = format === "Cartesian" && p.logY;
  const extent = [
    [Infinity, -Infinity],
    [Infinity, -Infinity],
    [Infinity, -Infinity],
  ];
  const bounds = (axis: number, v: number) => {
    if (!Number.isFinite(v)) return;
    const log = axis === 0 ? logX : logY;
    if (log && v <= 0) throw Error("Log scales require positive values, including uncertainty limits.");
    const n = log ? Math.log10(v) : v;
    extent[axis][0] = Math.min(extent[axis][0], n);
    extent[axis][1] = Math.max(extent[axis][1], n);
  };
  let radius = format === "Smith" ? 1 : 0;
  for (const t of traces) {
    if (t.x.length !== t.y.length || (t.error && t.error.length !== t.x.length))
      throw Error("Sample lengths differ.");
    for (let i = 0; i < t.x.length; i++) {
      const y = t.y[i],
        x = t.x[i];
      if (y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (round) radius = Math.max(radius, Math.hypot(x, y));
      const e = p.uncertainty === "Off" ? 0 : t.error?.[i] ?? 0;
      if (e < 0 || !Number.isFinite(e)) throw Error("Invalid uncertainty.");
      bounds(0, x);
      bounds(t.right ? 2 : 1, y - e);
      bounds(t.right ? 2 : 1, y + e);
    }
  }
  if (!Number.isFinite(extent[0][0])) throw Error("No finite samples.");
  if (p.reference !== "" && format === "Cartesian") bounds(1, Number(p.reference));
  extent.forEach(([a, b], i) => {
    if (round) {
      const r = (radius || 1) * 1.04;
      extent[i] = [-r, r];
      return;
    }
    if (!Number.isFinite(a)) {
      extent[i] = [0, 1];
      return;
    }
    const pad = b === a ? Math.abs(a) * 0.05 || 1 : (b - a) * (i ? 0.08 : 0.025);
    extent[i] = [a - pad, b + pad];
  });
  let crossings: number[] = [];
  const stats =
    format === "Cartesian"
      ? measureCurve(traces[0].x, traces[0].y, (a, b) => {
          crossings = [a, b];
        })
      : null;
  return {
    traces,
    extent,
    round,
    radius: radius || 1,
    logX,
    logY,
    stats,
    crossings,
    report,
    xLabel: p.xLabel || xLabel,
    yLabel: p.yLabel || yLabel,
    rightLabel: p.rightLabel || rightLabel,
  };
}
