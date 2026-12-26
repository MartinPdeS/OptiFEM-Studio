import { triangleArea, type Result } from "./model";

export const palettes = {
  Ocean: ["#0c182c", "#153c78", "#2271b5", "#20bdcd", "#bcf2cf", "#fffaae"],
  Thermal: ["#100828", "#48216e", "#942c68", "#db503b", "#fd9d23", "#fcffa4"],
  Inferno: ["#000004", "#210c4a", "#57106e", "#8a226a", "#bc3754", "#e45a31", "#f98e09", "#f9cb35", "#fcffa4"],
  Magma: ["#000004", "#1d1147", "#51127c", "#832681", "#b73779", "#e75263", "#fc8961", "#fec488", "#fcfdbf"],
  Viridis: ["#440154", "#443983", "#31688e", "#21918c", "#35b779", "#90d743", "#fde725"],
  Balance: ["#204fa1", "#469ad3", "#b6dce9", "#f6f6ed", "#fac090", "#da5c44", "#962844"],
  Phase: ["#a13e95", "#704bc8", "#327bc4", "#139993", "#84ad57", "#e6a233", "#db6546", "#a13e95"],
  Gray: ["#111111", "#ffffff"],
};
export type Palette = keyof typeof palettes;
export function automaticPalette(name: string, signed: boolean): Palette {
  if (/phase/i.test(name)) return "Phase";
  if (signed || name.startsWith("Δ ") || /(?:^|· )(?:Re\(|Im\(|S[xyz]$|[EH][xyz] ·)/.test(name)) return "Balance";
  if (/\|[EH]|Energy density/.test(name)) return "Inferno";
  if (/temperature|joule|heating/i.test(name)) return "Inferno";
  if (/intensity|power|mode/i.test(name)) return "Magma";
  return "Viridis";
}

export { fraction } from "../vendor/scientific-renderer";

export function levels(low: number, high: number, log: boolean) {
  const floor = Math.max(low, high * 1e-6);
  if (!(high > low)) return [];
  return Array.from({ length: 9 }, (_, i) => {
    const t = (i + 1) / 10;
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
  const preferred =
    name === "Temperature"
      ? "Heat flux"
      : name === "Potential"
        ? "Electric field"
        : name === "Joule heating"
          ? "Current density"
          : name;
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
