import { physicsLabel } from "./collections";
import engineeringHardware from "./engineeringHardware.json";
import { useEffect, useRef, useState } from "react";
import { LayoutGrid, List, Pause, Play, Star } from "lucide-react";
import { exampleData, type Example } from "./exampleData";
import type { Project } from "./model";
import type { Volume } from "./solid";

const savedKey = "ofem:gallery-favorites";
const cards = new Map(exampleData.map((entry) => [entry.name, entry]));
const previewLabels = {
  redistribution: "Rotating view",
  wavefield: "Wavefield · one phase cycle",
  deformation: "Shaft motion or vibration mode",
  timeline: "Time playback",
  streamlines: "Direction markers",
  directions: "Direction markers",
  orbit: "Rotating view",
  surface: "Rotating field surface",
};

// Solution margins measured across each poster and all frames of its clip.
// Keep a single viewport during playback, including when previews are paused.
const solutionInsets = new Map<string, string>([
  ["Jet turbine rotor", "inset(25% 15% 5%)"],
  ["Wireless charging coupler", "inset(10% 10% 11%)"],
  ["Adaptive telescope mirror", "inset(16% 6% 0%)"],
  ["Coaxial magnetic gear", "inset(6% 3% 1% 3%)"],
  ["Ada robotic hand", "inset(18% 11% 4%)"],
  ["Swept turbine blisk", "inset(8% 5% 1%)"],
  ["Tokamak divertor cassette", "inset(17% 13% 10%)"],
  ["Corrugated feed horn thermal drift", "inset(0% 5% 12%)"],
  ["AI accelerator with stacked HBM", "inset(13% 6% 0% 5%)"],
  ["Spark plug electrodes", "inset(17% 15% 14% 16%)"],
  ["Industrial robot under payload", "inset(12% 11% 10%)"],
  ["Raspberry Pi 5 cooler study", "inset(11% 6% 0% 5%)"],
  ["DDR5 server heatsink", "inset(13% 6% 2% 9%)"],
  ["Parabolic reflector and feed", "inset(23% 13% 3%)"],
  ["Rover motor board trace", "inset(2% 10% 15% 7%)"],
  ["Francis turbine runner", "inset(15% 12% 8% 11%)"],
  ["Stellarator blanket cooling", "inset(17% 15% 12%)"],
  ["Antonius violin plate", "inset(11% 10% 12% 12%)"],
  ["GPU copper water block", "inset(0% 4% 13% 9%)"],
  ["Regenerative brake dynamometer", "inset(13% 8% 5% 10%)"],
  ["MEMS laser scanner", "inset(28% 26% 24%)"],
  ["EV traction motor", "inset(5%)"],
  ["Taipei-inspired tuned mass tower", "inset(1% 5% 9%)"],
  ["Electromagnetic loudspeaker", "inset(14% 8% 2%)"],
  ["Offshore wind turbine · scale rotor", "inset(1% 1% 3% 3%)"],
]);

