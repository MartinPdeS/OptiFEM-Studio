import { triangleArea, type Project, type Result, type Point } from "../model";
import type { VolumeResult, Volume, Vec } from "../solid";

export type EMData = Result | VolumeResult;
export type Selection = {
  quantity: "E" | "H" | "S" | "Intensity" | "Energy";
  axis: "Total" | "x" | "y" | "z" | "Pol";
  display: "Magnitude" | "Real" | "Imaginary" | "Phase";
};
export const initial: Selection = { quantity: "E", axis: "Total", display: "Magnitude" };
export const modal = /^Mode (\d+) · \|E([xyz]?)\|(²?)$/;
export const waveField = /^(?:\|[EH]\||(?:Re|Im) [EH][xyz]|Power flow)$/;

// Cell rows use Studio's [Re E, Im E, Re H, Im H] xyz triples.
export function samples(data: EMData, name: string) {
  if (!("volumes" in data)) return data.phasors?.[Number(name.match(modal)?.[1]) - 1];
  if (waveField.test(name)) {
    const columns = ["E", "H"].flatMap((symbol) =>
      ["Re", "Im"].flatMap((part) =>
        [..."xyz"].map((axis) => data.fields.find((f) => f.name === part + " " + symbol + axis)?.cellValues),
      ),
    );
    if (columns.every((c) => c?.length === data.cells.length))
      return data.cells.map((_, i) => columns.map((c) => c![i]));
  }
  const scatter = name.match(/^\|E (scattered|total|incident)\|$/);
  if (!scatter) return;
  const projection = data.fields.find((f) => f.name === "Re E " + scatter[1] + " · pol");
  const imaginary = projection?.imaginaryVectors;
  if (projection?.vectors && imaginary && projection.cellValues && projection.imaginary)
    return projection.vectors.map((v, i) => [
      ...v,
      ...imaginary[i],
      projection.cellValues![i],
      projection.imaginary!.cellValues[i],
    ]);
}

export function powerFlow(row: number[]): Vec {
  const [x, y, z, a, b, c, h, k, l, u, v, w] = row;
  return [
    (y * l - z * k + b * w - c * v) / 2,
    (z * h - x * l + c * u - a * w) / 2,
    (x * k - y * h + a * v - b * u) / 2,
  ];
}

export function energyMaterials(project: Project | Volume) {
  if (project.format === 2 && (project.bend || project.physics.heat || project.physics.electric !== "off")) return;
  const media = [project.bg, ...project.items.filter((item) => item.op === "layer").map((item) => item.mat)];
  if (media.some((m) => m.loss || ("model" in m && m.model) || ("spectrum" in m && m.spectrum))) return;
  return media.map((m) =>
    "tensor" in m && m.tensor
      ? m.tensor
      : [
          [m.n * m.n, 0, 0],
          [0, m.n * m.n, 0],
          [0, 0, m.n * m.n],
        ],
  );
}

export function energyDensity(row: number[], epsilon: number[][]) {
  let electric = 0,
    magnetic = 0;
  for (let i = 0; i < 3; i++) {
    magnetic += row[i + 6] ** 2 + row[i + 9] ** 2;
    for (let j = 0; j < 3; j++) electric += epsilon[i][j] * (row[i] * row[j] + row[i + 3] * row[j + 3]);
  }
  return (8.8541878128e-12 * electric + 1.25663706212e-6 * magnetic) / 4;
}

