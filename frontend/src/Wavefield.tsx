import { packMesh } from "./lattice";
import { propagationLimit } from "./waveLayers";
import { ResultSlot } from "./ResultsPanel";
import { LayerControl } from "../vendor/scientific-studio/views";
import { GeometryShell, type Shell } from "./geometryShell";
import { createContext, useContext, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState, type DependencyList } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { InspectorCard } from "./InspectorCard";
import { displayRatio, observeFrame, frameVolume } from "./framing";
import type { VolumeState } from "./archive";
import type { Dispatch, SetStateAction } from "react";
import * as T from "three";
import { OpacityEditor } from "../vendor/scientific-studio/components";
import {
  appearance,
  refineVolume,
  phaseSurface,
  Transport,
  transparentShells,
  renderModes,
  buildLayer,
  mountViewport,
  streamTube,
  type StudioCamera,
} from "../vendor/scientific-renderer";
import { energyMaterials, projectField, samples } from "./results/electromagnetics";
import { palettes } from "./fieldScale";
import { Check, Choice } from "./controls";
import { formatQuantity } from "./quantities";
import type { Vec, Volume, VolumeResult } from "./solid";
import { displayField, locate, section } from "./tetra";
import { OpticalProbe } from "./OpticalProbe";
import { volumeFigure } from "./volumeView";
import {
  phaseZero,
  opticalModes,
  wavePresets,
  scatteredElectric,
  redistributedPower,
  type temReference,
  signedSurfaces,
  type waveComponents,
  type WaveSettings,
} from "./waveLayers";
import "./wavefield.css";

type Viewport = ReturnType<typeof mountViewport>;
type TEM = ReturnType<typeof temReference>;
type Components = ReturnType<typeof waveComponents>;

const figureDefaults = {
  grid: false,
  frame: false,
  palette: "Inferno",
  paths: false,
  local: false,
  revision: 0,
  quality: "",
  log: false,
  overlay: false,
  cross: false,
  arrows: 0,
  showMax: false,
};
const diverging = ["#297dff", "#30ceff", "#566782", "#ffb142", "#ff581b"];
const redistributionRamp = diverging.map((color, i) => color + " " + [0, 40, 50, 60, 100][i] + "%").join(",");
const colors = ["#397fff", "#ff424f"];

