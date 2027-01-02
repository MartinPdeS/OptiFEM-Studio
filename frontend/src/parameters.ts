import { resolveGeometry } from "./geometry";
export { expressions, evaluate } from "../vendor/scientific-studio";
import { opticalSample } from "./spectra";
import type { Project } from "./model";
import data from "../../optifem_studio/materials.json";
export const solids = data.solids as unknown as Record<string, [string, number, number, number, number[][], string]>;
export function indexAt(key: string, nm: number) {
  const [name, min, max, base, terms] = solids[key];
  if (nm < min || nm > max) throw Error(name + " requires " + min + "–" + max + " nm. Change the wavelength (" + nm + " nm) or material.");
  const x = (nm / 1000) ** 2;
  return Math.sqrt(1 + base + terms.reduce((v, [b, l]) => v + (b * x) / (x - l * l), 0));
}
export function resolve(p: Project) {
  resolveGeometry(p);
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
