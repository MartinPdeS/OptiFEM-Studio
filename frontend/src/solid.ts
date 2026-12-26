import { resolveGeometry } from "./geometry";
import { metals } from "./materials/metals";
import { opticalSample } from "./spectra";
import { Project, Point } from "./model";

export type Vec = [number, number, number];
export type Medium = { capacity?:number; thermalSlope?:number; alpha?:number; n: number; loss: number; eps: number; sigma: number; k: number; q: number };
export type Contact = "terminal" | "ground" | "sink";
export type NamedPlane = { body: string; plane: string };
export type Patch = { meshId: string; region?: number; faces: Vec[] };
export type BoundaryTarget = string | Patch | NamedPlane | { body: string; surface: true };
export type FaceMode = "surface" | "flat" | "triangles";
export type Body = {
  revolved?: boolean;
  originalY?:number;
  originalAngle?:number;
  lockAxes?: boolean;
  edgeLengths?: (number|null)[];
  edgeFeature?: {radius:number; rounded:boolean; mask?:number};
  centerBindings?: [string, string, string];
  bindings?: [string, string, string];
  angle?: number;
  medium?: string;
  name: string;
  kind: "box" | "cylinder" | "sphere" | "extrusion";
  meshSize?: number;
  center: Vec;
  size: Vec;
  points: Point[];
  mat: Medium;
  op: "layer" | "union" | "subtract" | "intersect";
};
export type Volume = {
  format: 3;
  featureSizing?: boolean;
  wallLayers?: {face:string; first:number; count:number};
  adaptiveTarget?: number;
  hp?: boolean;
  deposition?:{shape:Vec;samples:number[];watts:number};
  bisections?: {mesh:string; cells:number[] | "all"; metric?:number[][]}[];
  structural?: {young:number; poisson:number; expansion:number; clamp:string};
  transient?: { duration:number; steps:number; initial:number };
  feedback?: number;
  irradiance?: number;
  particleForces?:boolean;
  opticalFeedback?: {moving?:boolean;slope:number; expansion?:number; strain?:number; young?:number; poisson?:number};
  parameters?: string;
  bindings?: [string, string, string];
  equations?: import("./equations").Equation[];
  contacts?: Partial<Record<Contact, BoundaryTarget>>;
  background?: string;
  media?: { custom?: boolean; spectrum?: import("./spectra").Spectrum; id: string; name: string; mat: Medium; model?: string }[];
  name: string;
  size: Vec;
  grid: Vec;
  physics: "heat" | "static" | "current" | "joule" | "wave" | "scattering";
  angles?: Vec;
  waveSteps?: number;
  ramPercent?: number;
  maxMinutes?: number;
  compute?: "auto" | "direct" | "cpu" | "metal" | "cuda";
  workers?: number;
  linearSolver?: "auto" | "direct" | "iterative" | "fgmres" | "matrix_free" | "auxiliary";
  ellipticity?: number;
  shell?: number;
  order?: number;
  bg: Medium;
  items: Body[];
  voltage: number;
  electrodes: string;
  sink: string;
  temperature: number;
  pml: number;
  twoPort?: boolean;
  guidedMode?: number;
  portSweep?: {stop:number;count:number};
  modeMix?: {mode:number; amplitude:number; phase:number};
  wavelength: number;
};
export type Scalar = {
  imaginaryVectors?: Vec[];
  imaginary?: {values:number[];cellValues:number[]};
  expression?: string;
  quadratic?: number[];
  name: string;
  unit: string;
  values: number[];
  cellValues?: number[];
  vectors?: Vec[];
};
export type VolumeResult = {
  spectrumReading?: {metric:string; estimate:string | {center:number; width:number; q:number; minimum:boolean}};
  optimization?:{second?:{parameter:string;unit:string;values:number[];columns:number};objective:string;goal:string;parameter:string;unit:string;robust:boolean;best:number;values:number[];settings:number[];scores:(number|null)[];ids:number[]};
  displacementNm?: Vec[];
  timeline?: import("./model").Result["timeline"];
  engine?: string;
  points: Vec[];
  meshId: string;
  selections?: Partial<Record<Contact, Vec[]>>;
  refinement?: import("./Verification").Refinement;
  currentImbalance?: number;
  chargeImbalance?: number;
  heatImbalance?: number;
  boundaryError?: Record<string,number>;
  scaledResidual?: Record<string,number>;
  linearSolve?: { method: string; iterations: number; warnings?: string[]; residualHistory?: number[] };
  sampleIds?: number[];
  tetrahedronLimit?: number;
  localTargets?: number[];
  primitiveBits?: number[];
  resources?: {
    availableMiB: number;
    budgetMiB: number;
    peakMiB: number;
    seconds: number;
    unknowns: number;
    method: string;
    warning: string | null;
    fallback: boolean;
    elapsedSeconds?: number;
  };
  planningMiB?: number;
  solverPlan?: string;
  modal?: {frequency:number; sweep?:import("./network").Spectrum;left:number; beta:number[]; incident:number[][]; outgoing:number[][]; matrix:number[][][]};
  networkCheck?: {reciprocity:number; excess:number; defect:number; lossless:boolean; reverseResidual?:number; passed:boolean};
  reusedThermalSystem?: boolean;
  peakBytes?: number;
  ratios: number[];
  cells: number[][];
  labels: number[];
  volumes: number[];
  quality: { minimum: number; median: number; aspect: number; histogram: number[]; total: number };
  fields: Scalar[];
  compute?: string;
  studySeconds?: number;
  thermalResidual?: number;
  couplingDefects?: number[];
  electricResidual?: number;
  metrics: [string, number][];
  farField?: [number, number, number, number, number][];
  ports?: Record<string, number[]>;
};
export const physics = {
  heat: "Heat transfer",
  static: "Electrostatics",
  current: "DC conduction",
  joule: "Joule heating",
  wave: "Full-wave Maxwell",
  scattering: "Free-space scattering",
};
export const physicsChoices = { ...physics, electrothermal: "Electrothermal feedback" };
export type PhysicsChoice = keyof typeof physicsChoices;
export function activePhysics(model: Volume): PhysicsChoice {
  return model.physics === "joule" && model.feedback !== undefined ? "electrothermal" : model.physics;
}
export function selectPhysics(model: Volume, kind: PhysicsChoice) {
  model.physics = kind === "electrothermal" ? "joule" : kind;
  if (kind === "electrothermal") model.feedback ??= 0.0039;
  else if (kind === "joule") delete model.feedback;
}
export const volumeAdditions = [
  ["Split-ring metamaterial", "Maxwell", "Close the gaps in four dielectric rings and compare transmitted power."],
  ["Asymmetric metasurface", "Maxwell", "Restore equal bar lengths in a 2 × 2 dimer array and compare the near field."],
  ["Fishnet metamaterial", "Maxwell", "Change the rail width of a perforated dielectric sheet and measure reflection."],
  ["Crossed bilayer grating", "Maxwell", "Vary the separation of two orthogonal subwavelength gratings and compare transmission."],
  ["Photonic crystal woodpile", "Maxwell", "Explore four crossed layers of dielectric bars with a half-period offset."],
  ["Photonic crystal slab", "Maxwell", "Inspect a missing air hole in a perforated dielectric membrane."],
  ["Photonic crystal channel", "Maxwell", "Follow a TEM excitation along a missing row between two arrays of posts."],
  ["Photonic crystal vacancy", "Maxwell", "Inspect the field around a missing dielectric cube in a finite cubic lattice."],
  ["Dielectric pillar grating", "Maxwell", "Compare the near field across three rows of stepped dielectric pillars."],
  ["Absorbing window", "Maxwell", "Measure how a lossy optical film changes reflection and transmission."],
  ["Pin-fin heat sink", "Thermal", "Trace heat from a buried die through nine fins to a cold lid."],
  ["Annular microheater", "Thermal", "Inspect the temperature inside the unheated center of a hot ring."],
  ["Quadrupole electrodes", "Electrical", "Locate the field minimum between two opposed pairs of biased poles."],
  ["Concentric capacitor", "Electrical", "Map the radial field between nested cylindrical electrodes."],
  ["Via array", "Electrical", "Compare current sharing between four vertical contacts of unequal conductivity."],
  ["Fuse link", "Coupled", "Follow a 50 ns pulse through a narrow resistive link between broad leads."],
] as const;
export const volumeCatalog = [
  ["Photonic crystal cavity", "Maxwell", "Detune a half-wave defect between two periodic dielectric mirrors."],
  ...volumeAdditions,
  ["Transient microheater", "Coupled", "Track electrothermal warm-up in a narrow resistive film during a 100 ns voltage step."],
  ["Plasmonic nanorod dimer", "Maxwell", "Drive two gold rods along their length and inspect the field in the 40 nm gap."],
  ["Microchip cooling", "Thermal", "Compare thermal management of a microchip with and without a buried heat spreader."],
  ["Buried heat source", "Thermal", "Trace heat from a buried heater through a spreading plate."],
  ["Perforated bridge", "Coupled", "Inspect current crowding and Joule heating around a bore."],
  ["Dielectric sphere", "Electrical", "Find where the electric field peaks around a dielectric inclusion."],
  ["Conducting via", "Electrical", "Follow current through a vertical conducting channel."],
  ["Two-mode interference", "Maxwell", "Vary the relative phase between two guided modes in a conducting waveguide."],
  ["Empty TEM guide", "Maxwell", "Check transmission through a uniform guide before adding a scatterer."],
  ["Dielectric slab", "Maxwell", "Vary the slab thickness and compare reflection and transmission."],
  ["Scattering post", "Maxwell", "Guided TEM wave along an off-center cylinder’s axis."],
  ["Laser-heated bead", "Coupled", "Convert absorbed optical power into a temperature map with fixed outer walls."],
  ["Thermo-optic pair", "Coupled", "Watch two unequal absorbers change index as they heat each other."],
  ["Expanding photonic pillar", "Coupled", "Follow laser heating through strain and refractive index back into Maxwell scattering."],
  ["Broadside cylinder", "Maxwell", "Illuminate a finite cylinder from the side in free space."],
  ["Mie sphere", "Maxwell", "Check nanoparticle scattering against the Mie reference of 0.00882 µm²."],
  ["Bragg reflector", "Maxwell", "Reflect a guided wave with three quarter-wave layers."],
  ["Twin bead capacitor", "Electrical", "Bias two spherical electrodes and map the field in the narrow gap."],
  ["Insulated microheater", "Thermal", "Compare a hot core inside an insulating shell with a bare heater."],
  ["Self-heating microbridge", "Coupled", "Drive a narrow resistive neck and test how self-heating changes the power."],
  ["Thermal vias", "Thermal", "Trace heat down three pillars to a cooled base."],
  ["Comb capacitor", "Electrical", "Measure interdigitated capacitance and resolve fringing across 125 nm gaps."],
  ["Fabry-Perot cavity", "Maxwell", "Detune a pair of dielectric mirrors and follow the standing wave."],
  ["Blank volume", "Custom", "Start with an empty domain and build your own 3D model."],
] as const;
export const examples = volumeCatalog.map(([name]) => name);
export function body(kind: Body["kind"], size: Vec): Body {
  return {
    kind,
    name: kind[0].toUpperCase() + kind.slice(1),
    center: [0, 0, 0],
    size: kind === "sphere" ? [size[0], size[0], size[0]] : kind === "cylinder" ? [size[0], size[0], size[2]] : size,
    op: "layer",
    mat: { n: 1.5, loss: 0, k: 5, q: 0, eps: 8, sigma: 50 },
    points:
      kind === "extrusion"
        ? [
            [-0.5, -0.5],
            [0.5, -0.5],
            [0, 0.5],
          ]
        : [],
  };
}
export function preset(name: string): Volume {
  const p: Volume = {
    format: 3,
    name,
    size: [4, 3, 2],
    grid: [16, 12, 10],
    physics: "heat",
    bg: { n: 1, loss: 0, k: 1.4, q: 0, sigma: 1, eps: 1 },
    items: [],
    voltage: 2,
    electrodes: "x",
    sink: "z_min",
    temperature: 293.15,
    pml: 0,
    wavelength: 1,
  };
  switch (name) {
    case "Split-ring metamaterial":
    case "Asymmetric metasurface":
    case "Fishnet metamaterial":
    case "Crossed bilayer grating": {
      // All edges lie on the 40 nm grid, including the ring openings.
      p.physics = "wave";
      p.size = [0.48, 0.48, 0.4];
      p.grid = [12, 12, 10];
      p.wavelength = 1.2;
      const add = (label: string, x: number, y: number, z: number, width: number, height: number) => {
        const part = body("box", [width * 0.04, height * 0.04, 0.08]);
        part.center = [x * 0.04, y * 0.04, z * 0.04];
        part.name = label + " " + (p.items.length + 1);
        part.mat.n = 2.4;
        p.items.push(part);
        return part;
      };
      if (name === "Crossed bilayer grating" || name === "Fishnet metamaterial") {
        const fishnet = name === "Fishnet metamaterial";
        p.parameters = fishnet ? "rail = 40 nm" : "spacing = 160 nm";
        for (const center of [-4.5, -1.5, 1.5, 4.5]) {
          const lower = add("Lower rail", center, 0, 0, 1, 12);
          const upper = add("Cross rail", 0, center, 0, 12, 1);
          if (fishnet) {
            lower.bindings = ["rail", "", ""];
            upper.bindings = ["", "rail", ""];
          } else {
            lower.centerBindings = ["", "", "-spacing / 2"];
            upper.centerBindings = ["", "", "spacing / 2"];
          }
        }
      } else {
        p.parameters = name === "Asymmetric metasurface" ? "bar = 120 nm" : "gap = 40 nm";
        for (const x of [-3.5, 3.5]) {
          for (const y of [-3.5, 3.5]) {
            if (name === "Asymmetric metasurface") {
              add("Long bar", x - 1.5, y, 0, 2, 5);
              add("Short bar", x + 1.5, y, 0, 2, 3).bindings = ["", "bar", ""];
            } else {
              add("Spine", x - 2, y, 0, 1, 5);
              for (const sign of [-1, 1]) {
                add("Arm", x + 0.5, y + sign * 2, 0, 4, 1);
                const tip = add("Tip", x + 2, y + sign, 0, 1, 1);
                tip.bindings = ["", "60 nm - gap / 2", ""];
                tip.centerBindings = ["", `${y * 40} nm + ${sign} * (30 nm + gap / 4)`, ""];
              }
            }
          }
        }
      }
      resolveGeometry(p);
      break;
    }
    case "Photonic crystal woodpile": {
      p.physics = "wave";
      p.size = [0.48, 0.48, 0.72];
      p.grid = [8, 8, 12];
      p.wavelength = 1.08;
      for (let layer = 0; layer < 4; layer++) {
        const alongX = layer % 2 === 0;
        // The second pair repeats the orientation, shifted by half the 120 nm pitch.
        for (const offset of layer < 2 ? [-0.18, -0.06, 0.06, 0.18] : [-0.12, 0, 0.12]) {
          const bar = body("box", alongX ? [0.48, 0.06, 0.12] : [0.06, 0.48, 0.12]);
          bar.center = [alongX ? 0 : offset, alongX ? offset : 0, (layer - 1.5) * 0.12];
          bar.name = "Bar " + (p.items.length + 1);
          bar.mat.n = 1.8;
          p.items.push(bar);
        }
      }
      break;
    }
    case "Photonic crystal slab": {
      p.physics = "wave";
      p.size = [0.5, 0.3, 0.4];
      p.grid = [10, 6, 8];
      p.wavelength = 1.1;
      const membrane = body("box", [0.5, 0.3, 0.2]);
      membrane.name = "Membrane";
      membrane.mat.n = 2;
      p.items.push(membrane);
      for (let i = -2; i <= 2; i++) {
        for (let j = -1; j <= 1; j++) {
          if (i === 0 && j === 0) continue;
          const hole = body("box", [0.05, 0.05, 0.2]);
          hole.center = [0.1 * i, 0.1 * j, 0];
          hole.name = "Air hole " + p.items.length;
          hole.op = "subtract";
          p.items.push(hole);
        }
      }
      break;
    }
    case "Photonic crystal channel": {
      p.physics = "wave";
      p.size = [0.5, 0.2, 0.9];
      p.grid = [10, 4, 18];
      p.wavelength = 1.05;
      for (const x of [-0.2, -0.1, 0.1, 0.2]) {
        for (const z of [-0.3, -0.15, 0, 0.15, 0.3]) {
          const post = body("box", [0.05, 0.2, 0.05]);
          post.center = [x, 0, z];
          post.mat.n = 2;
          post.name = "Post " + (p.items.length + 1);
          p.items.push(post);
        }
      }
      break;
    }
    case "Photonic crystal vacancy": {
      p.physics = "wave";
      p.size = [0.42, 0.42, 0.56];
      p.grid = [6, 6, 8];
      p.wavelength = 1.2;
      for (const z of [-0.07, 0.07]) {
        for (const x of [-0.14, 0, 0.14]) {
          for (const y of [-0.14, 0, 0.14]) {
            if (z > 0 && x === 0 && y === 0) continue;
            const cube = body("box", [0.07, 0.07, 0.07]);
            cube.center = [x, y, z];
            cube.mat.n = 1.9;
            cube.name = "Cell " + (p.items.length + 1);
            p.items.push(cube);
          }
        }
      }
      break;
    }
    case "Dielectric pillar grating": {
      p.physics = "wave";
      p.size = [0.48, 0.48, 0.6];
      p.grid = [8, 8, 10];
      p.wavelength = 1.08;
      for (const x of [-0.18, 0, 0.18]) {
        for (const y of [-0.18, 0, 0.18]) {
          const height = 0.24 + x * 2 / 3;
          const pillar = body("box", [0.06, 0.06, height]);
          pillar.center = [x, y, height / 2 - 0.18];
          pillar.name = "Pillar " + (p.items.length + 1);
          pillar.mat.n = 1.75;
          p.items.push(pillar);
        }
      }
      break;
    }
    case "Absorbing window": {
      p.physics = "wave";
      p.size = [0.4, 0.4, 1.2];
      p.grid = [5, 5, 32];
      p.wavelength = 1.3;
      const film = body("box", [0.4, 0.4, 0.3]);
      film.mat.n = 1.6;
      film.mat.loss = 0.15;
      film.name = "Lossy film";
      p.items.push(film);
      break;
    }
    case "Pin-fin heat sink": {
      p.sink = "z_max";
      const die = body("box", [2, 1.5, 0.4]);
      die.name = "Die";
      die.center[2] = -0.6;
      die.mat.q = 2e14;
      die.mat.k = 35;
      const base = body("box", [3.5, 2.5, 0.4]);
      base.name = "Base";
      base.center[2] = -0.2;
      base.mat.k = 120;
      p.items = [die, base];
      for (const x of [-1.25, 0, 1.25]) {
        for (const y of [-0.75, 0, 0.75]) {
          const pin = body("box", [0.5, 0.5, 1]);
          pin.name = "Fin " + (p.items.length - 1);
          pin.mat.k = 120;
          pin.center = [x, y, 0.5];
          p.items.push(pin);
        }
      }
      break;
    }
    case "Annular microheater": {
      const ring = body("cylinder", [2.4, 2.4, 0.4]);
      ring.name = "Heating ring";
      ring.mat.q = 1.5e14;
      ring.mat.k = 20;
      const hole = body("cylinder", [1.4, 1.4, 0.4]);
      hole.name = "Central opening";
      hole.op = "subtract";
      p.items = [ring, hole];
      break;
    }
    case "Quadrupole electrodes": {
      p.physics = "static";
      p.voltage = 1;
      p.size = [4, 4, 2];
      p.grid = [16, 16, 8];
      for (const axis of [0, 1]) {
        for (const sign of [-1, 1]) {
          const pole = body("cylinder", [0.9, 0.9, 1.5]);
          pole.center[axis] = sign * 1.05;
          pole.name = (axis ? "Ground" : "Drive") + (sign > 0 ? " B" : " A");
          if (sign > 0) pole.op = "union";
          p.items.push(pole);
        }
      }
      p.contacts = { terminal: { body: "Drive A", surface: true }, ground: { body: "Ground A", surface: true } };
      break;
    }
    case "Concentric capacitor": {
      p.physics = "static";
      p.voltage = 1;
      p.size = [4, 4, 2];
      p.grid = [16, 16, 8];
      const shield = body("cylinder", [3, 3, 1.5]);
      shield.name = "Shield";
      const bore = body("cylinder", [2.4, 2.4, 1.5]);
      bore.op = "subtract";
      bore.name = "Bore";
      const center = body("cylinder", [0.8, 0.8, 1.5]);
      center.name = "Inner conductor";
      p.items = [shield, bore, center];
      p.contacts = { terminal: { body: center.name, surface: true }, ground: { body: shield.name, surface: true } };
      break;
    }
    case "Via array": {
      p.physics = "current";
      p.electrodes = "z";
      p.voltage = 1;
      for (const x of [-0.8, 0.8]) {
        for (const y of [-0.65, 0.65]) {
          const via = body("cylinder", [0.7, 0.7, 2]);
          via.center = [x, y, 0];
          via.name = "Contact " + (p.items.length + 1);
          via.mat.sigma = 25 * (p.items.length + 1);
          p.items.push(via);
        }
      }
      break;
    }
    case "Fuse link": {
      p.physics = "joule";
      p.transient = { duration: 50, steps: 20, initial: p.temperature };
      p.bg.sigma = 0.001;
      p.voltage = 1.2;
      for (const x of [-1.25, 0, 1.25]) {
        const strip = body("box", [x ? 1.5 : 1, x ? 1.5 : 0.25, 0.4]);
        strip.center[0] = x;
        strip.name = x === 0 ? "Fuse" : x < 0 ? "Input pad" : "Output pad";
        Object.assign(strip.mat, {sigma: x ? 3000 : 500, capacity: 2e6, k: x ? 50 : 8});
        p.items.push(strip);
      }
      break;
    }
    case "Photonic crystal cavity": {
      p.physics = "wave";
      p.size = [0.25, 0.25, 2];
      p.grid = [4, 4, 48];
      // Two high-index layers per mirror, separated by quarter-wave air gaps.
      for (const z of [-0.75, -1 / 3, 1 / 3, 0.75]) {
        const film = body("box", [0.25, 0.25, 1 / 6]);
        film.center[2] = z;
        film.name = "Mirror layer " + (p.items.length + 1);
        film.mat.n = 1.5;
        p.items.push(film);
      }
      break;
    }
    case "Transient microheater": {
      p.physics = "joule";
      p.bg.sigma = 1e-4;
      p.voltage = 1.5;
      p.transient = { duration: 100, steps: 24, initial: p.temperature };
      const film = body("box", [4, 0.5, 0.2]);
      film.name = "Resistive film";
      film.mat.sigma = 1600;
      film.mat.capacity = 2e6;
      film.mat.k = 8;
      p.items.push(film);
      break;
    }
    case "Plasmonic nanorod dimer": {
      p.physics = "scattering";
      p.wavelength = 0.8;
      p.size = [0.8, 0.8, 0.8];
      p.grid = [6, 6, 6];
      p.waveSteps = 6;
      p.linearSolver = "direct";
      p.shell = 2;
      p.order = 1;
      p.angles = [0, 0, 90];
      for (const side of [-1, 1]) {
        const rod = body("box", [0.06, 0.06, 0.14]);
        rod.center[2] = side * 0.09;
        rod.meshSize = 0.03;
        rod.name = side < 0 ? "Lower rod" : "Upper rod";
        const spectrum = { source: "Au · Johnson & Christy", rows: metals.Au };
        Object.assign(rod.mat, opticalSample(spectrum, p.wavelength * 1000), { spectrum });
        p.items.push(rod);
      }
      break;
    }
    case "Microchip cooling": {
      p.size = [8, 6, 2];
      p.grid = [16, 12, 8];
      const plate = body("box", [7, 5, 0.25]);
      plate.name = "Heat spreader";
      plate.center[2] = 0.125;
      plate.mat.k = 130;
      p.items.push(plate);
      for (const x of [-1.5, 1.5]) {
        for (const y of [-1, 1]) {
          const tile = body("box", [2, 1, 0.5]);
          tile.name = "Core " + p.items.length;
          tile.center = [x, y, 0.5];
          tile.mat.k = 55;
          tile.mat.q = x < 0 && y > 0 ? 2e14 : 8e13;
          p.items.push(tile);
        }
      }
      break;
    }
    case "Comb capacitor": {
      p.physics = "static";
      p.voltage = 1;
      p.size = [5, 3, 1.5];
      p.grid = [20, 12, 6];
      for (const sign of [-1, 1]) {
        const bus = body("box", [0.5, 2.5, 0.5]);
        bus.name = sign < 0 ? "Drive" : "Return";
        bus.center[0] = sign * 1.75;
        p.items.push(bus);
        for (let i = 0; i < 3; i++) {
          const finger = body("box", [2.5, 0.25, 0.5]);
          finger.op = "union";
          finger.name = bus.name + " finger " + (i + 1);
          finger.center = [sign * 0.25, (i - 1) * 0.75 + sign * 0.1875, 0];
          p.items.push(finger);
        }
      }
      p.contacts = { terminal: { body: "Drive", surface: true }, ground: { body: "Return", surface: true } };
      break;
    }
    case "Fabry-Perot cavity":
      p.physics = "wave";
      p.size = [0.25, 0.25, 1.5];
      p.grid = [4, 4, 48];
      for (const sign of [-1, 1]) {
        const mirror = body("box", [0.25, 0.25, 0.125]);
        mirror.name = sign < 0 ? "Input mirror" : "Output mirror";
        mirror.center[2] = sign * 0.3125;
        mirror.mat.n = 2;
        p.items.push(mirror);
      }
      break;
    case "Bragg reflector":
      p.physics = "wave";
      p.size = [0.3, 0.25, 1.5];
      p.grid = [5, 4, 48];
      p.items = [-0.375, 0, 0.375].map((z, index) => {
        const layer = body("box", [0.3, 0.25, 0.125]);
        layer.center[2] = z;
        layer.mat.n = 2;
        layer.name = "Layer " + (index + 1);
        return layer;
      });
      break;
    case "Twin bead capacitor": {
      p.physics = "static";
      p.voltage = 1;
      for (const sign of [-1, 1]) {
        const bead = body("sphere", [1, 1, 1]);
        bead.name = sign < 0 ? "Anode" : "Cathode";
        bead.center[0] = sign * 0.68;
        p.items.push(bead);
      }
      p.contacts = { terminal: { body: "Anode", surface: true }, ground: { body: "Cathode", surface: true } };
      break;
    }
    case "Insulated microheater": {
      const shell = body("sphere", [1.5, 1.5, 1.5]);
      shell.name = "Insulation";
      shell.mat.k = 0.25;
      const core = body("sphere", [0.8, 0.8, 0.8]);
      core.name = "Hot core";
      core.mat.k = 12;
      core.mat.q = 2e14;
      p.items = [shell, core];
      break;
    }
    case "Self-heating microbridge": {
      p.physics = "joule";
      p.feedback = 0.0039;
      p.bg.sigma = 0.001;
      p.voltage = 3;
      const neck = body("box", [1, 0.5, 0.4]);
      neck.name = "Neck";
      neck.mat.sigma = 250;
      p.items = [neck];
      for (const sign of [-1, 1]) {
        const pad = body("box", [1.5, 2, 0.4]);
        pad.center[0] = sign * 1.25;
        pad.name = sign < 0 ? "Left pad" : "Right pad";
        pad.mat.sigma = 250;
        p.items.push(pad);
      }
      break;
    }
    case "Thermal vias": {
      const heater = body("box", [3, 1, 0.2]);
      heater.center[2] = 0.5;
      heater.mat.q = 3e14;
      heater.name = "Heater";
      p.items.push(heater);
      for (const x of [-1, 0, 1]) {
        const via = body("box", [0.5, 0.5, 1.4]);
        via.center = [x, 0, -0.3];
        via.mat.k = 80;
        via.name = "Via " + (x + 2);
        p.items.push(via);
      }
      break;
    }
    case "Buried heat source": {
      const heater = body("box", [1.5, 1, 0.4]);
      heater.center = [0.25, 0, 0.4];
      heater.mat.q = 2e14;
      heater.name = "Heater";
      const plate = body("box", [3, 2, 0.2]);
      plate.center[2] = 0.1;
      plate.mat.k = 35;
      plate.name = "Spreader";
      p.items = [plate, heater];
      break;
    }
    case "Dielectric sphere":
      p.grid = [24, 18, 14];
      p.physics = "static";
      p.items = [body("sphere", [1.6, 1.6, 1.6])];
      break;
    case "Perforated bridge": {
      p.physics = "joule";
      p.bg.sigma = 0.01;
      const bridge = body("box", [4, 1.5, 0.4]);
      bridge.name = "Bridge";
      const bore = body("cylinder", [0.95, 0.95, 1]);
      bore.op = "subtract";
      bore.name = "Bore";
      p.items = [bridge, bore];
      break;
    }
    case "Conducting via":
      p.physics = "current";
      p.electrodes = "z";
      p.items = [body("cylinder", [1, 1, 2])];
      break;
    case "Laser-heated bead":
    case "Thermo-optic pair":
    case "Expanding photonic pillar": {
      p.physics = "scattering";
      p.size = [1.2,1.2,1.2];
      p.grid = [6,6,6];
      p.angles = [0,0,0];
      p.shell = 2;
      p.order = 1;
      p.irradiance = 2e9;
      const pillar = name === "Expanding photonic pillar";
      const pair = name === "Thermo-optic pair";
      const core = pillar ? body("box",[0.4,0.4,0.8]) : body("sphere",pair ? [0.36,0.36,0.36] : [0.5,0.5,0.5]);
      core.mat = {...core.mat,n:1.45,loss:0.035,k:2};
      p.items = [core];
      if (pair) {
        core.center[1] = -0.24;
        const second = body("sphere",[0.28,0.28,0.28]);
        second.mat = {...core.mat};
        second.center[1] = 0.22;
        second.name = "Small bead";
        p.items.push(second);
        p.opticalFeedback = {slope:160};
      }
      if (pillar) p.opticalFeedback = {slope:80,expansion:12,strain:-0.5,young:70,poisson:0.2};
      break;
    }
    case "Broadside cylinder":
    case "Mie sphere": {
      const sphere = name === "Mie sphere";
      p.physics = "scattering";
      p.size = [1.2, 1.2, 1.2];
      p.grid = [8, 8, 8];
      p.waveSteps = 6.5;
      p.angles = [0, 0, 0];
      p.shell = 2;
      p.order = 1;
      const particle = sphere ? body("sphere", [0.4, 0.4, 0.4]) : body("cylinder", [0.4, 0.4, 0.6]);
      particle.mat.n = sphere ? 1.2 : 1.45;
      if (sphere) particle.mat.loss = 0.01;

      p.items = [particle];
      break;
    }
    case "Two-mode interference":
      p.physics = "wave";
      p.size = [1.2, 0.4, 2.4];
      p.grid = [12, 4, 28];
      p.guidedMode = 1;
      p.modeMix = {mode:2, amplitude:1, phase:90};
      break;
    case "Empty TEM guide":
    case "Dielectric slab":
    case "Scattering post":
      p.physics = "wave";
      p.size = [0.3, 0.25, 1];
      p.grid = [5, 5, 24];
      if (name === "Dielectric slab") p.items = [body("box", [0.3, 0.25, 0.25])];
      if (name === "Scattering post") {
        p.items = [body("cylinder", [0.15, 0.15, 0.25])];
        p.items[0].center[0] = 0.03;
      }
  }
  if (["heat","current","static","joule"].includes(p.physics) && !p.transient && !p.structural &&
      !["Blank volume","Thermal vias","Comb capacitor","Microchip cooling"].includes(name)) {
    p.grid = [24,18,16];
    p.compute = "cpu";
  }
  return p;
}
export function extrude(section: Project): Volume {
  if ([section.bg, ...section.items.map((s) => s.mat)].some((m) => m.tensor))
    throw Error("Extrusion requires scalar indices.");
  const p = preset("Blank volume");
  if (section.equations)
    p.equations = section.equations.map((row) => ({
      ...row,
      drift: [...row.drift, 0],
      faces: [...row.faces, { kind: "flux", value: 0 }, { kind: "flux", value: 0 }],
    }));
  if (section.parameters) p.parameters = section.parameters;
  if (section.domainBindings) p.bindings = [section.domainBindings.w ?? "", section.domainBindings.h ?? "", ""];
  p.name = section.name + " · 3D";
  p.size = [section.w, section.h, Math.max(section.w, section.h)];
  p.grid = [18, 18, 6];
  p.physics =
    section.physics.electric === "current"
      ? section.physics.heat
        ? "joule"
        : "current"
      : section.physics.electric === "static"
        ? "static"
        : section.physics.heat
          ? "heat"
          : "wave";
  if (p.physics === "wave") p.grid = [10, 10, 16];
  p.wavelength = section.study.wavelength / 1000;
  p.bg = { ...section.bg, loss: section.bg.loss ?? 0 };
  p.items = section.items.map((s) => {
    const t = body(s.kind === "circle" ? "cylinder" : s.kind === "rectangle" ? "box" : "extrusion", [
      s.w,
      s.h,
      p.size[2] * (p.physics === "wave" ? 0.5 : 1),
    ]);
    t.center = [s.x, s.y, 0];
    if (s.bind) {
      t.centerBindings = [s.bind.x ?? "", s.bind.y ?? "", ""];
      t.bindings = [s.bind.w ?? "", s.kind === "circle" ? "" : s.bind.h ?? "", ""];
    }
    t.name = s.name;
    t.op = s.op;
    t.mat = { ...s.mat, loss: s.mat.loss ?? 0 };
    if (s.kind === "polygon") t.points = s.points;
    if (s.kind === "ellipse")
      t.points = Array.from({ length: 32 }, (_, i) => [
        Math.cos((i * Math.PI) / 16) / 2,
        Math.sin((i * Math.PI) / 16) / 2,
      ]);
    return t;
  });
  return p;
}
export function parseVolume(input: unknown): Volume {
  const p = input as Volume;
  if (p.featureSizing !== undefined && typeof p.featureSizing !== "boolean") throw Error("Invalid feature sizing.");
  if (p.wallLayers !== undefined) {
    const wall = p.wallLayers;
    if (!wall || !["x_min","x_max","y_min","y_max","z_min","z_max"].includes(wall.face) ||
        !Number.isInteger(wall.count) || wall.count<1 || wall.count>12 ||
        !Number.isFinite(wall.first) || wall.first<1e-9 || wall.first>1e4) throw Error("Invalid wall layers.");
  }
  if (p.deposition!==undefined) {
    const d=p.deposition;
    if(!d||!Array.isArray(d.shape)||d.shape.length!==3||d.shape.some(n=>!Number.isInteger(n)||n<2||n>128)||
      !Array.isArray(d.samples)||d.samples.length>4096||d.samples.length!==d.shape.reduce((a,b)=>a*b,1)||
      !d.samples.every(x=>Number.isFinite(x)&&x>=0)||!d.samples.some(x=>x>0)||!Number.isFinite(d.watts)||d.watts<0||d.watts>1e9)
      throw Error("Invalid absorbed power map.");
  }
  if (p.adaptiveTarget !== undefined && !(Number.isFinite(p.adaptiveTarget) && p.adaptiveTarget >= 0.001 && p.adaptiveTarget <= 25))
    throw Error("Invalid adaptive change target.");
  if (p.transient !== undefined) {
    const t = p.transient;
    if (!t || !["heat","joule"].includes(p.physics) || p.equations || !Number.isInteger(t.steps) || t.steps<1 || t.steps>200 ||
        !Number.isFinite(t.duration) || t.duration<1e-6 || t.duration>1e12 || !Number.isFinite(t.initial) || t.initial<0 || t.initial>1e6)
      throw Error("Invalid transient volume settings.");
  }
  const vector = (v: Vec) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  const medium = (m: Medium) =>
    (m.capacity===undefined || (Number.isFinite(m.capacity) && m.capacity>=1 && m.capacity<=1e12)) &&
    (m.thermalSlope===undefined || (Number.isFinite(m.thermalSlope) && Math.abs(m.thermalSlope)<=1)) &&
    (m.alpha===undefined || (Number.isFinite(m.alpha) && Math.abs(m.alpha)<=1)) && Object.keys(preset("Blank volume").bg).every((key) => Number.isFinite(m[key as keyof Medium]));
  if (
    p.media !== undefined &&
    (!Array.isArray(p.media) ||
      p.media.some(
        (m) =>
          !m ||
          (m.model !== undefined && typeof m.model !== "string") ||
          typeof m.id !== "string" ||
          typeof m.name !== "string" ||
          !medium(m.mat),
      ) ||
      new Set(p.media.map((m) => m.id)).size !== p.media.length)
  )
    throw Error("Invalid material library.");
  if (p.opticalFeedback !== undefined) {
    const feedback = p.opticalFeedback;
    if (!feedback || p.irradiance === undefined || !Number.isFinite(feedback.slope) || Math.abs(feedback.slope) > 1e5 ||
        (feedback.expansion !== undefined && (!Number.isFinite(feedback.expansion) || Math.abs(feedback.expansion)>1e4 ||
        !Number.isFinite(feedback.strain) || Math.abs(feedback.strain!)>100 || !(feedback.young! >= 1e-6 && feedback.young! <= 1e5) ||
        !(feedback.poisson! >= -0.99 && feedback.poisson! <= 0.499)))) throw Error("Invalid optical feedback settings.");
  }
  if (p.irradiance !== undefined && (!Number.isFinite(p.irradiance) || p.irradiance < 0 || p.irradiance > 1e16))
    throw Error("Invalid irradiance.");
  if (p.bisections !== undefined && (!Array.isArray(p.bisections) || p.bisections.length>8 ||
      p.bisections.some(pass=> !pass || !/^[a-f0-9]{64}$/.test(pass.mesh) ||
      (pass.metric !== undefined && (pass.cells === "all" || !Array.isArray(pass.cells) || !Array.isArray(pass.metric) ||
        pass.metric.length !== pass.cells.length || pass.metric.some(row => !Array.isArray(row) || row.length !== 6 ||
          row.some(value => !Number.isFinite(value) || Math.abs(value)>16)))) ||
      (pass.cells!=="all" && (!Array.isArray(pass.cells) || !pass.cells.length || pass.cells.length>1500 ||
        pass.cells.some(i=>!Number.isSafeInteger(i) || i<0))))))
    throw Error("Invalid element refinement history.");
  if (p.structural !== undefined) {
    const s = p.structural;
    if (!s || ![s.young,s.poisson,s.expansion].every(Number.isFinite) || s.young <= 0 ||
        s.poisson <= -1 || s.poisson >= 0.5 || !/^[xyz]_(min|max)$/.test(s.clamp))
      throw Error("Invalid thermal expansion settings.");
  }
  if (p.feedback !== undefined && (!Number.isFinite(p.feedback) || Math.abs(p.feedback) > 1))
    throw Error("Invalid feedback slope.");
  if (
    p.contacts !== undefined &&
    (!p.contacts ||
      typeof p.contacts !== "object" ||
      Object.values(p.contacts).some((t) =>
        typeof t === "string"
          ? !/^[xyz]_(min|max)$/.test(t)
          : t && typeof t === "object" && "body" in t
            ? typeof t.body !== "string" ||
              !t.body ||
              ("surface" in t ? t.surface !== true || "plane" in t : !/^[xyz]_(min|max)$/.test(t.plane))
            : !t ||
              typeof t.meshId !== "string" ||
              (t.region !== undefined && (!Number.isSafeInteger(t.region) || t.region < 0)) ||
              !Array.isArray(t.faces) ||
              !t.faces.length ||
              t.faces.some((face) => !vector(face) || face.some((v) => !Number.isInteger(v) || v < 0)),
      ))
  )
    throw Error("Invalid contacts.");
  if (
    p.format !== 3 ||
    !Object.hasOwn(physics, p.physics) ||
    typeof p.name !== "string" ||
    !vector(p.size) ||
    !vector(p.grid) ||
    (p.angles !== undefined && (!vector(p.angles) || p.angles.some((a) => Math.abs(a) > 360))) ||
    (p.ellipticity !== undefined && (!Number.isFinite(p.ellipticity) || Math.abs(p.ellipticity) > 45)) ||
    (p.compute !== undefined && !["auto", "direct", "cpu", "metal", "cuda"].includes(p.compute)) ||
    (p.workers !== undefined && (!Number.isInteger(p.workers) || p.workers < 1 || p.workers > 64)) ||
    (p.portSweep !== undefined && (!p.portSweep || !p.guidedMode || !Number.isSafeInteger(p.portSweep.count) ||
      p.portSweep.count<3 || p.portSweep.count>101 || !Number.isFinite(p.portSweep.stop) || p.portSweep.stop<=0 || p.portSweep.stop>1e5)) ||
    (p.guidedMode !== undefined && (!Number.isSafeInteger(p.guidedMode) || p.guidedMode < 1 || p.twoPort || p.pml)) ||
    (p.modeMix !== undefined && (!p.modeMix || !p.guidedMode || !Number.isSafeInteger(p.modeMix.mode) || p.modeMix.mode < 1 ||
      !Number.isFinite(p.modeMix.amplitude) || p.modeMix.amplitude < 0 || p.modeMix.amplitude > 100 ||
      !Number.isFinite(p.modeMix.phase) || Math.abs(p.modeMix.phase) > 360)) ||
    (p.twoPort !== undefined && typeof p.twoPort !== "boolean") ||
    (p.linearSolver !== undefined && !["auto", "direct", "iterative", "fgmres", "matrix_free", "auxiliary"].includes(p.linearSolver)) ||
    (p.ramPercent !== undefined && (!Number.isFinite(p.ramPercent) || p.ramPercent < 5 || p.ramPercent > 80)) ||
    (p.maxMinutes !== undefined && (!Number.isFinite(p.maxMinutes) || p.maxMinutes < 0 || p.maxMinutes > 1440)) ||
    (p.waveSteps !== undefined && (!Number.isFinite(p.waveSteps) || p.waveSteps < 2 || p.waveSteps > 24)) ||
    (p.order !== undefined && ![1, 2].includes(p.order)) ||
    (p.shell !== undefined && ![2, 3, 4, 5, 6].includes(p.shell)) ||
    !medium(p.bg) ||
    !Array.isArray(p.items) ||
    p.items.length > 24 ||
    ![p.voltage, p.temperature, p.pml, p.wavelength].every(Number.isFinite) ||
    !["x", "y", "z"].includes(p.electrodes) ||
    !["x_min", "x_max", "y_min", "y_max", "z_min", "z_max"].includes(p.sink)
  )
    throw Error("Choose a 3D Studio project.");
  for (const s of p.items)
    if (
      (s.meshSize !== undefined && (!Number.isFinite(s.meshSize) || s.meshSize < 0)) ||
      (s.angle !== undefined && (!Number.isFinite(s.angle) || Math.abs(s.angle) > 360)) ||
      !vector(s.center) ||
      !vector(s.size) ||
      !medium(s.mat) ||
      typeof s.name !== "string" ||
      !["box", "sphere", "cylinder", "extrusion"].includes(s.kind) ||
      !["layer", "union", "subtract", "intersect"].includes(s.op) ||
      !Array.isArray(s.points) ||
      (s.kind === "extrusion" && (s.points.length < 3 || s.points.length > 32)) ||
      s.points.some((pt) => !Array.isArray(pt) || pt.length !== 2 || !pt.every(Number.isFinite))
    )
      throw Error("Invalid solid.");
  return p;
}

