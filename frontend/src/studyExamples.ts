import { portProject } from "./TemplateButton";
import { project } from "./catalog";
import { prepare } from "./project3";
import { preset, volumeCatalog } from "./solid";
import { defaultView, newPlan, studyAdapter } from "./studyPlan";

type Sweep = [key: string, minimum: number, maximum: number, samples: number];
type Example = {
  adaptive?: "Adaptive sweep" | "Bayesian";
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
  {
    id: "defect-resonance",
    model: "Photonic crystal cavity",
    name: "Resolve a defect resonance",
    hint: "Refine the transmission spectrum near its steepest slopes after nine initial wavelengths.",
    method: "Sweep",
    adaptive: "Adaptive sweep",
    axes: [["wavelength", 0.9, 1.1, 33]],
    metric: "Transmission",
    monitors: ["Reflection"],
  },
  {
    id: "heater-target",
    model: "Heated strip",
    name: "Thermo-optic bias search",
    hint: "Seek a bias near 295 K and inspect the resulting mode index.",
    method: "Optimize",
    adaptive: "Bayesian",
    target: 295,
    axes: [["Left voltage", 0, 2, 21]],
    metric: "Peak temperature (K)",
    monitors: ["Mode 1 Re(neff)"],
  },
  {
    id: "particle-detector",
    model: "Particle flow cell",
    name: "Detector throughput",
    hint: "Count crossings during the observation window as inlet speed increases.",
    method: "Sweep",
    axes: [["Inlet speed", 1, 4, 25]],
    metric: "Detector count",
  },
  {
    id: "thermo-tuning",
    model: "Ring-heated guide",
    name: "Optical tuning by a ring heater",
    hint: "Relate fundamental mode index to peak temperature at 21 heater loads.",
    method: "Sweep",
    axes: [["1 · Heater · Heat source", 0, 6e13, 21]],
    metric: "Mode 1 Re(neff)",
    monitors: ["Peak temperature (K)"],
  },
  {
    id: "bias-symmetry",
    model: "Push-pull modulator",
    name: "Push-pull voltage symmetry",
    hint: "Compare the first mode at 33 opposite and zero bias settings.",
    method: "Sweep",
    axes: [["Left voltage", -8, 8, 33]],
    metric: "Mode 1 Re(neff)",
  },
  {
    id: "pillar-strain",
    model: "Expanding photonic pillar",
    name: "Light-driven expansion",
    hint: "Trace displacement and peak temperature as the optical load increases.",
    method: "Sweep",
    axes: [["irradiance", 2e8, 2e9, 19]],
    metric: "Peak displacement (nm)",
    monitors: ["Peak temperature (K)"],
  },
  {
    id: "die-load",
    model: "Pin-fin heat sink",
    name: "Cooling a buried die",
    hint: "Track peak temperature as the heat generated in the die increases.",
    method: "Sweep",
    axes: [["1 · Die · Heat source", 5e13, 2e14, 21]],
    metric: "Peak temperature (K)",
  },
  {
    id: "sphere-spectrum",
    model: "Mie sphere",
    name: "Sphere scattering and energy balance",
    hint: "Measure cross section and energy mismatch across 17 wavelengths around 1 µm.",
    method: "Sweep",
    axes: [["wavelength", 0.95, 1.05, 17]],
    metric: "Scattering (µm²)",
    monitors: ["Energy mismatch (%)"],
  },
  {
    id: "adjoint-splitter",
    model: "Two-mode splitter",
    name: "Adjoint splitter design",
    hint: "Optimize a drawn layer for a 50:50 split between output modes 1 and 2 at 1 µm. Compare 17 fill caps.",
    method: "Optimize",
    goal: "Minimize",
    axes: [["Fill cap", 40, 80, 17]],
    metric: "Worst target miss (pp)",
    monitors: ["Final loss", "Mean fill (%)"],
  },
];

export function starterFromURL() {
  const id = new URLSearchParams(location.search).get("study");
  const study = studyExamples.find((item) => item.id === id);
  if (!study) return;
  const source =
    study.id === "adjoint-splitter"
      ? portProject("splitter", { target: 50, steps: 6, tolerance: 0, fill: 60, smoothing: 90 })
      : volumeCatalog.some(([name]) => name === study.model)
        ? prepare(preset(study.model))
        : project(study.model);
  if (study.id === "adjoint-splitter" && source.format === 2) source.study.res = 14;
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
  if (study.adaptive) {
    initial.strategy = study.adaptive;
    initial.draws = initial.axes[0].count;
    initial.axes[0].count = 9;
  }
  if (study.id === "sphere-spectrum")
    initial.checks = [{ key: "Energy mismatch (%)", direction: "≤", bound: 1, tolerance: 0 }];
  if (study.id === "strip-tolerance") initial.plots = [{ kind: "Histogram", x: "#Sample", y: study.metric }];
  if (study.id === "bridge-map")
    initial.plots = [{ kind: "Surface", x: "Neck · Y", second: "voltage", y: study.metric }];
  if (study.monitors?.length && study.id !== "bridge-map")
    initial.plots = [{ kind: "Scatter", x: study.monitors[0], y: study.metric }];
  if (study.adaptive) initial.plots = [{ kind: "Line", x: study.axes[0][0], y: study.metric }];
  if (
    initial.plots &&
    ["bridge-map", "heater-target", "pillar-strain", "defect-resonance"].includes(study.id)
  ) {
    const base = { kind: "Line" as const, x: study.axes[0][0], y: study.metric };
    initial.layout = "Grid";
    initial.plots = [
      { ...base, widget: "Model" },
      initial.plots[0],
      {
        ...base,
        widget: "Model",
        view: {
          ...defaultView,
          mode: "Field",
          display: "Surface",
          palette: study.id === "bridge-map" ? "Thermal" : undefined,
        },
      },
      study.method === "Optimize"
        ? { ...base, widget: "Best" }
        : study.id === "bridge-map"
          ? { ...base, kind: "Heatmap", second: "voltage", y: study.monitors![0] }
          : { ...base, y: study.monitors![0] },
    ];
  }
  return { source, initial };
}
