import { Vector3 } from "three";
import type { Vec } from "./layers";

/** Linear barycentric coordinates, or quadratic Lagrange weights on straight
 * tetrahedra with midside nodes 01, 12, 20, 03, 13, 23. */
export function tetraWeights(point: Vec, corners: Vec[], quadratic = false) {
  if (corners.length !== 4) throw RangeError("Four tetrahedron corners required");
  const a = new Vector3(...corners[0]);
  const [u, v, w, r] = [...corners.slice(1), point].map((p) => new Vector3(...p).sub(a));
  const cross = v.clone().cross(w);
  const det = u.dot(cross);
  if (Math.abs(det) <= Number.EPSILON * 16 * u.length() * v.length() * w.length()) return;
  const b = r.dot(cross) / det,
    c = r.dot(w.clone().cross(u)) / det,
    d = r.dot(u.clone().cross(v)) / det;
  const weights = [1 - b - c - d, b, c, d];
  if (weights.some((x) => x < -1e-10 || x > 1 + 1e-10)) return;
  const f = weights[0];
  return quadratic
    ? [...weights.map((t) => t * (2 * t - 1)), 4 * f * b, 4 * b * c, 4 * c * f, 4 * f * d, 4 * b * d, 4 * c * d]
    : weights;
}
export function lineProfile(a: Vec, b: Vec, intervals: number, sample: (p: Vec) => number | undefined) {
  if (!Number.isInteger(intervals) || intervals < 1) throw RangeError("Expected positive interval count");
  const length = new Vector3(...a).distanceTo(new Vector3(...b));
  return Array.from({ length: intervals + 1 }, (_, i) => {
    const point = a.map((x, k) => x + ((b[k] - x) * i) / intervals) as Vec;
    return { distance: (length * i) / intervals, point, value: sample(point) };
  });
}
export function difference(current: ArrayLike<number>, reference: ArrayLike<number>, relative = false) {
  if (current.length !== reference.length) throw RangeError("Expected collocated samples");
  return Float64Array.from(current, (x, i) =>
    relative ? (reference[i] === 0 ? NaN : (x - reference[i]) / Math.abs(reference[i])) : x - reference[i],
  );
}
/** Complex phasors in peak units, not RMS. Returns W/m² for V/m and A/m. */
export function poynting(e: [Vec, Vec], h: [Vec, Vec]): Vec {
  const flux = new Vector3();
  for (let i = 0; i < 2; i++) flux.add(new Vector3(...e[i]).cross(new Vector3(...h[i])));
  return flux.multiplyScalar(0.5).toArray();
}
export function polarization(real: Vec, imag: Vec, count = 64) {
  if (!Number.isInteger(count) || count < 3) throw RangeError("Invalid sample count");
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = (2 * Math.PI * i) / count;
    return real.map((x, k) => x * Math.cos(t) + imag[k] * Math.sin(t)) as Vec;
  });
}
/** Sum modes coherently at one frequency. Phase offsets in radians. */
export function superpose(modes: { real: Float32Array; imag: Float32Array; gain: number; phase: number }[]) {
  const n = modes[0]?.real.length;
  if (!n || modes.some((m) => m.real.length !== n || m.imag.length !== n))
    throw RangeError("Incompatible complex fields");
  const real = new Float32Array(n),
    imag = new Float32Array(n);
  for (const mode of modes) {
    const a = mode.gain * Math.cos(mode.phase),
      b = mode.gain * Math.sin(mode.phase);
    for (let i = 0; i < n; i++) {
      real[i] += a * mode.real[i] - b * mode.imag[i];
      imag[i] += a * mode.imag[i] + b * mode.real[i];
    }
  }
  return { real, imag };
}
/** Signed phase winding around each resolved XY cell, x fastest. */
export function vortices(real: Float32Array, imag: Float32Array, nx: number, cutoff = 0) {
  if (nx < 2 || !Number.isInteger(nx) || real.length % nx || imag.length !== real.length)
    throw RangeError("Expected rectangular complex grid");
  const out: { x: number; y: number; charge: number }[] = [];
  for (let i = 0; i < real.length - nx; i++) {
    if (i % nx === nx - 1) continue;
    const ids = [i, i + 1, i + nx + 1, i + nx];
    if (ids.some((j) => Math.hypot(real[j], imag[j]) <= cutoff)) continue;
    let winding = 0;
    for (let k = 0; k < 4; k++) {
      const j = ids[k],
        l = ids[(k + 1) % 4];
      const delta = Math.atan2(real[j] * imag[l] - imag[j] * real[l], real[j] * real[l] + imag[j] * imag[l]);
      if (Math.abs(delta) === Math.PI) {
        winding = NaN;
        break;
      }
      winding += delta;
    }
    const charge = Math.round(winding / (2 * Math.PI));
    if (charge) out.push({ x: (i % nx) + 0.5, y: Math.floor(i / nx) + 0.5, charge });
  }
  return out;
}

