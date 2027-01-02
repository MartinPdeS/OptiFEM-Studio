import * as T from "three";
import { useEffect, useState } from "react";

// Only decode the bundled OpenFOAM OBJ when a reference view needs it.
// Keep the CPU buffers across camera changes. Each viewport owns its GPU objects.
let source: Promise<T.BufferGeometry> | undefined;

export function useMotorBike(enabled: boolean) {
  const [geometry, setGeometry] = useState<T.BufferGeometry>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    source ??= fetch("/assets/motorBike.obj.gz").then(async (response) => {
      if (!response.ok) throw Error("Motorcycle reference unavailable");
      const bytes = await response.arrayBuffer();
      const raw = new Uint8Array(bytes);
      const text =
        raw[0] === 31 && raw[1] === 139
          ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text()
          : new TextDecoder().decode(raw);
      const vertices: number[] = [],
        indices: number[] = [],
        shades: number[] = [];
      let shade = 0.5,
        duplicate = false;
      for (const row of text.split("\n")) {
        if (row.startsWith("v ")) {
          const [, x, y, z] = row.split(/\s+/);
          vertices.push((Number(x) - 1) * 2000, Number(y) * 2000, (Number(z) - 0.88) * 2000);
        } else if (row.startsWith("g ")) {
          // OpenFOAM also supplies reversed faces for two-sided baffles.
          // Three.js renders both sides, so keep a single winding for normals.
          duplicate = row.includes("-shadow%");
          shade = /tyre|visor|seat|boots/.test(row)
            ? 0.054
            : /rider-body|chain|gloves|engine/.test(row)
              ? 0.22
              : /helmet|fairing|fuel-tank|rear-body/.test(row)
                ? 0.78
                : 0.42;
        } else if (!duplicate && row.startsWith("f ")) {
          const [, a, b, c] = row.split(/\s+/);
          for (const node of [Number(a) - 1, Number(b) - 1, Number(c) - 1]) {
            indices.push(node);
            shades[node] = shade;
          }
        }
      }
      if (!indices.length || indices.some((i) => !Number.isInteger(i) || i < 0 || 3 * i >= vertices.length))
        throw Error("Invalid benchmark OBJ");
      const model = new T.BufferGeometry();
      model.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
      model.setIndex(indices);
      const colors = new Float32Array(vertices.length);
      shades.forEach((value, i) => colors.fill(value, 3 * i, 3 * i + 3));
      model.setAttribute("color", new T.BufferAttribute(colors, 3));
      model.computeVertexNormals();
      return model;
    });
    source.then(
      (model) => {
        if (live) setGeometry(model);
      },
      () => {
        source = undefined;
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [enabled]);
  return { geometry: enabled ? geometry : undefined, failed };
}

export function referenceBody(geometry: T.BufferGeometry, tunnelLengthUm: number) {
  const body = new T.Mesh(
    geometry.clone(),
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.64,
      metalness: 0.16,
      side: T.DoubleSide,
    }),
  );
  // The decoded OBJ uses the original 10 mm tunnel coordinates.
  body.scale.setScalar(tunnelLengthUm / 10000);
  body.castShadow = true;
  body.receiveShadow = true;
  return body;
}

// Normalized Studio camera coordinates, focused on the motorcycle.
export const motorcyclePose = {
  eye: { x: -0.64, y: -0.88, z: 0.3 },
  center: { x: -0.08, y: 0, z: -0.06 },
  up: { x: 0, y: 0, z: 1 },
};