export function GalleryImage({ entry, mode, caption, animate }: {
  entry: Example; mode: string; caption: string; animate?: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);
  const clip = animate === undefined ? undefined : entry.images.time;
  useEffect(() => {
    if (!clip || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([record]) => {
      setVisible(record.isIntersecting && record.intersectionRatio >= 0.1);
    }, { threshold: 0.1 });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [clip]);
  const playing = animate && visible && mode === "solution" && !!clip;
  const motion = playing ? entry.motion : null;
  // Only the standard editor captures reserve a strip on the right for the inspector.
  const model = entry.model as Pick<Volume, "hardware" | "windTunnel">;
  const fullFrame = !!model.hardware || (!!model.windTunnel && mode === "geometry") ||
    (mode === "solution" && (entry.kind === "section" || entry.motion === "redistribution"));
  return (
    <img ref={ref}
      className={entry.kind === "guided" ? "guided-preview" : "native-preview"}
      style={{ objectViewBox: mode === "solution" ? solutionInsets.get(entry.name) : undefined }}
      data-full-frame={fullFrame}
      data-canvas={mode === "solution" && entry.motion === "wavefield" ? "wavefield" : entry.kind}
      data-motion={motion ?? undefined}
      loading="lazy"
      decoding="async"
      src={playing ? clip : entry.images[mode]}
      alt={caption}
      title={motion ? caption + " · " + previewLabels[motion] : caption}
    />
  );
}

export function useLibrary(models = true, cad = false) {
  const ordinaryView = useState("solution");
  const cadView = useState("geometry");
  const [view, choose] = cad ? cadView : ordinaryView;
  const [motion] = useState(() => matchMedia("(prefers-reduced-motion: reduce)"));
  const [animate, setAnimate] = useState(() => !motion.matches);
  const [foreground, setForeground] = useState(() => !document.hidden);
  useEffect(() => {
    const update = () => setForeground(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    const update = () => setAnimate(!motion.matches);
    motion.addEventListener("change", update);
    return () => motion.removeEventListener("change", update);
  }, [motion]);
  function preview(name: string) {
    const entry = cards.get(name)!;
    const mode = entry.images[view] ? view : "solution";
    const caption = mode === "solution" ? entry.thumbnail_caption : mode === "mesh" ? "Mesh" : "Geometry";
    return {
      studies: entry.studies,
      image: <GalleryImage entry={entry} mode={mode} caption={caption} animate={animate && foreground} />,
      caption: (
        <>
          {caption}
          {entry.verified && (
            <i
              className="preview-check"
              title="Default solve, requested fields and preview checked. Study limits are evaluated separately."
            >
              {" "}
              ✓ Checked
            </i>
          )}
          {entry.failure && (
            <i className="preview-failure" title={entry.failure}>
              {" "}
              ✕ Check failed
            </i>
          )}
        </>
      ),
    };
  }
  const [list, setList] = useState(() => {
    try {
      return localStorage.getItem("ofem:gallery-view") === "list";
    } catch {
      return false;
    }
  });
  const [sort, order] = useState("featured");
  const [only, filter] = useState(false);
  const [stars, setStars] = useState<Set<string>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(savedKey) ?? "[]");
      return new Set<string>(Array.isArray(raw) ? raw : []);
    } catch {
      return new Set<string>();
    }
  });
  const [notice, warn] = useState("");
  function favorite(name: string) {
    const active = stars.has(name);
    return (
      <button
        className="save-example"
        title={active ? "Remove from favorites" : "Add to favorites"}
        aria-label={(active ? "Unfavorite " : "Favorite ") + name}
        aria-pressed={active}
        onClick={() => {
          const next = new Set(stars);
          if (active) next.delete(name);
          else next.add(name);
          setStars(next);
          try {
            localStorage.setItem(savedKey, JSON.stringify([...next]));
          } catch {
            warn("Favorites available for this session only.");
          }
        }}
      >
        <Star fill={active ? "currentColor" : "none"} />
      </button>
    );
  }
  const motionLabel = animate ? "Pause previews" : "Animate previews";
  const tools = (
    <div className="library-tools">
      {models ? (
        <div role="group" aria-label="Example preview" className="preview-switch">
          {["solution", "geometry", "mesh"].map((key) => (
            <button type="button" key={key} aria-pressed={view === key} onClick={() => choose(key)}>
              {key[0].toUpperCase() + key.slice(1)}
            </button>
          ))}
          {view === "solution" && (
            <button type="button" className="preview-motion" aria-label={motionLabel} title={motionLabel}
              onClick={() => setAnimate(!animate)}>
              {animate ? <Pause /> : <Play />}
              <span>{motionLabel}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="preview-switch completed-hint">Completed dashboards</div>
      )}
      <button aria-pressed={only} onClick={() => filter(!only)}>
        <Star />
        Favorites{stars.size ? " · " + stars.size : ""}
      </button>
      {notice && <small role="status">{notice}</small>}
      <select aria-label="Sort examples" value={sort} onChange={(e) => order(e.target.value)}>
        <option value="featured">Featured</option>
        <option value="name">Name A–Z</option>
        <option value="topic">Physics</option>
      </select>
      <div role="group" aria-label="Gallery view">
        {[false, true].map((value) => (
          <button
            key={String(value)}
            aria-label={value ? "List view" : "Card view"}
            title={value ? "List view" : "Card view"}
            aria-pressed={list === value}
            onClick={() => {
              setList(value);
              try {
                localStorage.setItem("ofem:gallery-view", value ? "list" : "cards");
              } catch {
                warn("Layout available for this session only.");
              }
            }}
          >
            {value ? <List /> : <LayoutGrid />}
          </button>
        ))}
      </div>
    </div>
  );
  function compare(a: string, b: string, group: string, other: string) {
    return sort === "featured" ? 0 : (sort === "topic" ? group.localeCompare(other) : 0) || a.localeCompare(b);
  }
  return {
    list,
    tools,
    preview,
    only,
    favorite,
    compare,
    accepts: (name: string) => !only || stars.has(name),
    reset: () => filter(false),
  };
}

export function exampleTopics(name: string, group: string): string[] {
  const topics = [physicsLabel(group)];
  const model = cards.get(name)?.model as Project | Volume | undefined;
  if(model?.format===3 && (model.hardware || model.windTunnel)) topics.push("Real-world engineering");
  if(model?.format===3 && model.hardware && Object.hasOwn(engineeringHardware,model.hardware)) topics.push("Engineering CAD");
  const electric = model?.format === 2 ? model.physics.electric : model?.physics;
  if (electric === "current" || (electric === "joule" && model?.format === 3 && !model.ac))
    topics.push("DC");
  if (group === "Maxwell" || electric === "static") topics.push("Electromagnetics");
  const opticalWave = group === "Maxwell" && model?.format === 3 && model.wavelength < 100;
  if (opticalWave || group === "Propagation" || (model?.format === 2 && model.physics.optical))
    topics.push("Optics");
  if (
    [
      "Split-ring metamaterial",
      "Asymmetric metasurface",
      "300 GHz grating mirror",
      "Tunable air-gap filter",
      "Crossed bilayer grating",
      "Thermal cloak",
      "Thermal concentrator",
    ].includes(name)
  )
    topics.push("Metamaterials");
  if (name.startsWith("Photonic crystal ")) topics.push("Photonic crystals");
  if (group === "Maxwell" && name !== "Empty TEM guide" && model?.format === 3 && model.wavelength <= 1000)
    topics.push("Photonics");
  return [...new Set(topics)];
}

export const benchmarks: Record<string, [string, string]> = {
  "Layered capacitor": ["A07", "Layered capacitor charge"],
  "Thermal barrier": ["A01", "Slab heat flux"],
  "Heat spreader": ["A01", "Slab heat flux"],
  "Convection cooling": ["A02", "Convective wall rise"],
  "Buried heat source": ["A03", "Internal heating"],
  "Buried heater": ["A03", "Internal heating"],
  "Annular heater": ["A03", "Internal heating"],
  "Annular microheater": ["A03", "Internal heating"],
  "Conducting via": ["A08", "Resistor power"],
  "Via array": ["A08", "Resistor power"],
  "Resistive plug": ["A08", "Resistor power"],
  "Two-mode interference": ["A15", "PEC guide second mode"],
  "Empty TEM guide": ["A17", "TEM transmission"],
  "Dielectric slab": ["A17", "TEM transmission"],
  "Bragg reflector": ["A16", "Bragg X band edge"],
  "Serpentine heater": ["M01", "Joule heating"],
  "Current bottleneck": ["M01", "Joule heating"],
  "Heated strip": ["M01", "Joule heating"],
  "Fuse link": ["M01", "Joule heating"],
  "Transient microheater": ["M01", "Joule heating"],
  "Perforated bridge": ["M01", "Joule heating"],
  "Ring-heated guide": ["M04", "Heated ring shift"],
  "Thermal crosstalk": ["M05", "Thermo-optic switch"],
  "Thermo-optic pair": ["M05", "Thermo-optic switch"],
  "Step-index fiber": ["X01", "Fiber LP01 against PyFiberModes"],
  "Mie sphere": ["X02", "Sphere against PyMieSim"],
  "Particle flow cell": ["M06", "Shear-flow tracer"],
  "Channel startup": ["X10", "Rectangular duct flow"],
  "Heated microchannel": ["X10", "Rectangular duct flow"],
};
export function Benchmark({ name }: { name: string }) {
  const match = benchmarks[name];
  if (!match) return null;
  const [id, title] = match;
  return (
    <a
      className="benchmark-link"
      target="_blank"
      rel="noopener noreferrer"
      title={"Related reference problem · " + title + " · Example parameters may differ"}
      aria-label={"Related benchmark " + id + " · " + title}
      href={"https://martinpdes.github.io/OptiFEM-Benchmarks/#" + id}
    >
      Related benchmark · {id} ↗
    </a>
  );
}
