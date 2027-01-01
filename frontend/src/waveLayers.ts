import { projectField } from "./results/electromagnetics";
import { phaseSamples } from "./fieldScale";
import type { Scalar, Volume, VolumeResult, Vec } from "./solid";
import { isosurface } from "./volumeView";

export function waveComponents(fields: Scalar[]) {
  const components = [];
  for (const name of ["Ex", "Ey", "Ez", "Hx", "Hy", "Hz"]) {
    const real = fields.find((f) => f.name === "Re " + name);
    const imag = fields.find((f) => f.name === "Im " + name);
    if (!real || !imag || real.unit !== imag.unit || real.values.length !== imag.values.length) continue;
    const peak = real.values.reduce((m, v, i) => Math.max(m, Math.hypot(v, imag.values[i])), 0);
    if (peak > 0) components.push({ name, real, imag, peak });
  }
  // Prefer the strongest electric component. E and H have different units.
  return components.sort((a, b) => (a.name[0] === b.name[0] ? b.peak - a.peak : a.name[0] === "E" ? -1 : 1));
}

type Component = ReturnType<typeof waveComponents>[number];

export function signedSurfaces(mesh: VolumeResult, component: Component, degrees: number, fraction: number) {
  const values = phaseSamples(component.real.values, component.imag.values, degrees);
  // One fixed reference over a full cycle, including instants with no crossings.
  return [-1, 1].map((sign) => {
    const level = sign * fraction * component.peak;
    return { level, ...isosurface(mesh.points, mesh.cells, values, level) };
  });
}

export const opticalModes = ["Intensity", "Propagation", "Phase", "Energy", "Enhancement", "Incident"] as const;
export const wavePresets = {
  guide: "Waveguide",
  crystal: "Photonic crystal",
  resonator: "Resonator",
  fiber: "Fiber mode",
  meta: "Metamaterial",
  hot: "Plasmonic hotspot",
  scatter: "Scattering",
} as const;
export type WaveSettings = {
  preset?: keyof typeof wavePresets;
  quality?: "Interactive" | "Balanced" | "Scientific" | "Publication" | "Presentation";
  palette?: "Inferno" | "Viridis" | "Magma" | "Ocean" | "Gray";
  low?: number;
  fronts?: number;
  brightness?: boolean;
  hideCloud?: boolean;
  planeOpacity?: number;
  hideGeometry?: boolean;
  blend?: boolean;
  webgpu?: boolean;
  ramp?: string[];
  source?: "incident" | "total" | "scattered";
  optical?: (typeof opticalModes)[number];
  db?: number;
  opacity?: number;
  mid?: number;
  ghost?: number;
  clip?: number;
  cut?: boolean;
  sheet?: boolean;
  showPeak?: boolean;
  winding?: boolean;
  meshWarning?: boolean;
  axis?: number;
  speed?: number;
  minimum?: number;
  seeds?: "domain" | "plane" | "boundary" | "power" | "point";
  flowColor?: "plain" | "direction" | "power";
  particles?: boolean;
  nested?: boolean;
  profile?: boolean;
  ellipses?: boolean;
  glow?: boolean;
  material?: boolean;
  indexTint?: boolean;
  maximum?: number;
  amplitudePercentile?: number;
  component?: string;
  strength?: boolean;
  scattering?: boolean;
  scatteringFlow?: boolean;
  scatteringCloud?: boolean;
  lineDensity?: number;
  lineWidth?: number;
  flow?: boolean;
  degrees?: number;
  level?: number;
  cutoff?: number;
};

export function validWaveSettings(value: WaveSettings) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (value.preset === undefined || (typeof value.preset === "string" && Object.hasOwn(wavePresets, value.preset))) &&
    (value.quality === undefined ||
      ["Interactive", "Balanced", "Scientific", "Publication", "Presentation"].includes(value.quality)) &&
    (value.palette === undefined || ["Inferno", "Viridis", "Magma", "Ocean", "Gray"].includes(value.palette)) &&
    (value.ramp === undefined ||
      (Array.isArray(value.ramp) &&
        value.ramp.length === 3 &&
        value.ramp.every((v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)))) &&
    (value.fronts === undefined || [0, 1, 2, 4, 8].includes(value.fronts)) &&
    (value.source === undefined || ["total", "scattered", "incident"].includes(value.source)) &&
    (value.optical === undefined || opticalModes.includes(value.optical)) &&
    (value.axis === undefined || [0, 1, 2].includes(value.axis)) &&
    (value.seeds === undefined || ["domain", "plane", "boundary", "power", "point"].includes(value.seeds)) &&
    (value.flowColor === undefined || ["plain", "direction", "power"].includes(value.flowColor)) &&
    (value.amplitudePercentile === undefined || [95,99,99.9,100].includes(value.amplitudePercentile)) &&
    (value.maximum === undefined || (Number.isFinite(value.maximum) && value.maximum > 0)) &&
    [
      value.low,
      value.planeOpacity,
      value.db,
      value.opacity,
      value.mid,
      value.ghost,
      value.clip,
      value.minimum,
      value.speed,
    ].every((v) => v === undefined || (Number.isFinite(v) && v >= 0 && v <= 100)) &&
    [
      value.brightness,
      value.hideCloud,
      value.hideGeometry,
      value.blend,
      value.webgpu,
      value.sheet,
      value.winding,
      value.showPeak,
      value.meshWarning,
      value.cut,
      value.particles,
      value.nested,
      value.profile,
      value.ellipses,
      value.glow,
      value.material,
      value.indexTint,
    ].every((v) => v === undefined || typeof v === "boolean") &&
    (value.component === undefined ||
      (typeof value.component === "string" && /^[EH][xyz]$/.test(value.component))) &&
    [value.strength, value.flow, value.scattering, value.scatteringFlow, value.scatteringCloud].every(
      (v) => v === undefined || typeof v === "boolean",
    ) &&
    (value.lineDensity === undefined || [4, 6, 9].includes(value.lineDensity)) &&
    (value.lineWidth === undefined ||
      (Number.isInteger(value.lineWidth) && value.lineWidth >= 25 && value.lineWidth <= 200)) &&
    [value.degrees, value.level, value.cutoff].every(
      (v, i) => v === undefined || (Number.isInteger(v) && v >= (i === 1 ? 1 : 0) && v <= (i === 0 ? 359 : 99)),
    )
  );
}

