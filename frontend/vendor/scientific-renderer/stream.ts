import * as T from "three";
import { ramp, type Scale } from "./layers";

/** Update a fixed topology without invalidating the spatial index. */
export function streamField(geometry: T.BufferGeometry, values: ArrayLike<number>, from = 0) {
  const attr = geometry.getAttribute("scalar");
  if (
    !(attr instanceof T.BufferAttribute) ||
    !Number.isInteger(from) ||
    from < 0 ||
    values.length + from > attr.count
  )
    throw RangeError("Invalid field update range");
  attr.array.set(values, from);
  attr.addUpdateRange(from, values.length);
  attr.needsUpdate = true;
}
export function recolor(material: T.ShaderMaterial, scale: Scale) {
  const u = material.uniforms,
    tex = u.palette.value as T.DataTexture;
  if (!scale.stops.length || scale.max < scale.min) throw RangeError("Invalid color scale");
  for (let i = 0; i < 256; i++) {
    const c = ramp(scale.stops, i / 255);
    tex.image.data!.set([255 * c.r, 255 * c.g, 255 * c.b, 255], 4 * i);
  }
  tex.needsUpdate = true;
  u.low.value = scale.min;
  u.high.value = scale.max;
  u.logarithmic.value = scale.log;
  u.scaleFactor.value = scale.scaleFactor ?? 0;
}
/** Use a uniform per frame and leave the physical coordinates unchanged. */
export function displacement(mesh: T.Mesh | T.LineSegments, vectors: Float32Array) {
  const geometry = mesh.geometry,
    material = mesh.material;
  if (Array.isArray(material) || vectors.length !== 3 * geometry.attributes.position.count)
    throw RangeError("Expected one displacement per vertex");
  const gain = { value: 0 };
  const prior = material.onBeforeCompile,
    cacheKey = material.customProgramCacheKey,
    priorKey = cacheKey.call(material);
  const cull = mesh.frustumCulled,
    raycast = mesh.raycast;
  geometry.setAttribute("offsetVector", new T.BufferAttribute(vectors, 3));
  material.customProgramCacheKey = () => priorKey + "-displaced";
  material.onBeforeCompile = (shader, renderer) => {
    prior.call(material, shader, renderer);
    shader.uniforms.displacementGain = gain;
    shader.vertexShader =
      "attribute vec3 offsetVector; uniform float displacementGain;\n" +
      shader.vertexShader
        .replace("#include <begin_vertex>", "vec3 transformed=position+displacementGain*offsetVector;")
        .replaceAll("vec4(position,1.)", "vec4(position+displacementGain*offsetVector,1.)")
        .replace("localPoint=position;", "localPoint=position+displacementGain*offsetVector;");
  };
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  material.needsUpdate = true;
  return {
    gain,
    dispose() {
      mesh.raycast = raycast;
      mesh.frustumCulled = cull;
      geometry.deleteAttribute("offsetVector");
      material.onBeforeCompile = prior;
      material.customProgramCacheKey = cacheKey;
      material.needsUpdate = true;
    },
  };
}

/** Geometry-only navigation preview. The full mesh stays attached to the
 * picking object so face indices and measurement coordinates never change. */
export function navigationPreview(mesh: T.Mesh, cells = 96) {
  const geometry = mesh.geometry,
    positions = geometry.attributes.position,
    index = geometry.index;
  if (!index || !Number.isInteger(cells) || cells < 2 || cells > 1024)
    throw RangeError("Expected indexed geometry and 2–1024 bins");
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!,
    size = bounds.getSize(new T.Vector3());
  const pitch = Math.max(size.x, size.y, size.z) / cells;
  if (!(pitch > 0)) return;
  const ids = new Uint32Array(positions.count),
    bins = new Map<number, number>();
  const side = cells + 1;
  for (let i = 0; i < positions.count; i++) {
    const x = Math.floor((positions.getX(i) - bounds.min.x) / pitch);
    const y = Math.floor((positions.getY(i) - bounds.min.y) / pitch);
    const z = Math.floor((positions.getZ(i) - bounds.min.z) / pitch);
    const key = x + side * (y + side * z);
    const id = bins.get(key) ?? i;
    ids[i] = id;
    bins.set(key, id);
  }
  const reduced = new Uint32Array(index.count);
  let count = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = ids[index.getX(i)],
      b = ids[index.getX(i + 1)],
      c = ids[index.getX(i + 2)];
    if (a === b || b === c || a === c) continue;
    reduced[count++] = a;
    reduced[count++] = b;
    reduced[count++] = c;
  }
  if (!count || count >= index.count * 0.8) return;
  const low = new T.BufferGeometry();
  low.attributes = { ...geometry.attributes };
  low.setIndex(new T.BufferAttribute(reduced.slice(0, count), 1));
  const preview = new T.Mesh(low, mesh.material);
  preview.raycast = () => {};
  preview.renderOrder = mesh.renderOrder;
  preview.frustumCulled = false;
  geometry.addEventListener("dispose", () => low.dispose());
  return preview;
}
