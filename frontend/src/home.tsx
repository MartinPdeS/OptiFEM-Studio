import { collections, familyOf, highlights, physicsLabel, type Collection } from "./collections";
import { exampleData } from "./exampleData";
import type { MouseEvent } from "react";
import { Showcases } from "./Showcases";
import { GalleryFilters, GallerySearch } from "../vendor/scientific-studio/components";
import {MyExamples} from "./PersonalExamples";
import { StudyBuilder, studyPrefix } from "./StudyBuilder";
import { studyExamples, starterFromURL } from "./studyExamples";
import { importStudyYaml, readPlan, type Plan, type Source } from "./studyPlan";
import { ExperimentPreview } from "./ExperimentPreview";
import { benchmarks, Benchmark, exampleTopics, useLibrary } from "./gallery";
import { flagships } from "./flagships";
import { recoverVolume } from "./recovery";
import { Options } from "./options";
import { Devices, useExperiments } from "./devices";
import { useEffect, useState, useLayoutEffect, useRef } from "react";
import {
  FlaskConical,
  Box,
  Shapes,
  FolderOpen,
  FileUp,
  History,
  Trash2,
  ArrowUpRight,
  PanelsTopLeft,
  FileBox,
} from "lucide-react";
import { volumeCatalog } from "./solid";
import { catalog, ExampleName } from "./catalog";
import { captions } from "./examplePreviews";
import { Project } from "./model";