export type VolumeEdit = (change: (p: Volume) => void, id?: number) => void;
export type VolumeSelection = { p: Volume; edit: VolumeEdit; selected: number; select: (i: number) => void };

// Four vertical edges, converted to an editable normalized polygon.
export function cornerProfile(size: Vec, radius: number, rounded: boolean, mask=15): Point[] {
  if (!(radius > 0 && radius < Math.min(size[0], size[1])/2))
    throw Error("Corner size must be less than half the shorter side.");
  if(!Number.isInteger(mask)||mask<1||mask>15)throw Error("Choose at least one edge.");
  const steps = rounded ? 5 : 1;
  return Array.from({length: 4*(steps+1)}, (_, i):Point => {
    const corner = Math.floor(i/(steps+1));
    const angle = (corner + i%(steps+1)/steps)*Math.PI/2;
    if(!(mask & (1<<corner)))return [corner===0||corner===3?.5:-.5,corner<2?.5:-.5];
    const rx = radius/size[0], ry = radius/size[1];
    return [(corner===0 || corner===3 ? 1 : -1)*(.5-rx)+rx*Math.cos(angle),
            (corner<2 ? 1 : -1)*(.5-ry)+ry*Math.sin(angle)];
  }).filter((_,i)=>i%(steps+1)===0||!!(mask & (1<<Math.floor(i/(steps+1)))));
}

