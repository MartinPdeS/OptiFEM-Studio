import { bodySurfaces, computedField } from "./bodyViews";
import * as T from "three";
import { computeConvolution, lineConvolution, velocityInvariants, type Layer } from "../vendor/scientific-renderer";
import { displayField, locate, meshFaces } from "./tetra";
import { palettes } from "./fieldScale";
import { volumeFigure } from "./volumeView";
import type { Scalar, Vec, Volume, VolumeResult } from "./solid";
import type { Overlay } from "./Visualization";

export const coreSegments = new WeakMap<VolumeResult, number[]>();
export const velocityNames = [
  "Q criterion",
  "Vorticity magnitude",
  "Strain rate",
  "Divergence",
  "Helicity density",
];
const gradients = new WeakMap<VolumeResult, Scalar[]>();

// Reconstruct each linear tetrahedron from the three nodal SI velocities.
// Project the per-cell invariant to vertices only for display and contouring.
export function velocityFields(result: VolumeResult) {
  const cached = gradients.get(result);
  if (cached) return cached;
  const components = ["x", "y", "z"].map(
    (axis) => result.fields.find((f) => f.name === "Velocity " + axis && f.unit === "m/s")?.values,
  );
  if (components.some((c) => c?.length !== result.points.length)) return [];
  const count = result.points.length;
  const cores: number[] = [];
  const weights = new Float64Array(count);
  const fields: Scalar[] = velocityNames.map((name, i) => ({
    name,
    unit: i === 4 ? "m/s²" : i ? "s⁻¹" : "s⁻²",
    values: Array(count).fill(0),
  }));
  const edges = new T.Matrix3(),
    v = new T.Vector3(),
    g = new Float64Array(9);
  result.cells.forEach(([a, b, c, d], cell) => {
    const [x, y, z] = result.points[a],
      u = result.points[b],
      w = result.points[c],
      r = result.points[d];
    edges.set(u[0] - x, u[1] - y, u[2] - z, w[0] - x, w[1] - y, w[2] - z, r[0] - x, r[1] - y, r[2] - z);
    if (!edges.determinant()) return;
    edges.invert();
    components.forEach((s, i) => {
      if (s)
        v.set(s[b] - s[a], s[c] - s[a], s[d] - s[a])
          .applyMatrix3(edges)
          .multiplyScalar(1e6)
          .toArray(g, 3 * i);
    });
    const { q, vorticity, curl } = velocityInvariants(g);
    const divergence = g[0] + g[4] + g[8];
    // sqrt(2 S:S), with S the symmetric part of the velocity gradient.
    const strain = Math.sqrt(
      2 * (g[0] ** 2 + g[4] ** 2 + g[8] ** 2) + (g[1] + g[3]) ** 2 + (g[2] + g[6]) ** 2 + (g[5] + g[7]) ** 2,
    );
    const volume = result.volumes[cell];
    for (const node of [a, b, c, d]) {
      weights[node] += volume;
      fields[0].values[node] += volume * q;
      fields[1].values[node] += volume * vorticity;
      fields[2].values[node] += volume * strain;
      fields[3].values[node] += volume * divergence;
      fields[4].values[node] +=
        volume * (components[0]![node] * curl[0] + components[1]![node] * curl[1] + components[2]![node] * curl[2]);
    }

    // Sujudi-Haimes construction. For one real eigenvalue and a complex
    // pair, locate zeros of the velocity normal to the real eigenvector.
    const mean = (g[0] + g[4] + g[8]) / 3;
    const A = g[0] - mean,
      B = g[4] - mean,
      C = g[8] - mean;
    const p = q + 1.5 * mean * mean;
    const det = A * (B * C - g[5] * g[7]) - g[1] * (g[3] * C - g[5] * g[6]) + g[2] * (g[3] * g[7] - B * g[6]);
    const disc = (det * det) / 4 + (p / 3) ** 3;
    if (!(disc > 1e-12 * (det * det + Math.abs(p) ** 3))) return;
    const lambda = mean + Math.cbrt(det / 2 + Math.sqrt(disc)) + Math.cbrt(det / 2 - Math.sqrt(disc));
    const rows = [0, 1, 2].map((i) => new T.Vector3().fromArray(g, 3 * i).setComponent(i, g[4 * i] - lambda));
    const axis = rows
      .map((row, i) => row.clone().cross(rows[(i + 1) % 3]))
      .sort((l, r) => r.lengthSq() - l.lengthSq())[0];
    if (!axis.lengthSq()) return;
    axis.normalize();
    const base = axis
      .clone()
      .cross(Math.abs(axis.z) < 0.8 ? new T.Vector3(0, 0, 1) : new T.Vector3(1, 0, 0))
      .normalize();
    const second = axis.clone().cross(base);
    const nodes = [a, b, c, d];
    const projected = nodes.map((node) => {
      const vel = new T.Vector3(components[0]![node], components[1]![node], components[2]![node]);
      return new T.Vector2(vel.dot(base), vel.dot(second));
    });
    let first: T.Vector3 | undefined;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        k = (i + 2) % 4;
      const origin = projected[i],
        du = projected[j].clone().sub(origin),
        dv = projected[k].clone().sub(origin);
      const area = du.cross(dv);
      if (Math.abs(area) < 1e-10 * du.length() * dv.length() || !area) continue;
      const s = dv.cross(origin) / area,
        t = origin.cross(du) / area;
      if (Math.min(s, t, 1 - s - t) < -1e-8) continue;
      const hit = new T.Vector3(...result.points[nodes[i]])
        .multiplyScalar(1 - s - t)
        .addScaledVector(new T.Vector3(...result.points[nodes[j]]), s)
        .addScaledVector(new T.Vector3(...result.points[nodes[k]]), t);
      if (!first) first = hit;
      else if (first.distanceToSquared(hit) > 1e-18) {
        cores.push(...first.toArray(), ...hit.toArray());
        break;
      }
    }
  });
  for (const field of fields)
    field.values.forEach((value, i) => (field.values[i] = weights[i] ? value / weights[i] : 0));
  coreSegments.set(result, cores);
  gradients.set(result, fields);
  return fields;
}