// The TEM input is 1 V/m along y at z = -L/2. All lengths here are in µm.
export function temReference(model: Volume, result: VolumeResult) {
  if (model.physics !== "wave" || model.guidedMode) return;
  const beta = (2 * Math.PI * model.bg.n) / model.wavelength;
  if (!Number.isFinite(beta) || beta <= 0) return;
  const layers = model.items.filter((item) => item.op === "layer");
  const contrast = layers.map(({ mat }) => mat.n !== model.bg.n || mat.loss !== 0);
  const homogeneous = !result.labels.some((label) => label > 0 && contrast[label - 1]);
  // Uniform transverse layers cannot redirect a normally incident TEM wave sideways.
  // Never infer that symmetry from a coarse mesh that may have missed a feature.
  const layered =
    !homogeneous &&
    model.items.every(
      (item) =>
        item.op === "layer" &&
        item.kind === "box" &&
        !item.angle &&
        !item.edgeFeature &&
        [0, 1].every((k) => item.size[k] >= model.size[k] + 2 * Math.abs(item.center[k])),
    );
  // Peak phasor amplitude 1 V/m, nonmagnetic background. Match OptiFEM's Z₀.
  return { beta, homogeneous, layered, incidentPower: model.bg.n / (2 * 376.730313668) };
}

// Normalize all three components by the same positive incident flux.
// In a full-width stack the transverse components vanish by symmetry.
// Project onto z before tracing so tiny transverse mesh errors cannot steer lines.
export function redistributedPower(mesh: VolumeResult, rows: number[][], incidentPower: number, layered = false) {
  const total = projectField(mesh, rows, "Power flow", { quantity: "S", axis: "z", display: "Real" }, 0);
  const factor = 100 / incidentPower;
  return {
    name: "ΔSz",
    unit: "%",
    vectors: total.vectors!.map(([x, y, z]): [number, number, number] => [
      layered ? 0 : x * factor,
      layered ? 0 : y * factor,
      (z - incidentPower) * factor,
    ]),
    values: total.values.map((z) => (z - incidentPower) * factor),
  };
}

// Complex reference subtraction at cell centroids, before squaring or
// nodal averaging. Return only E components for the intensity projection.
export function scatteredElectric(mesh: VolumeResult, rows: number[][], beta: number, lengthZ: number) {
  return mesh.cells.map((cell, i) => {
    const z = cell.reduce((sum, node) => sum + mesh.points[node][2], 0) / 4;
    const phase = beta * (z + lengthZ / 2);
    const [x, y, zField, u, v, w] = rows[i];
    return [x, y - Math.cos(phase), zField, u, v - Math.sin(phase), w];
  });
}

// Oriented winding about zero on a linearly interpolated complex triangle.
// Reject degenerate triangles and edge zeros, where winding is ambiguous.
export function phaseZero(real: number[], imag: number[]) {
  const x = real[1] - real[0],
    y = real[2] - real[0],
    a = imag[1] - imag[0],
    b = imag[2] - imag[0];
  const det = x * b - y * a;
  if (Math.abs(det) <= 1e-10 * Math.max(x * x + y * y, a * a + b * b)) return;
  const u = (imag[0] * y - real[0] * b) / det,
    v = (real[0] * a - imag[0] * x) / det;
  if (Math.min(u, v, 1 - u - v) <= 1e-7) return;
  return { weights: [1 - u - v, u, v], sign: Math.sign(det) };
}

// Area of a section polygon within an axis-aligned probe rectangle, in µm².
// Clip each triangle before applying its cell's constant normal power density.
export function apertureArea(points: Vec[], start: Vec, end: Vec, axis: number) {
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  for (const k of [u, v]) {
    for (const direction of [1, -1]) {
      const bound = direction === 1 ? Math.min(start[k], end[k]) : Math.max(start[k], end[k]);
      const clipped: Vec[] = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length];
        const inside = direction * (a[k] - bound) >= 0;
        if (inside) clipped.push(a);
        if (inside !== direction * (b[k] - bound) >= 0) {
          const t = (bound - a[k]) / (b[k] - a[k]);
          clipped.push(a.map((x, j) => x + (b[j] - x) * t) as Vec);
        }
      }
      points = clipped;
      if (points.length < 3) return 0;
    }
  }
  let twice = 0;
  const p = points[0];
  for (let i = 2; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    twice += (a[u] - p[u]) * (b[v] - p[v]) - (b[u] - p[u]) * (a[v] - p[v]);
  }
  return Math.abs(twice) / 2;
}

// A phasor magnitude does not change while scrubbing the phase. Compute
// display limits on the same grid as the ray marcher without altering it.
export function propagationLimit(real: Float32Array, imag: Float32Array, peak: number, percentile: number) {
  if (percentile === 100 || !real.length) return peak;
  const amplitude = new Float32Array(real.length);
  for (let i=0; i<real.length; i++) amplitude[i]=Math.hypot(real[i],imag[i]);
  amplitude.sort();
  const limit=amplitude[Math.ceil(amplitude.length*percentile/100)-1];
  return limit>0 ? Math.min(peak,limit) : peak;
}