export function validProfile(points: Point[]) {
  if (points.length<3 || points.length>32 || points.some(p=>p.length!==2 ||
      p.some(v=>!Number.isFinite(v) || Math.abs(v)>.5))) return false;
  const cross = (a:Point,b:Point,c:Point) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  let area = 0;
  for (let i=0;i<points.length;i++) {
    const a=points[i], b=points[(i+1)%points.length], prev=points[(i+points.length-1)%points.length];
    if (Math.hypot(a[0]-b[0],a[1]-b[1])<1e-8) return false;
    if (Math.abs(cross(prev,a,b))<1e-12 && (prev[0]-a[0])*(b[0]-a[0])+(prev[1]-a[1])*(b[1]-a[1])>0) return false;
    area+=a[0]*b[1]-a[1]*b[0];
    for (let j=i+2;j<points.length;j++) {
      if (!i && j===points.length-1) continue;
      const c=points[j],d=points[(j+1)%points.length];
      if ([0,1].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k]) || Math.max(c[k],d[k])<Math.min(a[k],b[k]))) continue;
      if (cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0) return false;
    }
  }
  return Math.abs(area)>1e-10;
}

export function extendEnd(solid: Body, distance:number, sign:-1|1) {
  if (solid.kind==="sphere" || solid.bindings?.[2] || solid.centerBindings?.[2] ||
      !Number.isFinite(distance) || distance<=0 || solid.size[2]+distance>10000)
    throw Error("Choose a positive extension on a solid with unbound depth and Z center.");
  solid.center[2]+=sign*distance/2;
  solid.size[2]+=distance;
}

