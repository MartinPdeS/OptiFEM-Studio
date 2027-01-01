import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  polarization,
  publicationPNG,
  hardwareEffects,
  peelFields,
  Transport,
  buildLayer,
  clipBox,
  finishes,
  sampleScene,
  tiledImage,
  type Layer,
  type mountViewport,
} from "../vendor/scientific-renderer";
import { downloadBlob } from "./archive";
import { clipSeconds, type MotionClock } from "./motion";
import type { Visual } from "./Visualization";
import type { VolumeResult, Vec, Scalar } from "./solid";
import { locate } from "./tetra";
import { boundaryPaths, coreSegments, velocityFields, flowPlane } from "./resultLayers";
import type { volumeFigure } from "./volumeView";

export type Composition = {
  visual: Visual;
  overlays: { layer: Layer; fade: string; clip: string; extent: number }[];
  rotating: boolean;
  time?: number;
  result: VolumeResult;
  flow?: Scalar;
  trajectories: ReturnType<typeof volumeFigure>["trajectories"];
  flowLayer?: Layer;
  animate: boolean;
  progress?: number;
  clock?: MotionClock;
  light: boolean;
};
type View = ReturnType<typeof mountViewport>;

export function captureListener(view: View) {
  const capture = async (event: Event) => {
    const { width, fail, signal, finish } = (event as CustomEvent).detail;
    try {
      if (width > 7680) {
        const png = await publicationPNG(view, width, signal);
        if (!signal?.aborted) downloadBlob(png, "scene-" + width + ".png");
        return;
      }
      const frame = tiledImage(view, width);
      frame.toBlob((blob) =>
        blob ? downloadBlob(blob, "scene-" + width + ".png") : fail("Canvas allocation failed."),
      );
    } catch (error) {
      if (!signal?.aborted) fail((error as Error).message);
    } finally {
      finish?.();
    }
  };
  view.canvas.addEventListener("capture-tiles", capture);
  return () => view.canvas.removeEventListener("capture-tiles", capture);
}

