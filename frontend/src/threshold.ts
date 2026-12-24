import type { VolumeResult } from "./solid";
import type { DisplayField } from "./tetra";

// Integrate the clipped linear tetrahedron. Two high vertices leave a
// triangular prism, split into three tetrahedra along a common diagonal.
export function volumeAbove(mesh: VolumeResult, field: DisplayField, level: number) {
  let volume = 0,
    total = 0;
  mesh.cells.forEach((nodes, i) => {
    const [a, b, c, d] = nodes.map((n) => (field.corner ? field.corner(i, n) : field.values[n])).sort((x, y) => y - x);
    let portion = 0;
    if (d >= level) portion = 1;
    else if (c >= level) portion = 1 - ((level - d) / (a - d)) * ((level - d) / (b - d)) * ((level - d) / (c - d));
    else if (b >= level) {
      const p = (a - level) / (a - c),
        q = (a - level) / (a - d),
        r = (b - level) / (b - c),
        s = (b - level) / (b - d);
      portion = p * q + q * r * (1 - p) + r * s * (1 - q);
    } else if (a >= level) portion = ((a - level) / (a - b)) * ((a - level) / (a - c)) * ((a - level) / (a - d));
    volume += mesh.volumes[i] * portion;
    total += mesh.volumes[i];
  });
  return { volume, percent: (100 * volume) / total };
}
