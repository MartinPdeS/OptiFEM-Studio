import {SaveExample} from "./PersonalExamples";
import { MaterialDesign } from "./InverseDesign";
import {StudyDesigner} from "./StudyBuilder";
import {loadExample} from "./exampleData";
import { readDrawings, writeDrawings } from "./recovery";
import {Application,readApplication,type MiniApp} from "./experiment";
import { readLightTheme, saveTheme } from "../vendor/scientific-studio";
import {importLayout} from "./layoutImport";
import { openArchive, saveArchive, type SectionState, type VolumeState } from "./archive";
import { physicsKind } from "./modes";
import { StudioBar } from "./StudioBar";
import { prepare } from "./project3";
import { VolumeStudio } from "./volume";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { X, HardDrive, Check } from "lucide-react";
import { Gallery } from "./gallery";
import { project, ExampleName, catalog, additions } from "./catalog";
import { blank, Project } from "./model";
import { Modal } from "./controls";
import { Workspace } from "./workspace";
import { Preset, Study, type GuidedState } from "./presets";
import { Home, LocalCopy } from "./home";
import "./app.css";
import "./studio.css";
import "./bindings.css";
type Doc = Project | Study;
type Tab = { id: number; doc: Doc; dirty: boolean; local?: string; state?: SectionState; guided?: GuidedState };
const requested = new URLSearchParams(location.search).get("example");
const example = catalog.find(([name]) => name === requested)?.[0];
const study = loadExample("EME cavity", "guided") as Study;
const label = (d: Doc) => ("format" in d ? d.name : d.settings.preset);
for (const edge of ["left", "right"]) {
  const size = Number(localStorage.getItem("optifem-" + edge));
  if (size > 150 && size < 650) document.documentElement.style.setProperty("--" + edge, size + "px");
}
function App() {
  const [actions, mountActions] = useState<HTMLDivElement | null>(null);
  const guidedSnapshots = useRef(new Map<number, () => GuidedState>());
  const snapshots = useRef(new Map<number, () => SectionState>());
  const [mini,launchApp]=useState<MiniApp>();
  const [volume, openVolume] = useState<{ model: import("./solid").Volume; state?: VolumeState }>();

  const [home, goHome] = useState(!example && location.pathname === "/" && !new URLSearchParams(location.search).has("editor"));
  const [tabs, update] = useState<Tab[]>(() => home ? [] : [
    { id: 1, doc: example && example !== "EME cavity" ? project(example) : location.pathname === "/examples" || example ? study : blank(), dirty: false },
  ]);
  const [id, focus] = useState(1);
  const [copies, remember] = useState<LocalCopy[]>(() => {
    try {
      return readDrawings(localStorage.getItem("studio-copies"), true);
    } catch {
      return [];
    }
  });
  const [recover, recovered] = useState<Project[]>(() => {
    try {
      return readDrawings(localStorage.getItem("recovery"), false);
    } catch {
      return [];
    }
  });
  const touched = useRef(false);
  useEffect(() => {
    const dirty = tabs.flatMap((t) => t.dirty && "format" in t.doc ? [t.doc] : []);
    if (!dirty.length && !touched.current) return;
    touched.current = true;
    try {
      if (writeDrawings(localStorage, "recovery", [...recover, ...dirty])) show("Unreadable drawings backed up");
    } catch {
      show("Browser storage full");
    }
  }, [tabs, recover]);
  const [saved, mark] = useState<Doc | null>(null);
  useEffect(() => {
    function refresh(e: StorageEvent) {
      if (e.key !== "studio-copies") return;
      try {
        remember(readDrawings(e.newValue, true));
      } catch {
        show("Unsupported project file");
      }
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  function library(next: LocalCopy[]) {
    try {
      if (writeDrawings(localStorage, "studio-copies", next)) show("Unreadable drawings backed up");
      remember(next);
      return true;
    } catch {
      show("Browser storage full");
      return false;
    }
  }
  function keep() {
    if (!active || !("format" in active.doc)) return;
    const copy = { id: active.local ?? crypto.randomUUID(), date: Date.now(), model: active.doc };
    if (!library([copy, ...copies.filter((c) => c.id !== copy.id)])) return;
    update((ts) => ts.map((t) => (t.id === id ? { ...t, local: copy.id, dirty: false } : t)));
    mark(active.doc);
  }
  function enter() {
    if(new URLSearchParams(location.search).has("experiment"))history.replaceState(null,"","/");
    goHome(false);
  }
  const seq = useRef(1),
    input = useRef<HTMLInputElement>(null);
  const [modal, show] = useState(""),
    [light, theme] = useState(readLightTheme("theme"));
  document.documentElement.classList.toggle("light", light);
  const active = tabs.find((t) => t.id === id);
  useEffect(() => {
    const list = document.querySelector(".studio-bar .tabs");
    const current = list?.querySelector(".active");
    if (!list || !current) return;
    const observer = new ResizeObserver(() => current.scrollIntoView({ block: "nearest", inline: "nearest" }));
    observer.observe(list);
    return () => observer.disconnect();
  }, [id, home, volume]);
  function launch(name: ExampleName) {
    add(name === "EME cavity" ? study : project(name));
  }
  function add(doc: Doc, local?: string, state?: SectionState, guided?: GuidedState) {
    enter();
    if (local) {
      const existing = tabs.find((t) => t.local === local);
      if (existing) {
        focus(existing.id);
        return;
      }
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
    if (!next.length) {
      goHome(true);
      history.replaceState(null, "", "/");
    } else if (id === t.id) focus(next.at(-1)!.id);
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
      if (file.name.toLowerCase().endsWith(".ofapp")) {launchApp(await readApplication(file));return;}
      if (/\.(dxf|gds|gdsii)$/i.test(file.name)) {
        add(await importLayout(file));
        return;
      }
      const archive = await openArchive(file);
      if (archive.kind === "volume") {
        if (
          tabs.length &&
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
    } catch (error) {
      show(error instanceof Error && error.message || "Unsupported project file");
    }
  }
  if (volume) return <VolumeStudio initial={volume} />;
  return (
    <>
      {mini && <Application initial={mini} close={()=>launchApp(undefined)}/>}
      <StudioBar
        home={home}
        physics={active && "format" in active.doc ? physicsKind(active.doc) : undefined}
        dimension={active && "settings" in active.doc ? "Guided" : "2D"}
        light={light}
        onHome={() => goHome(true)}
        onNew={() => add(blank())}
        onOpen={() => input.current?.click()}
        onExamples={() => show("Examples")}
        onSave={() => active && save(active.doc)}
        disableSave={!active || "settings" in active.doc && !active.doc.settings.order}
        localCopy={active && "format" in active.doc && (<>
          <SaveExample snapshot={()=>({kind:"section",model:active.doc as Project,state:snapshots.current.get(id)!()})}/>
          <button title="Keep locally" aria-label="Keep locally" aria-pressed={saved === active.doc} onClick={keep}>
            {saved === active.doc ? <Check /> : <HardDrive />}
          </button></>
        )}
        onShortcuts={() => show("Keyboard shortcuts")}
        onTheme={() => {
          saveTheme("theme", !light);
          theme(!light);
        }}
        mountActions={mountActions}
      >
        <div className="tabs">
          {tabs.map((t) => (
            <div key={t.id} className={id === t.id ? "active" : ""}>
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
        </div>
      </StudioBar>
      <input
        hidden
        ref={input}
        type="file"
        accept=".ofapp,.ofem,.dxf,.gds,.gdsii"
        onChange={(e) => {
          open(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {home && recover.length > 0 && (
        <div className="recovery">
          Unsaved drawings · {recover.length}
          <button
            onClick={() => {
              const restored = recover.map((doc) => ({ id: ++seq.current, doc, dirty: true }));
              update((ts) => [...ts, ...restored]);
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
          createProject={model => {
            if(model.format===2) add(model);
            else if(!tabs.length || confirm("Open the volume and close all section tabs? Save any runs you want to keep first."))
              {enter();openVolume({model:prepare(model)});}
          }}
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
          resume={tabs.length ? enter : undefined}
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
            actions={actions}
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
          ) : modal === "Unreadable drawings backed up" ? (
            <p>Some entries could not be opened. The original collection is preserved in browser storage under a key containing “unreadable”. Save your open projects as .ofem files before clearing browser data.</p>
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
              ["Toggle model panel", "Shift + F"],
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
function PackagedApplication(){
  const [app,launch]=useState<MiniApp>();
  const [message,notify]=useState("Loading simulation…");
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/model.ofapp",{signal:controller.signal}).then(response=>{
      if(!response.ok)throw Error("Open this link with a packaged simulation.");
      return response.blob();
    }).then(data=>readApplication(new File([data],"model.ofapp"))).then(launch).catch(e=>{if(!controller.signal.aborted)notify(e.message)});
    return ()=>controller.abort();
  },[]);
  return app?<Application initial={app} close={()=>{launch(undefined);notify("Simulation closed. Reload to restart.")}}/>:<p>{message}</p>;
}
createRoot(document.getElementById("root")!).render(
  new URLSearchParams(location.search).get("design") === "material" ? <MaterialDesign/> :
  new URLSearchParams(location.search).has("designer") ? <StudyDesigner/> :
  new URLSearchParams(location.search).has("application") ? <PackagedApplication/> :
  new URLSearchParams(location.search).has("volume") ? <VolumeStudio /> : <App />,
);
import "./workbench.css";
import "./bench.css";
import "./materials/materials.css";
import "./help.css";
import "./studioBar.css";
import "./home.css";
import "./panels.css";
import "./workspaceTabs.css";
import "./navigation.css";

import "./inspectorCards.css";

import "./workspaceDesign.css";