// Retain the other GPU layers while the optical phase or a single slider changes.
function useLayer(
  view: Viewport | null,
  build: (group: T.Group, viewport: Viewport) => void | (() => void),
  deps: DependencyList,
) {
  useLayoutEffect(() => {
    if (!view) return;
    const group = new T.Group();
    const release = build(group, view);
    view.scene.add(group);
    return () => {
      release?.();
      view.scene.remove(group);
      group.traverse((object) => {
        if (object instanceof T.Mesh || object instanceof T.Line) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
    };
  }, [view, ...deps]);
}

function geometry(points: Vec[], triangles: number[][]) {
  const mesh = new T.BufferGeometry();
  mesh.setAttribute("position", new T.Float32BufferAttribute(points.flat(), 3));
  mesh.setIndex(triangles.flatMap(([a, b, c]) => [a, b, c]));
  return mesh;
}

type Preset = keyof typeof wavePresets;
const presetDefaults: WaveSettings = {
  strength: true,
  scattering: false,
  maximum: undefined,
  component: undefined,
  source: "total",
  amplitudePercentile:100,
  db: 0,
  mid: 30,
  opacity: 92,
  ghost: 12,
  axis: 2,
  clip: 50,
  profile: false,
  cut: false,
  sheet: false,
  winding: false,
  showPeak: false,
  flow: false,
  nested: false,
  ellipses: false,
  glow: false,
  cutoff: 10,
  optical: "Intensity",
  material: true,
  hideCloud: false,
};
const presetViews: Record<Preset, {description: string; settings: WaveSettings}> = {
  guide: {description: "Intensity with a cut plane, field sheet and profile.", settings: {cut: true, sheet: true, profile: true}},
  crystal: {description: "Intensity with stronger midtones and faint geometry.", settings: {axis: 1, ghost: 18, mid: 38}},
  resonator: {description: "Propagation with a 20% amplitude mask.", settings: {optical: "Propagation", cutoff: 20}},
  fiber: {description: "Cut plane with a profile and polarization ellipses.", settings: {profile: true, ellipses: true, cut: true}},
  meta: {description: "Phase with polarization ellipses and a 5% mask.", settings: {optical: "Phase", ellipses: true, cutoff: 5}},
  hot: {description: "Field enhancement over a 40 dB range.", settings: {optical: "Enhancement", db: 40, ghost: 10}},
  scatter: {description: "Scattered intensity over a 40 dB range.", settings: {source: "scattered", db: 40}},
};
const temScattering = {
  description: "Scattered intensity and changes in power flow.",
  settings: {scattering: true, scatteringCloud: true, scatteringFlow: true, lineWidth: 45},
};

// Keep transient phase changes local to the plot and its inspector. The
// workspace only needs a durable angle when the user stops playback.
type FrameFence = { gl: WebGL2RenderingContext; sync: WebGLSync };
const Cycle = createContext<{
  phase: number | null;
  setPreview: Dispatch<SetStateAction<number | null>>;
  pending: { current: FrameFence | null };
} | null>(null);

export function WavePlayback({ children }: { children: ReactNode }) {
  const [phase, setPreview] = useState<number | null>(null);
  const pending = useRef<FrameFence | null>(null);
  return <Cycle.Provider value={{phase, setPreview, pending}}>{children}</Cycle.Provider>;
}

export function WavefieldControls({
  model,
  components,
  tem,
  options,
  configure,
  strengthAvailable,
  powerAvailable,
}: {
  model: Volume;
  components: Components;
  tem?: TEM;
  options: VolumeState["options"];
  configure: Dispatch<SetStateAction<VolumeState["options"]>>;
  strengthAvailable: boolean;
  powerAvailable: boolean;
}) {
  const {
    component,
    level = 28,
    cutoff = 30,
    degrees: storedAngle = 0,
    flow = false,
    strength = false,
    scatteringFlow = true,
    scatteringCloud = false,
    lineDensity = 4,
    lineWidth = 55,
  } = options.wavefield ?? {};
  const w = options.wavefield ?? {};
  const optical = w.optical ?? "Intensity";
  const dynamic = optical === "Propagation" || (optical === "Phase" && !!w.fronts);
  const complex = dynamic || optical === "Phase";
  const scattering = !!tem && !!options.wavefield?.scattering;
  const volume = !scattering && strength && strengthAvailable;
  const available = (Object.keys(wavePresets) as Preset[]).filter(
    key => (key !== "hot" && key !== "scatter") || tem || model.physics === "scattering",
  );
  const preset = w.preset && available.includes(w.preset) ? w.preset : undefined;
  const viewFor = (key: Preset) => key === "scatter" && tem ? temScattering : presetViews[key];
  const settingsFor = (key: Preset) => ({...presetDefaults, ...viewFor(key).settings});
  const modified = preset && Object.entries(settingsFor(preset)).some(
    ([key, value]) => w[key as keyof WaveSettings] !== value,
  );
  const { phase: preview, setPreview, pending } = useContext(Cycle)!;
  const degrees = preview ?? storedAngle;
  const [playing, play] = useState(false);
  const change = (patch: WaveSettings) =>
    configure((old) => ({ ...old, wavefield: { ...old.wavefield, ...patch } }));
  useLayoutEffect(() => {
    if (!playing || scattering || (volume && !dynamic)) return;
    return () => setPreview(null);
  }, [playing, volume, dynamic, scattering, setPreview]);
  const applyPreset = (key?: Preset) => {
    if (key) play(false);
    change({preset: key, ...(key ? settingsFor(key) : {})});
  };
  useLayoutEffect(() => {
    if (!playing || scattering || (volume && !dynamic)) return;
    let id = 0, lastFrame = performance.now(), angle = degrees;
    const rate = volume ? (w.speed ?? 30) * 0.0036 : 12 / 125;
    const frame = (now: number) => {
      // Poll without blocking input. Missed frames advance the physical phase
      // by the elapsed time rather than queuing extra renders on a busy GPU.
      const fence = pending.current;
      if (now - lastFrame >= 1000 / 30 - 1 &&
          (!fence || fence.gl.clientWaitSync(fence.sync, 0, 0) !== fence.gl.TIMEOUT_EXPIRED)) {
        angle = (angle + (now - lastFrame) * rate) % 360;
        lastFrame = now;
        setPreview(Math.round(angle) % 360);
      }
      id = requestAnimationFrame(frame);
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [playing, volume, scattering, dynamic, w.speed, setPreview, pending]);
  return (
    <InspectorCard title="Wavefield" className="group wave-controls">
      {strengthAvailable && (
        <div className="wave-preset">
          <div>Preset {modified && <span>Modified</span>}</div>
          <div className="wave-preset-picker">
            <select aria-label="Preset" value={preset ?? ""}
              onChange={event => applyPreset((event.target.value || undefined) as Preset | undefined)}>
              <option value="">Custom</option>
              {available.map(key => <option key={key} value={key}>{wavePresets[key]}</option>)}
            </select>
            {preset && <button type="button" aria-label="Reset preset" title={"Reset to " + wavePresets[preset]}
              disabled={!modified} onClick={() => applyPreset(preset)}><RotateCcw size={15}/></button>}
          </div>
          {preset && <small>{viewFor(preset).description}</small>}
        </div>
      )}
      {strengthAvailable && (
        <div role="group" aria-label="Display" className="direct-options wave-modes">
          {["Signed field", "Field strength", ...(tem ? ["Scattering"] : [])].map((name, i) => (
            <button
              key={name}
              aria-pressed={i === (scattering ? 2 : volume ? 1 : 0)}
              onClick={() => {
                play(false);
                change({ strength: i === 1, scattering: i === 2, optical: "Intensity", maximum: undefined });
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {model.physics === "scattering" && (
        <Choice
          label="Field source"
          value={w.source ?? "total"}
          choices={{ total: "Total", incident: "Incident", scattered: "Scattered" }}
          onChange={(v) =>
            change({
              source: v as WaveSettings["source"],
              maximum: undefined,
              component: undefined,
              optical: optical === "Enhancement" ? "Intensity" : optical,
            })
          }
        />
      )}
      {volume && (
        <Choice
          label="Optical quantity"
          value={optical}
          choices={Object.fromEntries(
            opticalModes
              .filter((m) =>
                m === "Energy"
                  ? model.physics === "wave" && !!energyMaterials(model)
                  : m === "Incident"
                    ? !!tem
                    : m === "Enhancement"
                      ? !!tem || (model.physics === "scattering" && (w.source ?? "total") === "total")
                      : true,
              )
              .map((m) => [
                m,
                {
                  Intensity: model.physics === "scattering" ? "Field |E|²" : "Total |E|²",
                  Phase: "Phase",
                  Propagation: "Wave propagation",
                  Energy: "Energy density",
                  Enhancement: "Enhancement |E/E₀|²",
                  Incident: "Incident |E₀|²",
                }[m],
              ]),
          )}
          onChange={(m) => {
            play(false);
            change({ optical: m as WaveSettings["optical"], maximum: undefined, cutoff: m === "Phase" ? 5 : 12 });
          }}
        />
      )}
      {scattering ? (
        tem.homogeneous ? (
          <small role="note">No optical contrast. Only the numerical residual is shown.</small>
        ) : (
          <>
            <Choice
              label="Show"
              value={!scatteringFlow ? "field" : scatteringCloud ? "both" : "lines"}
              choices={{ lines: "Lines", field: "Field", both: "Both" }}
              onChange={(v) => change({ scatteringFlow: v !== "field", scatteringCloud: v !== "lines" })}
            />
            {scatteringFlow && (
              <>
                <Choice
                  label="Density"
                  value={String(lineDensity)}
                  choices={{ 4: "Low", 6: "Medium", 9: "High" }}
                  onChange={(v) => change({ lineDensity: +v })}
                />
                <label>
                  Width · {lineWidth}%
                  <input
                    aria-label="Line width"
                    type="range"
                    min="25"
                    max="200"
                    step="5"
                    value={lineWidth}
                    onChange={(e) => change({ lineWidth: +e.target.value })}
                  />
                </label>
                <small>
                  {tem.layered
                    ? "Full-width layers show only the axial change in power flow."
                    : "Lines trace changes in power flow."}{" "}
                  Blue means less forward power, orange means more. Below −100%, net flow reverses along z.
                </small>
              </>
            )}
          </>
        )
      ) : volume && !complex ? (
        w.db ? (
          <small>Scale relative to the displayed maximum.</small>
        ) : (
          <label data-help="Hide values below this percentage of peak |E|².">
            Cutoff · {cutoff}%
            <input
              aria-label="Volume cutoff"
              type="range"
              min="0"
              max="99"
              value={cutoff}
              onChange={(e) => change({ cutoff: +e.target.value })}
            />
          </label>
        )
      ) : (
        <>
          <Choice
            label="Component"
            value={components.find((c) => c.name === component)?.name ?? components[0].name}
            choices={Object.fromEntries(components.map((c) => [c.name, c.name]))}
            onChange={(component) => change({ component })}
          />
          {!volume && (
            <label data-help="Red and blue mark ±% of peak. Near 0% they approach the same zero crossing.">
              Level · {level}%
              <input
                aria-label="Isosurface level"
                type="range"
                min="1"
                max="99"
                value={level}
                onChange={(e) => change({ level: +e.target.value })}
              />
            </label>
          )}
          {volume && (
            <label>
              Amplitude mask · {cutoff}%
              <input
                aria-label="Amplitude mask"
                type="range"
                min="0"
                max="99"
                value={cutoff}
                onChange={(e) => change({ cutoff: +e.target.value })}
              />
            </label>
          )}
          {volume && optical==="Propagation" && <>
            <Choice label="Amplitude range" value={String(w.amplitudePercentile??100)}
              choices={{"100":"Full peak","99.9":"99.9th percentile","99":"99th percentile","95":"95th percentile"}}
              onChange={v=>change({amplitudePercentile:Number(v)})}/>
            <small>Fixed across the phase cycle. Higher amplitudes saturate at the displayed limits.</small>
          </>}
          {(!volume || dynamic) && (
            <div className="wave-cycle">
              <button
                aria-label={playing ? "Pause cycle" : "Play cycle"}
                aria-pressed={playing}
                onClick={() => {
                  if (!playing) setPreview(degrees);
                  if (playing && preview !== null) change({ degrees: preview });
                  play(!playing);
                }}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <span>{degrees}°</span>
              <input
                aria-label="Cycle angle"
                type="range"
                min="0"
                max="359"
                value={degrees}
                onChange={(e) => {
                  play(false);
                  change({ degrees: +e.target.value });
                }}
              />
            </div>
          )}
          {volume && dynamic && (
            <label>
              Cycles/s · {(w.speed ?? 30) / 100}
              <input
                aria-label="Cycle speed"
                type="range"
                min="1"
                max="100"
                value={w.speed ?? 30}
                onChange={(e) => change({ speed: +e.target.value })}
              />
            </label>
          )}
        </>
      )}
      {!scattering && powerAvailable && (
        <Check
          label="Power flow"
          value={flow}
          onChange={(flow) => change({ flow })}
          help="Overlay the time-averaged Poynting vector. Arrowheads show the direction of power flow."
        />
      )}
      {(volume || (scattering && (!scatteringFlow || scatteringCloud))) && (
        <details className="wave-extra">
          <summary>Volume & scale</summary>
          {(w.quality === "Scientific" || w.quality === "Publication") && (
            <Check
              label="WebGPU interpolation"
              value={!!w.webgpu}
              onChange={(webgpu) => change({ webgpu })}
              help="Request GPU interpolation for the refined grid. A CPU worker handles unsupported devices. The final scene uses WebGL 2."
            />
          )}
          <Choice
            label="Render quality"
            choices={Object.fromEntries(Object.keys(renderModes).map((v) => [v, v]))}
            value={w.quality ?? "Balanced"}
            onChange={(v) => change({ quality: v as WaveSettings["quality"], glow: v === "Presentation" })}
          />
          {!complex && (
            <Choice
              label="Field colors"
              choices={{ Inferno: "Inferno", Viridis: "Viridis", Magma: "Magma", Ocean: "Ocean", Gray: "Gray" }}
              value={w.palette ?? "Inferno"}
              onChange={(v) => change({ palette: v as WaveSettings["palette"], ramp: undefined })}
            />
          )}
          {optical === "Phase" && (
            <>
              <Choice
                label="Phase fronts"
                choices={{
                  0: "Off",
                  1: "One per cycle",
                  2: "Two per cycle",
                  4: "Four per cycle",
                  8: "Eight per cycle",
                }}
                value={String(w.fronts ?? 0)}
                onChange={(v) => change({ fronts: +v })}
              />
              <Check
                label="Amplitude brightness"
                value={!!w.brightness}
                onChange={(brightness) => change({ brightness })}
              />
            </>
          )}
          {!complex && (
            <Choice
              label="Scale"
              choices={{ 0: "Linear", 20: "20 dB", 40: "40 dB", 60: "60 dB", 80: "80 dB" }}
              value={String(w.db ?? 0)}
              onChange={(v) => change({ db: +v })}
            />
          )}
          {!complex && (
            <label>
              Fixed maximum
              <input
                aria-label="Fixed maximum"
                type="number"
                placeholder="Auto"
                min="0"
                step="any"
                value={w.maximum ?? ""}
                onChange={(e) => change({ maximum: +e.target.value > 0 ? +e.target.value : undefined })}
              />
            </label>
          )}
          <Check
            label="Material boundaries"
            value={w.material !== false}
            onChange={(material) => change({ material })}
            help="Project tetrahedral values separately in each material before sampling the display grid."
          />
          <Check
            label="Presentation glow"
            value={!!w.glow}
            onChange={(glow) => change({ glow })}
            help="Boost display brightness only. Turn off for quantitative color comparison."
          />
        </details>
      )}
      {flow && !scattering && (
        <details className="wave-extra">
          <summary>Flow paths</summary>
          <Choice
            label="Seeds"
            choices={{
              domain: "Adaptive",
              power: "Power weighted",
              plane: "Section",
              boundary: "Input face",
              point: "Center of section",
            }}
            value={w.seeds ?? "power"}
            onChange={(v) => change({ seeds: v as WaveSettings["seeds"] })}
          />
          <Choice
            label="Path color"
            choices={{ plain: "Uniform", direction: "Axial direction", power: "Power magnitude" }}
            value={w.flowColor ?? "direction"}
            onChange={(v) => change({ flowColor: v as WaveSettings["flowColor"] })}
          />
          <Choice
            label="Density"
            value={String(lineDensity)}
            choices={{ 4: "Low", 6: "Medium", 9: "High" }}
            onChange={(v) => change({ lineDensity: +v })}
          />
          <label>
            Width · {lineWidth}%
            <input
              aria-label="Line width"
              type="range"
              min="25"
              max="200"
              value={lineWidth}
              onChange={(e) => change({ lineWidth: +e.target.value })}
            />
          </label>
          <label>
            Minimum · {w.minimum ?? 2}%
            <input
              aria-label="Flow minimum"
              type="range"
              value={w.minimum ?? 2}
              onChange={(e) => change({ minimum: +e.target.value })}
            />
          </label>
          <Check
            label="Direction markers"
            value={!!w.particles}
            onChange={(particles) => change({ particles })}
            help="Motion indicates energy flow direction, not photon speed."
          />
        </details>
      )}
    </InspectorCard>
  );
}

export function Wavefield({
  exporting,
  model,
  result,
  rows,
  components,
  tem,
  rig,
  perspective,
  grid,
  frame,
  shell,
  configure,
  settings = {},
}: {
  model: Volume;
  result: VolumeResult;
  rows?: number[][];
  components: Components;
  tem?: TEM;
  rig: StudioCamera;
  perspective: boolean;
  grid: boolean;
  frame: boolean;
  shell?: Shell;
  configure: Dispatch<SetStateAction<VolumeState["options"]>>;
  exporting: boolean;
  settings?: WaveSettings;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<Viewport | null>(null);
  const component = components.find((c) => c.name === settings.component) ?? components[0];
  const { phase, pending } = useContext(Cycle)!;
  const animating = !exporting && phase !== null;
  const degrees = animating ? phase : (settings.degrees ?? 0);
  const { level = 28, cutoff = 30 } = settings;
  const reference = settings.scattering && rows?.[0]?.length === 12 ? tem : undefined;
  const flow = reference ? (settings.scatteringFlow ?? true) : settings.flow;
  const volume = !!reference || (settings.strength && !!rows);
  const signed = !volume;
  const showStrength = volume && (!reference || !flow || reference.homogeneous || settings.scatteringCloud);
  const density = settings.lineDensity ?? 4;
  const optical = reference ? "Intensity" : (settings.optical ?? "Intensity");
  const complex = volume && (optical === "Propagation" || optical === "Phase");
  const projection = settings.material === false ? "nodal" : "material";
  const axis = settings.axis ?? 1;
  const fraction = (settings.clip ?? 50) / 100;
  const offset = model.size[axis] * (fraction - 0.5);
  const palette = settings.palette ?? "Inferno";
  const ramp = settings.ramp ?? palettes[palette];
  const db = complex ? 0 : (settings.db ?? 0);
  const radius = (0.0022 * (settings.lineWidth ?? 55)) / 100;
  const { size } = model;
  const length = Math.max(...size);
  const power = useMemo(() => {
    if (!flow) return;
    if (reference && rows)
      return reference.homogeneous
        ? undefined
        : redistributedPower(result, rows, reference.incidentPower, reference.layered);
    return result.fields.find((f) => f.name === "Power flow" && f.vectors);
  }, [reference, result, rows, flow]);
  const threshold = reference ? 8 : cutoff;
  const strength = useMemo(() => {
    if (!showStrength || !rows) return;
    if (complex) return displayField(result, component.real, projection);
    const electric = reference ? scatteredElectric(result, rows, reference.beta, size[2]) : rows;
    const media = optical === "Energy" ? energyMaterials(model) : undefined;
    const intensity = projectField(
      result,
      electric,
      "|E|",
      { quantity: media ? "Energy" : "Intensity", axis: "Total", display: "Magnitude" },
      0,
      media,
    );
    if (tem && optical === "Incident") {
      intensity.values.fill(1);
      intensity.cellValues?.fill(1);
      intensity.name = "Incident |E₀|²";
    }
    if (model.physics === "scattering") {
      intensity.name = "|E|² · " + (settings.source ?? "total");
      if (optical === "Enhancement" && (settings.source ?? "total") === "total") {
        const incident = samples(result, "|E incident|");
        if (!incident) return;
        const ratios = rows.map((row, i) => {
          const norm = Math.hypot(...incident[i].slice(0, 6));
          return norm > 0 ? row.slice(0, 6).map((v) => v / norm) : [];
        });
        if (ratios.some((row) => !row.length)) return;
        const gain = projectField(
          result,
          ratios,
          "|E|",
          { quantity: "Intensity", axis: "Total", display: "Magnitude" },
          0,
        );
        return displayField(result, { ...gain, name: "|E/E₀|²", unit: "×" }, projection);
      }
    }
    if (tem && optical === "Enhancement") {
      // The TEM excitation in temReference has unit peak electric amplitude.
      intensity.name = "|E/E₀|²";
      intensity.unit = "×";
    }
    return displayField(result, intensity, projection);
  }, [
    showStrength,
    rows,
    result,
    reference,
    size,
    complex,
    component,
    projection,
    optical,
    model,
    tem,
    settings.source,
  ]);
  const peak = complex ? component.peak : (settings.maximum ?? strength?.limits[1] ?? 0);
  const histogram = useMemo(() => {
    if (!strength || complex || !peak) return [];
    const bins = Array<number>(40).fill(0);
    for (const v of strength.cellValues ?? strength.values) {
      const f = db ? 1 + (10 * Math.log10(Math.max(v / peak, 1e-30))) / db : v / peak;
      if (f < 0) continue;
      bins[Math.max(0, Math.min(39, Math.floor(f * 40)))]++;
    }
    const max = Math.log1p(Math.max(...bins));
    return bins.map((n) => Math.log1p(n) / (max || 1));
  }, [strength, complex, peak, db]);
  const sectionAxis = new T.Vector3().setComponent(axis, 1);

  useLayoutEffect(() => {
    const root = host.current!;
    const viewport = mountViewport(root, { size: length, label: "3D wavefield", rig, perspective });
    const framing = new ResizeObserver(() => {
      const ratio = displayRatio(root);
      if (viewport.gl.getPixelRatio() !== ratio) viewport.gl.setPixelRatio(ratio);
      frameVolume(root, viewport.camera, length, 1.18);
      viewport.draw();
    });
    observeFrame(root,framing);
    viewport.scene.background = new T.Color(0x0b1019);
    viewport.scene.add(new T.HemisphereLight(0xffffff, 0x809bd2, 1.5));
    const key = new T.DirectionalLight(0xffffff, 2);
    key.position.set(-1, -2, 3);
    viewport.scene.add(key);
    setView(viewport);
    return () => {
      framing.disconnect();
      viewport.dispose();
    };
  }, [length, rig, perspective]);

  useLayer(
    view,
    (group) => {
      if (frame) {
        const box = new T.BoxGeometry(...size);
        group.add(
          new T.LineSegments(
            new T.EdgesGeometry(box),
            new T.LineBasicMaterial({
              color: 0x8298ab,
              transparent: true,
              opacity: 0.38,
              depthWrite: !signed,
            }),
          ),
        );
        box.dispose();
      }
      if (grid) {
        const floor = new T.GridHelper(length, 12, 0x8298ab, 0x8298ab);
        floor.rotation.x = Math.PI / 2;
        floor.position.z = -size[2] / 2;
        floor.material.transparent = true;
        floor.material.opacity = reference ? 0.07 : 0.2;
        floor.material.depthWrite = !signed;
        group.add(floor);
      }
    },
    [frame, grid, size, length, signed, reference],
  );

  useLayer(
    view,
    (group) => {
      if (!shell || settings.hideGeometry || settings.ghost === 0) return;
      const opacity = (settings.ghost ?? 14) / 100;
      const media = model.items.filter((i) => i.op === "layer").map((item) => item.mat);
      const labels = settings.indexTint ? [...new Set(shell.triangles.map((t) => t[3]))] : [0];
      for (const label of labels) {
        const layer = new GeometryShell({
          ...shell,
          opacity,
          triangles: label ? shell.triangles.filter((t) => t[3] === label) : shell.triangles,
        });
        const mat=media[label-1];
        if (mat && mat.loss>mat.n) layer.fill.uniforms.tint.value.set(0xf5bd61);
        else if (label)
          layer.fill.uniforms.tint.value.setHSL(
            0.65 - 0.6 * Math.min(1, Math.max(0, ((mat?.n ?? 1) - 1) / 3)),
            0.8,
            0.6,
          );
        layer.traverse((child) => {
          if (child instanceof T.LineSegments) child.material.opacity *= Math.min(1, opacity * 3.4);
        });
        group.add(layer);
      }
    },
    [
      shell?.points,
      shell?.triangles,
      shell?.light,
      shell?.opacity,
      settings.hideGeometry,
      settings.ghost,
      settings.indexTint,
      model,
    ],
  );

  const [blendRevision,reblend]=useState(0);
  useLayoutEffect(()=>{
    const update=()=>reblend(n=>n+1);
    window.addEventListener("studio-render",update);
    return ()=>window.removeEventListener("studio-render",update);
  },[]);
  const vectorPhase = useRef({ value: 0 });
  const gpuSurface = signed && animating;
  const stillAngle = gpuSurface ? 0 : degrees;
  const surfaces = useMemo(
    () => (signed && !gpuSurface ? signedSurfaces(result, component, stillAngle, level / 100) : []),
    [signed, gpuSurface, result, component, stillAngle, level],
  );
  useLayer(
    view,
    (group, viewport) => {
      if (gpuSurface) {
        group.add(phaseSurface(result.points, result.cells, component.real.values, component.imag.values,
          component.peak * level / 100, vectorPhase.current, colors));
        return;
      }
      if (surfaces.length && settings.blend !== false) {
        const layers = surfaces.flatMap(({ points, triangles }, i) =>
          triangles.length ? [{ geometry: geometry(points, triangles), color: colors[i], opacity: 0.48 }] : [],
        );
        const dispose = transparentShells(viewport, layers);
        if (dispose)
          return () => {
            dispose();
            layers.forEach((l) => l.geometry.dispose());
          };
        layers.forEach((l) => l.geometry.dispose());
      }
      // A folded wave can put either sign in front within the same frame.
      // Find the closest fragment per pixel, then blend it over the deeper field.
      group.renderOrder = 1;
      surfaces.forEach(({ points, triangles }, i) => {
        if (!triangles.length) return;
        const mesh = geometry(points, triangles);
        const style = {
          color: colors[i],
          emissive: colors[i],
          emissiveIntensity: 0.3,
          flatShading: true,
          side: T.DoubleSide,
          transparent: true,
          depthWrite: false,
          shininess: 30,
        };
        const passes = [
          new T.MeshBasicMaterial({ side: T.DoubleSide, transparent: true, colorWrite: false, depthWrite: true }),
          new T.MeshPhongMaterial({ ...style, depthFunc: T.GreaterDepth, opacity: 0.42 }),
          new T.MeshPhongMaterial({ ...style, depthFunc: T.EqualDepth, opacity: 0.54 }),
        ];
        passes.forEach((material, order) => {
          material.forceSinglePass = true;
          const layer = new T.Mesh(mesh, material);
          // Keep deeper folds stable when the two mesh centers swap depth.
          layer.renderOrder = 2 * order + i;
          group.add(layer);
        });
      });
    },
    [blendRevision, surfaces, settings.blend, gpuSurface, result, component, level],
  );

  const paths = useMemo(() => {
    if (!power) return [];
    const source = reference ? "domain" : (settings.seeds ?? "power");
    const seeds: Vec[] = [];
    if (source === "point") seeds.push([0, 0, 0].map((_, k) => (k === axis ? offset : 0)) as Vec);
    if (source === "power" && power.vectors) {
      const weights = power.vectors.map((v, i) => Math.hypot(...v) * result.volumes[i]);
      const total = weights.reduce((a, b) => a + b, 0);
      let cumulative = 0,
        next = 0.5;
      const count = density * density;
      for (let i = 0; i < weights.length && total > 0; i++) {
        cumulative += weights[i];
        if ((next * total) / count > cumulative) continue;
        while ((next * total) / count <= cumulative) next++;
        const center: Vec = [0, 0, 0];
        for (const n of result.cells[i]) for (let k = 0; k < 3; k++) center[k] += result.points[n][k] / 4;
        seeds.push(center);
        if (seeds.length === count) break;
      }
    }
    const { trajectories } = volumeFigure(
      model,
      result,
      "Streamlines",
      displayField(result, power, "nodal"),
      axis,
      fraction,
      0,
      false,
      -1,
      {
        ...figureDefaults,
        ghost: false,
        density,
        seeding: {
          source: source === "point" || source === "power" ? "probes" : source,
          face: 4,
          minimum: reference ? 0.06 : (settings.minimum ?? 2) / 100,
        },
      },
      seeds,
    );
    return reference ? trajectories.filter((path) => path.points.length >= 4) : trajectories;
  }, [model, result, reference, power, density, axis, offset, fraction, settings.seeds, settings.minimum]);
  const span = useMemo(
    () =>
      reference
        ? Math.ceil(
            paths.reduce((peak, path) => path.values.reduce((max, v) => Math.max(max, Math.abs(v)), peak), 1),
          )
        : 0,
    [reference, paths],
  );
  useLayer(
    view,
    (group) => {
      const maximum = paths.reduce((m, p) => p.values.reduce((a, b) => Math.max(a, Math.abs(b)), m), 1e-30);
      const stops = diverging.map((c) => new T.Color(c).convertLinearToSRGB());
      for (const { points, values } of paths) {
        const { geometry: tube } = streamTube(points, length * radius, "samples");
        const style = { color: 0x39e6ed, transparent: true, depthWrite: false, opacity: 0.9 };
        if (reference) {
          const uv = tube.getAttribute("uv");
          const colors = new T.BufferAttribute(new Float32Array(uv.count * 3), 3);
          const color = new T.Color();
          for (let i = 0; i < uv.count; i++) {
            const value = values[Math.round(uv.getX(i) * (values.length - 1))];
            const offset = Math.abs(value) / span;
            const sign = value < 0 ? -1 : 1;
            // Match the legend's sRGB stops, with extra contrast around zero.
            if (offset <= 0.2) color.copy(stops[2]).lerp(stops[2 + sign], offset / 0.2);
            else color.copy(stops[2 + sign]).lerp(stops[2 + 2 * sign], (offset - 0.2) / 0.8);
            color.convertSRGBToLinear();
            colors.setXYZ(i, color.r, color.g, color.b);
          }
          tube.setAttribute("color", colors);
          group.add(new T.Mesh(tube, new T.MeshBasicMaterial({ vertexColors: true })));
          continue;
        }
        const uv = tube.getAttribute("uv");
        const pos = tube.getAttribute("position");
        const colors = new T.BufferAttribute(new Float32Array(uv.count * 3), 3);
        for (let k = 0; k < uv.count; k++) {
          const f = uv.getX(k),
            j = Math.round(f * (points.length - 1));
          const center = new T.Vector3(...points[j]);
          const pt = new T.Vector3()
            .fromBufferAttribute(pos, k)
            .lerp(center, 0.75 * Math.pow(Math.abs(2 * f - 1), 5));
          pos.setXYZ(k, pt.x, pt.y, pt.z);
          const reverse = points[Math.min(points.length - 1, j + 1)][2] < points[Math.max(0, j - 1)][2];
          const c =
            settings.flowColor === "power"
              ? new T.Color(0x4051b5).lerp(new T.Color(0xffcc48), Math.abs(values[j]) / maximum)
              : new T.Color(settings.flowColor !== "plain" && reverse ? 0xff7350 : 0x39e6ed);
          colors.setXYZ(k, c.r, c.g, c.b);
        }
        tube.setAttribute("color", colors);
        group.add(new T.Mesh(tube, new T.MeshBasicMaterial({ ...style, color: 0xffffff, vertexColors: true })));
        const i = Math.floor((points.length - 1) * 0.52);
        const at = new T.Vector3(...points[i]);
        const tangent = new T.Vector3(...points[i + 1]).sub(at).normalize();
        const arrow = new T.Mesh(
          new T.ConeGeometry(length * 0.008, length * 0.026, 10),
          new T.MeshBasicMaterial({ ...style, color: 0xe3ffff }),
        );
        arrow.position.copy(at);
        arrow.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), tangent);
        group.add(arrow);
      }
    },
    [paths, length, reference, span, radius, settings.flowColor],
  );
  useEffect(() => {
    if (!view || !paths.length || !settings.particles || reference) return;
    const beads = new Transport(paths.map(({ points }) => ({ points, colors: [new T.Color(0xffffff)] })),
      "Particles", length, 1);
    view.scene.add(beads);
    let id = 0, last = 0;
    const tick = (t: number) => {
      if (t - last >= 1000 / 30 - 1) {
        last = t;
        beads.advance(t / 4200);
        view.draw();
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      beads.dispose();
    };
  }, [paths, view, length, settings.particles, reference]);


  useLayer(
    view,
    (group) => {
      if (!settings.ellipses || !rows) return;
      const u = (axis + 1) % 3,
        v = (axis + 2) % 3;
      const lines: number[] = [];
      const origins: number[] = [],
        inPhase: number[] = [],
        quadrature: number[] = [],
        colors: number[] = [];
      const scale = 0.042 * Math.min(size[u], size[v]);
      for (let i = 0; i < 9; i++)
        for (let j = 0; j < 7; j++) {
          const point: Vec = [0, 0, 0];
          point[axis] = offset;
          point[u] = size[u] * ((i + 0.5) / 9 - 0.5);
          point[v] = size[v] * ((j + 0.5) / 7 - 0.5);
          const hit = locate(result, point);
          if (!hit) continue;
          const row = rows[hit.cell];
          const norm = Math.hypot(...row.slice(0, 6));
          if (!norm) continue;
          if (complex && optical === "Propagation") {
            for (const j of row.length === 12 ? [0, 6] : [0]) {
              const amplitude = Math.hypot(...row.slice(j, j + 6));
              if (!amplitude) continue;
              origins.push(...point, ...point);
              inPhase.push(0, 0, 0, ...row.slice(j, j + 3).map((n) => (n * scale) / amplitude));
              quadrature.push(0, 0, 0, ...row.slice(j + 3, j + 6).map((n) => (n * scale) / amplitude));
              const color = new T.Color(j === 0 ? 0x5effee : 0xffae38);
              colors.push(...color.toArray(), ...color.toArray());
            }
          }
          for (let k = 0; k < 32; k++)
            for (const t of [k, k + 1]) {
              const a = (t * Math.PI) / 16;
              for (let l = 0; l < 3; l++)
                lines.push(point[l] + (scale * (row[l] * Math.cos(a) + row[l + 3] * Math.sin(a))) / norm);
            }
        }
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.Float32BufferAttribute(lines, 3));
      const glyphs = new T.LineSegments(
        geometry,
        new T.LineBasicMaterial({ color: 0xb8ffef, transparent: true, opacity: 0.94, depthTest: false }),
      );
      glyphs.renderOrder = 20;
      group.add(glyphs);
      if (origins.length) {
        const shape = new T.BufferGeometry();
        for (const [key, coords] of Object.entries({ position: origins, inPhase, quadrature, color: colors }))
          shape.setAttribute(key, new T.Float32BufferAttribute(coords, 3));
        const material = new T.ShaderMaterial({
          uniforms: { angle: vectorPhase.current },
          vertexColors: true,
          transparent: true,
          depthTest: false,
          vertexShader: `uniform float angle;
          attribute vec3 inPhase,quadrature;
          varying vec3 tint;
          void main(){
            tint=color;
            vec3 p=position+inPhase*cos(angle)+quadrature*sin(angle);
            gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          }`,
          fragmentShader: `varying vec3 tint;
          void main(){
            gl_FragColor=vec4(tint,1.);
            #include <colorspace_fragment>
          }`,
        });
        const vectors = new T.LineSegments(shape, material);
        vectors.renderOrder = 21;
        group.add(vectors);
      }
    },
    [settings.ellipses, rows, result, axis, offset, size, complex, optical],
  );

  const cut = useMemo(() => {
    if (!settings.meshWarning && !(volume && (settings.sheet || (settings.winding && optical === "Phase"))))
      return;
    return section(result, [], axis, offset, fraction === 0);
  }, [settings.meshWarning, volume, settings.sheet, settings.winding, optical, result, axis, offset, fraction]);
  const maximum = useMemo(() => {
    if (!settings.showPeak || complex || !strength?.cellValues?.length) return;
    const values = strength.cellValues;
    const cell = values.reduce((best, n, i) => (n > values[best] ? i : best), 0);
    const pt: Vec = [0, 0, 0];
    for (const node of result.cells[cell]) for (let i = 0; i < 3; i++) pt[i] += result.points[node][i] / 4;
    return { pt, value: values[cell] };
  }, [strength, settings.showPeak, complex, result]);
  useLayer(
    view,
    (group, viewport) => {
      if (maximum) {
        const marker = new T.Mesh(
          new T.SphereGeometry(0.012 * length, 16, 12),
          new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false }),
        );
        marker.position.set(...maximum.pt);
        marker.renderOrder = 25;
        group.add(marker);
      }
      if (!cut) return;
      if (settings.meshWarning) {
        const indices = [model.bg.n, ...model.items.filter((i) => i.op === "layer").map((i) => i.mat.n)];
        const edges: number[] = [];
        cut.triangles.forEach((face, i) => {
          const id = cut.owners[i],
            cell = result.cells[id];
          const maxEdge = model.wavelength / (6 * indices[result.labels[id]]);
          const coarse = cell.some((n, j) =>
            cell
              .slice(j + 1)
              .some((m) => Math.hypot(...result.points[n].map((x, k) => x - result.points[m][k])) > maxEdge),
          );
          if (coarse)
            for (let k = 0; k < 3; k++) edges.push(...cut.vertices[face[k]], ...cut.vertices[face[(k + 1) % 3]]);
        });
        const lines = new T.BufferGeometry();
        lines.setAttribute("position", new T.Float32BufferAttribute(edges, 3));
        const layer = new T.LineSegments(
          lines,
          new T.LineBasicMaterial({ color: 0xff9c51, transparent: true, opacity: 0.65, depthTest: false }),
        );
        layer.renderOrder = 20;
        group.add(layer);
      }
      if (!strength || !cut.triangles.length) return;
      if (settings.sheet && !complex && peak > 0) {
        const map = section(result, strength.values, axis, offset, fraction === 0, [], strength.corner);
        const values = db
          ? map.intensity.map((v) => Math.max(-db, 10 * Math.log10(Math.max(v / peak, 1e-30))))
          : map.intensity;
        const lut = ramp;
        const plane = buildLayer(
          {
            type: "surface",
            points: map.vertices,
            triangles: map.triangles,
            intensity: values,
            opacity: (settings.planeOpacity ?? 88) / 100,
            scale: {
              min: -db,
              max: db ? 0 : peak,
              unit: strength.unit,
              log: false,
              stops: lut.map((hex, i) => [i / (lut.length - 1), hex]),
            },
          },
          size,
          viewport.gl.extensions.has("OES_texture_float_linear"),
        );
        plane.renderOrder = 5;
        group.add(plane);
      }
      if (settings.winding && complex && optical === "Phase") {
        const im = displayField(result, component.imag, projection);
        const real = section(result, strength.values, axis, offset, fraction === 0, [], strength.corner);
        const imag = section(result, im.values, axis, offset, fraction === 0, [], im.corner);
        for (const tri of real.triangles) {
          const zero = phaseZero(
            tri.map((i) => real.intensity[i]),
            tri.map((i) => imag.intensity[i]),
          );
          if (!zero) continue;
          const ring = new T.Mesh(
            new T.TorusGeometry(length * 0.013, length * 0.002, 6, 24),
            new T.MeshBasicMaterial({
              color: zero.sign > 0 ? 0x63ffe1 : 0xff7c4c,
              transparent: true,
              depthTest: false,
            }),
          );
          tri.forEach((node, i) =>
            ring.position.addScaledVector(new T.Vector3(...real.vertices[node]), zero.weights[i]),
          );
          ring.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), sectionAxis);
          ring.renderOrder = 30;
          group.add(ring);
        }
      }
    },
    [
      cut,
      maximum,
      settings.meshWarning,
      settings.sheet,
      settings.planeOpacity,
      ramp,
      settings.winding,
      model,
      result,
      complex,
      component,
      projection,
      strength,
      peak,
      db,
      length,
      offset,
      axis,
      fraction,
      optical,
      size,
    ],
  );

  const latticeMinimum =
    settings.quality === "Publication"
      ? 72
      : settings.quality === "Scientific"
        ? 52
        : settings.quality === "Interactive"
          ? 20
          : 28;
  const preview = useMemo(() => {
    if (!volume || reference?.homogeneous || !strength || !(peak > 0)) return;
    const sample = (field: typeof strength) =>
      volumeFigure(
        model,
        result,
        "Volume",
        field,
        2,
        0.5,
        0,
        false,
        -1,
        { ...figureDefaults, palette, latticeMinimum: Math.min(28, latticeMinimum), range: [0, peak] },
        [],
      ).data.find((l) => l.type === "volume");
    const layer = sample(strength);
    if (!layer) return;
    if (!complex) layer.scale.stops = ramp.map((hex, i) => [i / (ramp.length - 1), hex]);
    if (complex) {
      layer.quadrature = sample(displayField(result, component.imag, projection))!.samples;
      const limit = optical === "Phase" ? Math.PI : peak;
      const lut = optical === "Phase" ? palettes.Phase : palettes.Balance;
      layer.scale = {
        ...layer.scale,
        min: -limit,
        max: limit,
        stops: lut.map((hex, i) => [i / (lut.length - 1), hex]),
      };
    }
    return layer;
  }, [
    volume,
    strength,
    model,
    result,
    reference,
    peak,
    complex,
    component,
    projection,
    optical,
    ramp,
    palette,
    latticeMinimum,
  ]);
  const [detail, refined] = useState<{
    preview: typeof preview;
    gpu: boolean;
    dimensions: Vec;
    output?: Float32Array[];
    accelerated?: boolean;
  }>();
  const gpu = !!settings.webgpu;
  const sampler = useRef<Worker | null>(null);
  const request = useRef(0);
  const refine = !!preview && latticeMinimum > 28;
  useEffect(() => () => {
    sampler.current?.terminate();
    sampler.current = null;
  }, [result, refine]);
  useEffect(() => {
    if (!preview || !strength || latticeMinimum <= 28) {
      refined(undefined);
      return;
    }
    const dimensions = preview.dimensions.map((n) => Math.max(n, latticeMinimum + 1)) as Vec;
    if (dimensions.every((n, i) => n === preview.dimensions[i])) {
      refined({
        preview,
        gpu,
        dimensions,
        output: preview.quadrature ? [preview.samples, preview.quadrature] : [preview.samples],
      });
      return;
    }
    const fail = () => refined({ preview, gpu, dimensions });
    const id = ++request.current;
    const mesh = sampler.current ? undefined : packMesh(result);
    let worker: Worker;
    try {
      worker = sampler.current ??= new Worker("/assets/fieldWorker.js");
    } catch {
      fail();
      return;
    }
    const sources = [strength];
    if (complex) sources.push(displayField(result, component.imag, projection));
    const fields = sources.map((field) => {
      const v = new Float32Array(result.cells.length * 4);
      result.cells.forEach((nodes, i) =>
        nodes.forEach((node, j) => {
          v[4 * i + j] = field.corner ? field.corner(i, node) : field.values[node];
        }),
      );
      return v;
    });
    worker.onmessage = ({ data }) => {
      if (data.id === id) refined({ preview, gpu, dimensions, ...data });
    };
    worker.onerror = () => {
      fail();
      worker.terminate();
      sampler.current = null;
    };
    worker.postMessage(
      { id, mesh, fields, dimensions, size, gpu },
      [...fields.map(a => a.buffer), ...(mesh ? [mesh.xyz.buffer, mesh.cells.buffer] : [])],
    );
    return () => {
      worker.onmessage = null;
      worker.onerror = null;
    };
  }, [preview, gpu, strength, complex, component, projection, result, latticeMinimum, size]);
  const fine = detail?.preview === preview && detail?.gpu === gpu ? detail : undefined;
  const cloud = useMemo(
    () =>
      preview && fine?.output
        ? { ...preview, skipEmpty: !!fine.output[1], dimensions: fine.dimensions, samples: fine.output[0], quadrature: fine.output[1] }
        : preview,
    [preview, fine],
  );
  useLayer(
    view,
    (group, viewport) => {
      if (!cloud || !strength || !settings.nested || complex || settings.cut) return;
      for (const layer of volumeFigure(
        model,
        result,
        "Isosurface",
        strength,
        2,
        0.5,
        0.5,
        false,
        -1,
        { ...figureDefaults, palette, range: [0, peak], nestedLevels: true },
        [],
      ).data) {
        if (layer.type === "surface") {
          if (layer.scale) layer.scale.stops = ramp.map((hex, i) => [i / (ramp.length - 1), hex]);
          group.add(buildLayer(layer, size, viewport.gl.extensions.has("OES_texture_float_linear")));
        }
      }
    },
    [cloud, strength, model, result, settings.nested, complex, size, peak, settings.cut, palette, ramp],
  );
  const percentile = settings.amplitudePercentile ?? 100;
  const colorLimit = useMemo(() => optical==="Propagation" && cloud?.quadrature
    ? propagationLimit(cloud.samples,cloud.quadrature,peak,percentile) : peak,
    [cloud,peak,percentile,optical]);
  const [tool, openTool] = useState<"Layers" | "Opacity" | "Inspect" | null>(null);
  const opacityHistogram = useMemo(() => {
    if (!complex) return histogram;
    if (tool!=="Opacity" || !cloud?.quadrature || !(colorLimit>0)) return [];
    const bins = Array<number>(40).fill(0);
    for (let i=0; i<cloud.samples.length; i++) {
      const amplitude = Math.hypot(cloud.samples[i],cloud.quadrature[i]);
      if (amplitude>0) bins[Math.min(39, Math.floor(40*amplitude/colorLimit))]++;
    }
    const max = Math.log1p(Math.max(...bins));
    return bins.map(n=>Math.log1p(n)/(max || 1));
  }, [complex, histogram, tool, cloud, colorLimit]);
  const volumeMaterial = useRef<T.ShaderMaterial | null>(null);
  useLayer(
    view,
    (group, viewport) => {
      volumeMaterial.current = null;
      if (!cloud) return;
      const layer = buildLayer(cloud, size, viewport.gl.extensions.has("OES_texture_float_linear"));
      if (layer.material instanceof T.ShaderMaterial) {
        volumeMaterial.current = layer.material;
        layer.material.uniforms.raySteps.value = 160;
      }
      group.add(layer);
    },
    [cloud, size],
  );
  useLayoutEffect(() => {
    if (!view || !cloud || !volumeMaterial.current) return;
    if (!animating) {
      // refineVolume draws on setup. The uniform effect below already draws
      // this frame, including the final angle when pausing playback.
      let ready = false;
      const release = refineVolume(
        { ...view, draw: () => { if (ready) view.draw(); } },
        volumeMaterial.current,
        settings.quality ?? "Balanced",
      );
      ready = true;
      return release;
    }
    // Retain the interpolated complex grid and intensity scale. Limit only the
    // drawing buffer and ray integration cost while the phase is moving.
    const root = host.current!;
    const { gl } = view;
    const steps = volumeMaterial.current.uniforms.raySteps;
    const maximum = renderModes[settings.quality ?? "Balanced"];
    const budget = () => {
      const area = Math.max(1, root.clientWidth * root.clientHeight);
      const automatic = appearance.quality === "Automatic" || appearance.quality === "Interactive";
      const ratio = automatic ? Math.min(1, Math.sqrt(800000 / area)) : displayRatio(root);
      if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
      steps.value = automatic ? Math.min(maximum, 96) : maximum;
    };
    budget();
    const observer = new ResizeObserver(budget);
    observeFrame(root, observer);
    window.addEventListener("studio-render", budget);
    return () => {
      observer.disconnect();
      window.removeEventListener("studio-render", budget);
      const ratio = displayRatio(root);
      if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio);
    };
  }, [view, cloud, settings.quality, animating]);
  const change = (patch: WaveSettings) =>
    configure((old) => ({ ...old, wavefield: { ...old.wavefield, ...patch } }));
  const latestClip = useRef(50);
  latestClip.current = settings.clip ?? 50;
  const [height, setHeight] = useState(() => {
    try{return Number(localStorage.getItem("profileHeight"))||40;}catch{return 40;}
  });
  useEffect(() => {
    if (!view) return;
    const canvas = view.canvas;
    let drag: { y: number; start: number; id: number } | undefined;
    const down = (e: PointerEvent) => {
      if (!e.altKey || e.button !== 0) return;
      e.stopImmediatePropagation();
      drag = { y: e.clientY, start: latestClip.current, id: e.pointerId };
      canvas.setPointerCapture(e.pointerId);
      change({ cut: true });
    };
    const move = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      e.stopImmediatePropagation();
      change({
        clip: Math.min(
          100,
          Math.max(0, Math.round(drag.start + (100 * (drag.y - e.clientY)) / canvas.clientHeight)),
        ),
      });
    };
    const stop = () => {
      drag = undefined;
    };
    if (volume) canvas.addEventListener("pointerdown", down, true);
    canvas.addEventListener("pointermove", move, true);
    canvas.addEventListener("lostpointercapture", stop);
    return () => {
      canvas.removeEventListener("pointerdown", down, true);
      canvas.removeEventListener("pointermove", move, true);
      canvas.removeEventListener("lostpointercapture", stop);
    };
  }, [view, volume, tool]);
  useLayoutEffect(() => {
    vectorPhase.current.value = (degrees * Math.PI) / 180;
    const uniforms = volumeMaterial.current?.uniforms;
    if (cloud && uniforms) {
      uniforms.threshold.value = db ? 0 : (colorLimit * threshold) / 100;
      if(optical==="Propagation"){
        uniforms.low.value=-colorLimit;
        uniforms.high.value=colorLimit;
      }
      uniforms.fronts.value = settings.fronts ?? 0;
      uniforms.brightness.value = settings.brightness ? 1 : 0;
      volumeMaterial.current!.visible = !settings.hideCloud;
      uniforms.transfer.value.set(
        (settings.low ?? 0) / 100,
        (settings.mid ?? 26) / 100,
        (settings.opacity ?? 78) / 100,
      );
      uniforms.angle.value = (degrees * Math.PI) / 180;
      uniforms.gain.value = colorLimit;
      uniforms.opticalMode.value = complex ? (optical === "Phase" ? 2 : 3) : 1;
      uniforms.decibels.value = db;
      uniforms.glow.value = settings.glow ? 0.75 : 0;
      if (settings.cut) uniforms.cutPlane.value.set(sectionAxis.x, sectionAxis.y, sectionAxis.z, -offset);
      else uniforms.cutPlane.value.set(0, 0, 0, 1);
    }
    view?.draw();
    if (animating && view) {
      const gl = view.gl.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        pending.current = {gl, sync};
        return () => {
          gl.deleteSync(sync);
          pending.current = null;
        };
      }
    }
  }, [
    view, animating, pending, degrees, settings, cloud, colorLimit, threshold, complex, optical, db, axis, offset,
    model, result, rows, component, reference, frame, grid, blendRevision,
    shell?.points, shell?.triangles, shell?.light, shell?.opacity,
  ]);

  return (
    <div
      className="wave-plot"
      style={{ "--probe-size": Math.max(25, Math.min(85, height)) + "%" } as React.CSSProperties}
    >
      <div className="optical-scene" ref={host} />
      <ResultSlot name="layers"><div
        className="wave-tools"
        onKeyDown={(e) => {
          if (e.key === "Escape") openTool(null);
        }}
      >
        <div className="wave-toolbar">
          {(["Layers", "Opacity", "Inspect"] as const).map((t) =>
            t === "Opacity" && !cloud ? null : (
              <button
                type="button"
                key={t}
                aria-pressed={tool === t}
                onClick={() => openTool(tool === t ? null : t)}
              >
                {t}
              </button>
            ),
          )}
          {rows && (
            <button
              type="button"
              title="Linked intensity profile"
              aria-pressed={!!settings.profile}
              onClick={() => change({ profile: !settings.profile })}
            >
              Profile
            </button>
          )}
        </div>
        {tool === "Layers" && (
          <div className="wave-menu">
            {cloud && (
              <Check
                label="Field volume"
                value={!settings.hideCloud}
                onChange={(v) => change({ hideCloud: !v })}
              />
            )}
            {signed && (
              <Check
                label="Weighted transparency"
                value={settings.blend !== false}
                onChange={(blend) => change({ blend })}
              />
            )}
            {shell && <LayerControl label="Solid boundaries" visible={!settings.hideGeometry}
              toggle={visible=>change({hideGeometry:!visible})} opacityLabel="Geometry opacity" maximum={100} step={1}
              opacity={settings.ghost??14} fade={ghost=>change({ghost})}>
              <Check label="Tint by refractive index" value={!!settings.indexTint}
                onChange={(indexTint) => change({ indexTint })} />
            </LayerControl>}
            {volume && !complex && (
              <>
                <LayerControl label="Section map" visible={!!settings.sheet} toggle={sheet=>change({sheet})}
                  opacityLabel="Section opacity" maximum={100} step={1} opacity={settings.planeOpacity??88}
                  fade={planeOpacity=>change({planeOpacity})}/>
                {!settings.cut && (
                  <Check
                    label="Nested isosurfaces"
                    value={!!settings.nested}
                    onChange={(nested) => change({ nested })}
                  />
                )}
              </>
            )}
            <Check label="Coarse mesh overlay" value={!!settings.meshWarning}
              onChange={(meshWarning) => change({ meshWarning })}
              help="Highlight section cells whose longest edge exceeds one sixth of the local wavelength, using the scalar refractive index." />
            {volume && optical === "Phase" && (
              <Check label="Phase winding" value={!!settings.winding}
                onChange={(winding) => change({ winding })}
                help="Mark candidate zeros of this component on section triangles. Verify winding on a refined mesh." />
            )}
            {rows && (
              <Check
                label="Polarization ellipses"
                value={!!settings.ellipses}
                onChange={(ellipses) => change({ ellipses })}
              />
            )}
          </div>
        )}
        {tool === "Opacity" && cloud && (
          <div className="wave-menu">
            <div className="wave-head">
              Opacity{" "}
              <button type="button" onClick={() => change({ low: 0, mid: 26, opacity: 78 })}>
                Reset
              </button>
            </div>
            <OpacityEditor
              bins={
                db
                  ? opacityHistogram
                  : opacityHistogram.map(
                      (_, i) =>
                        opacityHistogram[
                          Math.round(((opacityHistogram.length - 1) * threshold) / 100 + i * (1 - threshold / 100))
                        ],
                    )
              }
              colors={
                complex
                  ? palettes.Gray
                  : db
                    ? ramp
                    : ramp.map(
                        (_, i) =>
                          ramp[Math.round(((ramp.length - 1) * threshold) / 100 + i * (1 - threshold / 100))],
                      )
              }
              value={[(settings.low ?? 0) / 100, (settings.mid ?? 26) / 100, (settings.opacity ?? 78) / 100]}
              change={(v) =>
                change({
                  low: Math.round(100 * v[0]),
                  mid: Math.round(100 * v[1]),
                  opacity: Math.round(100 * v[2]),
                })
              }
            />
            <div className="wave-opacity-values">
              {([["low","Low",0], ["mid","Mid",26], ["opacity","Peak",78]] as const).map(([key,label,initial]) => (
                <label key={key}>{label} %
                  <input type="number" aria-label={label+" opacity"} min={0} max={100}
                    value={settings[key] ?? initial}
                    onChange={event=>{
                      if (event.target.validity.valid && Number.isFinite(event.target.valueAsNumber))
                        change({[key]:event.target.valueAsNumber});
                    }}/>
                </label>
              ))}
            </div>
            <small>{colorLimit<peak ? threshold + "% of P" + percentile + " → P" + percentile
              : (db ? "−" + db + " dB" : threshold + "% of peak") + " → peak"}</small>
            {!complex && (
              <>
                <small>Bars show log cell counts</small>
                <div className="wave-head">
                  {["Low", "Middle", "High"].map((label, i) => (
                    <input
                      type="color"
                      aria-label={label + " field color"}
                      key={label}
                      title={label + " field color"}
                      value={ramp[Math.round((i * (ramp.length - 1)) / 2)]}
                      onChange={(e) =>
                        change({
                          ramp: [ramp[0], ramp[Math.round((ramp.length - 1) / 2)], ramp[ramp.length - 1]].map(
                            (v, j) => (i === j ? e.target.value : v),
                          ),
                        })
                      }
                    />
                  ))}
                  <button type="button" disabled={!settings.ramp} onClick={() => change({ ramp: undefined })}>
                    Default
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {tool === "Inspect" && (
          <div className="wave-menu">
            <div className="wave-head">
              Section{" "}
              {["X", "Y", "Z"].map((n, i) => (
                <button type="button" key={n} aria-pressed={axis === i} onClick={() => change({ axis: i })}>
                  {n}
                </button>
              ))}
            </div>
            <input
              type="range"
              aria-label="Move section"
              value={settings.clip ?? 50}
              onChange={(e) => change({ clip: +e.target.value })}
            />
            <span>
              {"xyz"[axis]} = {+offset.toPrecision(4)} µm
            </span>
            {volume && (
              <>
                <Check label="Cutaway" value={!!settings.cut} onChange={(cut) => change({ cut })} />
                <small>Alt-drag vertically to move cut</small>
              </>
            )}
            {volume && !complex && (
              <Check
                label="Peak marker"
                value={!!settings.showPeak}
                onChange={(showPeak) => change({ showPeak })}
              />
            )}
            {maximum && (
              <button type="button" onClick={() => rig.framePoint(maximum.pt, length, length * 0.32)}>
                Focus peak
              </button>
            )}
            <button type="button" onClick={() => rig.focus("xyz"[axis])}>
              Face section
            </button>
            {view && (
              <small>
                {view.gl.info.render.calls} draw calls · {view.gl.info.memory.textures} textures
                {cloud ? " · " + cloud.dimensions.join("×") + " grid" : ""}
              </small>
            )}
          </div>
        )}
      </div></ResultSlot>
      {settings.profile && rows && view && (
        <div
          className="probe-resizer"
          role="separator"
          aria-label="Resize profile"
          tabIndex={0}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const rect = e.currentTarget.parentElement!.getBoundingClientRect();
            setHeight(Math.min(85, Math.max(25, (100 * (rect.bottom - e.clientY)) / rect.height)));
          }}
          onKeyDown={(e) => {
            if (["ArrowUp", "ArrowDown"].includes(e.key)) {
              e.preventDefault();
              setHeight(Math.max(25, Math.min(85, height + (e.key === "ArrowUp" ? 5 : -5))));
            }
          }}
          onLostPointerCapture={() => {try{localStorage.setItem("profileHeight",String(height));}catch{/* Storage may be disabled. */}}}
        />
      )}
      {settings.profile && rows && view && (
        <OpticalProbe
          key={axis}
          view={view}
          result={result}
          rows={rows}
          source={model.physics === "scattering" ? (settings.source ?? "total") : "total"}
          size={size}
          axis={axis}
          offset={offset}
        />
      )}
      <div className="wave-key">
        {signed && (
          <div>
            {component.name} · {degrees}°
            {[-1, 1].map(sign => sign * component.peak * level / 100).map((level, i) => (
              <span key={i}>
                <i style={{ background: colors[i] }} />
                {level > 0 ? "+" : "−"}
                {formatQuantity(Math.abs(level), component.real.unit, 3)}
              </span>
            ))}
          </div>
        )}
        {reference &&
          power &&
          (paths.length ? (
            <div>
              <span className="flux-label">
                ΔS<sub>z</sub> / S<sub>inc</sub>
              </span>{" "}
              −{span}% <b style={{ background: "linear-gradient(90deg," + redistributionRamp + ")" }} /> +{span}%
            </div>
          ) : (
            <div>No redistribution paths resolved</div>
          ))}
        {volume &&
          strength &&
          cloud &&
          (complex ? (
            <div>
              {model.physics==="scattering" && (settings.source ?? "total")+" · "}
              {component.name} ·{" "}
              {optical === "Phase" ? "−π" : degrees + "° · −" + formatQuantity(colorLimit, component.real.unit, 3)}
              <b
                data-ramp={(optical === "Phase" ? palettes.Phase : palettes.Balance).join(",")}
                style={{
                  background:
                    "linear-gradient(90deg," +
                    (optical === "Phase" ? palettes.Phase : palettes.Balance).join(",") +
                    ")",
                }}
              />
              {optical === "Phase" ? "+π" : "+" + formatQuantity(colorLimit, component.real.unit, 3)}
            </div>
          ) : (
            <div>
              {reference ? "Scattered |E|²" : strength.name} · {db ? "−" + db + " dB" : "0"}
              <span className="wave-scale">
                <svg viewBox="0 0 120 18" aria-label="Cell histogram, log count">
                  {histogram.map((h, i) => (
                    <rect key={i} x={3 * i} y={18 - 18 * h} width="2.6" height={18 * h} fill="#b9c9e2" />
                  ))}
                </svg>
                <b
                  data-ramp={ramp.join(",")}
                  style={{ background: "linear-gradient(90deg," + ramp.join(",") + ")" }}
                />
              </span>
              {db ? "0 dB = " : ""}
              {formatQuantity(peak, strength.unit, 3)}
            </div>
          ))}
        {cloud && optical==="Propagation" && colorLimit<peak && <div>
          P{percentile} · saturated above {formatQuantity(colorLimit,component.real.unit,3)} · peak {formatQuantity(peak,component.real.unit,3)}
        </div>}
        {volume && !cloud && !reference && <div>No nonzero samples for this quantity</div>}
        {complex && optical === "Phase" && !!settings.fronts && (
          <div>
            {settings.fronts} fronts per cycle · {degrees}°
          </div>
        )}
        {complex && optical === "Phase" && settings.brightness && <div>Brightness ∝ √(amplitude / peak)</div>}
        {cloud && latticeMinimum > 28 && (
          <div data-grid-quality="">
            {!fine
              ? "Refining preview…"
              : !fine.output
                ? "Refinement unavailable · preview grid"
                : cloud.dimensions.join("×") +
                  " · " +
                  (fine.accelerated ? "WebGPU interpolation" : gpu ? "CPU fallback" : "CPU interpolation")}
          </div>
        )}
        {animating && (cloud || signed) && <div>Playback preview · pause for full quality</div>}
        {settings.glow && cloud && <div>Presentation glow</div>}
        {settings.cut && cloud && (
          <div>
            {"xyz"[axis]} ≥ {+offset.toPrecision(4)} µm
          </div>
        )}
        {settings.meshWarning && <div>Orange mesh · edge &gt; λ/n/6</div>}
        {complex && optical === "Phase" && settings.winding && <div>Candidate winding · cyan +1 / coral −1</div>}
        {maximum && strength && (
          <div>
            Cell peak {formatQuantity(maximum.value, strength.unit, 3)} · (
            {maximum.pt.map((n) => +n.toPrecision(3)).join(", ")}) µm
          </div>
        )}
        {settings.ellipses && (
          <div>
            Local E orbits · normalized
            {complex &&
              optical === "Propagation" &&
              (rows?.[0].length === 12 ? " · cyan E / gold H" : " · cyan E")}
          </div>
        )}
        {settings.nested && cloud && !complex && !settings.cut && (
          <div>Contours · 30 / 50 / 70% of linear peak</div>
        )}
        {reference?.homogeneous && strength && (
          <div>Peak residual |E|² · {formatQuantity(strength.limits[1], "V²/m²", 3)}</div>
        )}
        {reference && showStrength && !reference.homogeneous && !cloud && <div>No scattered electric field</div>}
        {!reference && power && (
          <div>
            <i style={{ background: "#39e6ed" }} />
            Net power flow · {paths.length} {paths.length === 1 ? "path" : "paths"}{" "}
            {settings.flowColor === "power"
              ? "· blue → gold · low → high"
              : settings.flowColor === "plain"
                ? ""
                : "· cyan +z / coral −z"}
          </div>
        )}
        {signed && !gpuSurface && !surfaces.some((s) => s.triangles.length) && (
          <div>No crossing. Lower the level or change the cycle angle.</div>
        )}
      </div>
    </div>
  );
}
