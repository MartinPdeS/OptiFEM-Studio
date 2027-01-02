import limits from "../../optifem_studio/limits.json";
import { createPortal } from "react-dom";
import { Modes, SolveAction, type Mode } from "./modes";
import { StudioInspector, usePanelState } from "./StudioInspector";
import { InspectorCard } from "./InspectorCard";
import { MeshPresets } from "./meshPanel";
import {FieldMap,Profile,type FieldMapData,type ProfileData,type Curve} from "./FieldPlots";
import { Options } from "./options";
import { useEffect, useRef, useState } from "react";
import { Download, Pin } from "lucide-react";
import { NumberBox, Group, Choice, Check } from "./controls";
import { download } from "./model";
type Settings = { preset: string; [key: string]: string | number };
export type Study = { optifem: 1; settings: Settings };
type Position = {x:number;y:number};
type Output = {
  field: FieldMapData;
  profile: ProfileData;
  title: string;
  quantity: string;
  quantities: string[];
  metrics: [string, string][];
  indices: number[];
  csv: string;
};
const opts = (names: string[]) => Object.fromEntries(names.map((v) => [v, v]));
export type GuidedState = {
  output?: Output;
  comparison?: { key: string; curves: Curve[]; caption: string };
  options: {
    quantity: string;
    part: string;
    direction: string;
    overlays: string[];
    mode: number;
    probe: Position | null;
  };
};
export function Preset({
  actions,
  session,
  register,
  doc,
  active,
  light,
  change,
}: {
  actions: HTMLDivElement | null;
  doc: Study;
  session?: GuidedState;
  register: (snapshot?: () => GuidedState) => void;
  active: boolean;
  light: boolean;
  change: (doc: Study, dirty: boolean) => void;
}) {
  const [mode, go] = useState<Mode>(session?.output ? "Results" : "Geometry");
  const [open, show] = usePanelState("2d", mode);
  const left = localStorage.getItem("layout") === "left";
  const [library, set] = useState<Record<string, {
    settings: Settings; symmetries: string[];
    geometry: string; coupling: string; resolutions: number[];
  }>>({});
  const [out, result] = useState<Output | undefined>(session?.output),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const [comparison, pin] = useState<GuidedState["comparison"]>(session?.comparison);
  const [options, view] = useState(
    session?.options ?? {
      quantity: "",
      part: "Magnitude",
      direction: "Auto",
      overlays: ["Core"],
      mode: 0,
      probe: null as Position | null,
    },
  );
  const [solved, solve] = useState<Study | undefined>(session?.output ? doc : undefined);
  useEffect(() => {
    register(() => ({ output: out, comparison, options }));
    return () => register();
  });
  const restored = useRef(!!session?.output);
  const s = doc.settings;
  const n = s.preset;
  const model = library[n];
  const eme = model?.geometry === "cavity";
  const fiber = model?.geometry === "fiber";
  const heated = model?.coupling === "thermal";
  const pockels = model?.coupling === "electrostatic";
  const pending = useRef(false);
  useEffect(() => {
    fetch("/api/examples")
      .then((r) => r.json())
      .then((data) => {
        set(data);
        if (!s.order) change({ optifem: 1, settings: data[n].settings }, false);
      })
      .catch(() => warn("Cannot load examples."));
  }, []);
  useEffect(() => {
    if (restored.current) {
      restored.current = false;
      return;
    }
    if (!solved) return;
    const controller = new AbortController();
    wait(true);
    warn("");
    fetch("/api/section/preset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...solved, ...options, light }),
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.error) throw Error(data.error);
        if (!controller.signal.aborted) {
          result(data);
          if (pending.current) go("Results");
          pending.current = false;
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) warn(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) wait(false);
      });
    return () => controller.abort();
  }, [solved, options, light]);
  function edit(settings: Settings) {
    pending.current = false;
    solve(undefined);
    result(undefined);
    wait(false);
    warn("");
    change({ optifem: 1, settings }, true);
  }
  function num(k: string, label: string, unit = "") {
    const length=k==="gap" && (eme || model.geometry==="coupler");
    return (
      <NumberBox
        label={label}
        initial={Number(model.settings[k])}
        positive={length || ["width","height","core","cladding","wavelength","target","sigma","kappa","epsilon"].includes(k)}
        min={k==="count" ? 1 : k==="resolution" ? 2 : undefined}
        max={k==="count" ? limits.modeMax : k==="resolution" ? (fiber?10:48) : length ? 10000 : undefined}
        cost={k==="count" ? "More modes increase eigensolver storage and work." :
          k==="resolution" ? "A finer grid increases the number of unknowns and memory required." : undefined}
        unit={unit}
        value={+s[k]}
        integer={["count", "resolution"].includes(k)}
        onChange={(v) => edit({ ...s, [k]: v })}
      />
    );
  }
  const key = [eme ? "ports" : out?.quantity, options.part, options.direction, options.overlays.includes("Log")].join(
    "/",
  );
  const compare = comparison?.key === key;
  const triangles = out?.metrics.find(([label])=>label==="Triangles")?.[1];
  return (
    <div hidden={!active} className={"workspace work2" + (left ? "" : " swapped")} data-physics="wave">
      <div className="studio-body">
        <div className="workflow">
          <Modes mode={mode} reveal={next=>show(true,next)} go={go} solved={!!out} busy={busy}/>
          {actions && active && createPortal(<SolveAction id="solve" label="Solve" busy={busy}
            blocked={!model || !s.order}
            action={()=>{
              if (busy) {
                pending.current=false;
                solve(undefined);
                wait(false);
                return;
              }
              pending.current=true;
              view({...options,quantity:"",mode:0,probe:null});
              solve({...doc});
            }}/>, actions)}
        </div>
        <main className="float-host">
          <StudioInspector panel="section-panel" mode={mode} open={open} toggle={()=>show(!open)}
            left={left} busy={busy} count={triangles ? Number(triangles.replaceAll(",","")) : undefined}
            meshHint="Solve to build the mesh">
            <div className="model2 dock inspector-scroll" id={active ? "section-panel" : undefined}>
              {model && mode==="Geometry" && <>
                <InspectorCard title="Regions" className="geometry-card">
                  <Options label="Preset" caption="Preset" value={n} onPick={next=>edit(library[next].settings)}>
                    {Object.keys(library).map(k=><option key={k}>{k}</option>)}
                  </Options>
                </InspectorCard>
                <Group name="Domain dimensions">
                  {num("width",fiber ? "Core radius" : "Width","µm")}
                  {num("height",fiber ? "Outer radius" : "Height","µm")}
                  {eme && num("gap","Length","µm")}
                  {model.geometry==="coupler" && num("gap","Gap","µm")}
                </Group>
              </>}
              {model && mode==="Physics" && <>
                <InspectorCard title="Active physics" tone="field">
                  <div className="metric">Optical modes<b>{eme ? "Eigenmode expansion" : "Maxwell"}</b></div>
                  {num("wavelength","Wavelength","nm")}
                  {(heated || pockels) && num("gap","Bias","V")}
                </InspectorCard>
                <InspectorCard title="Governing equations" className="model-equations">
                  <section className="governing" aria-label="Governing equations">
                    <div><small>Optical modes</small>∇×∇×E = k₀² εᵣ E</div>
                    {heated && <div><small>Joule heating</small>−∇·(k∇T) = σ|∇V|²</div>}
                    {pockels && <div><small>Electrostatics</small>∇·(ε∇V) = 0</div>}
                  </section>
                </InspectorCard>
              </>}
              {model && mode==="Materials" && <Group name="Material properties">
                {num("core","Core index")}
                {num("cladding","Cladding index")}
                {heated && <>
                  {num("sigma","Core σ","S/m")}
                  {num("kappa","Core k","W/m/K")}
                  {num("dndt","dn/dT","1/K")}
                </>}
                {pockels && <>
                  {num("epsilon","Static εᵣ")}
                  {num("r11","r₁₁","pm/V")}
                </>}
              </Group>}
              {model && mode==="Mesh" && <InspectorCard title="Grid settings" className="mesh-block group">
                <MeshPresets adaptiveUnavailable="Guided studies use a fixed resolution. Choose a starting mesh manually."
                  active={model.resolutions.indexOf(+s.resolution)}
                  blocked={fiber ? {4:"Step-index fiber supports resolutions up to 10 (Extra Fine)."} : undefined}
                  hints={model.resolutions.map(value=>"Set resolution to "+value+".")}
                  apply={i=>edit({...s,resolution:model.resolutions[i]})}/>
                {num("resolution","Resolution")}
                <Choice label="Order" choices={{1:"Linear",2:"Quadratic"}} value={String(s.order)}
                  onChange={v=>edit({...s,order:+v})}/>
              </InspectorCard>}
              {model && mode==="Study" && <Group name="Solver settings">
                {num("target","Target index")}
                {num("count","Modes")}
                <Choice label="Symmetry" value={String(s.symmetry)} choices={opts(model.symmetries)}
                  onChange={v=>edit({...s,symmetry:v})}/>
              </Group>}
              {mode==="Results" && out && <>
              <Group name="Results">
                <Choice
                  label="Mode"
                  value={String(options.mode)}
                  choices={Object.fromEntries(out.indices.map((x, i) => [i, i + 1 + " · " + x.toFixed(7)]))}
                  onChange={(v) => view({ ...options, mode: +v })}
                />
                <Choice
                  label="Field"
                  value={out.quantity}
                  choices={opts(out.quantities)}
                  onChange={(quantity) => view({ ...options, quantity })}
                />
                <Choice
                  label="Component"
                  value={options.part}
                  choices={opts(["Magnitude", "Real", "Imaginary", "Phase"])}
                  onChange={(part) => view({ ...options, part })}
                />
                {["Mesh", "Core", "Log"].map((k) => (
                  <Check
                    key={k}
                    label={k}
                    value={options.overlays.includes(k)}
                    onChange={(v) =>
                      view({
                        ...options,
                        overlays: v ? [...options.overlays, k] : options.overlays.filter((x) => x !== k),
                      })
                    }
                  />
                ))}
                {out.metrics.map(([k, v]) => (
                  <div key={k} className="metric">
                    {k}
                    <b>{v}</b>
                  </div>
                ))}
              </Group>
              <Group name="Profile">
                {!eme && (
                  <Choice
                    label="Direction"
                    value={options.direction}
                    choices={opts(["Auto", "Horizontal", "Vertical"])}
                    onChange={(direction) => view({ ...options, direction })}
                  />
                )}
                <button
                  onClick={() =>
                    pin(comparison ? undefined : { key, curves: out.profile.curves, caption: n + " · " + out.title })
                  }
                >
                  <Pin />
                  {comparison ? "Unpin" : "Pin profile"}
                </button>
                {comparison && <p>{comparison.caption}</p>}
                <button onClick={() => download(out.csv, n + ".csv")}>
                  <Download />
                  Export CSV
                </button>
              </Group>
              </>}
            </div>
          </StudioInspector>
        <div className="charts" style={{marginLeft:left ? "var(--reserve)" : 0,marginRight:left ? 0 : "var(--reserve)"}}>
          {error ? (
            <p role="alert">{error}</p>
          ) : out ? (
            <>
              <FieldMap field={out.field} click={eme ? undefined : (probe) => view({ ...options, probe })} />
              <h3>{out.title}</h3>
              <Profile profile={out.profile} reference={compare?comparison.curves:undefined}/>
            </>
          ) : (
            <div className="placeholder">
              <h1>{n}</h1>
              {busy ? "Solving…" : "Set the model parameters and choose Solve."}
            </div>
          )}
        </div>
        </main>
      </div>
    </div>
  );
}