export function layerField(result: VolumeResult, item: Overlay) {
  if (item.formula) return computedField(result, item.formula);
  const index = result.fields.findIndex((f) => f.name === item.field);
  if (index < 0) return velocityFields(result).find((f) => f.name === item.field);
  const field = result.fields[index];
  if (item.frame === undefined) return field;
  const values = result.timeline?.samples[index]?.[item.frame];
  if (values?.length === result.points.length) return { name: field.name, unit: field.unit, values };
}

export function fieldOverlays(model: Volume, result: VolumeResult, overlays: Overlay[]) {
  const layers: { layer: Layer; fade: string; clip: string; extent: number }[] = [];
  for (const item of overlays) {
    if (!item.visible || !item.alpha) continue;
    let field: Scalar | undefined;
    try {
      field = layerField(result, item);
    } catch {
      continue;
    } // The layer editor reports invalid samples for this frame.
    if (!field) continue;
    const scalar = displayField(result, field, "nodal");
    if (item.kind === "Surface" && item.region !== undefined) {
      const colors = palettes[item.palette as keyof typeof palettes];
      const selected = item.region;
      const surfaces = bodySurfaces(
        result,
        scalar,
        {
          min: scalar.limits[0],
          max: scalar.limits[1],
          unit: scalar.unit,
          log: false,
          stops: colors.map((c, i) => [i / (colors.length - 1), c]),
        },
        Array.from(new Set(result.labels), (label) => ({
          label,
          style: label === selected ? "Field" : "Hidden",
          alpha: item.alpha,
        })),
      );
      for (const layer of surfaces) layers.push({ layer, clip: item.clip, extent: item.extent, fade: item.fade });
      continue;
    }
    const fig = volumeFigure(
      model,
      result,
      item.kind,
      scalar,
      item.axis,
      item.offset,
      item.level,
      false,
      -1,
      {
        grid: false,
        frame: false,
        palette: item.palette,
        useSelectedPalette: true,
        paths: false,
        local: false,
        revision: 0,
        quality: "",
        log: false,
        overlay: false,
        cross: false,
        arrows: 0,
        showMax: false,
        ghost: false,
      },
      [],
    );
    for (const layer of fig.data) {
      if (layer.type === "surface" && layer.intensity)
        layers.push({
          layer: { ...layer, opacity: item.alpha, indexed: true, staticMesh: true },
          clip: item.clip,
          extent: item.extent,
          fade: item.fade,
        });
      if (layer.type === "volume")
        layers.push({
          layer: { ...layer, transfer: [0, item.alpha * 0.5, item.alpha] },
          clip: item.clip,
          extent: item.extent,
          fade: item.fade,
        });
    }
  }
  return layers;
}

