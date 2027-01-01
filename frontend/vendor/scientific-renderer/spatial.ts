import * as T from "three";

// Keep this pure so a worker can build the tree without loading WebGL or Three.
export function partition(positions: Float32Array, index: Uint16Array | Uint32Array | null) {
  const count = (index?.length ?? positions.length / 3) / 3;
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const bounds = new Float32Array(count * 6);
  for (let i = 0; i < count; i++)
    for (let axis = 0; axis < 3; axis++) {
      const a = positions[3 * (index?.[3 * i] ?? 3 * i) + axis],
        b = positions[3 * (index?.[3 * i + 1] ?? 3 * i + 1) + axis],
        c = positions[3 * (index?.[3 * i + 2] ?? 3 * i + 2) + axis];
      bounds[6 * i + axis] = Math.min(a, b, c);
      bounds[6 * i + 3 + axis] = Math.max(a, b, c);
    }
  const nodes: number[] = [];
  function split(start: number, end: number, depth: number): number {
    const p = nodes.length;
    nodes.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, start, end);
    for (let i = start; i < end; i++)
      for (let k = 0; k < 3; k++) {
        const j = 6 * order[i] + k;
        nodes[p + k] = Math.min(nodes[p + k], bounds[j]);
        nodes[p + k + 3] = Math.max(nodes[p + k + 3], bounds[j + 3]);
      }
    if (end - start <= 16 || depth >= 32) return p;
    let axis = 0;
    for (let k = 1; k < 3; k++)
      if (nodes[p + k + 3] - nodes[p + k] > nodes[p + axis + 3] - nodes[p + axis]) axis = k;
    const mid = nodes[p + axis] + nodes[p + axis + 3];
    let cut = start;
    for (let i = start; i < end; i++) {
      const j = 6 * order[i] + axis;
      if (bounds[j] + bounds[j + 3] < mid) {
        const t = order[i];
        order[i] = order[cut];
        order[cut++] = t;
      }
    }
    if (cut === start || cut === end) cut = (start + end) >>> 1;
    nodes[p + 6] = -split(start, cut, depth + 1);
    nodes[p + 7] = -split(cut, end, depth + 1);
    return p;
  }
  split(0, count, 0);
  return { nodes: new Float32Array(nodes), order };
}

const accelerated = new WeakSet<T.Mesh>();
const pending = new WeakSet<T.Mesh>();
export function hasIndex(mesh: T.Mesh) {
  return accelerated.has(mesh);
}

/** Preserve Three's exact triangle, sidedness, UV and barycentric conventions. */
export function accelerate(mesh: T.Mesh, background = true) {
  const geometry = mesh.geometry,
    position = geometry.getAttribute("position"),
    index = geometry.index;
  if (
    pending.has(mesh) ||
    accelerated.has(mesh) ||
    !(position instanceof T.BufferAttribute) ||
    !(position.array instanceof Float32Array) ||
    position.itemSize !== 3 ||
    Array.isArray(mesh.material) ||
    geometry.morphAttributes.position ||
    mesh.raycast !== T.Mesh.prototype.raycast
  )
    return;
  const xyz = position.array,
    ids = index?.array as Uint16Array | Uint32Array | undefined;
  const version = position.version,
    iv = index?.version;
  const original = mesh.raycast;
  let worker: Worker | undefined,
    disposed = false;
  function reset() {
    pending.delete(mesh);
    disposed = true;
    worker?.terminate();
    accelerated.delete(mesh);
    mesh.raycast = original;
    geometry.removeEventListener("dispose", reset);
  }
  geometry.addEventListener("dispose", reset);
  function install({ nodes, order }: ReturnType<typeof partition>) {
    pending.delete(mesh);
    worker?.terminate();
    worker = undefined;
    if (disposed || mesh.raycast !== original) {
      geometry.removeEventListener("dispose", reset);
      return;
    }
    const box = new T.Box3(),
      local = new T.Ray(),
      inverse = new T.Matrix4();
    const subset = new T.BufferGeometry();
    subset.attributes = geometry.attributes;
    const proxy = new T.Mesh(subset, mesh.material);
    proxy.matrixWorld = mesh.matrixWorld;
    const faces: number[] = [],
      triangles: number[] = [];
    function visit(p: number) {
      box.min.fromArray(nodes, p);
      box.max.fromArray(nodes, p + 3);
      if (!local.intersectsBox(box)) return;
      const a = nodes[p + 6],
        b = nodes[p + 7];
      if (a < 0) {
        visit(-a);
        visit(-b);
        return;
      }
      for (let j = a; j < b; j++) {
        const face = order[j];
        faces.push(face);
        for (let k = face * 3; k < face * 3 + 3; k++) triangles.push(ids?.[k] ?? k);
      }
    }
    accelerated.add(mesh);
    mesh.raycast = (caster, hits) => {
      if (
        (position as T.BufferAttribute).version !== version ||
        index?.version !== iv ||
        geometry.index !== index ||
        geometry.attributes.position !== position ||
        mesh.geometry !== geometry
      ) {
        reset();
        original.call(mesh, caster, hits);
        return;
      }
      if (
        geometry.drawRange.start !== 0 ||
        geometry.drawRange.count !== Infinity ||
        Array.isArray(mesh.material)
      ) {
        original.call(mesh, caster, hits);
        return;
      }
      local.copy(caster.ray).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
      faces.length = triangles.length = 0;
      visit(0);
      if (!faces.length) return;
      subset.setIndex(new T.BufferAttribute(new Uint32Array(triangles), 1));
      subset.boundingSphere =
        geometry.boundingSphere ?? (geometry.computeBoundingSphere(), geometry.boundingSphere);
      proxy.material = mesh.material;
      const start = hits.length;
      original.call(proxy, caster, hits);
      for (let j = start; j < hits.length; j++) {
        hits[j].object = mesh;
        hits[j].faceIndex = faces[hits[j].faceIndex!];
      }
    };
  }
  if (background && typeof Worker !== "undefined") {
    const url = URL.createObjectURL(
      new Blob(
        [
          "onmessage=e=>{const r=(" +
            partition.toString() +
            ")(...e.data);postMessage(r,[r.nodes.buffer,r.order.buffer])}",
        ],
        { type: "text/javascript" },
      ),
    );
    try {
      pending.add(mesh);
      worker = new Worker(url);
      worker.onmessage = (e) => install(e.data);
      worker.onerror = reset;
      worker.postMessage([xyz, ids ?? null]);
      return reset;
    } catch {
      worker?.terminate();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  install(partition(xyz, ids ?? null));
  return reset;
}
