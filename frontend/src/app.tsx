import { openArchive, saveArchive, type SectionState, type VolumeState } from "./archive";
import { physicsKind, PhysicsMark } from "./modes";
import { VolumeStudio } from "./volume";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Sun, Moon, FolderOpen, Save, Plus, X, Keyboard, Library, House, HardDrive, Check } from "lucide-react";
import { Gallery } from "./gallery";
import { project, ExampleName, catalog, additions } from "./catalog";
import { blank, parse, Project } from "./model";
import { Modal } from "./controls";
import { Workspace } from "./workspace";
import { Preset, Study, type GuidedState } from "./presets";
import { Home, LocalCopy } from "./home";
import "./app.css";
import "./studio.css";
type Doc = Project | Study;
type Tab = { id: number; doc: Doc; dirty: boolean; local?: string; state?: SectionState; guided?: GuidedState };
const study: Study = { optifem: 1, settings: { preset: "EME cavity" } };
const label = (d: Doc) => ("format" in d ? d.name : d.settings.preset);
for (const edge of ["left", "right"]) {
  const size = Number(localStorage.getItem("optifem-" + edge));
  if (size > 150 && size < 650) document.documentElement.style.setProperty("--" + edge, size + "px");
}
function App() {
  const guidedSnapshots = useRef(new Map<number, () => GuidedState>());
  const snapshots = useRef(new Map<number, () => SectionState>());
  const [volume, openVolume] = useState<{ model: import("./solid").Volume; state: VolumeState }>();

  const [tabs, update] = useState<Tab[]>([
      { id: 1, doc: location.pathname === "/examples" ? study : blank(), dirty: false },
    ]),
    [id, focus] = useState(1);
  const [home, goHome] = useState(location.pathname === "/" && !new URLSearchParams(location.search).has("editor"));
  const visited = useRef(!home);
  const [copies, remember] = useState<LocalCopy[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("studio-copies") || "[]").filter((copy: LocalCopy) => parse(copy.model));
    } catch {
      return [];
    }
  });
  const [recover, recovered] = useState<Project[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("recovery") || "[]").map(parse);
    } catch {
      return [];
    }
  });
  const touched = useRef(false);
  useEffect(() => {
    const dirty = tabs.filter((t) => t.dirty && "format" in t.doc).map((t) => t.doc);
    if (!dirty.length && !touched.current) return;
    touched.current = true;
    try {
      localStorage.setItem("recovery", JSON.stringify([...recover, ...dirty]));
    } catch {
      show("Browser storage full");
    }
  }, [tabs, recover]);
  const [saved, mark] = useState<Doc | null>(null);
  useEffect(() => {
    function refresh(e: StorageEvent) {
      if (e.key !== "studio-copies") return;
      try {
        remember(JSON.parse(e.newValue || "[]").filter((copy: LocalCopy) => parse(copy.model)));
      } catch {
        show("Unsupported project file");
      }
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  function library(next: LocalCopy[]) {
    try {
      localStorage.setItem("studio-copies", JSON.stringify(next));
      remember(next);
      return true;
    } catch {
      show("Browser storage full");
      return false;
    }
  }
  function keep() {
    if (!("format" in active.doc)) return;
    const copy = { id: active.local ?? crypto.randomUUID(), date: Date.now(), model: active.doc };
    if (!library([copy, ...copies.filter((c) => c.id !== copy.id)])) return;
    update((ts) => ts.map((t) => (t.id === id ? { ...t, local: copy.id, dirty: false } : t)));
    mark(active.doc);
  }
  function enter() {
    visited.current = true;
    goHome(false);
  }
  const seq = useRef(1),
    input = useRef<HTMLInputElement>(null);
  const [modal, show] = useState(""),
    [light, theme] = useState(localStorage.getItem("theme") === "light");
  document.documentElement.classList.toggle("light", light);
  const active = tabs.find((t) => t.id === id)!;
  useEffect(() => {
    document.querySelector(".tabs .active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [id]);
  function launch(name: ExampleName) {
    add(name === "EME cavity" ? study : project(name));
  }
  function add(doc: Doc, local?: string, state?: SectionState, guided?: GuidedState) {
    const fresh = !visited.current;
    enter();
    if (local) {
      const existing = tabs.find((t) => t.local === local);
      if (existing) {
        focus(existing.id);
        return;
      }
    }
    if (
      fresh &&
      tabs.length === 1 &&
      !active.dirty &&
      !active.local &&
      JSON.stringify(active.doc) === JSON.stringify(blank())
    ) {
      update([{ id: ++seq.current, doc, local, state, guided, dirty: false }]);
      focus(seq.current);
      show("");
      return;
    }
    const id = ++seq.current;
    update((ts) => [...ts, { id, doc, local, state, guided, dirty: false }]);
    focus(id);
    show("");
  }
  function edit(id: number, doc: Doc, dirty = true) {
    update((ts) => ts.map((t) => (t.id === id ? { ...t, doc, dirty } : t)));
  }
  function close(t: Tab) {
    if (t.dirty && !confirm("Discard changes to " + label(t.doc) + "?")) return;
    const next = tabs.filter((x) => x !== t);
    update(next);
    if (!next.length) add(blank());
    else if (id === t.id) focus(next.at(-1)!.id);
  }
  async function save(doc: Doc) {
    try {
      await saveArchive(
        "format" in doc
          ? { kind: "section", model: doc, state: snapshots.current.get(id)!() }
          : { kind: "guided", model: doc, state: guidedSnapshots.current.get(id)!() },
        label(doc),
      );
      update((ts) => ts.map((t) => (t.id === id && t.doc === doc ? { ...t, dirty: false } : t)));
    } catch (e) {
      show((e as Error).message);
    }
  }
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (tabs.some((t) => t.dirty)) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [tabs]);
  async function open(file?: File) {
    if (!file) return;
    try {
      const archive = await openArchive(file);
      if (archive.kind === "volume") {
        if (
          visited.current &&
          !confirm("Open the volume and close all section tabs? Save any runs you want to keep first.")
        )
          return;
        openVolume(archive);
        return;
      }
      if (archive.kind === "guided") {
        const doc = archive.model;
        const info = (await (await fetch("/api/examples")).json())[doc.settings.preset];
        if (
          !info?.settings ||
          !info.symmetries.includes(doc.settings.symmetry) ||
          Object.keys(doc.settings).length !== Object.keys(info.settings).length ||
          Object.keys(info.settings).some((k) => typeof info.settings[k] !== typeof doc.settings[k])
        )
          throw Error();
        add(doc, undefined, undefined, archive.state);
      } else add(archive.model, undefined, archive.state);
    } catch {
      show("Unsupported project file");
    }
  }
  if (volume) return <VolumeStudio initial={volume} />;
  return (
    <>
      <header className="bar">
        <img src={"/assets/logo-" + (light ? "light" : "dark") + ".svg"} alt="OptiFEM" />
        {home && <span className="studio-mark">Studio</span>}
        <button hidden={home} title="Workspace home" onClick={() => (home ? enter() : goHome(true))}>
          <House />
        </button>
        <button hidden={home} title="New project" onClick={() => add(blank())}>
          <Plus />
          <span>New</span>
        </button>
        <button hidden={home} title="Open project" onClick={() => input.current?.click()}>
          <FolderOpen />
          <span>Open</span>
        </button>
        <input
          hidden
          ref={input}
          type="file"
          accept=".ofem"
          onChange={(e) => {
            open(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {!home && "format" in active.doc && (
          <button className="local" title="Keep locally" onClick={keep}>
            {saved === active.doc ? <Check /> : <HardDrive />}
            <span>{saved === active.doc ? "Saved" : "Keep locally"}</span>
          </button>
        )}
        <button
          hidden={home}
          title="Save project"
          disabled={"settings" in active.doc && !active.doc.settings.order}
          onClick={() => save(active.doc)}
        >
          <Save />
          <span>Save .ofem</span>
        </button>
        <button hidden={home} className="browse" title="Examples" onClick={() => show("Examples")}>
          <Library />
          <span>Examples</span>
        </button>
        {home && <div className="grow" />}
        <div hidden={home} className="tabs">
          {tabs.map((t) => (
            <div
              key={t.id}
              className={id === t.id ? "active" : ""}
              data-physics={
                "format" in t.doc ? (t.doc.equations ? "equations" : physicsKind(t.doc.physics)) : undefined
              }
            >
              {"format" in t.doc && <PhysicsMark kind={t.doc.equations ? "equations" : physicsKind(t.doc.physics)} />}
              {id === t.id && "format" in t.doc ? (
                <input
                  aria-label="Project name"
                  maxLength={80}
                  value={t.doc.name}
                  onChange={(e) => edit(t.id, { ...(t.doc as Project), name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                />
              ) : (
                <button onClick={() => focus(t.id)}>{label(t.doc) || "Untitled"}</button>
              )}
              {t.dirty && <i title="Unsaved changes" />}
              <button title="Close project" onClick={() => close(t)}>
                <X />
              </button>
            </div>
          ))}
          <button title="Add tab" onClick={() => add(blank())}>
            <Plus />
          </button>
        </div>

        <button title="Keyboard shortcuts" onClick={() => show("Keyboard shortcuts")}>
          <Keyboard />
        </button>
        <button
          title="Switch theme"
          onClick={() => {
            localStorage.setItem("theme", light ? "dark" : "light");
            theme(!light);
          }}
        >
          {light ? <Moon /> : <Sun />}
        </button>
      </header>
      {home && recover.length > 0 && (
        <div className="recovery">
          Unsaved drawings · {recover.length}
          <button
            onClick={() => {
              const restored = recover.map((doc) => ({ id: ++seq.current, doc, dirty: true }));
              const append = visited.current;
              update((ts) => (append ? [...ts, ...restored] : restored));
              focus(restored[0].id);
              recovered([]);
              enter();
            }}
          >
            Recover drawings
          </button>
          <button
            onClick={() => {
              if (confirm("Discard all recovery copies?")) {
                localStorage.removeItem("recovery");
                recovered([]);
              }
            }}
          >
            Discard
          </button>
        </div>
      )}
      {home && (
        <Home
          newDrawing={() => add(blank())}
          bend={() => {
            const fiber = project("Step-index fiber");
            fiber.name = "Bent fiber";
            fiber.bend = { radius: 5, absorber: 7 };
            fiber.study.res = 36;
            fiber.study.order = 1;
            add(fiber);
          }}
          launch={launch}
          open={() => input.current?.click()}
          resume={visited.current ? enter : undefined}
          drop={open}
          copies={copies}
          load={(copy) => add(copy.model, copy.id)}
          remove={(copy) => {
            if (
              confirm("Remove " + copy.model.name + " from this browser?") &&
              library(copies.filter((c) => c.id !== copy.id))
            ) {
              update((ts) => ts.map((t) => (t.local === copy.id ? { ...t, local: undefined, dirty: true } : t)));
              mark(null);
            }
          }}
        />
      )}
      {tabs.map(({ id: key, doc, state, guided }) =>
        "format" in doc ? (
          <Workspace
            key={key}
            initial={doc}
            session={state}
            register={(snapshot) => {
              if (snapshot) snapshots.current.set(key, snapshot);
              else snapshots.current.delete(key);
            }}
            active={!home && key === id}
            light={light}
            save={save}
            change={(p) => edit(key, p)}
            launch={launch}
          />
        ) : (
          <Preset
            key={key}
            doc={doc}
            session={guided}
            register={(snapshot) => {
              if (snapshot) guidedSnapshots.current.set(key, snapshot);
              else guidedSnapshots.current.delete(key);
            }}
            active={!home && key === id}
            light={light}
            change={(p, dirty) => edit(key, p, dirty)}
          />
        ),
      )}
      {modal && (
        <Modal close={() => show("")} heading={modal === "Examples" ? "Example library" : modal}>
          {modal === "Examples" ? (
            <Gallery catalog={catalog} additions={additions} open={launch} note="Opens in a new tab" />
          ) : modal === "Browser storage full" ? (
            <p>Save an .ofem file to keep this model.</p>
          ) : modal === "Keyboard shortcuts" ? (
            [
              ["Commands", "⌘ / Ctrl + K"],
              ["Copy / paste", "⌘ / Ctrl + C / V"],
              ["Multi-select", "Shift + click"],
              ["Select / pan", "V / H"],
              ["Rectangle / circle", "R / C"],
              ["Ellipse / polygon", "E / P"],
              ["Bypass snapping", "Alt + drag"],
              ["Nudge selection", "Arrows · Shift ×10"],
              ["Fit view", "F"],
              ["Focus canvas", "Shift + F"],
              ["Duplicate", "⌘ / Ctrl + D"],
              ["Run study", "⌘ / Ctrl + Enter"],
              ["Undo / redo", "⌘ / Ctrl + Z / ⇧ Z"],
              ["Save project", "⌘ / Ctrl + S"],
            ].map(([n, k]) => (
              <div key={n} className="metric">
                {n}
                <kbd>{k}</kbd>
              </div>
            ))
          ) : (
            <p>Choose an OptiFEM Studio .ofem archive (up to 256 MiB expanded).</p>
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  new URLSearchParams(location.search).has("volume") ? <VolumeStudio /> : <App />,
);
import "./workbench.css";
