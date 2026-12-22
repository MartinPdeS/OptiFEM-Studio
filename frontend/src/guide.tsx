import { catalog } from "./catalog";
import { volumeCatalog } from "./solid";
import type { Mode } from "./modes";

const tips: Record<string, string> = {
  "Bent fiber": "In Study, sweep bend radius and compare attenuation. Repeat with a thicker PML to check sensitivity.",
  "Drifting plume":
    "In Model tree → Equations, set Drift bx to 0 and apply. Solve again. Does the tracer stay closer to the injector?",
  "Diffusion relay": "Switch from Pump to Signal. Which field spreads farther from the two sources?",
  "Bragg reflector": "Change the wavelength from 1 to 1.4 µm and solve again. Compare reflected power.",
  "Thermal vias":
    "Reduce each via’s thermal conductivity from 80 to 1.4 W/(m·K). Solve again and compare peak temperatures.",
  "Dielectric bowtie": "Move the right tip’s center from 0.81 to 1.17 µm. Compare the electric field in the wider gap.",
};
const models = [
  ...catalog,
  ...volumeCatalog,
  ["Bent fiber", "Fibers", "Follow the guided mode as it shifts toward the outside of a bend."],
];
export function ExampleGuide({ name, mode, mesh }: { name: string; mode: Mode; mesh: () => void }) {
  if (name === "Blank volume" || (mode !== "Geometry" && mode !== "Results")) return null;
  const model = models.find(([key]) => key === name);
  if (!model) return null;
  const start = mode === "Geometry";
  return (
    <details className="example-guide" open={start || !!tips[name]}>
      <summary>{start ? "Example goal" : "Try this"}</summary>
      <p>{start ? model[2] : (tips[name] ?? model[2])}</p>
      {start && <button onClick={mesh}>Inspect mesh →</button>}
    </details>
  );
}