/** Keep visual-only objects out of the viewport's measurement and picking list. */
export function compose(view: View, domain: Vec, config: Composition, stator?: T.Group) {
  const { scene, gl, objects, draw, rig } = view;
  const { visual: v, overlays, flow, result, clock, trajectories } = config;
  const span = Math.max(...domain);
  const added = new T.Group();
  scene.add(added);
  const extras = overlays.map(({ layer }, index) => {
    const item = buildLayer(layer, domain, gl.extensions.has("OES_texture_float_linear"));
    if (overlays[index].fade !== "Constant" && v.sequence) {
      item.material.transparent = true;
      item.material.depthWrite = false;
    }
    item.renderOrder = 3 + index;
    added.add(item);
    return item;
  });
  const primary = objects.flatMap((item) => {
    const m = item.material;
    return m instanceof T.ShaderMaterial && m.uniforms.surfaceAlpha && !m.userData.volume
      ? [{ m, alpha: m.uniforms.surfaceAlpha.value, weighted: !!item.geometry.getAttribute("weight") }]
      : [];
  });
  const setAlpha = (alpha: number) => {
    for (const { m, alpha: base, weighted } of primary) {
      m.uniforms.surfaceAlpha.value = base * alpha;
      m.transparent = base * alpha < 1 || weighted;
      m.depthWrite = !m.transparent;
    }
  };
  if (v.alpha !== 1) setAlpha(v.alpha);
  if (v.lic && flow?.vectors) added.add(flowPlane(result, flow, domain, v.licAxis, v.licOffset, 0.77, v.gpu, draw));
  const phasor = result.fields.find((f) => f.name === v.ellipses);
  if ((v.glyphs && flow?.vectors) || phasor?.imaginaryVectors) {
    const u = (v.licAxis + 1) % 3,
      w = (v.licAxis + 2) % 3;
    const spacing = Math.max(domain[u], domain[w]) / 17;
    const peak = flow?.vectors?.reduce((max, a) => Math.max(max, Math.hypot(...a)), 0) ?? 0;
    const arrows = new T.InstancedMesh(
      new T.ConeGeometry(spacing * 0.105, spacing, 8),
      new T.MeshBasicMaterial({ color: config.light ? 0x005679 : 0x9feaff }),
      361,
    );
    const up = new T.Vector3(0, 1, 0),
      marker = new T.Object3D(),
      segments: number[] = [];
    let used = 0;
    for (let i = -8; i <= 8; i++)
      for (let j = -8; j <= 8; j++) {
        const point: Vec = [0, 0, 0];
        point[u] = i * spacing;
        point[w] = j * spacing;
        point[v.licAxis] = (v.licOffset - 0.5) * domain[v.licAxis];
        const hit = locate(result, point);
        if (!hit) continue;
        const a = flow?.vectors?.[hit.cell];
        if (v.glyphs && a && peak && Math.hypot(...a) > peak * 0.002) {
          marker.position.set(...point);
          marker.quaternion.setFromUnitVectors(up, new T.Vector3(...a).normalize());
          marker.scale.set(1, (0.86 * Math.hypot(...a)) / peak, 1);
          marker.updateMatrix();
          arrows.setMatrixAt(used++, marker.matrix);
        }
        const real = phasor?.vectors?.[hit.cell],
          imag = phasor?.imaginaryVectors?.[hit.cell];
        if (real && imag) {
          const scale = Math.hypot(...real, ...imag);
          if (!scale) continue;
          const ring = polarization(real, imag, 24);
          for (let k = 0; k < ring.length - 1; k++)
            for (const r of [ring[k], ring[k + 1]]) {
              for (let d = 0; d < 3; d++) segments.push(point[d] + (spacing * 0.4 * r[d]) / scale);
            }
        }
      }
    arrows.count = used;
    added.add(arrows);
    if (segments.length) {
      const shape = new T.BufferGeometry();
      shape.setAttribute("position", new T.Float32BufferAttribute(segments, 3));
      added.add(new T.LineSegments(shape, new T.LineBasicMaterial({ color: 0xffae56 })));
    }
  }
  if (v.stress !== "Off" && result.principalMPa && !config.rotating && !result.timeline) {
    const samples = result.principalMPa;
    const peak = samples.reduce((m, r) => Math.max(m, Math.abs(r[1]), Math.abs(r[3])), 0);
    const glyphs = new T.InstancedMesh(
      new T.CylinderGeometry(1, 1, 1, 8),
      new T.MeshBasicMaterial({ transparent: true, opacity: 0.94, depthTest: false }),
      samples.length * 3,
    );
    const marker = new T.Object3D(),
      up = new T.Vector3(0, 1, 0);
    let used = 0;
    for (const row of samples) {
      const nodes = result.cells[row[0]];
      if (!nodes || row.length !== 13) continue;
      marker.position.set(0, 0, 0);
      for (const node of nodes) marker.position.addScaledVector(new T.Vector3(...result.points[node]), 0.25);
      for (let i = 0; i < 3; i++) {
        const value = row[i + 1];
        if (v.stress !== "All" && v.stress !== String(i + 1)) continue;
        // A repeated eigenvalue has no unique principal direction.
        if (
          !peak ||
          Math.abs(value) < peak * 0.002 ||
          [1, 2, 3].some((j) => j !== i + 1 && Math.abs(value - row[j]) < peak * 1e-7)
        )
          continue;
        marker.quaternion.setFromUnitVectors(up, new T.Vector3().fromArray(row, 4 + i * 3).normalize());
        marker.scale.set(span * 0.001, (span * 0.085 * Math.abs(value)) / peak, span * 0.001);
        marker.updateMatrix();
        glyphs.setMatrixAt(used, marker.matrix);
        glyphs.setColorAt(used++, new T.Color(value > 0 ? 0xff653f : 0x42b9ff));
      }
    }
    glyphs.count = used;
    glyphs.renderOrder = 12;
    added.add(glyphs);
  }
  if (v.cores) {
    velocityFields(result);
    const segments = coreSegments.get(result);
    if (segments?.length) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.Float32BufferAttribute(segments, 3));
      const cores = new T.LineSegments(
        geometry,
        new T.LineBasicMaterial({ color: 0xff56be, depthTest: false, transparent: true }),
      );
      cores.renderOrder = 10;
      added.add(cores);
    }
  }
  const boundary =
    v.boundary && flow?.vectors
      ? new Transport(boundaryPaths(result, flow), "Particles", span, 4, 0.86)
      : undefined;
  if (boundary) scene.add(boundary);
  const stack = [...objects, ...extras].filter(
    (item) =>
      item instanceof T.Mesh &&
      item.material instanceof T.ShaderMaterial &&
      item.material.transparent &&
      item.material.uniforms.surfaceAlpha &&
      !item.material.userData.volume &&
      !item.geometry.getAttribute("offsetVector"),
  ) as T.Mesh<T.BufferGeometry, T.ShaderMaterial>[];
  const stopPeeling = v.peel && overlays.length ? peelFields(view, stack) : undefined;

  if (stopPeeling) for (const item of stack) item.userData.peeled = true;
  let transport: Transport | undefined,
    request = 0;
  if (trajectories.length && v.style !== "Traces") {
    const tint = new T.Color(config.light ? 0x006a78 : 0x70eaff);
    transport = new Transport(
      trajectories.map((t) => ({ ...t, seconds: t.seconds ?? t.transit, colors: [tint] })),
      v.style,
      span,
      v.density,
      v.flowOpacity,
    );
    scene.add(transport);
    for (const item of objects) {
      const layer = item.userData.layer as Layer;
      if (layer && layer === config.flowLayer) item.visible = false;
    }
  }
  if (transport || boundary) {
    const duration = trajectories.reduce((max, t) => Math.max(max, t.transit?.at(-1) ?? 0), 0) || 1;
    const tick = (time: number) => {
      boundary?.advance(config.progress ?? time / 1500);
      transport?.advance((config.progress ?? (time / 4000) % 1) * duration);
      draw();
      if (config.animate && config.progress === undefined && (boundary || v.style !== "Arrows"))
        request = requestAnimationFrame(tick);
    };
    tick(0);
  }
  const [color, metalness, roughness] = finishes[v.finish];
  if (stator) {
    stator.position.z = -span * 0.38 * v.spread;
    if (v.lighting || v.finish !== "Aluminum")
      stator.traverse((part) => {
        if (part instanceof T.Mesh && part.material instanceof T.MeshStandardMaterial) {
          const m = part.material;
          m.color.setHex(color);
          m.metalness = metalness;
          m.roughness = roughness;
          if (v.finish === "Glass") {
            m.transparent = true;
            m.opacity = 0.35;
            m.depthWrite = false;
          }
        }
      });
  }
  if (v.housing > 0 && result.rotor && config.rotating) {
    const length = domain[2] + span * (0.33 + 0.38 * v.spread);
    const casing = new T.Mesh(
      new T.CylinderGeometry(0.52 * span, 0.52 * span, length, 96, 1, true),
      new T.MeshPhysicalMaterial({
        color: 0xb1ddf5,
        roughness: 0.22,
        metalness: 0.18,
        transparent: true,
        opacity: v.housing,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    casing.rotation.x = Math.PI / 2;
    casing.position.z = -span * (0.12 + 0.19 * v.spread);
    added.add(casing);
  }
  let env: T.WebGLRenderTarget | undefined;
  const oldEnvironment = scene.environment,
    shadows = gl.shadowMap.enabled,
    shadowType = gl.shadowMap.type;
  const sun = new T.DirectionalLight(0xfff0d0, 1.35);
  if (v.lighting) {
    const pmrem = new T.PMREMGenerator(gl),
      studio = new RoomEnvironment();
    env = pmrem.fromScene(studio, 0.04);
    studio.dispose();
    pmrem.dispose();
    scene.environment = env.texture;
    sun.position.set(-1.5, 2.4, 1.8).multiplyScalar(span);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, {
      left: -1.6 * span,
      right: 1.6 * span,
      top: 1.6 * span,
      bottom: -1.6 * span,
      near: 0.01 * span,
      far: 7 * span,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0003;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = T.PCFSoftShadowMap;
    scene.add(sun);
    scene.traverse((part) => {
      if (part instanceof T.Mesh && !part.material.transparent) {
        part.castShadow = !part.material.userData.volume;
        part.receiveShadow = part.material instanceof T.MeshStandardMaterial;
      }
    });
  }
  const stopEffects = v.lighting && v.effects > 0 ? hardwareEffects(view, span, v.effects) : undefined;
  const cuts = (clip: string, fraction: number) => {
    const axis = "XYZ".indexOf(clip);
    const size = domain.map((x) => (Math.max(0.001, fraction) * x) / 2) as Vec;
    const planes =
      clip === "Box"
        ? clipBox(size.map((x) => -x) as Vec, size)
        : axis >= 0
          ? [new T.Plane(new T.Vector3().setComponent(axis, -1), (fraction - 0.5) * domain[axis])]
          : [];
    return { planes, radius: clip === "Sphere" ? fraction * span : 0 };
  };
  const section = (fraction: number) => {
    const shared = cuts(v.clip, fraction);
    extras.forEach((item, index) => {
      const m = item.material;
      const { clip, extent } = overlays[index];
      const { planes, radius } = clip === "Shared" ? shared : cuts(clip, extent);
      if (m instanceof T.ShaderMaterial && m.uniforms.sections) {
        m.uniforms.sectionCount.value = planes.length;
        planes.forEach((plane, i) => m.uniforms.sections.value[i].set(...plane.normal.toArray(), plane.constant));
        m.uniforms.clipBall.value.set(0, 0, 0, radius);
      }
    });
    if (v.clip !== "Off")
      view.sections(shared.planes, shared.radius ? { center: [0, 0, 0], radius: shared.radius } : undefined);
  };
  section(v.offset);
  const applyKey = (time: number) => {
    const frame = sampleScene(v.keys, time);
    setAlpha(frame.opacity);
    extras.forEach((item, i) => {
      const { fade, layer } = overlays[i];
      if (fade === "Constant" || !(item.material instanceof T.ShaderMaterial)) return;
      const t = time / clipSeconds;
      const factor = fade === "Pulse" ? Math.sin(t * Math.PI) : fade === "Fade in" ? t : 1 - t;
      const uniforms = item.material.uniforms;
      if (layer.type === "volume" && layer.transfer)
        uniforms.transfer.value.fromArray(layer.transfer).multiplyScalar(factor);
      else if (layer.type === "surface") uniforms.surfaceAlpha.value = (layer.opacity ?? 1) * factor;
    });
    section(frame.section);
    rig.restore("iso", frame.pose);
  };
  let unsubscribe: (() => void) | undefined;
  if (v.sequence && v.keys.length >= 2) {
    if (config.time !== undefined) applyKey(config.time * clipSeconds);
    else if (clock) unsubscribe = clock.subscribe((seconds) => applyKey(seconds % clipSeconds));
  }
  draw();
  return () => {
    unsubscribe?.();
    cancelAnimationFrame(request);
    transport?.dispose();
    boundary?.dispose();
    stopEffects?.();
    stopPeeling?.();
    if (v.clip !== "Off") view.sections([]);
    scene.environment = oldEnvironment;
    gl.shadowMap.enabled = shadows;
    gl.shadowMap.type = shadowType;
    sun.shadow.dispose();
    sun.removeFromParent();
    env?.dispose();
    added.traverse((part) => {
      if (part instanceof T.Mesh || part instanceof T.LineSegments) {
        part.geometry.dispose();
        part.material.dispose();
        if (part instanceof T.InstancedMesh) part.dispose();
      }
    });
    added.removeFromParent();
  };
}
