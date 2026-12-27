import { project } from "./catalog";
import { prepare } from "./project3";
import { preset, volumeCatalog } from "./solid";
import { newPlan, studyAdapter } from "./studyPlan";

type Sweep = [key: string, minimum: number, maximum: number, samples: number];
type Example = {
  id: string;
  model: string;
  name: string;
  hint: string;
  axes: [Sweep] | [Sweep, Sweep];
  metric: string;
  monitors?: string[];
} & (
  | { method: "Sweep" | "Design grid" }
  | { method: "Optimize"; target: number }
  | { method: "Optimize"; goal: "Maximize" | "Minimize" }
  | { method: "Monte Carlo"; draws: number }
);

export const studyExamples: Example[] = [
  {
    id: "thermal-vias",
    model: "Thermal vias",
    name: "Via width and peak temperature",
    hint: "How much cooling do you gain by widening a single thermal via?",
    method: "Sweep",
    axes: [["Via 1 · X", 0.45, 0.55, 21]],
    metric: "Peak temperature (K)",
  },
  {
    id: "coupler-balance",
    model: "Directional coupler",
    name: "A 50:50 optical splitter",
    hint: "Find the wavelength closest to equal ideal power transfer after 50 µm.",
    method: "Optimize",
    target: 0.5,
    axes: [["Wavelength", 1450, 1650, 41]],
    metric: "Ideal transfer at 50 µm",
    monitors: ["Mode splitting"],
  },
  {
    id: "bridge-map",
    model: "Self-heating microbridge",
    name: "Microbridge heating map",
    hint: "Compare hot spots and power across five neck widths and five bias voltages.",
    method: "Design grid",
    axes: [
      ["Neck · Y", 0.3, 0.7, 5],
      ["voltage", 1, 3, 5],
    ],
    metric: "Peak temperature (K)",
    monitors: ["Joule power (W)"],
  },
  {
    id: "cavity-spectrum",
    model: "Fabry-Perot cavity",
    name: "Cavity transmission peaks",
    hint: "Scan the wavelength for resonances and compare transmitted and reflected power.",
    method: "Sweep",
    axes: [["wavelength", 0.85, 1.15, 25]],
    metric: "Transmission",
    monitors: ["Reflection"],
  },
  {
    id: "strip-tolerance",
    model: "Silicon strip",
    name: "Fabrication tolerances",
    hint: "Vary strip width by ±20 nm and thickness by ±10 nm to see how the mode index shifts.",
    method: "Monte Carlo",
    draws: 48,
    axes: [
      ["1 · Strip width", 0.48, 0.52, 9],
      ["1 · Strip height", 0.21, 0.23, 9],
    ],
    metric: "Mode 1 Re(neff)",
  },
  {
    id: "current-bottleneck",
    model: "Current bottleneck",
    name: "Voltage and bridge temperature",
    hint: "Reverse the bias and compare Joule power and temperature on either side of zero.",
    method: "Sweep",
    axes: [["Left voltage", -2, 2, 33]],
    metric: "Peak temperature (K)",
    monitors: ["Joule power (W/m)"],
  },
  {
    id: "electrode-gap",
    model: "Twin bead capacitor",
    name: "Electric field in a narrowing gap",
    hint: "Grow the anode toward the cathode and track the peak electric field.",
    method: "Sweep",
    axes: [["Anode · diameter", 0.8, 1.2, 17]],
    metric: "Peak |Electric field| (V/m)",
  },
  {
    id: "fiber-dispersion",
    model: "Step-index fiber",
    name: "Fiber mode dispersion",
    hint: "Track the fundamental mode from 1260 to 1620 nm across the telecom bands.",
    method: "Sweep",
    axes: [["Wavelength", 1260, 1620, 37]],
    metric: "Mode 1 Re(neff)",
  },
  {
    id: "bragg-stopband",
    model: "Bragg reflector",
    name: "Find the Bragg reflection peak",
    hint: "Which wavelength does a three-layer mirror reflect most strongly?",
    method: "Optimize",
    goal: "Maximize",
    axes: [["wavelength", 0.75, 1.35, 31]],
    metric: "Reflection",
    monitors: ["Transmission"],
  },
  {
    id: "cylinder-pressure",
    model: "Flow past a cylinder",
    name: "Pumping past a cylinder",
    hint: "Map the pressure needed to drive fluids of different viscosities past a post.",
    method: "Design grid",
    axes: [
      ["Inlet speed", 1, 5, 5],
      ["Viscosity", 0.5, 2, 5],
    ],
    metric: "Pressure drop (Pa)",
    monitors: ["Peak speed (mm/s)", "Reynolds number"],
  },
  {
    id: "pockels-bias",
    model: "Pockels strip",
    name: "Reversing the optical bias",
    hint: "Compare the mode index under opposite voltages of equal magnitude.",
    method: "Sweep",
    axes: [["Left voltage", -10, 10, 21]],
    metric: "Mode 1 Re(neff)",
    monitors: ["Peak electric field (V/m)"],
  },
  {
    id: "bead-heating",
    model: "Laser-heated bead",
    name: "Laser heating of an absorbing bead",
    hint: "Follow absorbed power and peak temperature as the incident beam brightens.",
    method: "Sweep",
    axes: [["irradiance", 2e8, 4e9, 20]],
    metric: "Peak temperature (K)",
    monitors: ["Absorbed power (W)"],
  },
  {
    id: "core-map",
    model: "Elliptical fiber",
    name: "Shape and polarization splitting",
    hint: "Map the first two modes’ index separation across core heights and wavelengths.",
    method: "Design grid",
    axes: [
      ["1 · Oval core height", 4, 8, 7],
      ["Wavelength", 1400, 1700, 7],
    ],
    metric: "Mode splitting",
    monitors: ["Mode 1 Re(neff)"],
  },
];

export function starterFromURL() {
  const id = new URLSearchParams(location.search).get("study");
  const study = studyExamples.find((item) => item.id === id);
  if (!study) return;
  const source = volumeCatalog.some(([name]) => name === study.model)
    ? prepare(preset(study.model))
    : project(study.model);
  const initial = newPlan(source, studyAdapter(source));
  initial.title = study.name;
  initial.method = study.method;
  initial.metric = study.metric;
  initial.monitors = study.monitors ?? [];
  initial.axes = study.axes.map(([key, low, high, count]) => ({ key, low, high, count, spacing: "Linear" }));
  if (study.method === "Optimize") {
    initial.goal = "goal" in study ? study.goal : "Target";
    if ("target" in study) initial.target = study.target;
  }
  if (study.method === "Monte Carlo") initial.draws = study.draws;
  return { source, initial };
}
