import { flagships } from "./flagships";
import { recoverVolume } from "./recovery";
import { Options } from "./options";
import { Devices } from "./devices";
import { useState } from "react";
import { Box, Search, Plus, FolderOpen, History, Trash2, ArrowUpRight, PanelsTopLeft, FileBox } from "lucide-react";
import { volumeCatalog } from "./solid";
import { catalog, ExampleName } from "./catalog";
import { captions, previews } from "./previews";
import { Project } from "./model";

export type LocalCopy = { id: string; model: Project; date: number };
type Props = {
  newDrawing: () => void;
  bend: () => void;
  open: () => void;
  launch: (name: ExampleName) => void;
  resume?: () => void;
  drop: (file: File) => void;
  copies: LocalCopy[];
  load: (copy: LocalCopy) => void;
  remove: (copy: LocalCopy) => void;
};
const gallery = [
  ...catalog.map(([name, group, hint]) => ({ name, group, hint, dimension: "2D" as const })),
  ...volumeCatalog
    .filter(([name]) => name !== "Blank volume")
    .map(([name, group, hint]) => ({ name, group, hint, dimension: "3D" as const })),
];
const featured = [
  ...flagships.keys(),
  "Heat capacity race",
  "Reactive screen",
  "Fabry-Perot cavity",
  "Serpentine heater",
  "Defect lattice",
  "Heat pulses",
  "Drifting plume",
  "Thermal vias",
  "Directional coupler",
  "Dielectric bowtie",
  "Bragg reflector",
  "Twin bead capacitor",
  "Self-heating microbridge",
  "Insulated microheater",
  "Diffusion relay",
];
const priority = new Map(featured.map((name, index) => [name, index]));
const topics = [...new Set(gallery.map((model) => model.group))].sort();

export function Home({ bend, newDrawing, open, launch, resume, drop, copies, load, remove }: Props) {
  const [canResumeVolume] = useState(() => !!recoverVolume());
  const [hasVolume] = useState(() => {
    try {
      return !!sessionStorage.getItem("ofem-volume");
    } catch {
      return false;
    }
  });
  const [over, setOver] = useState(false);
  const [query, search] = useState("");
  const [dimension, setDimension] = useState("All");
  const [topic, setTopic] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/);
  const browsing = !query.trim() && !topic && dimension === "All";
  const visible = gallery.filter((model) => {
    const text = [model.name, model.group, model.hint, model.dimension, captions[model.name], flagships.has(model.name) ? "flagship" : ""].join(" ").toLowerCase();
    return (
      (dimension === "All" || dimension === model.dimension) &&
      (!topic || topic === model.group) &&
      terms.every((term) => text.includes(term))
    );
  });
  if (browsing)
    visible.sort((a, b) => (priority.get(a.name) ?? featured.length) - (priority.get(b.name) ?? featured.length));
  function volume(name: string) {
    const url = "/?volume&example=" + encodeURIComponent(name);
    if (resume || hasVolume) window.open(url, "_blank", "noopener");
    else location.assign(url);
  }
  return (
    <div
      className="home"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files[0]) drop(e.dataTransfer.files[0]);
      }}
    >
      {over && <div className="drop-zone">Drop an .ofem file to open</div>}
      <div className="home-layout">
        <aside className="start">
          <h1>Workspace</h1>
          <button className="primary" onClick={newDrawing}>
            <Plus />
            New 2D drawing
          </button>
          <button onClick={() => volume("Blank volume")}>
            <Box />
            New 3D model
          </button>
          <button onClick={open}>
            <FolderOpen />
            Open project
          </button>
          <Devices bend={bend} />
          {canResumeVolume && !resume && (
            <button onClick={() => location.assign("/?volume")}>
              <History />
              Resume 3D draft
            </button>
          )}
          {resume ? (
            <button onClick={resume}>
              <PanelsTopLeft />
              Return to editor
            </button>
          ) : (
            <p className="drop-hint">Or drop an .ofem file here.</p>
          )}
          {!!copies.length && (
            <h4>
              <History />
              Saved in this browser
            </h4>
          )}

          {copies.map((copy) => (
            <div key={copy.id} className="local-row">
              <button onClick={() => load(copy)} title={copy.model.name}>
                <FileBox />
                <span>
                  {copy.model.name || "Untitled"}
                  <small>
                    {new Date(copy.date).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </small>
                </span>
              </button>
              <button title="Remove local copy" onClick={() => remove(copy)}>
                <Trash2 />
              </button>
            </div>
          ))}
        </aside>
        <section className="discover">
          <div className="spread">
            <h2>Explore examples</h2>
            <span role="status">
              {visible.length} {visible.length === 1 ? "model" : "models"}
            </span>
          </div>
          <div className="categories">
            <label className="example-search">
              <Search />
              <input
                type="search"
                aria-label="Search examples"
                placeholder="Search examples"
                value={query}
                onChange={(event) => search(event.target.value)}
              />
            </label>
            {["All", "2D", "3D"].map((value) => (
              <button key={value} aria-pressed={dimension === value} onClick={() => setDimension(value)}>
                {value}
              </button>
            ))}
            <Options label="Physics topic" value={topic} onPick={(nextValue) => setTopic(nextValue)}>
              <option value="">All physics</option>
              {topics.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </Options>
          </div>
          {!visible.length && (
            <div>
              No matching examples.{" "}
              <button
                onClick={() => {
                  search("");
                  setTopic("");
                  setDimension("All");
                }}
              >
                Clear filters
              </button>
            </div>
          )}
          <div className="home-grid">
            {visible.map(({ name, group, hint, dimension }) => (
              <button className="model" key={name} onClick={() => (dimension === "2D" ? launch(name) : volume(name))}>
                <img loading="lazy" src={previews[name]} alt="" />
                <span className="caption">
                  {dimension} · {group}
                </span>
                <strong>
                  {name}
                  <ArrowUpRight />
                </strong>
                <span>{hint}</span>
              </button>
            ))}
          </div>
          <p>Computed previews · Each field uses its own color range</p>
        </section>
      </div>
    </div>
  );
}
