import * as T from "three";
import type { Vec } from "./layers";

/** Maximum over 8³ interpolation cells, including the positive voxel halo. */
export function brickMaxima(values: Float32Array, [nx, ny, nz]: Vec, quadrature?: Float32Array) {
  if (values.length !== nx * ny * nz || (quadrature && quadrature.length !== values.length)) throw RangeError("Grid dimensions disagree");
  const shape: Vec = [Math.ceil(nx / 8), Math.ceil(ny / 8), Math.ceil(nz / 8)];
  const maxima = new Float32Array(shape[0] * shape[1] * shape[2]);
  let i = 0;
  for (let z = 0; z < nz; z += 8)
    for (let y = 0; y < ny; y += 8)
      for (let x = 0; x < nx; x += 8) {
        let high = -Infinity;
        for (let k = z; k <= z + 8 && k < nz; k++)
          for (let j = y; j <= y + 8 && j < ny; j++) {
            const start = nx * (j + ny * k);
            for (let a = x; a <= x + 8 && a < nx; a++) {
              const i = start + a;
              // Trilinear interpolation is convex. The largest corner norm bounds
              // every phase projection, including destructive interference.
              const bound = quadrature ? Math.hypot(values[i], quadrature[i]) : values[i];
              high = Math.max(high, bound);
            }
          }
        maxima[i++] = high;
      }
  return { shape, maxima };
}
export function densityHistogram(values: ArrayLike<number>, low: number, high: number, bins = 128) {
  if (!(high > low) || !Number.isInteger(bins) || bins < 1) throw RangeError("Invalid histogram");
  const counts = new Uint32Array(bins);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v >= low && v <= high) counts[Math.min(bins - 1, Math.floor(((v - low) * bins) / (high - low)))]++;
  }
  return counts;
}
export function opacityCurve(material: T.ShaderMaterial, points: [number, number][]) {
  const u = material.uniforms;
  if (!u.curve?.value) throw TypeError("Expected a volume layer");
  if (points.length) {
    if (
      points[0][0] !== 0 ||
      points.at(-1)![0] !== 1 ||
      points.some(([x, y], i) => !Number.isFinite(x + y) || y < 0 || y > 1 || (i > 0 && x <= points[i - 1][0]))
    )
      throw RangeError("Expected increasing opacity knots from 0 to 1");
    const values = u.curve.value.image.data;
    for (let i = 0, k = 1; i < 256; i++) {
      const x = i / 255;
      while (points[k][0] < x) k++;
      const [a, b] = points[k - 1],
        [c, d] = points[k];
      values[i] = Math.round(255 * (b + ((d - b) * (x - a)) / (c - a)));
    }
    u.curve.value.needsUpdate = true;
  }
  u.customCurve.value = !!points.length;
}
export function streamVolume(material: T.ShaderMaterial, samples: Float32Array, imaginary?: Float32Array) {
  const u = material.uniforms,
    tex = u.field.value as T.Data3DTexture;
  if (
    !tex ||
    samples.length !== tex.image.data!.length ||
    !!imaginary !== (u.quadrature.value !== tex) ||
    (imaginary && imaginary.length !== samples.length)
  )
    throw RangeError("Volume frame layout changed");
  tex.image.data = samples;
  tex.needsUpdate = true;
  if (imaginary) {
    u.quadrature.value.image.data = imaginary;
    u.quadrature.value.needsUpdate = true;
  }
  if (u.bricks.value !== tex) {
    const { width, height, depth } = tex.image;
    u.bricks.value.image.data = brickMaxima(samples, [width, height, depth]).maxima;
    u.bricks.value.needsUpdate = true;
  }
}

