import { expressions } from "../vendor/scientific-studio";
export { expressions, evaluate } from "../vendor/scientific-studio";
import { opticalSample } from "./spectra";
import type { Project } from "./model";
export const solids: Record<string, [string, number, number, number, number[][], string]> = {
  silica: [
    "Fused silica",
    210,
    6700,
    0,
    [
      [0.6961663, 0.0684043],
      [0.4079426, 0.1162414],
      [0.8974794, 9.896161],
    ],
    "SiO2&page=Malitson",
  ],
  silicon: [
    "Silicon",
    1360,
    11000,
    0,
    [
      [10.6684293, 0.301516485],
      [0.0030434748, 1.13475115],
      [1.54133408, 1104],
    ],
    "Si&page=Salzberg",
  ],
  nitride: [
    "Si₃N₄",
    310,
    5504,
    0,
    [
      [3.0249, 0.1353406],
      [40314, 1239.842],
    ],
    "Si3N4&page=Luke",
  ],
  InP: [
    "InP",
    950,
    10000,
    6.255,
    [
      [2.316, 0.6263],
      [2.765, 32.935],
    ],
    "InP&page=Pettit",
  ],
  GaAs: [
    "GaAs",
    970,
    17000,
    4.372514,
    [
      [5.466742, 0.4431307],
      [0.0242996, 0.8746453],
      [1.957522, 36.9166],
    ],
    "GaAs&page=Skauli",
  ],
  // CC0 refractiveindex.info, formula 1. Burnett reports squared pole wavelengths.
  CaF2: ["Calcium fluoride", 230, 9700, 0, [[0.5675888, 0.050263605], [0.4710914, 0.1003909], [3.8484723, 34.649040]], "CaF2&page=Malitson"],
  BaF2: ["Barium fluoride", 265.2, 10346, 0, [[0.643356, 0.057789], [0.506762, 0.10968], [3.8261, 46.3864]], "BaF2&page=Malitson"],
  Al2O3: ["Sapphire · ordinary", 200, 5000, 0, [[1.4313493, 0.0726631], [0.65054713, 0.1193242], [5.3414021, 18.028251]], "Al2O3&page=Malitson-o"],
  MgF2: ["Magnesium fluoride · ordinary", 200, 7000, 0, [[0.48755108, 0.04338408], [0.39875031, 0.09461442], [2.3120353, 23.793604]], "MgF2&page=Dodge-o"],
  LiF: ["Lithium fluoride", 100, 11000, 0, [[0.92549, 0.07376], [6.96747, 32.790]], "LiF&page=Li"],
  NaCl: ["Sodium chloride", 200, 30000, 0.00055, [[0.19800, 0.050], [0.48398, 0.100], [0.38696, 0.128], [0.25998, 0.158], [0.08796, 40.50], [3.17064, 60.98], [0.30038, 120.34]], "NaCl&page=Li"],
  ZnSe: ["Zinc selenide", 540, 18200, 0, [[4.45813734, 0.200859853], [0.467216334, 0.391371166], [2.89566290, 47.1362108]], "ZnSe&page=Connolly"],
  Ge: ["Germanium", 2000, 14000, 0, [[0.4886331, Math.sqrt(1.393959)], [14.5142535, Math.sqrt(0.1626427)], [0.0091224, Math.sqrt(752.190)]], "Ge&page=Burnett"],
  H2O: ["Water · 20 °C", 182, 1129, 0, [[0.5684027565, Math.sqrt(0.005101829712)], [0.1726177391, Math.sqrt(0.01821153936)], [0.02086189578, Math.sqrt(0.02620722293)], [0.1130748688, Math.sqrt(10.69792721)]], "H2O&page=Daimon-20.0C"],
};
export function indexAt(key: string, nm: number) {
  const [name, min, max, base, terms] = solids[key];
  if (nm < min || nm > max) throw Error(name + " requires " + min + "–" + max + " nm.");
  const x = (nm / 1000) ** 2;
  return Math.sqrt(1 + base + terms.reduce((v, [b, l]) => v + (b * x) / (x - l * l), 0));
}
export function resolve(p: Project) {
  const { length } = expressions(p.parameters ?? "");
  for (const key of ["w", "h"] as const) {
    const source = p.domainBindings?.[key];
    if (!source?.trim()) continue;
    const value = length(source);
    if (value < 0.001 || value > 1e5) throw Error("Domain dimensions must be 0.001–100000 µm.");
    p[key] = value;
  }
  for (const s of p.items) {
    for (const k of ["x", "y", "w", "h"] as const)
      if (s.bind?.[k]) {
        s[k] = length(s.bind[k]!);
        if ((k === "w" || k === "h") && s[k] <= 0) throw Error("Lengths must be positive");
      }
    if (s.kind === "circle") s.h = s.w;
  }
  for (const m of [p.bg, ...p.items.map((s) => s.mat)]) {
    if(m.spectrum) Object.assign(m,opticalSample(m.spectrum,p.study.wavelength));
    else if(m.model) m.n = indexAt(m.model, p.study.wavelength);
  }
  return p;
}

// Each setter edits only its own definition so paired design axes compose.
export function parameterInputs(model: { parameters?: string }) {
  return (model.parameters ?? "").split("\n").flatMap((line,index) => {
    const match = line.match(/^\s*(\w+)\s*=\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(nm|um|µm|mm|m)\s*$/);
    if (!match) return [];
    const [, name, value, unit] = match;
    return [{
      key: "Parameter · " + name, unit, value: Number(value),
      set: (target: { parameters?: string }, next: number) => {
        const lines = target.parameters!.split("\n");
        lines[index] = name + " = " + next + " " + unit;
        target.parameters = lines.join("\n");
      },
    }];
  });
}