/** Tessellate curved six-node triangular boundary faces. Node order is
 * A,B,C,AB,BC,CA. Output vertices are local to a face so interfaces can
 * retain distinct traces. Subdivisions control display accuracy only. */
export function quadraticBoundary(points: Vec[], faces: number[][], values: ArrayLike<number>, subdivisions = 4) {
  if (!Number.isInteger(subdivisions) || subdivisions < 1 || subdivisions > 64 || values.length !== points.length)
    throw RangeError("Invalid quadratic boundary layout");
  const vertices: Vec[] = [],
    triangles: number[][] = [],
    intensity: number[] = [],
    sourceFaces: number[] = [];
  for (let face = 0; face < faces.length; face++) {
    const ids = faces[face];
    if (ids.length !== 6 || ids.some((i) => !Number.isInteger(i) || i < 0 || i >= points.length))
      throw RangeError("Expected A, B, C, AB, BC, CA");
    const base = vertices.length;
    for (let j = 0; j <= subdivisions; j++) {
      const row = base + j * (subdivisions + 1) - (j * (j - 1)) / 2;
      for (let i = 0; i + j <= subdivisions; i++) {
        const b = i / subdivisions,
          c = j / subdivisions,
          a = 1 - b - c;
        const weights = [a * (2 * a - 1), b * (2 * b - 1), c * (2 * c - 1), 4 * a * b, 4 * b * c, 4 * c * a];
        const p: Vec = [0, 0, 0];
        let value = 0;
        for (let k = 0; k < 6; k++) {
          value += weights[k] * values[ids[k]];
          for (let axis = 0; axis < 3; axis++) p[axis] += weights[k] * points[ids[k]][axis];
        }
        vertices.push(p);
        intensity.push(value);
        if (i + j < subdivisions) {
          const u = row + i,
            v = u + subdivisions + 1 - j;
          triangles.push([u, u + 1, v]);
          sourceFaces.push(face);
          if (i + j + 1 < subdivisions) {
            triangles.push([u + 1, v + 1, v]);
            sourceFaces.push(face);
          }
        }
      }
    }
  }
  return { type: "surface" as const, points: vertices, triangles, intensity, indexed: true, sourceFaces };
}

/** Radius equals normalized power. Input power is sampled at polar angles
 * including both poles, and periodic azimuth excluding the repeated 2π end.
 * Color samples retain physical units. */
export function radiationPattern(power: ArrayLike<number>, polarCount: number, azimuthCount: number) {
  if (
    !Number.isInteger(polarCount) ||
    !Number.isInteger(azimuthCount) ||
    polarCount < 3 ||
    azimuthCount < 3 ||
    polarCount * azimuthCount !== power.length
  )
    throw RangeError("Invalid spherical grid");
  let maximum = 0;
  for (let i = 0; i < power.length; i++) {
    if (!Number.isFinite(power[i]) || power[i] < 0) throw RangeError("Expected nonnegative power");
    maximum = Math.max(maximum, power[i]);
  }
  if (!maximum) throw RangeError("No radiated power");
  const points: Vec[] = [],
    triangles: number[][] = [];
  for (let row = 0; row < polarCount; row++) {
    const theta = (Math.PI * row) / (polarCount - 1);
    for (let col = 0; col < azimuthCount; col++) {
      const i = row * azimuthCount + col,
        j = row * azimuthCount + ((col + 1) % azimuthCount);
      const phi = (2 * Math.PI * col) / azimuthCount,
        r = power[i] / maximum;
      points.push([r * Math.sin(theta) * Math.cos(phi), r * Math.sin(theta) * Math.sin(phi), r * Math.cos(theta)]);
      if (row < polarCount - 1) {
        if (row > 0) triangles.push([i, i + azimuthCount, j]);
        if (row < polarCount - 2) triangles.push([j, i + azimuthCount, j + azimuthCount]);
      }
    }
  }
  return { type: "surface" as const, points, triangles, intensity: Array.from(power), indexed: true };
}