// Magnitudes stay on the original field scale. LIC encodes direction only.
export function flowPlane(
  result: VolumeResult,
  field: Scalar,
  size: Vec,
  axis: number,
  offset: number,
  opacity: number,
  gpu: boolean,
  draw: () => void,
) {
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3;
  const dims = [u, v].map((i) => Math.max(32, Math.round((216 * size[i]) / Math.max(size[u], size[v]))));
  const [width, height] = dims;
  const vectors = new Float32Array(width * height * 2);
  const point: Vec = [0, 0, 0];
  point[axis] = (offset - 0.5) * size[axis];
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      point[u] = ((i + 0.5) / width - 0.5) * size[u];
      point[v] = ((j + 0.5) / height - 0.5) * size[v];
      const hit = locate(result, point);
      const velocity = hit && field.vectors?.[hit.cell];
      if (velocity) {
        vectors[2 * (i + j * width)] = (velocity[u] * width) / size[u];
        vectors[2 * (i + j * width) + 1] = (velocity[v] * height) / size[v];
      }
    }
  const texture = new T.DataTexture(
    gpu ? new Uint8Array(width * height * 4) : lineConvolution(width, height, vectors),
    width,
    height,
  );
  let live = true;
  if (gpu)
    void computeConvolution(width, height, vectors).then((pixels) => {
      if (!live) return;
      (texture.image.data as Uint8Array).set(pixels ?? lineConvolution(width, height, vectors));
      texture.needsUpdate = true;
      draw();
    });
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.colorSpace = T.SRGBColorSpace;
  texture.needsUpdate = true;
  const plane = new T.Mesh(
    new T.PlaneGeometry(size[u], size[v]),
    new T.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity,
      alphaTest: 0.001,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  const axes = [0, 1, 2].map((i) => new T.Vector3().setComponent(i, 1));
  plane.setRotationFromMatrix(new T.Matrix4().makeBasis(axes[u], axes[v], axes[axis]));
  plane.position.setComponent(axis, point[axis]);
  plane.material.addEventListener("dispose", () => {
    live = false;
    texture.dispose();
  });
  return plane;
}

// Trace a tangential streak entirely inside its triangular face. This is
// the adjacent cell vector projected onto the face, not a wall shear stress.
export function boundaryPaths(result: VolumeResult, flow: Scalar) {
  const faces = meshFaces(result, () => 1),
    lines = [];
  const stride = Math.max(1, Math.ceil(faces.length / 1400));
  const color = new T.Color(0xffcf5a);
  for (let i = 0; i < faces.length; i += stride) {
    const [ia, ib, ic, , cell] = faces[i],
      velocity = flow.vectors?.[cell];
    if (!velocity) continue;
    const a = new T.Vector3(...result.points[ia]),
      b = new T.Vector3(...result.points[ib]),
      c = new T.Vector3(...result.points[ic]);
    const center = a.clone().add(b).add(c).divideScalar(3);
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const direction = new T.Vector3(...velocity).projectOnPlane(normal);
    if (!(direction.length() > 1e-8 * Math.hypot(...velocity))) continue;
    const length = 0.28 * Math.min(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c));
    const radius = Math.min(
      length,
      ...[new T.Line3(a, b), new T.Line3(b, c), new T.Line3(c, a)].map((edge) =>
        edge.closestPointToPoint(center, true, new T.Vector3()).distanceTo(center),
      ),
    );
    direction.setLength(0.88 * radius);
    center.addScaledVector(normal, radius * 0.035);
    lines.push({
      points: [center.clone().sub(direction).toArray(), center.add(direction).toArray()] as Vec[],
      colors: [color],
    });
  }
  return lines;
}
