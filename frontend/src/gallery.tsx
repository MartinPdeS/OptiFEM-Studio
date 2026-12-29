import { useEffect, useRef, useState } from "react";
import { LayoutGrid, List, Pause, Play, Star, Search, ArrowUpRight, X } from "lucide-react";
import { exampleData, type Example } from "./exampleData";

const savedKey = "ofem:gallery-favorites";
const cards = new Map(exampleData.map((entry) => [entry.name, entry]));
const previewLabels = {
  redistribution: "Rotating view",
  wavefield: "Wavefield · one phase cycle",
  deformation: "Magnified static displacement cycle",
  timeline: "Time playback",
  streamlines: "Direction markers",
  directions: "Direction markers",
  orbit: "Rotating view",
  surface: "Rotating field surface",
};

function GalleryImage({ entry, mode, caption, animate }: {
  entry: Example; mode: string; caption: string; animate: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [visible, setVisible] = useState(false);
  const clip = entry.images.time;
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
  return (
    <img ref={ref}
      className={entry.kind === "guided" ? "guided-preview" : "native-preview"}
      data-full-frame={(entry.kind === "section" || entry.motion === "redistribution") && mode === "solution"}
      data-motion={motion ?? undefined}
      loading="lazy"
      decoding="async"
      src={playing ? clip : entry.images[mode]}
      alt={caption}
      title={motion ? caption + " · " + previewLabels[motion] : caption}
    />
  );
}

export function useLibrary(models = true) {
  const [view, choose] = useState("solution");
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
      image: <GalleryImage entry={entry} mode={mode} caption={caption} animate={animate && foreground} />,
      caption: (
        <>
          {caption}
          {!!entry.studies.length &&
            " · " + entry.studies.length + (entry.studies.length === 1 ? " study" : " studies")}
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

type Entry<Name extends string> = readonly [Name, string, string];
export function exampleTopics(name: string, group: string): string[] {
  const topics = [group];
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
  if (group === "Maxwell" && name !== "Empty TEM guide") topics.push("Photonics");
  return topics;
}

export function Gallery<Name extends string>({
  open,
  catalog,
  additions = [],
  note,
}: {
  open: (name: Name) => void;
  catalog: readonly Entry<Name>[];
  additions?: readonly Entry<Name>[];
  note: string;
}) {
  const [category, filter] = useState("All"),
    [query, search] = useState("");
  const library = useLibrary();
  const visible = (category === "New" ? additions : catalog)
    .filter(
      (entry) =>
        library.accepts(entry[0]) &&
        (category === "All" || category === "New" || exampleTopics(entry[0], entry[1]).includes(category)) &&
        [...entry, ...exampleTopics(entry[0], entry[1]), cards.get(entry[0])?.thumbnail_caption]
          .join(" ")
          .toLowerCase()
          .includes(
            query
              .toLowerCase()
              .trim()
              .replace(/meta[ -]+material/g, "metamaterial"),
          ),
    )
    .sort((a, b) => library.compare(a[0], b[0], a[1], b[1]));
  return (
    <div className="gallery">
      <div className="filters">
        <div className="categories">
          {[
            "All",
            ...(additions.length ? ["New"] : []),
            ...new Set(catalog.flatMap(([name, group]) => exampleTopics(name, group))),
          ].map((group) => (
            <button key={group} aria-pressed={category === group} onClick={() => filter(group)}>
              {group}
            </button>
          ))}
        </div>
        <div className="search">
          <Search />
          <input
            placeholder="Find an example"
            aria-label="Find an example"
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
      </div>
      {library.tools}
      <div data-list={library.list} className="models" key={category + ":" + query}>
        {visible.map(([name, group, hint]) => (
          <div className="example-entry" key={name}>
            <button className="model" onClick={() => open(name)}>
              {library.preview(name).image}
              <span className="caption">
                {group} · {library.preview(name).caption}
              </span>
              <strong>
                {name}
                <ArrowUpRight />
              </strong>
              <span>{hint}</span>
            </button>
            {library.favorite(name)}
            <Benchmark name={name} />
          </div>
        ))}
        {!visible.length && (
          <div className="no-match">
            No matching examples
            <button
              onClick={() => {
                search("");
                filter("All");
                library.reset();
              }}
            >
              <X /> Clear filters
            </button>
          </div>
        )}
      </div>
      <div className="gallery-note">
        {visible.length} of {catalog.length} · {note} · Individual color scales
      </div>
    </div>
  );
}

const benchmarks: Record<string, [string, string]> = {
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