// Project dimensional edge constraints in physical sketch coordinates, retaining
// the dragged vertex where possible. Reject incompatible boxes and constraints.
export function constrainProfile(body:Body, fixed=-1){
  const lengths=body.edgeLengths;
  if(!lengths)return;
  if(!Array.isArray(lengths)||lengths.length!==body.points.length||lengths.some(v=>v!==null&&(!Number.isFinite(v)||v<=0)))throw Error("Check sketch dimensions.");
  const [width,height]=body.revolved?[body.size[0]/2,body.size[2]]:body.size;
  if(lengths.every(v=>v!==null)){
    const perimeter=lengths.reduce((sum,v)=>sum+v,0);
    if(Math.max(...lengths)*2>=perimeter)throw Error("Sketch dimensions conflict. The longest edge must be shorter than the other edges combined.");
  }
  if(body.lockAxes&&body.points.length===4&&body.points.every(([x,y],i)=>{
    const [u,v]=body.points[(i+1)%4];return x===u||y===v;
  }))for(const i of [0,1]){
    const a=lengths[i],b=lengths[i+2];
    if(a&&b&&Math.abs(a-b)>1e-9*Math.max(a,b))throw Error("Sketch dimensions conflict. Opposite edges "+(i+1)+" and "+(i+3)+" must be equal.");
  }
  const points=body.points.map(([x,y])=>[x*width,y*height]);
  const tolerance=1e-9*Math.min(width,height);
  for(let pass=0;pass<150;pass++){
    let error=0;
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length;
      const a=points[i],b=points[j],target=lengths[i];
      const dx=b[0]-a[0],dy=b[1]-a[1],distance=Math.hypot(dx,dy);
      if(!distance)throw Error("Separate coincident vertices.");
      for(const axis of [0,1]){
        const align=body.lockAxes && Math.abs(body.points[i][axis]-body.points[j][axis])<1e-8;
        const diff=align?b[axis]-a[axis]:target?(b[axis]-a[axis])*(1-target/distance):0;
        error=Math.max(error,Math.abs(diff));
        if(i!==fixed)a[axis]+=diff*(j===fixed?1:.5);
        if(j!==fixed)b[axis]-=diff*(i===fixed?1:.5);
      }
    }
    for(const point of points)for(const axis of [0,1]){
      const half=(axis?height:width)/2;
      error=Math.max(error,Math.abs(point[axis])-half);
      point[axis]=Math.min(half,Math.max(-half,point[axis]));
    }
    if(error<tolerance){
      const solved=points.map(([x,y])=>[x/width,y/height] as Point);
      if(validProfile(solved)){body.points=solved;return}
      break;
    }
  }
  throw Error("Sketch dimensions conflict. Release a length or enlarge the profile.");
}


