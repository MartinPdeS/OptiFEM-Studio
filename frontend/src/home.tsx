import { Benchmark, exampleTopics } from "./gallery";
import { flagships } from "./flagships";
import { recoverVolume } from "./recovery";
import { Options } from "./options";
import { Devices } from "./devices";
import { useState } from "react";
import { Box, Search, Shapes, FolderOpen, History, Trash2, ArrowUpRight, PanelsTopLeft, FileBox } from "lucide-react";
import { volumeCatalog } from "./solid";
import { catalog, ExampleName } from "./catalog";
import { captions, previews } from "./examplePreviews";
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
  "Split-ring metamaterial",
  "Thermal cloak",
  "Octagonal holey fiber",
  "Asymmetric metasurface",
  "Cylinder wake",
  "Thermal concentrator",
  "Fishnet metamaterial",
  "SSH waveguide chain",
  "Crossed bilayer grating",
  "Photonic crystal woodpile",
  "Quadrupole electrodes",
  "Pin-fin heat sink",
  "Photonic crystal slab",
  ...flagships.keys(),
  "Photonic crystal channel",
  "Photonic crystal vacancy",
  "Via array",
  "Annular microheater",
  "Dielectric pillar grating",
  "Concentric capacitor",
  "Fuse link",
  "Absorbing window",
  "Particle flow cell",
  "Turbulent channel",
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
const topics = [...new Set(gallery.flatMap(({ name, group }) => exampleTopics(name, group)))].sort();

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
  const terms = query.toLowerCase().trim().replace(/meta[ -]+material/g, "metamaterial").split(/\s+/);
  const visible = gallery.filter((model) => {
    const categories = exampleTopics(model.name, model.group);
    const text = [model.name, ...categories, model.hint, model.dimension, captions[model.name], flagships.has(model.name) ? "flagship" : ""].join(" ").toLowerCase();
    return (
      (dimension === "All" || dimension === model.dimension) &&
      (!topic || categories.includes(topic)) &&
      terms.every((term) => text.includes(term))
    );
  });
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
        <section className="home-start" aria-label="Start a project">
          <button className="home-create" aria-label="New 2D drawing" data-dimension="2D" onClick={newDrawing}>
            <Shapes />
            <strong>New 2D drawing</strong>
            <span>Cross sections and planar fields</span>
            <svg className="home-diagram" aria-hidden="true" viewBox="0 0 220 160">
              <defs>
                <radialGradient id="fiber-mode">
                  <stop stopColor="#faffd7" />
                  <stop offset=".19" stopColor="#67fcff" />
                  <stop offset=".5" stopColor="#14aaf5" stopOpacity=".6" />
                  <stop offset="1" stopColor="#0076f2" stopOpacity="0" />
                </radialGradient>
                <g id="fiber-sector">
                  <path d="M0 0 22 0 11 19.05Z M22 0 33 19.05 11 19.05 22 38.1 33 19.05 44 0H22
                     M44 0 55 19.05 33 19.05 44 38.1 22 38.1 33 57.15 44 38.1 55 19.05 66 0H44
                     M66 0 55 19.05 71 16 44 38.1 60 41 33 57.15 48 55" strokeOpacity=".53" strokeWidth=".8" />
                  {[[22,0],[44,0],[33,19.05],[66,0],[55,19.05],[44,38.1]].map(([x,y])=>(
                    <circle key={x} cx={x} cy={y} r={x===66?6:7} fill="var(--area)" strokeWidth="1.1" />
                  ))}
                </g>
              </defs>
              <g transform="translate(121 80) rotate(15)" fill="none" stroke="currentColor">
                <circle r="77" fill="currentColor" fillOpacity=".08" />
                <circle r="87" strokeDasharray="3 5" strokeOpacity=".55" />
                <path d="M-108 0H108 M0 -107V107" strokeDasharray="5 4" strokeOpacity=".4"/>
                {Array.from({length:6},(_,i)=><use key={i} href="#fiber-sector" transform={"rotate("+60*i+")"}/>)}
                <circle r="23" fill="url(#fiber-mode)" stroke="none" />
              </g>
            </svg>
          </button>
          <button className="home-create" aria-label="New 3D model" data-dimension="3D" onClick={() => volume("Blank volume")}>
            <Box />
            <strong>New 3D model</strong>
            <span>Solids, surfaces and volumes</span>
            <svg className="home-diagram" aria-hidden="true" viewBox="0 0 220 160">
              <defs>
                <linearGradient id="fin-face" x2="0" y2="1">
                  <stop stopColor="#f58a39" stopOpacity=".82"/>
                  <stop offset="1" stopColor="#73322b"/>
                </linearGradient>
                <pattern id="fin-mesh" width="17" height="17" patternUnits="userSpaceOnUse">
                  <path d="M0 17V0H17L0 17" fill="none" stroke="currentColor" strokeOpacity=".56" strokeWidth=".7" />
                </pattern>
                <g id="cooling-fin" strokeWidth=".85">
                  <path d="M0 0 78 -36 86 -32 8 4Z" fill="#ffd093"/>
                  <path d="M0 0 8 4V55L0 51Z" fill="#943f24"/>
                  <g transform="matrix(1 -.46154 0 1 8 4)">
                    <rect width="78" height="51" fill="url(#fin-face)"/>
                    <rect width="78" height="51" fill="url(#fin-mesh)"/>
                  </g>
                </g>
              </defs>
              <g stroke="currentColor" strokeLinejoin="round" fill="none">
                <path d="M3 102 110 156 218 106 111 52Z M3 102V35L111 -15 218 39V106 M110 156V89L3 35 M110 89 218 39" strokeDasharray="4 4" strokeOpacity=".44"/>
                <path d="M25 92 116 50 202 93 111 135Z" fill="#9d4929"/>
                <path d="M25 92 111 135V146L25 103Z" fill="#803826"/>
                <path d="M111 135 202 93V104L111 146Z" fill="#b85c2b"/>
                {Array.from({length:6},(_,i)=><use key={i} href="#cooling-fin" x={36+14*i} y={40+7*i}/>)}
              </g>
            </svg>
          </button>
          <div className="home-actions">
            <button onClick={open} title="Open a project or drop an .ofem file here">
              <FolderOpen /> Open project
            </button>
            <Devices bend={bend} />
          </div>
        </section>
        {(canResumeVolume || resume || copies.length>0) && <section className="home-recents" aria-label="Recent projects">
          {canResumeVolume && !resume && (
            <button onClick={() => location.assign("/?volume")}>
              <History />
              Resume 3D draft
            </button>
          )}
          {resume && (
            <button onClick={resume}>
              <PanelsTopLeft />
              Return to editor
            </button>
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
        </section>}
        <section className="discover">
          <div className="home-tools">
            <h1>Examples <span role="status" aria-label={visible.length+(visible.length===1?" model":" models")}>{visible.length}</span></h1>
            <div className="dimension-filter" role="group" aria-label="Model dimension">
              {["All", "2D", "3D"].map((value) => (
                <button key={value} data-dimension={value} aria-pressed={dimension === value} onClick={() => setDimension(value)}>
                  {value === "2D" ? <Shapes /> : value === "3D" ? <Box /> : null}
                  {value}
                </button>
              ))}
            </div>
            <label className="example-search">
              <Search />
              <input
                type="search"
                aria-label="Search examples"
                placeholder="Search"
                value={query}
                onChange={(event) => search(event.target.value)}
              />
            </label>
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
              <div className="example-entry" key={name}>
              <button className="model" data-dimension={dimension} onClick={() => (dimension === "2D" ? launch(name) : volume(name))}>
                <img loading="lazy" src={previews[name]} alt={captions[name]} title={captions[name]} />
                <span className="caption">
                  <b>{dimension === "2D" ? <Shapes /> : <Box />}{dimension}</b>{group}
                </span>
                <strong>
                  {name}
                  <ArrowUpRight />
                </strong>
                <span>{hint}</span>
              </button>
              <Benchmark name={name}/>
            </div>
            ))}
          </div>
          <p>Computed previews · Each field uses its own color range</p>
        </section>
      </div>
    </div>
  );
}
