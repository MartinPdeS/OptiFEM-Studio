import { type Finish, type Layer, type Scale } from "../vendor/scientific-renderer";
import { derive } from "./derived";
import { fieldRange } from "./fieldScale";
import type { VolumeResult, Vec, Scalar } from "./solid";
import { meshFaces, type DisplayField } from "./tetra";

export type BodyView = { label: number; style: Finish | "Field" | "Hidden"; alpha: number };
export type StressSample = [number, number, number, number, ...number[]];

// Keep only the expressions in a small working set, keyed by immutable frame.
const expressions = new WeakMap<VolumeResult, Map<string, Scalar>>();
export function computedField(result: VolumeResult, formula: string): Scalar {
  let cache = expressions.get(result);
  if (!cache) {
    cache = new Map();
    expressions.set(result, cache);
  }
  const cached = cache.get(formula);
  if (cached) return cached;
  const field = derive(result.fields, formula, "Expression · " + formula, "", true,result);
  if (cache.size >= 5) cache.delete(cache.keys().next().value!);
  cache.set(formula, field);
  return field;
}

const opacityCache = new WeakMap<Scalar, { weights: Float32Array; low: number; high: number; unit: string }>();
export function opacityField(result: VolumeResult, expression: string) {
  const field = computedField(result, expression);
  const cached = opacityCache.get(field);
  if (cached) return cached;
  const { values, unit } = field;
  const [low, high] = fieldRange(values);
  if (!(high > low)) throw Error("Opacity needs a varying field.");
  const mapping = { weights: Float32Array.from(values, (v) => (v - low) / (high - low)), low, high, unit };
  opacityCache.set(field, mapping);
  return mapping;
}

const partitions = new WeakMap<number[][], number[][]>();
// Keep one triangle at a shared interface. Revealing a neighbor exposes its
// interior face even when the owner of the original triangle is hidden.
export function bodySurfaces(
  result: VolumeResult,
  field: DisplayField,
  scale: Scale,
  bodies: BodyView[],
  weights?: Float32Array,
): Layer[] {
  let faces = partitions.get(result.cells);
  if (!faces) {
    faces = meshFaces(result, (i) => result.labels[i] + 1);
    partitions.set(result.cells, faces);
  }
  const styles = new Map(bodies.map((b) => [b.label, b]));
  const groups = new Map<number, number[][]>();
  const background = result.labels.some(Boolean);
  for (const face of faces) {
    const a = result.labels[face[4]],
      b = result.labels[face[5]];
    const left = styles.get(a),
      right = styles.get(b);
    const showA = left ? left.style !== "Hidden" && left.alpha > 0 : a !== 0 || !background;
    const showB = b !== undefined && (right ? right.style !== "Hidden" && right.alpha > 0 : b !== 0);
    if (!showA && !showB) continue;
    const reverse = showB && (!showA || (left && left.style !== "Field" && (!right || right.style === "Field")));
    const label = reverse ? b : a;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(reverse ? [face[0], face[2], face[1], label, face[5]] : face);
  }
  const layers: Layer[] = [];
  for (const [label, triangles] of groups) {
    const setting = styles.get(label),
      style = setting?.style ?? "Field";
    if (style === "Hidden") continue;
    // Compact sparse regions before uploading indexed position and scalar buffers.
    const indices = new Map<number, number>(),
      points: Vec[] = [],
      values: number[] = [],
      opacity: number[] = [];
    const cells = triangles.map((face) =>
      face.slice(0, 3).map((node) => {
        const key = field.corner && style === "Field" ? face[4] * result.points.length + node : node;
        let index = indices.get(key);
        if (index === undefined) {
          index = points.length;
          indices.set(key, index);
          points.push(result.points[node]);
          if (style === "Field") {
            values.push(field.corner ? field.corner(face[4], node) : field.values[node]);
            if (weights) opacity.push(weights[node]);
          }
        }
        return index;
      }),
    );
    layers.push({
      type: "surface",
      points,
      triangles: cells,
      indexed: true,
      opacity: setting?.alpha ?? 1,
      ...(style === "Field"
        ? { scale, intensity: values, opacityValues: weights ? new Float32Array(opacity) : undefined }
        : { finish: style }),
    });
  }
  return layers;
}