export function projectField(
  data: EMData,
  rows: number[][],
  source: string,
  selection: Selection,
  degrees: number,
  media?: number[][][],
) {
  const { quantity: q, axis, display } = selection;
  const prefix = source.match(modal)?.[1];
  const suffix = source.match(/^\|E (.+)\|$/)?.[1];
  const axisIndex = axis === "Pol" ? 6 : "xyz".indexOf(axis);
  const component = q + (axis === "Pol" ? " · pol" : axisIndex < 0 ? "" : axis);
  const phase = display === "Phase";
  const angle = (degrees * Math.PI) / 180,
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const unit =
    q === "Intensity"
      ? "V²/m²"
      : q === "Energy"
        ? "J/m³"
        : q === "S"
          ? "W/m²"
          : phase
            ? "rad"
            : q === "H"
              ? "A/m"
              : "V/m";
  const label =
    q === "Intensity"
      ? "|E|²"
      : q === "Energy"
        ? "Energy density"
        : q === "S"
          ? axisIndex < 0
            ? "Power flow"
            : component
          : phase
            ? "Phase " + component
            : display === "Magnitude"
              ? "|" + component + "|"
              : display === "Imaginary"
                ? "Im(" + component + ")"
                : degrees
                  ? component + " · " + degrees + "°"
                  : "Re(" + component + ")";
  const name =
    suffix && label === "|E|"
      ? source
      : (prefix ? "Mode " + prefix + " · " : "") + label + (suffix ? " · " + suffix : "");
  const vectors: Vec[] = [];
  let amplitude = 0;
  const values = rows.map((row, i) => {
    if (q === "Energy") return energyDensity(row, media![data.labels[i]]);
    if (q === "Intensity") return row[0] ** 2 + row[1] ** 2 + row[2] ** 2 + row[3] ** 2 + row[4] ** 2 + row[5] ** 2;
    if (q === "S") {
      const flow = powerFlow(row);
      vectors.push(flow);
      return axisIndex < 0 ? Math.hypot(...flow) : flow[axisIndex];
    }
    const start = q === "H" ? 6 : 0;
    if (!phase) {
      const vector: Vec = [0, 0, 0];
      for (let j = 0; j < 3; j++)
        vector[j] = display === "Imaginary" ? row[start + j + 3] : row[start + j] * cos + row[start + j + 3] * sin;
      vectors.push(vector);
    }
    if (axisIndex < 0)
      return Math.hypot(row[start], row[start + 1], row[start + 2], row[start + 3], row[start + 4], row[start + 5]);
    const re = row[start + axisIndex],
      im = row[start + axisIndex + (axis === "Pol" ? 1 : 3)];
    if (phase) return re === 0 && im === 0 ? 0 : Math.atan2(im, re);
    const magnitude = Math.hypot(re, im);
    if (display === "Magnitude") return magnitude;
    amplitude = Math.max(amplitude, display === "Imaginary" ? Math.abs(im) : magnitude);
    return display === "Imaginary" ? im : re * cos + im * sin;
  });
  const signed = (q === "S" && axisIndex >= 0) || display === "Real" || display === "Imaginary";
  const extent = phase ? Math.PI : amplitude;
  if (!("volumes" in data)) {
    const planar = vectors.length ? vectors.map(([x, y]): Point => [x, y]) : undefined;
    return { name, unit, values, planar, extent, signed };
  }
  // Recover phase on the unit circle, so the ±π seam never averages to zero.
  const sums = new Float64Array(data.points.length),
    weights = new Float64Array(sums.length);
  data.cells.forEach((cell, i) => {
    const weight = data.volumes[i];
    for (const node of cell) {
      sums[node] += weight * (phase ? Math.sin(values[i]) : values[i]);
      weights[node] += weight * (phase ? Math.cos(values[i]) : 1);
    }
  });
  return {
    name,
    unit,
    cellValues: values,
    vectors: vectors.length ? vectors : undefined,
    extent,
    signed,
    values: Array.from(sums, (s, i) => (phase ? Math.atan2(s, weights[i]) : s / (weights[i] || 1))),
  };
}

export function modeSummary(data: EMData, rows: number[][]) {
  let x = 0,
    y = 0,
    z = 0,
    inside = 0,
    peak = -1,
    cell = 0;
  rows.forEach((r, i) => {
    const area = "volumes" in data ? data.volumes[i] : triangleArea(data, i);
    const a = r[0] ** 2 + r[3] ** 2,
      b = r[1] ** 2 + r[4] ** 2,
      c = r[2] ** 2 + r[5] ** 2;
    x += area * a;
    y += area * b;
    z += area * c;
    if (data.labels[i]) inside += area * (a + b + c);
    if (a + b + c > peak) {
      peak = a + b + c;
      cell = i;
    }
  });
  return { cell, te: x + y ? x / (x + y) : undefined, confinement: x + y + z ? inside / (x + y + z) : undefined };
}