export type LocalCopy = { id: string; model: Project; date: number };
type Props = {
  createProject: import("./TemplateButton").CreateProject;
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
const useDemoGallery = DEMO_TESTS ? useExperiments : () => undefined;

const starters = studyExamples.map((study) => ({
  ...(study.id==="adjoint-splitter"?{dimension:"2D",group:"Photonics"}:gallery.find((item) => item.name === study.model)!),
  ...study,
  samples: study.strategy || study.method === "Monte Carlo" ? study.draws : study.axes.reduce((n, axis) => n * axis.count, 1),
}));

const featured = [
  "Electromagnetic loudspeaker",
  "Coaxial magnetic gear",
  "Regenerative brake dynamometer",
  "Wireless charging coupler",
  "Taipei-inspired tuned mass tower",
  "Adaptive telescope mirror",
  "Ada robotic hand",
  "Stellarator blanket cooling",
  "Motorcycle wind tunnel",
  "DDR5 server heatsink",
  "Webb mirror thermal drift",
  "Raspberry Pi 5 cooler study",
  "Antonius violin plate",
  "Rover motor board trace",
  "Eight-core fiber ring",
  "Terahertz cross resonator",
  "Slotted DC busbar",
  "Dual-slot refractometer",
  "Coplanar signal launch",
  "SiC traction inverter module",
  "Pin-fin microchannel cold plate",
  "Multilayer ceramic chip capacitor",
  "Three-port junction",
  "Turning microchannel",
  "Microwave post filter",
  "DC conductivity cell",
  "Multimode nitride bus",
  "Staggered DC via chain",
  "Twin-lead cable",
  "Compression twist coupling",
  "Double diamond flexure",
  "MEMS pressure switch",
  "Split-ring metamaterial",
  "Thermal cloak",
  "Bonded laser interface",
  "DC strain gauge bridge",
  "Sandwich radome panel",
  "Laser-trimmed DC resistor",
  "Telecom window coating",
  "Octagonal holey fiber",
  "Asymmetric metasurface",
  "Lid-driven cavity",
  "Reinforced trim tab",
  "Cylinder wake",
  "Thermal concentrator",
  "300 GHz grating mirror",
  "Tunable air-gap filter",
  "SSH waveguide chain",
  "Crossed bilayer grating",
  "Photonic crystal woodpile",
  "Quadrupole electrodes",
  "Pin-fin heat sink",
  "Photonic crystal slab",
  ...[...flagships.keys()].filter(name=>name!=="Motorcycle wind tunnel"),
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
const highlightOrder = [...highlights.keys()];
const badges = new Map(exampleData.map(entry => {
  const model = entry.model as {analysis?: {kind: string}};
  const kind = model.analysis?.kind;
  const badge = kind && ["axialStage", "pmDrive", "windDrive", "fluxgear", "recuperator", "tunedtower", "voicecoil"].includes(kind) ? "Moving assembly"
    : entry.motion === "timeline" ? "Time playback" : "";
  return [entry.name, badge];
}));
const priority = new Map([...new Set(featured)].map((name, index) => [name, index]));
const topics = [...new Set(gallery.flatMap(({ name, group }) => exampleTopics(name, group)))].sort();

export function Home({
  createProject,
  bend,
  newDrawing,
  open,
  launch,
  resume,
  drop,
  copies,
  load,
  remove,
}: Props) {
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

  const lessons:Record<string,string> = {
    "Step-index fiber":"Find the guided mode and change the core size.",
    "Melting fuse film":"Play the first 100 ns of heating in a 3D conductor.",
    "Cylinder wake":"Watch vortices form behind an obstacle.",
    "Tracer capture wall":"Change how much tracer a surface absorbs.",
    "Thermal cloak":"Investigate how heat flows around an inclusion.",
    "Turbulent cooling plate":"Compare the wall and outlet temperatures."
  };
  const lab = useDemoGallery();
  const params = new URLSearchParams(location.search);
  const galleryTab = params.get("gallery")?.toUpperCase();
  const [dimension, setDimension] = useState(
    params.has("experiment") ||
      params.has("study") ||
      ["studies", "experiments"].includes(params.get("gallery") ?? "")
      ? "Studies"
      : galleryTab === "2D" || galleryTab === "3D"
        ? galleryTab
        : "All",
  );
  const [collection, setCollection] = useState<Collection>(
    collections.find(item => item.toUpperCase() === galleryTab) ??
    (galleryTab || dimension !== "All" ? "All examples" : "Highlights"),
  );
  const [choices, chooseVariant] = useState<Record<string, string>>({});
  const home = useRef<HTMLDivElement>(null),
    scroll = useRef(0),
    last = useRef("");
  useLayoutEffect(() => {
    if (!lab?.active && home.current) {
      home.current.scrollTop = scroll.current;
      if (last.current) home.current.querySelector<HTMLElement>(last.current)?.focus({ preventScroll: true });
    }
  }, [lab?.active]);
  function filterDimension(value: string, next: Collection = "All examples") {
    setCollection(next);
    const target = new URL(location.href);
    if (value !== "All") target.searchParams.set("gallery", value.toLowerCase());
    else if (next !== "Highlights") target.searchParams.set("gallery", next === "All examples" ? "all" : next.toLowerCase());
    else target.searchParams.delete("gallery");
    history.replaceState(history.state, "", target);
    setDimension(value);
    if (topic.startsWith("method:")) setTopic("");
  }
  const [topic, setTopic] = useState(galleryTab==="HARDWARE" ? "Real-world engineering" : galleryTab==="CAD" ? "Engineering CAD" : "");
  const library = useLibrary(dimension !== "Studies", topic==="Engineering CAD");
  useLayoutEffect(()=>{
    if (topic==="Real-world engineering" || topic==="Engineering CAD") home.current?.querySelector(".discover")?.scrollIntoView();
  },[topic]);
  const browsing = !library.only && !query.trim() && !topic && dimension === "All";
  const active = browsing ? collection : "All examples";
  const guided = active === "Learn";
  const showStudies = dimension === "Studies" || (dimension === "All" && (library.only || !!query.trim()));
  const method = topic.startsWith("method:") ? topic.slice(7) : "";
  const terms = query
    .toLowerCase()
    .trim()
    .replace(/meta[ -]+material/g, "metamaterial")
    .split(/\s+/);
  const topicCounts = new Map<string, number>();
  function matchesTopic(categories: string[]) {
    for (const category of ["", ...categories]) {
      topicCounts.set(category, (topicCounts.get(category) ?? 0) + 1);
    }
    return !topic || !!method || categories.includes(topic);
  }
  useLayoutEffect(() => {
    const container = home.current;
    const section = container?.querySelector(".discover");
    if (!container || !section) return;
    const offset = section.getBoundingClientRect().top - container.getBoundingClientRect().top;
    if (offset < 0) container.scrollTop += offset;
  }, [dimension, topic, query, active, library.only, library.list]);

  const visible = gallery.filter((model) => {
    if (!library.accepts(model.name)) return false;

    const categories = exampleTopics(model.name, model.group);
    const text = [
      model.name, model.group, familyOf.get(model.name), badges.get(model.name),
      ...categories,
      model.hint,
      model.dimension,
      captions[model.name],
      flagships.has(model.name) ? "flagship" : "",
    ]
      .join(" ")
      .toLowerCase();
    return (
      (dimension === "All" || dimension === model.dimension) &&
      terms.every((term) => text.includes(term)) &&
      matchesTopic(categories) &&
      (active === "Highlights" ? highlights.has(model.name)
        : guided ? !!lessons[model.name]
        : active === "Benchmarks" ? Object.hasOwn(benchmarks, model.name)
        : active === "Engineering" ? categories.includes("Real-world engineering") ||
            highlights.has(model.name) || flagships.has(model.name) || familyOf.has(model.name)
        : true)
    );
  });
  visible.sort(
    (a, b) => library.compare(a.name,b.name,physicsLabel(a.group),physicsLabel(b.group)) ||
      (active === "Highlights" ? highlightOrder.indexOf(a.name) - highlightOrder.indexOf(b.name) : 0) ||
      (priority.get(a.name) ?? featured.length) - (priority.get(b.name) ?? featured.length),
  );
  // Keep search, filters, favorites and list view flat so every match can be opened directly.
  const fold = browsing && !library.list && (active === "All examples" || active === "Engineering");
  const groups = new Map<string, typeof visible>();
  for (const model of visible) {
    const key = (fold && familyOf.get(model.name)) || model.name;
    const variants = groups.get(key);
    if (variants) variants.push(model);
    else groups.set(key, [model]);
  }
  const studies = (showStudies ? starters : []).filter(
    (study) => library.accepts(study.name) &&
      (dimension === "All" || dimension === "Studies") &&
      terms.every((term) =>
        [
          study.name,
          ...(dimension === "Studies"
            ? [
                study.model,
                study.metric,
                ...(study.monitors ?? []),
                ...study.axes.map((axis) => axis.key),
                ...exampleTopics(study.model, study.group),
              ]
            : []),
          study.group, physicsLabel(study.group),
          study.method,
          study.hint,
          study.dimension,
          "study",
        ]
          .join(" ")
          .toLowerCase()
          .includes(term),
      ) && matchesTopic(exampleTopics(study.model, study.group)) && (!method || study.method === method),
  );
  studies.sort((a,b)=>library.compare(a.name,b.name,a.group,b.group));
  const experiments = (library.only || !showStudies?[]:lab?.entries ?? []).filter((entry) => {
    const categories = exampleTopics(entry.name, entry.group);
    const text = [
      entry.name,
      entry.category,
      ...categories,
      entry.hint,
      "experiment study",
      entry.id.startsWith("flagship-") ? "flagship" : "",
    ]
      .join(" ")
      .toLowerCase();
    return (
      (dimension === "All" || dimension === "Studies") &&
      terms.every((term) => text.includes(term)) &&
      matchesTopic(categories) && !method
    );
  });
  const [saved, refresh] = useState<{ key: string; plan: Plan }[]>([]);
  const [builder, openBuilder] = useState<
    { source: Source; initial?: Plan; storageKey?: string } | undefined
  >(starterFromURL);
  useEffect(() => {
    if (!DEMO_TESTS && (params.has("experiment") || params.get("gallery") === "experiments")) {
      history.replaceState(null, "", "/?gallery=studies");
    }
    const restore = () => openBuilder(starterFromURL());
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  function openStudy(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    history.pushState({ fromGallery: true }, "", event.currentTarget.href);
    openBuilder(starterFromURL());
  }
  const [studyError, warn] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function reload() {
      const all: { key: string; plan: Plan }[] = [];
      try {
        for (const key of Object.keys(localStorage).filter((k) => k.startsWith(studyPrefix))) {
          try {
            const text = localStorage.getItem(key)!;
            if (!DEMO_TESTS && JSON.parse(text)?.source?.format === "preset") continue;
            const plan = readPlan(text, lab?.catalog);
            all.push({ key, plan });
          } catch {
            if (!DEMO_TESTS || lab?.catalog)
              warn("A study could not be opened. Its saved data is still in this browser.");
          }
        }
      } catch {
        warn("Browser storage unavailable. Export studies to files instead.");
      }
      refresh(all);
    }
    reload();
    window.addEventListener("storage", reload);
    window.addEventListener("study-saved", reload);
    return () => {
      window.removeEventListener("storage", reload);
      window.removeEventListener("study-saved", reload);
    };
  }, [lab?.catalog]);
  const matchingSaved = saved.filter(
    ({ plan }) => showStudies && !library.only &&
      (dimension === "Studies" || dimension === "All") &&
      terms.every((t) =>
        [plan.title, plan.source.name, plan.method, plan.metric].join(" ").toLowerCase().includes(t),
      ),
  );
  const personal = matchingSaved.filter(({ plan }) => method ? plan.method === method : !topic);
  const [personalCount,setPersonalCount]=useState(0);
  const count = (active === "All examples" && !topic && !library.only ? personalCount : 0) + visible.length + studies.length + experiments.length + personal.length;
  const allCount = (topicCounts.get("") ?? 0) + matchingSaved.length + (!library.only ? personalCount : 0);
  const filters = Array.from(new Set([...topics, ...(lab?.entries ?? []).map((e) => e.group)])).sort();
  function volume(name: string) {
    const url = "/?volume&example=" + encodeURIComponent(name);
    if (resume || hasVolume) window.open(url, "_blank", "noopener");
    else location.assign(url);
  }
  if (DEMO_TESTS && lab?.active) return <Devices lab={lab} createProject={createProject} bend={bend} />;
  return (
    <div
      ref={home}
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
        <div className="welcome"><h1>Start a project</h1><span>Choose a workspace or open a saved file.</span></div>
        <section className="home-start" aria-label="Start a project">
          <button
            className="home-create"
            aria-label="New 2D drawing"
            data-dimension="2D"
            onClick={newDrawing}
          >
            <Shapes />
            <strong>New 2D drawing</strong>
            <span>Draw a cross section</span>
            <svg className="home-diagram" aria-hidden="true" viewBox="0 0 220 160">
              <defs>
                <radialGradient id="fiber-mode">
                  <stop stopColor="#faffd7" />
                  <stop offset=".19" stopColor="#67fcff" />
                  <stop offset=".5" stopColor="#14aaf5" stopOpacity=".6" />
                  <stop offset="1" stopColor="#0076f2" stopOpacity="0" />
                </radialGradient>
                <g id="fiber-sector">
                  <path
                    d="M0 0 22 0 11 19.05Z M22 0 33 19.05 11 19.05 22 38.1 33 19.05 44 0H22
                     M44 0 55 19.05 33 19.05 44 38.1 22 38.1 33 57.15 44 38.1 55 19.05 66 0H44
                     M66 0 55 19.05 71 16 44 38.1 60 41 33 57.15 48 55"
                    strokeOpacity=".53"
                    strokeWidth=".8"
                  />
                  {[
                    [22, 0],
                    [44, 0],
                    [33, 19.05],
                    [66, 0],
                    [55, 19.05],
                    [44, 38.1],
                  ].map(([x, y]) => (
                    <circle key={x} cx={x} cy={y} r={x === 66 ? 6 : 7} fill="var(--area)" strokeWidth="1.1" />
                  ))}
                </g>
              </defs>
              <g transform="translate(121 80) rotate(15)" fill="none" stroke="currentColor">
                <circle r="77" fill="currentColor" fillOpacity=".08" />
                <circle r="87" strokeDasharray="3 5" strokeOpacity=".55" />
                <path d="M-108 0H108 M0 -107V107" strokeDasharray="5 4" strokeOpacity=".4" />
                {Array.from({ length: 6 }, (_, i) => (
                  <use key={i} href="#fiber-sector" transform={"rotate(" + 60 * i + ")"} />
                ))}
                <circle r="23" fill="url(#fiber-mode)" stroke="none" />
              </g>
            </svg>
          </button>
          <button
            className="home-create"
            aria-label="New 3D model"
            data-dimension="3D"
            onClick={() => volume("Blank volume")}
          >
            <Box />
            <strong>New 3D model</strong>
            <span>Build or import solids</span>
            <svg className="home-diagram" aria-hidden="true" viewBox="0 0 220 160">
              <defs>
                <linearGradient id="fin-face" x2="0" y2="1">
                  <stop stopColor="#f58a39" stopOpacity=".82" />
                  <stop offset="1" stopColor="#73322b" />
                </linearGradient>
                <pattern id="fin-mesh" width="17" height="17" patternUnits="userSpaceOnUse">
                  <path
                    d="M0 17V0H17L0 17"
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity=".56"
                    strokeWidth=".7"
                  />
                </pattern>
                <g id="cooling-fin" strokeWidth=".85">
                  <path d="M0 0 78 -36 86 -32 8 4Z" fill="#ffd093" />
                  <path d="M0 0 8 4V55L0 51Z" fill="#943f24" />
                  <g transform="matrix(1 -.46154 0 1 8 4)">
                    <rect width="78" height="51" fill="url(#fin-face)" />
                    <rect width="78" height="51" fill="url(#fin-mesh)" />
                  </g>
                </g>
              </defs>
              <g stroke="currentColor" strokeLinejoin="round" fill="none">
                <path
                  d="M3 102 110 156 218 106 111 52Z M3 102V35L111 -15 218 39V106 M110 156V89L3 35 M110 89 218 39"
                  strokeDasharray="4 4"
                  strokeOpacity=".44"
                />
                <path d="M25 92 116 50 202 93 111 135Z" fill="#9d4929" />
                <path d="M25 92 111 135V146L25 103Z" fill="#803826" />
                <path d="M111 135 202 93V104L111 146Z" fill="#b85c2b" />
                {Array.from({ length: 6 }, (_, i) => (
                  <use key={i} href="#cooling-fin" x={36 + 14 * i} y={40 + 7 * i} />
                ))}
              </g>
            </svg>
          </button>
          <button
            className="home-create"
            aria-label="Browse studies"
            data-dimension="Studies"
            onClick={() => {
              search("");
              setTopic("");
              filterDimension("Studies");
              home.current
                ?.querySelector<HTMLButtonElement>('.dimension-filter [data-dimension="Studies"]')
                ?.focus({ preventScroll: true });
              home.current?.querySelector(".discover")?.scrollIntoView();
            }}
          >
            <FlaskConical />
            <strong>Browse studies</strong>
            <span>Compare designs</span>
            <svg className="home-diagram" aria-hidden="true" viewBox="0 0 220 160">
              <defs>
                <linearGradient id="sweep-area" x2="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".55" />
                  <stop offset="1" stopColor="currentColor" stopOpacity=".02" />
                </linearGradient>
              </defs>
              <g stroke="currentColor" fill="none">
                <path d="M22 18V137H204" strokeOpacity=".7" />
                <path
                  d="M22 47H204M22 77H204M22 107H204M67 18V137M112 18V137M157 18V137"
                  strokeDasharray="3 5"
                  strokeOpacity=".38"
                />
                <path
                  d="M22 126C82 126 80 28 126 28S159 103 202 103V137H22Z"
                  stroke="none"
                  fill="url(#sweep-area)"
                />
                <path d="M22 126C82 126 80 28 126 28S159 103 202 103" strokeWidth="3" />
                {[
                  [22, 126],
                  [52, 116],
                  [78, 79],
                  [100, 43],
                  [126, 28],
                  [150, 43],
                  [174, 87],
                  [202, 103],
                ].map(([x, y]) => (
                  <circle key={x} cx={x} cy={y} r="5" fill="var(--panel)" strokeWidth="3" />
                ))}
              </g>
            </svg>
          </button>
          <div className="home-actions">
            {dimension === "Studies" && <button onClick={() => window.open("/?design=material", "_blank", "noopener")}
              title="Optimize a material distribution or fit measurements">
              <FlaskConical /> Material design
            </button>}
            <button onClick={open} title="Open a project or drop an .ofem file here">
              <FolderOpen /> Open project
            </button>
            <button onClick={() => input.current?.click()} title="Import a study (.ofstudy, .yaml or .yml)">
              <FileUp /> Import study
            </button>
            <input
              ref={input}
              hidden
              type="file"
              accept=".ofstudy,.yaml,.yml"
              aria-label="Import study file"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                try {
                  if (file.size > 4000000) throw Error("Study exceeds 4 MB.");
                  const plan = (/\.ya?ml$/i.test(file.name) ? importStudyYaml : readPlan)(await file.text(), lab?.catalog);
                  openBuilder({ source: plan.source, initial: plan });
                  warn("");
                } catch (e) {
                  warn((e as Error).message);
                }
              }}
            />
          </div>
        </section>
        {studyError && <p role="alert">{studyError}</p>}
        {(canResumeVolume || resume || copies.length > 0) && (
          <section className="home-recents" aria-label="Recent projects">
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
          </section>
        )}
        {builder && (
          <StudyBuilder
            {...builder}
            catalog={lab?.catalog}
            close={() => {
              if (history.state?.fromGallery) history.back();
              else {
                if (params.has("study")) history.replaceState(null, "", "/?gallery=studies");
                openBuilder(undefined);
              }
            }}
            apply={createProject}
          />
        )}
        <Showcases hardware={()=>{
          search("");
          filterDimension("All");
          setTopic("Real-world engineering");
          history.replaceState(history.state,"","?gallery=hardware");
          home.current?.querySelector(".discover")?.scrollIntoView();
        }} open={(name,isVolume)=>isVolume?volume(name):launch(name)} />
        <section className="discover">
          <div className="collections" role="group" aria-label="Example collections">
            {collections.map(item => (
              <button key={item} aria-pressed={dimension !== "Studies" && active === item}
                title={item === "Learn" ? "First simulations" : undefined}
                onClick={() => {
                  library.reset();
                  search("");
                  setTopic("");
                  filterDimension("All", item);
                }}>{item}</button>
            ))}
          </div>
          <div className="home-tools">
            <h1>
              Gallery{" "}
              <span role="status" aria-label={count + (count === 1 ? " result" : " results")}>
                {count}
              </span>
            </h1>
            <div className="dimension-filter" role="group" aria-label="Model dimension">
              <GalleryFilters choices={["All","2D","3D","Studies"]} value={active === "All examples" ? dimension : ""}
                select={value=>filterDimension(value)}/>
            </div>
            <GallerySearch value={query} search={search}
              title={dimension==="Studies"?"Search by model, input or monitor":"Search examples"}/>
            {dimension === "Studies" ? (
              <select
                aria-label="Study filter"
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
              >
                <option value="">All studies</option>
                <optgroup label="Method">
                  {Array.from(new Set([...starters.map((s) => s.method), ...saved.map((s) => s.plan.method)]))
                    .sort()
                    .map((m) => (
                      <option key={m} value={"method:" + m}>
                        {m}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Physics">
                  {filters
                    .filter(
                      (t) =>
                        t === topic ||
                        starters.some((s) => exampleTopics(s.model, s.group).includes(t)) ||
                        lab?.entries.some((s) => exampleTopics(s.name, s.group).includes(t)),
                    )
                    .map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                </optgroup>
              </select>
            ) : (
              <Options className="compact-topics" label="Physics topic" value={topic} onPick={(nextValue) => setTopic(nextValue)}>
                <option value="">All physics</option>
                {filters.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </Options>
            )}
          </div>
          <div className="catalog-layout">
            <aside className="physics-topics" aria-label="Filter by physics">
              <h2>{active === "All examples" ? "Physics" : "Browse all by physics"}</h2>
              {["", "Real-world engineering", "Engineering CAD", ...filters.filter(t=>t!=="Real-world engineering" && t!=="Engineering CAD")].map((value) => (
                <button key={value} aria-pressed={active === "All examples" && topic === value}
                  disabled={!!value && value !== topic && !topicCounts.has(value)}
                  onClick={() => {
                    if (active !== "All examples") filterDimension("All");
                    setTopic(value);
                    if(value==="Real-world engineering" || value==="Engineering CAD" || galleryTab==="HARDWARE" || galleryTab==="CAD"){
                      const target=new URL(location.href);
                      if(value==="Real-world engineering" && dimension==="All") target.searchParams.set("gallery","hardware");
                      else if(value==="Engineering CAD" && dimension==="All") target.searchParams.set("gallery","cad");
                      else target.searchParams.delete("gallery");
                      history.replaceState(history.state,"",target);
                    }
                  }}>
                  {value || "All physics"}
                  <span>{value ? topicCounts.get(value) ?? 0 : allCount}</span>
                </button>
              ))}
            </aside>
            <div className="catalog-results">
          {DEMO_TESTS && lab && (dimension === "Studies" || dimension === "All") && !lab.catalog && (
            <div role="status">
              {lab.failed ? (
                <button onClick={lab.reload}>Retry loading experiments</button>
              ) : (
                "Loading experiments…"
              )}
            </div>
          )}
          {library.tools}
          {active === "All examples" && !library.only && (
            <div hidden={!!topic}>
              <MyExamples onCount={setPersonalCount} open={drop} dimension={dimension} query={query} />
            </div>
          )}
          {!count && (!DEMO_TESTS || lab?.catalog || dimension === "2D" || dimension === "3D") && (
            <div>
              No matching examples.{" "}
              <button
                onClick={() => {
                  search("");
                  setTopic("");
                  library.reset();
                  filterDimension("All");
                }}
              >
                Clear filters
              </button>
            </div>
          )}
          {personal.length > 0 && (
            <div className="study-library">
              <header>
                <strong>My studies</strong>
              </header>
              {personal.map(({ key, plan }) => (
                <div key={key} className="saved-study">
                  <div>
                    <strong>{plan.title}</strong>
                    <small>
                      {plan.source.name} · {plan.method} · {plan.metric || "First measurement"}
                    </small>
                  </div>
                  <button
                    onClick={() => openBuilder({ source: plan.source, initial: plan, storageKey: key })}
                  >
                    Open study
                  </button>
                  <button
                    aria-label={"Delete " + plan.title}
                    onClick={() => {
                      if (confirm("Delete this saved study from this browser?")) {
                        localStorage.removeItem(key);
                        refresh(saved.filter((item) => item.key !== key));
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
          )}
          {guided && <p className="lesson-hint">Open an example and press Solve. Try changing one input and compare the results.</p>}
          {active === "Benchmarks" && <p className="lesson-hint">Each link opens a related reference problem. Parameters may differ from the example.</p>}
          <div className="home-grid" data-list={library.list} data-collection={active}>
            {Array.from(groups, ([key, variants]) => {
              const {name, group, hint, dimension} = variants.find(v => v.name === choices[key]) ?? variants[0];
              const preview = library.preview(name);
              const highlight = active === "Highlights" && highlights.get(name);
              return (
                <div className="example-entry model-entry" key={key}>
                  <button
                    className="model"
                    data-dimension={dimension}
                    onClick={() => (dimension === "2D" ? launch(name) : volume(name))}
                  >
                    {preview.image}
                    {badges.get(name) && <em className="preview-badge">{badges.get(name)}</em>}
                    <span className="caption">
                      <b>
                        {dimension === "2D" ? <Shapes /> : <Box />}
                        {dimension}
                      </b>
                      {physicsLabel(group)}
                    </span>
                    <strong>
                      {name}
                      <ArrowUpRight />
                    </strong>
                    <span>{guided ? lessons[name] : highlight ?
                      <>{highlight[0]}<small className="model-scope">{highlight[1]}</small></> : hint}</span>
                    <small className="card-monitor">{preview.caption}</small>
                  </button>
                  {library.favorite(name)}
                  <Benchmark name={name} />
                  {variants.length > 1 && <label className="model-family">
                    {key} · {variants.length} models
                    <select aria-label={key} value={name}
                      onChange={event => chooseVariant({...choices, [key]: event.target.value})}>
                      {variants.map(v => <option key={v.name} value={v.name}>{v.dimension} · {v.name}</option>)}
                    </select>
                  </label>}
                  {preview.studies.map(study =>
                    <a key={study.id} className="attached-study" href={"/?study=" + study.id} onClick={openStudy}>
                      <FlaskConical />{study.plan.title}
                    </a>)}
                </div>
              );
            })}
            {studies.map(({ id, name, image, method, samples, dimension, hint, metric }) => (
              <div key={id} className="example-entry">
                {library.favorite(name)}
                <a
                  className="model study-card"
                  data-dimension="Studies"
                  href={"/?study=" + id}
                  aria-label={"Open study · " + name}
                  onClick={openStudy}
                >
                  {image && <img loading="lazy" src={image} alt={name+" · completed dashboard"} />}
                  <span className="caption">
                    <b>
                      <FlaskConical />
                      {dimension} · {method}
                    </b>
                    {samples} samples
                  </span>
                  <strong>
                    {name}
                    <ArrowUpRight />
                  </strong>
                  <span>{hint}</span>
                  <small className="card-monitor">{metric}</small>
                </a>
              </div>
            ))}
            {DEMO_TESTS &&
              lab &&
              experiments.map(({ id, name, group, category, image, hint }) => {
                return (
                  <div key={id} className="example-entry">
                    <a
                      className="model experiment-card"
                      aria-label={"Run study · " + name + " · " + category}
                      data-dimension="Studies"
                      href={"/?experiment=" + encodeURIComponent(id)}
                      onClick={(event) => {
                        if (
                          event.metaKey ||
                          event.ctrlKey ||
                          event.altKey ||
                          event.shiftKey ||
                          event.button !== 0
                        )
                          return;
                        event.preventDefault();
                        scroll.current = home.current?.scrollTop ?? 0;
                        last.current = `a[href="/?experiment=${encodeURIComponent(id)}"]`;
                        lab.choose(id);
                      }}
                    >
                      {image ? <img loading="lazy" src={image} alt="" /> : <ExperimentPreview id={id} />}
                      <span className="caption">
                        <b>
                          <FlaskConical />
                          {category}
                        </b>
                        {physicsLabel(group)}
                      </span>
                      <strong>
                        {name}
                        <ArrowUpRight />
                      </strong>
                      <span>{hint}</span>
                      <b className="run-study">Run study</b>
                    </a>
                    <button
                      className="edit-study"
                      aria-label={"Edit study · " + name}
                      onClick={() => openBuilder({ source: { format: "preset", id, name } })}
                    >
                      Edit study
                    </button>
                  </div>
                );
              })}
          </div>
          <p>Captured in Studio at the saved model settings · Color scales vary by example</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