// Replace a selected vertex in physical coordinates to keep fillets circular on unequal axes.
export function finishVertex(points:Point[],size:Vec,index:number,distance:number,round:boolean):Point[]{
  if(!(distance>0&&Number.isFinite(distance))||!points[index]) throw Error("Choose a vertex and a positive corner size.");
  const origin=points[index];
  const [a,b]=[-1,1].map(offset=>{
    const point=points[(index+offset+points.length)%points.length];
    const x=(point[0]-origin[0])*size[0],y=(point[1]-origin[1])*size[1],length=Math.hypot(x,y);
    return {x:x/length,y:y/length,length};
  });
  const angle=Math.acos(Math.max(-1,Math.min(1,a.x*b.x+a.y*b.y)));
  if(Math.abs(Math.sin(angle))<1e-7)throw Error("Choose a non-collinear corner.");
  const setback=round?distance/Math.tan(angle/2):distance;
  if(setback>=Math.min(a.length,b.length))throw Error("Reduce the corner size to fit both adjoining edges.");
  const local=(x:number,y:number):Point=>[origin[0]+x/size[0],origin[1]+y/size[1]];
  let replacement=[local(a.x*setback,a.y*setback),local(b.x*setback,b.y*setback)];
  if(round){
    const scale=distance/Math.sin(angle);
    const cx=(a.x+b.x)*scale,cy=(a.y+b.y)*scale;
    const start=Math.atan2(a.y*setback-cy,a.x*setback-cx);
    const turn=Math.sign(a.y*b.x-a.x*b.y)*(Math.PI-angle);
    replacement=Array.from({length:6},(_,i)=>local(cx+distance*Math.cos(start+turn*i/5),cy+distance*Math.sin(start+turn*i/5)));
    for(const point of replacement)for(const axis of [0,1])if(Math.abs(Math.abs(point[axis])-.5)<1e-12)point[axis]=Math.sign(point[axis])*.5;
  }
  const next=[...points.slice(0,index),...replacement,...points.slice(index+1)];
  if(!validProfile(next))throw Error("Keep the profile simple and inside its bounds with at most 32 points.");
  return next;
}
