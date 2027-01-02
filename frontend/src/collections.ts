export const collections = ["Highlights", "Learn", "Engineering", "Benchmarks", "All examples"] as const;
export type Collection = typeof collections[number];

export const highlights = new Map([
  ["Jet turbine rotor", ["How does vane angle change shaft power?", "One repeating stator passage drives a rotor momentum balance. Exhaust paths are illustrative."]],
  ["Stellarator blanket cooling", ["Where does the blanket run hottest?", "Five bands cool a uniformly heated blanket. Plasma dynamics are excluded."]],
  ["Plasmonic bowtie nanoantenna", ["How does polarization affect scattering?", "An 800 nm wave strikes two gold prisms at normal incidence."]],
  ["Motorcycle wind tunnel", ["How does the rider redirect airflow?", "The full-size tunnel uses a low-speed laminar flow."]],
  ["Antonius violin plate", ["How does stiffness shift the resonance?", "The flat, isotropic plate is clamped at the neck and tail."]],
  ["Hollow-core antiresonant fiber", ["Where is light confined at 1550 nm?", "The finite jacket shows confinement qualitatively. Leakage loss is outside this model."]],
  ["EV traction motor", ["How does current change shaft speed?", "Load and drag balance motor torque. The winding estimate covers copper loss only."]],
  ["Steered ultrasound array", ["Where does the pressure peak?", "Prescribed sources drive a uniform, lossy cavity with reflecting walls."]],
  ["Photonic crystal woodpile", ["How thin can a 60% reflector be?", "Four crossed layers are evaluated at five wavelengths in the study."]],
  ["Formula car wind tunnel", ["How much drag does the car create?", "A confined 2D tunnel gives forces per metre of span with fixed wheels."]],
  ["Lithium insertion under load", ["How quickly does the electrode fill?", "One electrode with lumped heating excludes full-cell voltage and ageing."]],
  ["C3X cooled turbine vane", ["How well do ten passages cool the vane?", "The simplified passages stay at a fixed temperature."]],
]);

const labels: Record<string, string> = {
  Thermal: "Heat transfer",
  "Fluid flow": "Fluid dynamics",
  Electrical: "Electrical engineering",
  Electronics: "Electrical engineering",
  Coupled: "Multiphysics",
  Maxwell: "Electromagnetics",
};
export const physicsLabel = (group: string) => labels[group] ?? group;

const families: Record<string, string[]> = {
  "Cylinder flow": ["Flow past a cylinder", "Cylinder wake"],
  "Ring heaters": ["Annular heater", "Annular microheater"],
  "Buried heat": ["Buried heater", "Buried heat source"],
  "Wall motion": ["Sliding wall", "Sliding wall with SST"],
  "Motorcycle aerodynamics": ["Racing motorcycle and rider", "Motorcycle wind tunnel"],
  "Brake cooling": ["Brake rotor thermal pulse", "Formula brake vent sector", "Ventilated racing brake rotor"],
  "Electric machines": ["Wound rotor motor", "Induction rotor at slip", "Cooled induction drive", "EV traction motor"],
  "Photonic crystals": ["Photonic crystal slab", "Photonic crystal channel", "Photonic crystal cavity", "Photonic crystal vacancy", "Photonic crystal lens", "Photonic crystal woodpile"],
  "Mode routing": ["Broadband mode splitter", "Wavelength demultiplexer"],
  "Multicore fibers": ["Twin-core fiber", "Triangular three-core fiber", "Seven-core fiber", "Eight-core fiber ring", "Nineteen core telecom fiber"],
  "Turbine systems": ["Cooled turbine airfoil", "C3X cooled turbine vane", "Engine turbine blade root", "Swept turbine blisk", "Jet turbine rotor", "Cutaway turbofan engine"],
};
export const familyOf = new Map(
  Object.entries(families).flatMap(([family, names]) => names.map(name => [name, family] as const)),
);