/** Draggable piecewise-linear opacity knots over a log-count histogram. */
export function transferEditor(
  host: HTMLElement,
  counts: Uint32Array,
  initial: [number, number][],
  change: (points: [number, number][]) => void,
) {
  const knots = structuredClone(initial);
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "width:100%;height:100px;display:block;touch-action:none;cursor:crosshair";
  canvas.setAttribute("aria-label", "Opacity histogram. Drag points, double click to add or remove.");
  const ctx = canvas.getContext("2d")!;
  const peak = Math.log1p(counts.reduce((a, b) => Math.max(a, b), 1));
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    canvas.width = w * devicePixelRatio;
    canvas.height = h * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    ctx.fillStyle = "#729bba80";
    counts.forEach((v, i) =>
      ctx.fillRect((i * w) / counts.length, h, w / counts.length, (-h * Math.log1p(v)) / peak),
    );
    ctx.beginPath();
    ctx.strokeStyle = "#68dfcf";
    ctx.lineWidth = 2;
    for (const [x, y] of knots) ctx.lineTo(6 + x * (w - 12), h - 6 - y * (h - 12));
    ctx.stroke();
    ctx.fillStyle = "#e9ffff";
    for (const [x, y] of knots) {
      ctx.beginPath();
      ctx.arc(6 + x * (w - 12), h - 6 - y * (h - 12), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function point(e: MouseEvent): [number, number] {
    return [
      Math.max(0, Math.min(1, (e.offsetX - 6) / (canvas.clientWidth - 12))),
      Math.max(0, Math.min(1, 1 - (e.offsetY - 6) / (canvas.clientHeight - 12))),
    ];
  }
  function nearest([x, y]: [number, number]) {
    return knots.findIndex(
      ([a, b]) => Math.hypot((a - x) * (canvas.clientWidth - 12), (b - y) * (canvas.clientHeight - 12)) <= 10,
    );
  }
  let selected = -1;
  canvas.onpointerdown = (e) => {
    selected = nearest(point(e));
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onlostpointercapture = () => {
    selected = -1;
  };
  canvas.onpointermove = (e) => {
    if (selected < 0 || !e.buttons) return;
    const [x, y] = point(e);
    if (selected && selected < knots.length - 1)
      knots[selected][0] = Math.max(knots[selected - 1][0] + 0.001, Math.min(knots[selected + 1][0] - 0.001, x));
    knots[selected][1] = y;
    change(structuredClone(knots));
    paint();
  };
  canvas.ondblclick = (e) => {
    const p = point(e),
      i = nearest(p);
    if (i > 0 && i < knots.length - 1) knots.splice(i, 1);
    else if (i < 0 && knots.every((k) => Math.abs(k[0] - p[0]) > 0.002)) {
      knots.push(p);
      knots.sort((a, b) => a[0] - b[0]);
    }
    change(structuredClone(knots));
    paint();
  };
  host.append(canvas);
  const observer = new ResizeObserver(paint);
  observer.observe(canvas);
  change(structuredClone(knots));
  paint();
  return () => {
    observer.disconnect();
    canvas.remove();
  };
}

/** Resident playback of immutable scalar frames, keyed by array identity.
 * Budget covers additional texture payloads beyond the initial frame. */
export function volumePlayback(material: T.ShaderMaterial, bytes: number) {
  const u = material.uniforms,
    base = u.field.value as T.Data3DTexture;
  if (!Number.isFinite(bytes) || bytes < 0 || !base || u.quadrature.value !== base)
    throw RangeError("Expected scalar volume and nonnegative budget");
  const { width, height, depth } = base.image;
  const initial = base.image.data as Float32Array;
  const original = u.bricks.value as T.Data3DTexture;
  const size = initial.byteLength + (original === base ? 0 : original.image.data!.byteLength);
  const capacity = Math.floor(bytes / size);
  if (capacity < 1) throw RangeError("One additional frame exceeds the budget");
  const frames = new Map<Float32Array, { field: T.Data3DTexture; bricks: T.Data3DTexture }>();
  function release(frame: { field: T.Data3DTexture; bricks: T.Data3DTexture }) {
    frame.field.dispose();
    if (frame.bricks !== frame.field) frame.bricks.dispose();
  }
  function display(field: T.Data3DTexture, bricks: T.Data3DTexture) {
    u.field.value = u.quadrature.value = field;
    u.bricks.value = bricks;
  }
  function dispose() {
    material.removeEventListener("dispose", dispose);
    display(base, original);
    frames.forEach(release);
    frames.clear();
  }
  material.addEventListener("dispose", dispose);
  return {
    dispose,
    get residentBytes() {
      return size * frames.size;
    },
    show(samples: Float32Array) {
      if (samples.length !== initial.length) throw RangeError("Grid layout changed");
      if (samples === initial) {
        display(base, original);
        return;
      }
      let frame = frames.get(samples);
      if (frame) frames.delete(samples);
      else {
        if (frames.size >= capacity) {
          const first = frames.keys().next().value!;
          release(frames.get(first)!);
          frames.delete(first);
        }
        const field = new T.Data3DTexture(samples, width, height, depth);
        field.type = base.type;
        field.format = base.format;
        field.minFilter = base.minFilter;
        field.magFilter = base.magFilter;
        field.needsUpdate = true;
        let bricks = field;
        if (original !== base) {
          const { shape, maxima } = brickMaxima(samples, [width, height, depth]);
          bricks = new T.Data3DTexture(maxima, ...shape);
          bricks.type = original.type;
          bricks.format = original.format;
          bricks.needsUpdate = true;
        }
        frame = { field, bricks };
      }
      frames.set(samples, frame);
      display(frame.field, frame.bricks);
    },
  };
}
