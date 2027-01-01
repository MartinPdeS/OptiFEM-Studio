import { planarVectors } from "../../optifem_studio/study_preview.json";
import { triangleArea, type Result } from "./model";

import { palettes as sharedPalettes, type Palette } from "../vendor/scientific-studio";
export type { Palette };

export const palettes = {
  ...sharedPalettes,
  Balance: ["#398aff", "#135acf", "#082f76", "#000000", "#790e17", "#cc2025", "#ff493d"],
};

export function automaticPalette(name: string, signed: boolean): Palette {
  if (/phase/i.test(name)) return "Phase";
  if (signed || name.startsWith("Δ ") || /(?:^|· )(?:Re\(|Im\(|S[xyz]$|[EH][xyz] ·)/.test(name)) return "Balance";
  if (/\|[EH]|Energy density/.test(name)) return "Inferno";
  if (/temperature|joule|heating/i.test(name)) return "Inferno";
  if (/intensity|power|mode/i.test(name)) return "Magma";
  return "Viridis";
}

export { fraction } from "../vendor/scientific-renderer";

export const contourIntervals = [5, 10, 15, 20, 30];

export function levels(low: number, high: number, log: boolean, factor?:number, intervals=10) {
  const floor = Math.max(low, high * 1e-6);
  if (!(high > low)) return [];
  return Array.from({ length: intervals-1 }, (_, i) => {
    const t = (i + 1) / intervals;
    if(factor) return factor*Math.sinh((1-t)*Math.asinh(low/factor)+t*Math.asinh(high/factor));
    return log && floor > 0 ? floor * (high / floor) ** t : low + t * (high - low);
  });
}

// Never share vertex estimates across two materials, even at a coincident node.
export function recoverCorners(data: Result, values: number[]) {
  const totals = new Map<number, [number, number]>();
  const stride = data.points.length;
  data.cells.forEach((tri, i) => {
    const weight = triangleArea(data, i);
    for (const node of tri) {
      const key = stride * data.labels[i] + node;
      const pair = totals.get(key) ?? [0, 0];
      pair[0] += weight * values[i];
      pair[1] += weight;
      totals.set(key, pair);
    }
  });
  return data.cells.map((tri, i) =>
    tri.map((node) => {
      const [sum, area] = totals.get(stride * data.labels[i] + node)!;
      return area ? sum / area : values[i];
    }),
  );
}

// Half-open edge intervals avoid double crossings at a vertex.
export function crossing(vertices: number[][], values: number[], level: number) {
  const cut: number[][] = [];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    if (values[i] < level === values[j] < level) continue;
    const t = (level - values[i]) / (values[j] - values[i]);
    cut.push(vertices[i].map((x, k) => x + t * (vertices[j][k] - x)));
  }
  return cut;
}

export function phaseSamples(real: number[], imaginary: number[], degrees: number) {
  const angle = (degrees * Math.PI) / 180;
  const cosine = Math.cos(angle),
    sine = Math.sin(angle);
  return real.map((v, i) => v * cosine + imaginary[i] * sine);
}

export function companionVector<T extends { name: string }>(fields: T[], name: string) {
  const preferred = Object.hasOwn(planarVectors, name) ? planarVectors[name as keyof typeof planarVectors] : name;
  return fields.find((f) => f.name === preferred);
}

// Spreading a large field into Math.min/max can exceed the JS argument limit.
export function fieldRange(values: ArrayLike<number>): [number, number] {
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < values.length; i++) {
    low = Math.min(low, values[i]);
    high = Math.max(high, values[i]);
  }
  return [low, high];
}

export function peakMagnitude(values: ArrayLike<number>) {
  const [low, high] = fieldRange(values);
  return Math.max(Math.abs(low), Math.abs(high));
}
