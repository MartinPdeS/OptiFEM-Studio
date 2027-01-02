import { GridCrop, type GridCropOptions, LayerControl } from "./views";
import { palettes, meshPresets, meshAppearance, fieldDefaults, shellOpacity } from "./index";
import { createPortal } from "react-dom";
import {displayQuantity,parseQuantity} from "./index";
import {useEffect,useMemo,useRef,useState,type Ref} from "react";
import {RotateCcw,Pause,StepBack,StepForward,Repeat,Rewind} from "lucide-react";
import { studioDesign } from "./design";
import { Fragment, useSyncExternalStore, type ReactNode, type KeyboardEvent } from "react";
import {
  Minus,
  Ruler, Magnet, MousePointer2, Move3d, Scaling, RotateCw, BetweenHorizontalStart, ChevronDown,
  Camera,
  Scan,
  Tags,
  Aperture,
  Undo2,
  Redo2,
  FileOutput,
  Columns2,
  FolderTree,
  Grid3X3, Blend, Circle, SquareDashed, StretchHorizontal, Wind,
  Search,
  Shapes,
  Star,
  Play,
  Square,
  X,
  Activity,
  Box,
  Cable,
  ChartSpline,
  ChevronRight,
  CircleCheck,
  CircleDot,
  TriangleAlert,
  Code,
  FlaskConical,
  FolderOpen,
  Layers,
  Library,
  ListOrdered,
  Orbit,
  Plus,
  Save,
  SlidersHorizontal,
  Sun,
  Terminal,
  Triangle,
  Moon,
  ChartNoAxesCombined,
  Table2,
  ScanSearch,
  CodeXml,
  History,
} from "lucide-react";

const symbols = {
  geometry: Box,
  physics: Activity,
  materials: Layers,
  mesh: Triangle,
  solver: SlidersHorizontal,
  results: ChartSpline,
  studies: FlaskConical,
  source: Sun,
  detector: CircleDot,
  inclusion: Layers,

  lab: Cable,
};
export type NavigationItem = {
  key: string;
  section?: "Model" | "Compute" | "Analyze";
  label: string;
  icon: keyof typeof symbols;
  help?: string;
  disabled?: boolean;
};

const geometryIcons = {
  Select: MousePointer2, Move: Move3d, Scale: Scaling, "Rotate Z": RotateCw,
  Snap: Magnet, "Show dimensions": BetweenHorizontalStart, Measure: Ruler, Assembly: Box,
};

export function GeometryButton({ name, pressed, help, disabled, onClick }: {
  name: keyof typeof geometryIcons;
  pressed?: boolean;
  help: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const Icon = geometryIcons[name];
  return (
    <button type="button" aria-label={name} data-tool={name.toLowerCase()} data-help={help}
      aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <Icon aria-hidden="true" />
      {name !== "Show dimensions" && <span>{name}</span>}
    </button>
  );
}

type GeometryMode = "select" | "translate" | "scale" | "rotate";
type GeometryProps = {
  tool: GeometryMode;
  selected: boolean;
  measuring: boolean;
  disabled?: boolean;
  change: (tool:GeometryMode)=>void;
  measure: (enabled:boolean)=>void;
  snap: {enabled:boolean; toggle:()=>void; help:string; options?:string[]; value?:string; choose?:(value:string)=>void};
  help: Record<"select"|"translate"|"scale"|"measure",string> & {rotate?:string};
  dimensions?: {enabled:boolean; toggle:()=>void; help:string};
  assembly?: {open:()=>void; help:string};
};

export function GeometryTools({tool,selected,measuring,disabled,change,measure,snap,help,dimensions,assembly}:GeometryProps) {
  const active = !selected || (tool==="rotate" && !help.rotate) ? "select" : tool;
  return <div className="studio-geometry-tools" role="group" aria-label="Geometry tools">
    {(["select","translate","scale","rotate"] as const).map(mode=>{
      if ((mode!=="select" && !selected) || !help[mode]) return null;
      const names = {select:"Select",translate:"Move",scale:"Scale",rotate:"Rotate Z"} as const;
      return <GeometryButton key={mode} name={names[mode]} help={help[mode]} disabled={disabled}
        pressed={!measuring && active===mode} onClick={()=>{measure(false);change(mode)}}/>;
    })}
    <GeometryButton name="Snap" pressed={snap.enabled} onClick={snap.toggle} help={snap.help}/>
    {snap.options && snap.choose && <label className="snap-choice" data-active={snap.enabled} data-help={snap.help}>
      <ChevronDown aria-hidden="true"/>
      <select id="snapping" data-native="true" aria-label="Snap to" value={snap.value}
        onChange={event=>snap.choose?.(event.target.value)}>
        {snap.options.map(value=><option key={value} value={value}>{value==="Off"?"Snap off":value}</option>)}
      </select>
    </label>}
    {selected && dimensions && <GeometryButton name="Show dimensions" pressed={dimensions.enabled}
      onClick={dimensions.toggle} help={dimensions.help}/>}
    <GeometryButton name="Measure" pressed={measuring} onClick={()=>measure(!measuring)} help={help.measure}/>
    {assembly && <GeometryButton name="Assembly" onClick={assembly.open} help={assembly.help}/>}
  </div>;
}

export const meshDisplays = {wire:"Elements",quality:"Quality",size:"Cell size"} as const;
export type MeshMetric = keyof typeof meshDisplays;
export function MeshMetrics({value,change,hints}:{
  value:MeshMetric;change:(metric:MeshMetric)=>void;hints?:Partial<Record<MeshMetric,string>>
}) {
  return <div className="studio-mesh-metrics" role="group" aria-label="Mesh display">
    {(Object.keys(meshDisplays) as MeshMetric[]).map(key=>
      <button key={key} type="button" data-help={hints?.[key]} aria-pressed={value===key}
        onClick={()=>{if(value!==key)change(key)}}>{meshDisplays[key]}</button>)}
  </div>;
}

export function MeshDensity({active,apply,hints,adaptive,adaptiveHelp,disabled,id}:{
  active:number;apply:(index:number)=>void;hints:string[];adaptive?:boolean;adaptiveHelp?:string;disabled?:boolean;id?:string
}) {
  const choices = adaptive===undefined ? meshPresets : [...meshPresets,{
    name:"Adaptive",path:"M0 0H30V30H0ZM0 0L30 30M0 30L30 0M0 15H30M15 0V30M0 15L15 0M0 7.5H7.5V0M0 7.5L7.5 0"
  }];
  return <div id={id} className="mesh-presets" role="group" aria-label="Mesh density">
    {choices.map(({name,path},i)=>{
      const pressed = adaptive ? i===meshPresets.length : i===active;
      return <button key={name} type="button" disabled={disabled} aria-pressed={pressed}
        data-help={i===meshPresets.length ? adaptiveHelp : hints[i]} onClick={()=>{if(!pressed)apply(i)}}>
        <svg viewBox="-1 -1 32 32" width="19" height="19" aria-hidden="true">
          <path d={path} stroke="currentColor" fill="none" strokeWidth="1.25"/>
        </svg>{name}
      </button>;
    })}
  </div>;
}

export function bindInspectorResize(edge: HTMLElement, panel: HTMLElement, host: HTMLElement, widthKey: string) {
  const saved = Number(localStorage.getItem(widthKey));
  if (saved >= 270 && saved <= 700) host.style.setProperty("--inspector-width", saved + "px");
  edge.onpointerdown = event => {
    if (event.button !== 0) return;
    const start = panel.offsetWidth;
    const direction = edge.getBoundingClientRect().left > panel.getBoundingClientRect().left + start / 2 ? 1 : -1;
    edge.setPointerCapture(event.pointerId);
    edge.onpointermove = move => {
      if (!edge.hasPointerCapture(move.pointerId)) return;
      const width = Math.min(700, Math.max(270, start + direction * (move.clientX - event.clientX)));
      host.style.setProperty("--inspector-width", width + "px");
    };
    edge.onlostpointercapture = () => {
      edge.onpointermove = null;
      if (panel.offsetWidth) localStorage.setItem(widthKey, String(panel.offsetWidth));
    };
  };
  edge.ondblclick = () => {
    localStorage.removeItem(widthKey);
    host.style.removeProperty("--inspector-width");
  };
  return () => {
    edge.onpointerdown = edge.onpointermove = edge.onlostpointercapture = edge.ondblclick = null;
    host.style.removeProperty("--inspector-width");
  };
}

export function InspectorToggle({
  open,
  left = false,
  toggle,
  panel,
  label,
  id,
  shortcut,
}: {
  open: boolean;
  left?: boolean;
  toggle: () => void;
  panel: string;
  label: string;
  id?: string;
  shortcut?: string;
}) {
  const hint = shortcut ? label + " · " + shortcut : label;
  return (
    <button
      type="button"
      className="inspector-toggle"
      id={id}
      data-left={left}
      aria-expanded={open}
      aria-controls={panel}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={hint}
      data-help={hint}
      onClick={toggle}
    >
      <ChevronRight size={17} aria-hidden="true" />
    </button>
  );
}

export function HistoryButtons({
  canUndo,
  canRedo,
  step,
}: {
  canUndo: boolean;
  canRedo: boolean;
  step: (redo: boolean) => void;
}) {
  return (
    <div className="bar-history" role="group" aria-label="Edit history">
      <button
        type="button"
        id="undo"
        aria-label="Undo"
        title="Undo (Ctrl/⌘ Z)"
        disabled={!canUndo}
        onClick={() => step(false)}
      >
        <Undo2 size={16} />
      </button>
      <button
        type="button"
        id="redo"
        aria-label="Redo"
        title="Redo (Ctrl/⌘ Shift Z)"
        disabled={!canRedo}
        onClick={() => step(true)}
      >
        <Redo2 size={16} />
      </button>
    </div>
  );
}

type WorkspaceActionsProps = {
  checks?: { open: () => void; help: string; count?: number; blocked?: boolean; label?: string; review?: boolean };
  runs?: { open: () => void; title: string; disabled?: boolean };
  python: () => void;
  publish: () => void;
  publishHelp?: string;
  children?: ReactNode;
};

export function WorkspaceActions({
  checks, runs, python, publish, children,
  publishHelp = "Export the project, figures, code and data.",
}: WorkspaceActionsProps) {
  return (
    <div className="studio-navigation-actions">
      {children}
      {checks && (
        <button type="button" data-action="checks" aria-label="Checks" data-help={checks.help}
          className={checks.count ? "has-findings" : undefined} data-blocked={checks.blocked} onClick={checks.open}>
          {checks.count || checks.review ? <TriangleAlert /> : checks.label && checks.label !== "Passed" ? <Activity /> : <CircleCheck />}
          <span>{checks.label ?? "Checks"}</span>
          {!!checks.count && <b>{checks.count}</b>}
        </button>
      )}
      {runs && (
        <button type="button" data-action="runs" disabled={runs.disabled} aria-label="Runs" title={runs.title} data-help={runs.title} onClick={runs.open}>
          <History /><span>Runs</span>
        </button>
      )}
      <button
        type="button"
        id="python"
        data-action="python"
        aria-label="Python"
        title="Python"
        data-help="View and download Python for the current model."
        onClick={python}
      >
        <Code className="icon" size={16} />
        <span>Python</span>
      </button>
      <button
        type="button"
        id="publish"
        data-action="publish"
        aria-label="Publish"
        title="Publish"
        data-help={publishHelp}
        onClick={publish}
      >
        <FileOutput className="icon" size={16} />
        <span>Publish</span>
      </button>
    </div>
  );
}

export function WorkspaceNavigation({
  actions, items, active, select, children,
}: {
  actions?: WorkspaceActionsProps;
  items: NavigationItem[];
  active: string;
  select: (key: string) => void;
  children?: ReactNode;
}) {
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const host = event.currentTarget;
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>(
      ":scope > button:enabled, :scope > .studio-navigation-actions > button:enabled",
    ));
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const positions: Record<string, number> = {
      ArrowDown: index + 1,
      ArrowRight: index + 1,
      ArrowUp: index - 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: buttons.length - 1,
    };
    if (!Object.hasOwn(positions, event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[(positions[event.key] + buttons.length) % buttons.length].focus();
  }
  return (
    <div role="group" aria-label="Workspace" className="studio-navigation" onKeyDown={navigate}>
      {items.map((item) => {
        const Icon = symbols[item.icon];
        return (
          <Fragment key={item.key}>
            {item.section && <small className="waypoint">{item.section}</small>}
            <button
              type="button"
              data-studio-nav=""
              data-view={item.key}
              aria-pressed={item.key === active}
              aria-label={item.label}
              title={item.label}
              data-help={item.help}
              disabled={item.disabled}
              onClick={(event) => {
                event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                select(item.key);
              }}
            >
              <Icon className="icon" size={17} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          </Fragment>
        );
      })}
      {children}
      {actions && <WorkspaceActions {...actions} />}
    </div>
  );
}

export function FileActions({
  onExamples,
  onNew,
  onOpen,
  onSave,
  disableExamples,
  disableSave,
  volume,
  examplesId,
  saveId,
  showNew = !!onNew,
}: {
  onExamples?: () => void;
  onNew?: () => void;
  onOpen?: () => void;
  onSave?: () => void;
  disableExamples?: boolean;
  disableSave?: boolean;
  volume?: boolean;
  examplesId?: string;
  saveId?: string;
  showNew?: boolean;
}) {
  return (
    <>
      <button
        id={examplesId}
        data-studio-file=""
        title="Examples"
        aria-label="Examples"
        aria-haspopup={onExamples ? "dialog" : undefined}
        disabled={disableExamples}
        onClick={onExamples}
      >
        <Library className="icon" size={16} />
        <span>Examples</span>
      </button>
      {showNew && (
        <button
          data-studio-file=""
          className="new"
          disabled={disableExamples}
          title="New project"
          aria-label="New project"
          onClick={onNew}
        >
          <Plus className="icon" size={16} />
          <span>New</span>
        </button>
      )}
      <button
        data-studio-file=""
        className="open"
        title={volume ? "Open 3D project or extrude drawing" : "Open project"}
        aria-label="Open"
        onClick={onOpen}
      >
        <FolderOpen className="icon" size={16} />
        <span>Open</span>
      </button>
      <button
        data-studio-file=""
        id={saveId}
        className="save-project"
        title={volume ? "Save 3D project" : "Save project"}
        aria-label="Save"
        disabled={disableSave}
        onClick={onSave}
      >
        <Save className="icon" size={16} />
        <span>Save</span>
      </button>
    </>
  );
}

type ViewAction = { run: () => void; disabled?: boolean; help?: string; id?: string };
type ViewToggle = ViewAction & { active: boolean };
type ViewportProps = {
  mesh?: { choices: FieldChoice[]; camera: boolean };
  floating?: boolean;
  focus?: (axis: string) => void;
  zoom?: { value: number; set: (value: number) => void; fit: () => void };
  perspective?: ViewToggle;
  floor?: ViewToggle;
  frame?: ViewToggle;
  grid?: ViewToggle;
  labels?: ViewToggle;
  snapshot?: ViewAction & { label?: string };
  presentation?: ViewToggle;
  children?: ReactNode;
};

export function ViewportToolbar({
  mesh,
  floating,
  focus,
  zoom,
  perspective,
  floor,
  frame,
  grid,
  labels,
  snapshot,
  presentation,
  children,
}: ViewportProps) {
  const switches = [
    [perspective, "Perspective projection", Box, "Toggle between orthographic and perspective projection."],
    [floor, "Floor grid", Grid3X3, "Show or hide the grid beneath the model."],
    [frame, "Domain frame", Scan, "Show or hide the outline of the domain."],
    [grid, "Toggle grid", Grid3X3, "Show or hide the drawing grid."],
    [labels, "Toggle region labels", Tags, "Show or hide region labels."],
  ] as const;
  const exportLabel = snapshot?.label ?? "Download plot as PNG";
  const controls = (
    <div
      className="viewport-tools"
      data-inactive={mesh && !mesh.camera || undefined}
      role="group"
      aria-label="Viewport controls"
      data-floating={(!mesh && floating) || undefined}
    >
      {focus &&
        ["iso", "x", "y", "z"].map((axis) => {
          const label = axis === "iso" ? "Reset isometric view" : "Look along " + axis;
          return (
            <button
              type="button"
              key={axis}
              data-axis={axis}
              aria-label={label}
              title={axis==="iso"?label+" · Shift-click for view options (Shift+V)":label}
              data-help={axis==="iso"?label+" · Shift-click for view options (Shift+V)":label}
              onClick={() => focus(axis)}
            >
              {axis === "iso" ? (
                <>
                  <Orbit />
                  <span>Iso</span>
                </>
              ) : (
                axis.toUpperCase()
              )}
            </button>
          );
        })}
      {zoom && (
        <>
          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={zoom.value <= 0.5}
            onClick={() => zoom.set(Math.max(0.5, zoom.value / 1.25))}
          >
            <Minus />
          </button>
          <button type="button" aria-label="Fit view" title="Fit view" data-help="Fit view" onClick={zoom.fit}>
            {Math.round(zoom.value * 100)}%
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={zoom.value >= 6}
            onClick={() => zoom.set(Math.min(6, zoom.value * 1.25))}
          >
            <Plus />
          </button>
        </>
      )}
      {(focus || zoom) && (switches.some(([action]) => action) || snapshot || presentation || children) && (
        <span className="view-separator" />
      )}
      {switches.map(
        ([action, label, Icon, help]) =>
          action && (
            <button
              key={label}
              type="button"
              id={action.id}
              title={label}
              aria-label={label}
              data-help={action.help ?? help}
              disabled={action.disabled}
              {...(action === perspective
                ? { role: "switch", "aria-checked": action.active }
                : { "aria-pressed": action.active && !action.disabled })}
              onClick={action.run}
            >
              <Icon />
            </button>
          ),
      )}
      {snapshot && (
        <button
          type="button"
          id={snapshot.id}
          aria-label={exportLabel}
          title={exportLabel}
          data-help={snapshot.help ?? "Export the current view as a PNG without controls."}
          disabled={snapshot.disabled}
          onClick={snapshot.run}
        >
          <Camera />
        </button>
      )}
      {presentation && (
        <button
          type="button"
          aria-label="Presentation view"
          title="Presentation view"
          aria-pressed={presentation.active}
          data-help={presentation.help}
          disabled={presentation.disabled}
          onClick={presentation.run}
        >
          <Aperture />
        </button>
      )}
      {children}
    </div>
  );
  return mesh ? (
    <div className="studio-mesh-row">
      {controls}
      <FieldViews choices={mesh.choices} label="Mesh view" />
      <select aria-label="Mesh view" value={mesh.choices.find(choice => choice.active)?.label}
        onChange={event => mesh.choices.find(choice => choice.label === event.target.value)?.run()}>
        {mesh.choices.map(({label}) => <option key={label}>{label}</option>)}
      </select>
    </div>
  ) : controls;
}

const fieldIcons: Record<string, typeof Box> = {
  Surface: Box, Slice: Layers, Slices: Layers, Clip: SquareDashed, Isosurface: Blend,
  Isosurfaces: Blend, "Single isosurface": Circle, Volume: Grid3X3, Streamlines: Wind,
  Deformation: StretchHorizontal,
};

export function PlotSettingsButton({ active = true, help = "Adjust the color scale and options for this view." }: {
  active?: boolean;
  help?: string;
}) {
  return <button type="button" className="plot-trigger" popoverTarget={active ? "plot-settings" : undefined}
    aria-label="Plot settings" title="Plot settings" data-help={help}><SlidersHorizontal /></button>;
}

export function PlotSettingsHeading() {
  return <div className="studio-plot-heading">
    <strong>Plot settings</strong>
    <button type="button" popoverTarget="plot-settings" popoverTargetAction="hide" aria-label="Close plot settings"><X /></button>
  </div>;
}

const plotShapes:Record<string,string>={
  Surface:"M2 15 Q8 2 13 9 T22 8 L22 14 Q17 22 12 16 T2 21 Z M2 18 Q7 7 12 13 T22 11 M7 9 L7 15 M17 12 L17 18",
  Clip:"M3 7 12 2 21 7 21 17 12 22 3 17Z M3 7 12 12 21 7 M12 12V22 M3 12 12 17 21 12 M7 14 11 12 M12 17 19 13",
  Slice:"M4 10V6L12 2 20 6V10 M4 14V18L12 22 20 18V14 M1 12 12 7 23 12 12 17Z M12 17V22",
  Isosurface:"M2 14C2 4 11 1 17 5S24 18 16 19 2 24 2 14Z M6 13C6 7 13 5 16 9S15 16 11 16 6 16 6 13Z",
  Volume:"M2 7 12 2 22 7V17L12 22 2 17Z M2 7 12 12 22 7 M12 12V22 M2 12 12 17 22 12 M7 5 17 10V19 M17 5 7 10V19",
};
type FieldChoice = { label: string; help: string; active: boolean; run: () => void; icon?: ReactNode };
export function FieldViews({ choices, label = "Field view" }: { choices: FieldChoice[]; label?: string }) {
  return choices.length ? (
    <div role="group" aria-label={label} className="result-group view-choices">
      {choices.map(({ label, active, help, icon, run }) => {
        const Icon = fieldIcons[label];
        return (
          <button
            key={label}
            type="button"
            aria-label={label}
            aria-pressed={active}
            data-help={help}
            title={help}
            onClick={run}
          >
            {icon ?? (plotShapes[label] ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
              strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={plotShapes[label]}/></svg> : Icon && <Icon aria-hidden="true" />)}
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  ) : null;
}

const panels = [
  ["Console", Terminal, "Follow solver progress and review previous runs."],
  ["Queue", ListOrdered, "Line up model snapshots to solve in sequence."],
  ["Diagnostics", Activity, "Inspect model issues, mesh quality and solver accuracy."],
] as const;
export type ActivityProps = {
  tab: string;
  open: (name: string) => void;
  count: number;
  running: boolean;
  issue: boolean;
  hints?: Record<string, string>;
  warnings?: number;
  ids?: Record<string, string>;
  outdated?: boolean;
};
export function AnalysisTabs({items,active,select,last}:{
  items:string[]; active:string; select:(name:string)=>void; last?:string
}) {
  const previous = useRef("");
  const nav = useRef<HTMLElement>(null);
  useEffect(()=>{
    if (!active) return;
    previous.current = active;
    const bar = nav.current;
    const button = bar?.querySelector<HTMLElement>('[aria-expanded="true"]');
    if (!bar || !button) return;
    const offset = button.getBoundingClientRect().left - bar.getBoundingClientRect().left;
    if (offset<0) bar.scrollLeft+=offset;
    else if (offset+button.offsetWidth>bar.clientWidth) bar.scrollLeft+=offset+button.offsetWidth-bar.clientWidth;
  },[active]);
  const restore = last || (items.includes(previous.current) ? previous.current : items[0]);
  const label = active ? "Collapse results" : "Show results";
  return <div className="studio-analysis-tabs">
    <nav ref={nav} aria-label="Measurements">
      {items.map(name=><button type="button" key={name} aria-expanded={active===name}
        data-help={active===name?"Minimize "+name:"Show "+name}
        onClick={()=>select(active===name?"":name)}>{name}</button>)}
    </nav>
    <button type="button" aria-expanded={!!active} aria-label={label} data-help={label}
      onClick={()=>select(active?"":restore)} disabled={!items.length}>
      <ChevronDown size={15} aria-hidden="true"/>
    </button>
  </div>;
}

export function ActivityTabs({ tab, open, count, running, issue, hints, warnings, ids, outdated }: ActivityProps) {
  return (
    <div className="activity-tabs" role="group" aria-label="Solver activity">
      {panels.map(([name, Icon, help]) => (
        <button
          key={name}
          id={ids?.[name]}
          aria-expanded={tab === name}
          className={
            name === "Diagnostics" ? [issue ? "issue" : "", outdated ? "outdated" : ""].join(" ") : undefined
          }
          data-help={tab === name ? "Minimize this panel and keep the current view." : (hints?.[name] ?? help)}
          onClick={() => open(tab === name ? "" : name)}
        >
          <Icon aria-hidden="true" size={15} />
          {name}
          {name === "Queue" && (count > 0 || running) && <b>{running ? "Running" : count}</b>}
          {name === "Diagnostics" &&
            issue &&
            (warnings ? <b>{warnings}</b> : <span className="issue-dot" aria-label="Model issues" />)}
        </button>
      ))}
    </div>
  );
}

export function CardHeading({ title, status }: { title: string; status?: ReactNode }) {
  return (
    <h3>
      <ChevronRight className="card-arrow" size={14} aria-hidden />
      <span className="card-title">{title}</span>
      {status && <span className="card-status">{status}</span>}
    </h3>
  );
}
export function InspectorCard({
  title,
  children,
  status,
  expanded = true,
  className = "",
  help,
  tone,
}: {
  title: string;
  children: ReactNode;
  status?: ReactNode;
  expanded?: boolean;
  className?: string;
  help?: string;
  tone?: "field" | "measurement" | "quality";
}) {
  return (
    <details className={"inspector-card " + className} open={expanded} data-tone={tone} data-help={help}>
      <summary>
        <CardHeading title={title} status={status} />
      </summary>
      {children}
    </details>
  );
}

const themeKey = "scientific-studio-theme";
const isLight = () => document.documentElement.classList.contains("light");

function subscribeTheme(listener: () => void) {
  window.addEventListener("studio-theme", listener);
  return () => window.removeEventListener("studio-theme", listener);
}

export function useStudioLight() {
  return useSyncExternalStore(subscribeTheme, isLight);
}

function applyTheme(light: boolean) {
  document.documentElement.classList.toggle("light", light);
  window.dispatchEvent(new Event("studio-theme"));
}

export function StudioLogo({ name, assets, icon, light, gallery = false }: {
  name: string;
  assets: string;
  icon: string;
  light?: boolean;
  gallery?: boolean;
}) {
  const theme = useStudioLight();
  const wordmark = assets + "logo-" + ((light ?? theme) ? "light" : "dark") + ".svg";
  return (
    <>
      <picture>
        <source media="(min-width: 1151px)" srcSet={wordmark} />
        <img src={gallery ? wordmark : assets + icon} alt={name} />
      </picture>
      <small>Studio</small>
    </>
  );
}

export function ThemeButton({ id }: { id?: string }) {
  const light = useStudioLight();
  return (
    <button
      id={id}
      type="button"
      aria-label="Switch theme"
      title={light ? "Use dark theme" : "Use light theme"}
      onClick={() => {
        const value = light ? "dark" : "light";
        try {
          localStorage.setItem(themeKey, value);
          if (["localhost", "127.0.0.1"].includes(location.hostname))
            document.cookie = themeKey + "=" + value + "; Path=/; SameSite=Strict; Max-Age=31536000";
        } catch {
          /* Keep the in-memory preference. */
        }
        applyTheme(!light);
      }}
    >
      {light ? <Moon size={16} /> : <Sun size={16} />}
    </button>
  );
}

const studyIcons = {
  Dashboard: ChartNoAxesCombined,
  Samples: Table2,
  Explore: ScanSearch,
  Python: CodeXml,
  Runs: History,
};
export function StudyTabs({
  dashboard,
  items,
}: {
  dashboard: boolean;
  items: { label: keyof typeof studyIcons; action: () => void; disabled?: boolean; help?: string }[];
}) {
  return (
    <div className="study-tabs" role="group" aria-label="Study views">
      {items.map(({ label, action, disabled, help }) => {
        const Icon = studyIcons[label];
        return (
          <button
            key={label}
            type="button"
            onClick={action}
            disabled={disabled}
            data-help={help}
            aria-pressed={label === "Dashboard" ? dashboard : label === "Samples" ? !dashboard : undefined}
          >
            <Icon size={16} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

export function installStudio(previousThemeKey = "theme") {
  if (document.getElementById("scientific-studio-design")) return;
  const restore = () => {
    try {
      // Loopback servers use separate ports, and therefore separate local storage.
      const shared = ["localhost", "127.0.0.1"].includes(location.hostname)
        ? document.cookie
            .split("; ")
            .find((item) => item.startsWith(themeKey + "="))
            ?.split("=")[1]
        : undefined;
      const light =
        (shared ?? localStorage.getItem(themeKey) ?? localStorage.getItem(previousThemeKey)) === "light";
      if (light !== isLight()) applyTheme(light);
    } catch {
      /* Storage is optional. */
    }
  };
  restore();
  window.addEventListener("focus", restore);
  window.addEventListener("storage", (event) => {
    if (event.key === themeKey) restore();
  });
  const style = document.createElement("style");
  style.id = "scientific-studio-design";
  style.textContent = studioDesign;
  document.head.append(style);
}

export type ProjectTab = {
  id: string | number;
  name: string;
  dirty: boolean;
  active: boolean;
  activate: () => void;
  close: () => void;
  rename?: (name: string) => void;
};
export function ProjectTabs({ tabs }: { tabs: ProjectTab[] }) {
  return (
    <>
      {tabs.map((tab) => (
        <div key={tab.id} className={"studio-project" + (tab.active ? " active" : "")}>
          {tab.active && tab.rename ? (
            <input
              aria-label="Project name"
              maxLength={80}
              value={tab.name}
              onChange={(event) => tab.rename?.(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          ) : (
            <button aria-pressed={tab.active} title={tab.name} onClick={tab.activate}>
              {tab.name || "Untitled"}
            </button>
          )}
          {tab.dirty && <i title="Unsaved changes" aria-label="Unsaved changes" />}
          <button title="Close project" aria-label={"Close project " + tab.name} onClick={tab.close}>
            <X size={14} />
          </button>
        </div>
      ))}
    </>
  );
}

export function TreeHeader({
  name,
  expanded,
  toggle,
  commands,
  compare,
  id,
}: {
  name: string;
  expanded: boolean;
  toggle: () => void;
  commands: () => void;
  compare?: () => void;
  id?: string;
}) {
  return (
    <div className="tree-head">
      <button id={id} aria-label="Model tree" title={name} aria-expanded={expanded} onClick={toggle}>
        <FolderTree size={15} />
        <span>{name}</span>
        <ChevronRight size={15} />
      </button>
      <button aria-label="Search model commands" title="Search commands" onClick={commands}>
        <Search size={15} />
      </button>
      {compare && (
        <button title="Compare models and fields" aria-label="Compare models and fields" onClick={compare}>
          <Columns2 size={15} />
        </button>
      )}
    </div>
  );
}

export function GallerySearch({
  value,
  search,
  title = "Search examples",
  id,
}: {
  value?: string;
  search?: (query: string) => void;
  title?: string;
  id?: string;
}) {
  return (
    <label className="example-search">
      <Search size={16} aria-hidden="true" />
      <input
        id={id}
        type="search"
        aria-label="Search examples"
        placeholder="Search examples"
        title={title}
        value={value}
        onChange={search ? (event) => search(event.target.value) : undefined}
      />
    </label>
  );
}
export function GalleryFilters({
  choices,
  value,
  select,
}: {
  choices: string[];
  value: string;
  select: (value: string) => void;
}) {
  const marks: Record<string, typeof Box> = {
    "2D": Shapes,
    "3D": Box,
    Studies: FlaskConical,
    Models: Box,
    Checks: CircleCheck,
    Favorites: Star,
  };
  return (
    <>
      {choices.map((label) => {
        const Icon = marks[label];
        return (
          <button key={label} data-dimension={label} aria-pressed={label === value} onClick={() => select(label)}>
            {Icon && <Icon size={16} aria-hidden="true" />}
            {label}
          </button>
        );
      })}
    </>
  );
}
export function StartRun({
  disabled,
  help,
  run,
  id,
}: {
  disabled?: boolean;
  help?: string;
  run?: () => void;
  id?: string;
}) {
  return (
    <button
      id={id}
      className="primary"
      disabled={disabled}
      data-help={help || "Solve the planned samples."}
      onClick={run}
    >
      <Play size={16} />
      Start run
    </button>
  );
}

export function SolveAction({
  busy,
  blocked,
  label,
  action,
  id,
}: {
  busy: boolean;
  blocked?: boolean;
  label: string;
  action?: () => void;
  id?: string;
}) {
  const hint = busy
    ? "Stop the current calculation."
    : label === "Run sweep"
      ? blocked
        ? "Choose different start and stop values."
        : "Solve a copy of the model for each sample."
      : blocked
        ? "Resolve model errors or mesh limits before solving."
        : "Build the mesh and solve the active equations.";
  const [verb, ...detail] = (busy ? "Stop" : label).split(" ");
  return (
    <button
      id={id}
      disabled={!busy && blocked}
      className={busy ? "stop" : "primary"}
      data-help={hint}
      aria-label={busy ? "Stop" : label}
      onClick={action}
    >
      {busy ? <Square size={16} /> : <Play size={16} />}
      <span>
        {verb}
        {detail.length > 0 && <span className="solve-detail">{" " + detail.join(" ")}</span>}
      </span>
    </button>
  );
}

const numeric = (v:number) => String(+v.toPrecision(5));
export function ScaleRange({
  values,
  digits = 5,
  low,
  high,
  colors, scaleFactor, logFloor = 1e-6,
  log,
  set,
  unit,
  reset,
  manual,
  reference,
}: {
  values: number[];
  digits?: number;
  low: number;
  high: number;
  colors: string[]; scaleFactor?: number; logFloor?: number;
  log: boolean;
  unit: string;
  set: (limits: [number, number]) => void;
  reset: () => void;
  manual: boolean;
  reference?: number[];
}) {
  const marker = useRef<HTMLElement>(null);
  const [editing, edit] = useState(-1);
  const domain = useMemo(() => {
    let min = Infinity,
      max = -Infinity;
    for (const samples of [values, reference ?? []])
      for (const value of samples) {
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
    return [min, max];
  }, [values, reference]);
  const min = Math.min(domain[0], low),
    max = Math.max(domain[1], high);
  const floor = Math.max(min, max * logFloor);
  const map = (v:number) => log && floor > 0 ? Math.log(Math.max(v,floor)) : scaleFactor ? Math.asinh(v/scaleFactor) : v;
  const start = map(min), span = map(max)-start;
  const position = (v:number) => span > 0 ? Math.max(0, Math.min(1,(map(v)-start)/span)) : 0.5;
  const bins = useMemo(() => {
    const counts = new Uint32Array(60);
    for (const value of values) counts[Math.min(59, Math.floor(position(value) * 60))]++;
    const peak = Math.sqrt(Math.max(1, ...counts));
    return Array.from(counts, (count) => Math.sqrt(count) / peak);
  }, [values, min, max, log, scaleFactor, logFloor]);
  useEffect(() => {
    const node = marker.current!;
    const root = node.closest(".work2,.work3,#stage") ?? node;
    const track = (event: Event) => {
      const value = (event as CustomEvent).detail.value;
      node.hidden = !Number.isFinite(value);
      if (!node.hidden) node.style.left = 100 * position(value) + "%";
    };
    node.hidden = true;
    root.addEventListener("field-sample", track);
    return () => root.removeEventListener("field-sample", track);
  }, [values, min, max, log, scaleFactor, logFloor]);

  const effectiveLow = log ? Math.max(low, high * logFloor) : low;
  const a = position(effectiveLow),
    b = position(high);
  const largest = Math.max(Math.abs(low), Math.abs(high));
  const shown = displayQuantity(largest, unit).unit;
  const ends = [effectiveLow, high].map((stored, i) => {
    const value = displayQuantity(stored, unit, largest).value;
    const label = i ? "Maximum" : "Minimum";
    return editing === i ? (
      <input
        key={i}
        className="scale-entry"
        aria-label={label}
        autoFocus
        defaultValue={String(value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === "Escape") edit(-1);
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = parseQuantity(e.target.value, shown, unit);
          if (e.target.value.trim() && Number.isFinite(v) && (!log || v > 0) && (i ? v > effectiveLow : v < high))
            set(i ? [low, v] : [v, high]);
          edit(-1);
        }}
      />
    ) : (
      <button
        key={i}
        aria-label={"Edit " + label.toLowerCase() + " color limit"}
        onClick={() => edit(i)}
        data-help={"Enter the " + label.toLowerCase() + " color limit in " + shown + "."}
      >
        {i ? (high < max ? "≥" : "") : effectiveLow > min ? "≤" : ""}
        {String(+value.toPrecision(Math.max(1,Math.min(10,Math.trunc(digits) || 5))))}
      </button>
    );
  });
  return (
    <div className="live-scale" role="group" aria-label="Color limits">
      {ends[0]}
      <div
        className="scale-range"
        onDoubleClick={reset}
        data-help="Drag a handle to adjust contrast. Double-click to reset. Bars show sample counts on a square-root scale."
      >
        <svg viewBox="0 0 240 24" preserveAspectRatio="none" role="img" aria-label="Distribution of field samples">
          {bins.map((h, i) => (
            <rect key={i} x={i * 4} y={18 - h * 18} width="3.3" height={h * 18} fill="currentColor" />
          ))}
        </svg>
        <span
          style={{
            left: a * 100 + "%",
            right: (1 - b) * 100 + "%",
            background:
              high > low
                ? "linear-gradient(90deg," + colors.join(",") + ")"
                : colors[Math.floor(colors.length / 2)],
          }}
        />
        {[a, b].map((p, i) => (
          <input
            key={i}
            type="range"
            min="0"
            max="1000"
            disabled={max <= min}
            aria-label={i ? "Upper color limit" : "Lower color limit"}
            aria-valuetext={numeric(i ? high : effectiveLow) + " " + unit}
            value={Math.round(p * 1000)}
            onChange={(event) => {
              const t = +event.target.value / 1000;
              const v =
                t === 0 ? min : t === 1 ? max : log && floor > 0 ? Math.exp(start+t*span) : scaleFactor ? scaleFactor*Math.sinh(start+t*span) : min + t * (max - min);
              if (i ? v > effectiveLow : v < high) set(i ? [low, v] : [v, high]);
            }}
          />
        ))}
        <i ref={marker} hidden />
      </div>
      {ends[1]}
      <small>
        {log ? "log · " : scaleFactor ? "asinh · " : ""}
        {shown}
      </small>
      <button aria-label="Auto range" disabled={!manual} onClick={reset}>
        <RotateCcw />
      </button>
    </div>
  );
}


export function usePlayback() {
  const [playing, play] = useState(false);
  const [reverse, backwards] = useState(false);
  const [loop, repeat] = useState(false);
  const [speed, setSpeed] = useState(1);
  return {playing,play,reverse,backwards,loop,repeat,speed,setSpeed};
}

export function PlaybackBar({controller,strip,recording=false,onEnd,children,prefix,increment=1,label="Time frame",offset=0,duration,last,index,seek,unit}: {
  controller:ReturnType<typeof usePlayback>; strip?: Ref<HTMLDivElement>; recording?:boolean; onEnd?:()=>void;
  children?:ReactNode; prefix?:ReactNode; increment?:number; label?:string; offset?:number; duration:number; last:number; index:number; seek:(index:number)=>void; unit:string;
}) {
  const {playing,play,reverse,backwards,loop,repeat,speed,setSpeed}=controller;
  useEffect(() => {
    if (!playing || last <= 0) return;
    const end = reverse ? 0 : last;
    if (index === end && (!loop || recording)) {
      play(false);
      onEnd?.();
      return;
    }
    const timer = setTimeout(() => seek(index === end ? last - end : Math.max(0,Math.min(last,index + (reverse ? -increment : increment)))), Math.max(60, Math.min(300, 5000 * increment / last)) / speed);
    return () => clearTimeout(timer);
  }, [playing, index, last, seek, speed, reverse, loop, recording, onEnd, increment]);
  return (
    <div ref={strip} className="time-strip">{prefix}
      <button disabled={recording || !index} aria-label="Previous frame" onClick={()=>{play(false);seek(Math.max(0,index-increment))}}><StepBack/></button>
      <button disabled={recording} aria-label={playing ? "Pause" : "Play"} onClick={() => {
        if (!playing && index === (reverse ? 0 : last)) seek(reverse ? last : 0);
        play(!playing);
      }}>{playing ? <Pause /> : <Play />}</button>
      <button disabled={recording || index>=last} aria-label="Next frame" onClick={()=>{play(false);seek(Math.min(last,index+increment))}}><StepForward/></button>
      <button disabled={recording} aria-label="Reverse playback" aria-pressed={reverse} onClick={()=>backwards(!reverse)}><Rewind/></button>
      <button disabled={recording} aria-label="Loop playback" aria-pressed={loop} onClick={()=>repeat(!loop)}><Repeat/></button>
      <button disabled={recording} aria-label="Playback speed" data-help="Cycle between 1×, 2× and half speed."
        onClick={()=>setSpeed(speed === 2 ? 0.5 : speed*2)}>{speed}×</button>
      <input disabled={recording} aria-label={label} type="range" min={0} max={last} value={index}
        aria-valuetext={numeric(offset + duration * index / Math.max(1,last)) + " "+unit}
        onChange={e => {play(false); seek(+e.target.value)}} />
      <output>{numeric(offset + duration * index / Math.max(1,last))}{!prefix && " / "+numeric(offset + duration)} {unit}</output>
      {children}
    </div>
  );
}

export function PlaneOffset({position,minimum=0,span,unit,move}:{
  position:number;minimum?:number;span:number;unit:string;move:(position:number)=>void;
}){
  return <>
    <input aria-label="Plane position" data-help="Move the section along the selected normal, or Shift-drag up and down in the viewport."
      type="range" min={minimum} max={1000} value={Math.round(position*1000)} onChange={e=>move(+e.target.value/1000)}/>
    <label className="plane-distance">
      <input type="number" step="any" aria-label={"Plane offset ("+unit+")"} disabled={!(span>0)}
        key={position+":"+span} defaultValue={+((position-.5)*span).toPrecision(7)}
        onKeyDown={event=>{
          if(event.key==="Escape")event.currentTarget.value=event.currentTarget.defaultValue;
          if(event.key==="Enter"||event.key==="Escape")event.currentTarget.blur();
        }}
        onBlur={event=>{
          const input=event.currentTarget;
          const value=.5+input.valueAsNumber/span;
          input.value=input.defaultValue;
          if(Number.isFinite(value))move(Math.min(1,Math.max(minimum/1000,value)));
        }}/>
      {unit}
    </label>
  </>;
}

export function PlanePlayer({axis,index,last,size,unit,offset,orient,seek,increment}: {
  axis:number; index:number; last:number; size:number; unit:string; offset:number;
  orient:(axis:number)=>void; seek:(index:number)=>void; increment?:number;
}) {
  const controller=usePlayback();
  return <PlaybackBar controller={controller} label="Plane position" unit={unit} index={index} last={last}
    duration={size} offset={offset} seek={seek} increment={increment}
    prefix={<div role="group" aria-label="Slice axis">{["X","Y","Z"].map((name,i)=>
      <button key={name} aria-pressed={i===axis} onClick={()=>{controller.play(false);orient(i)}}>{name}</button>
    )}</div>} />;
}

export function SlicePlayback({shape,size,seek}: {
  shape:number[]; size:number[]; seek:(axis:number,index:number)=>void;
}) {
  const [axis,select]=useState(2);
  const [indices,show]=useState(()=>shape.map(n=>Math.floor(n/2)));
  return <PlanePlayer axis={axis} unit="mm" index={indices[axis]} last={shape[axis]-1}
    size={size[axis]} offset={axis===2?0:-size[axis]/2}
    seek={next=>{show(indices.map((v,i)=>i===axis?next:v));seek(axis,next)}}
    orient={next=>{select(next);seek(next,indices[next])}} />;
}

type Weights = [number,number,number];
/** Vertical handles match the piecewise-linear opacity shader. */
export function OpacityEditor({value,change,colors,bins=[]}:{
  value:Weights;change:(v:Weights)=>void;colors:readonly string[];bins?:number[];
}){
  const active=useRef<number|null>(null);
  const edit=(event:React.PointerEvent<SVGSVGElement>)=>{
    const rect=event.currentTarget.getBoundingClientRect();
    if(event.type==="pointerdown"){
      active.current=Math.min(2,Math.max(0,Math.round(((event.clientX-rect.left)*240/rect.width-10)/110)));
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if(active.current===null)return;
    const updated:Weights=[...value];
    updated[active.current]=Math.max(0,Math.min(1,Math.round((70-(event.clientY-rect.top)*80/rect.height)/.6)/100));
    change(updated);
  };
  return <div style={{display:"grid",gap:4}}>
    <svg aria-label="Opacity curve" viewBox="0 0 240 80" style={{width:"100%",display:"block",background:"#101724",borderRadius:6,cursor:"ns-resize",touchAction:"none"}}
      onPointerDown={edit} onPointerMove={edit} onLostPointerCapture={()=>{active.current=null}}>
      {[10,40,70].map(y=><path key={y} stroke="#364156" d={"M10 "+y+"h220"}/>)}
      {bins.map((v,i)=><rect key={i} x={10+220*i/bins.length} y={70-60*v} width={218/bins.length} height={60*v} fill="#506382"/>)}
      <path d={"M10 70 "+value.map((v,i)=>"L"+(10+110*i)+" "+(70-60*v)).join(" ")+" L230 70"} fill="#f3a44830"/>
      <polyline stroke="#ffba69" strokeWidth="2" fill="none" points={value.map((v,i)=>(10+110*i)+","+(70-60*v)).join(" ")}/>
      {value.map((v,i)=><circle key={i} cx={10+110*i} cy={70-60*v} r="5" fill="#fff" stroke="#fd9f42"><title>{Math.round(v*100)}%</title></circle>)}
    </svg>
    <div style={{height:6,margin:"0 4%",background:"linear-gradient(90deg,"+colors.join(",")+")"}}/>
    <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
    {Object.entries({Soft:[0,.12,.48],Core:[0,.03,1],Halo:[.08,.55,.72]}).map(([name,v])=>
      <button key={name} type="button" onClick={()=>change(v as Weights)}>{name}</button>)}
    </div>
  </div>
}
const fieldViews = {
  Surface:"Inspect the outer surface of the field.",
  Slice:"Read the field on a plane through the model.",
  Clip:"Remove part of the model to reveal its interior.",
  Isosurface:"Show surfaces of equal field value.",
  Volume:"Look through the field using a transparent volume.",
  Streamlines:"Trace paths through the vector field.",
  Deformation:"Inspect motion from the mechanical solution.",
};

export type FieldView = keyof typeof fieldViews;
export type FieldAppearance = {
  palette: string;
  mapping: "linear" | "log" | "asinh";
  transfer?: [number,number,number];
  cross?: boolean;
  normal?:PlaneNormal;
  nestedLevels?: boolean;
  isolines?: boolean;
  ghost?:boolean; shellBehind?:boolean; shellOpacity?:number; overlay?:boolean; meshOpacity?:number; meshColor?:string;
  contourLabels?:boolean; linked?:boolean; showMax?:boolean;
  density?:number; animate?:boolean; arrows?:number; probeSeeds?:boolean;
  paths?:boolean; sliceFlow?:boolean; local?:boolean;
};
type FieldObjects={
  title:string; opacity:number; fade:(opacity:number)=>void;
  items:{name:string;color:string;detail:string;visible:boolean}[];
  toggle:(index:number|null,visible:boolean)=>void;
};
export type FieldControlsProps = {
  view: string;
  select: (view:FieldView)=>void;
  appearance: FieldAppearance;
  change: (patch:Partial<FieldAppearance>)=>void;
  limits?:{low:number;high:number;manual:boolean;set:(bounds?:[number,number])=>void};
  objects?:FieldObjects[];
  capabilities: {
    vectors?:boolean; displacement?:boolean; log?:boolean; signed?:boolean;
    oblique?:boolean; contours?:boolean; asinh?:boolean;
    mesh?:boolean; solids?:boolean; linked?:boolean; maximum?:boolean; light?:boolean;
    arrows?:boolean; lines?:boolean; animate?:boolean; probes?:boolean;
    surfaceRange?:boolean; flowName?:string;
  };
  sampling?:{method:string;quadratic:boolean;set:(method:string)=>void};
  phase?:{value:number;set:(value:number)=>void};
  streamlineSettings?:{controls:ReactNode;count?:number};
  stream?:{mode:string;region:string;regions:string[];set:(mode:string,region:string)=>void};
  actions?:ReactNode;
  colorOptions?:ReactNode;
  mobility?:{value?:number;set:(value?:number)=>void};
  nodalDifference?:boolean;
  settingsHost?:Element;
  inline?:boolean;
  allowStyleSaving?:boolean;
  gallery?:{icon:(view:FieldView)=>ReactNode; range:ReactNode; shortcuts:ReactNode};
  crop?:GridCropOptions;
};

// Canvas implementations retain the native sample representation. The same
// control tree drives both React editors and the standalone browser adapter.
export function FieldControls({view,select,appearance,change,capabilities,actions,colorOptions,mobility,nodalDifference,settingsHost,inline,gallery,allowStyleSaving=true,crop,objects,limits,sampling,phase,stream,streamlineSettings}: FieldControlsProps) {
  const choices=(Object.keys(fieldViews) as FieldView[]).filter(key=>
    key==="Streamlines" ? capabilities.vectors : key==="Deformation" ? capabilities.displacement : true);
  const scalar=view!=="Streamlines" && view!=="Deformation";
  const mesh=capabilities.mesh && ["Slice","Clip","Surface","Deformation"].includes(view);
  const solids=capabilities.solids && ["Slice","Isosurface","Streamlines"].includes(view);
  const style=meshAppearance(!!capabilities.light);
  const opacity=appearance.meshOpacity??style.meshOpacity;
  const toggle=(key:keyof FieldAppearance,label:string)=><label>{label}
    <input type="checkbox" checked={!!appearance[key]} onChange={e=>change({[key]:e.target.checked})}/>
  </label>;
  const sliceLayers=view==="Slice" && (capabilities.contours || capabilities.arrows || capabilities.flowName);
  const surfaceFlow=view==="Surface" && capabilities.flowName;
  const [styles,saveStyles]=useState<Record<string,Partial<FieldAppearance>>>({});
  const saved=styles[view];
  const overlays=[
    sliceLayers && appearance.isolines && capabilities.contours && "Isolines",
    sliceLayers && capabilities.arrows && appearance.arrows && "Arrows",
    capabilities.flowName && (surfaceFlow ? appearance.paths : sliceLayers && appearance.sliceFlow) && "Flow",
    mesh && appearance.overlay && "Mesh",
    solids && appearance.ghost && "Solids",
  ].filter(Boolean);
  const colors=palettes[(capabilities.signed?"Balance":appearance.palette) as keyof typeof palettes];
  const controls=<>
    {!inline && <PlotSettingsHeading/>}
    <div className="studio-field-settings" id="colorTools">
    <details key={"colors-"+view} open={!gallery && (!inline || view!=="Deformation")} className="plot-colors"><summary>{gallery?.range ?? (inline?"Color & scale":"Appearance")}
      {inline && !gallery && colors && <i aria-hidden className="palette-sample" style={{background:"linear-gradient(90deg,"+colors.join(",")+")"}}/>}
    </summary><div className="viewport-appearance">
      <label>Palette
        <select id="palette" aria-label="Palette" disabled={capabilities.signed}
          value={capabilities.signed?"Balance":appearance.palette} onChange={event=>change({palette:event.target.value})}>
          {["Auto",...Object.keys(palettes)].map(name=><option key={name}>{name}</option>)}
        </select>
      </label>
      <label>Scale
        <select id="colorScale" aria-label="Scale" value={appearance.mapping}
          onChange={event=>change({mapping:event.target.value as FieldAppearance["mapping"]})}>
          <option value="linear">Linear</option>
          <option value="log" disabled={!capabilities.log}>Logarithmic</option>
          {capabilities.asinh && <option value="asinh">Asinh</option>}
        </select>
      </label>
      {limits&&<label>Manual limits<input type="checkbox" checked={limits.manual}
        onChange={e=>limits.set(e.target.checked?[limits.low,limits.high]:undefined)}/></label>}
      {limits?.manual&&(["Minimum","Maximum"] as const).map((text,i)=>
        <label key={text}>{text}<input type="number" step="any" key={i?limits.high:limits.low}
          aria-label={text+" color limit"} defaultValue={i?limits.high:limits.low}
          onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}}
          onBlur={e=>{
            const value=e.target.valueAsNumber;
            const low=i?limits.low:value,high=i?value:limits.high;
            if(Number.isFinite(value)&&high>low&&(appearance.mapping!=="log"||low>0)){
              if(capabilities.signed&&value!==0)limits.set([-Math.abs(value),Math.abs(value)]);
              else if(!capabilities.signed)limits.set([low,high]);
              else e.target.value=String(i?limits.high:limits.low);
            }
            else e.target.value=String(i?limits.high:limits.low);
          }}/></label>)}
      {colorOptions}
      {capabilities.surfaceRange&&view==="Surface"&&toggle("local","Surface range")}
      {scalar&&capabilities.maximum&&toggle("showMax","Domain maximum")}
    </div></details>
    {gallery?.shortcuts}
    {(mesh||solids||sliceLayers||surfaceFlow||!!objects?.length)&&<details open={!inline} className="plot-layers"><summary>Layers
      {inline && <small>{overlays.length>2 ? overlays.length+" active" : overlays.join(" · ") || "Off"}</small>}
    </summary><div className="viewport-appearance">
      {view==="Slice"&&capabilities.contours&&<LayerControl label="Isolines" visible={!!appearance.isolines} toggle={isolines=>change({isolines})}>
        {toggle("contourLabels","Label isolines")}
      </LayerControl>}
      {sliceLayers&&capabilities.arrows&&<label>Direction arrows<select value={appearance.arrows??0} onChange={e=>change({arrows:+e.target.value})}>
        <option value={0}>Off</option><option value={6}>Sparse</option><option value={12}>Normal</option><option value={18}>Dense</option></select></label>}
      {(sliceLayers||surfaceFlow)&&capabilities.flowName&&<LayerControl label={capabilities.flowName+" lines"}
        visible={!!(surfaceFlow?appearance.paths:appearance.sliceFlow)}
        toggle={visible=>change(surfaceFlow?{paths:visible}:{sliceFlow:visible})}/>}
      {mesh&&<LayerControl label="Mesh overlay" visible={!!appearance.overlay} toggle={overlay=>change({overlay})}
        opacity={opacity} opacityLabel="Mesh opacity" fade={meshOpacity=>change({meshOpacity})}>
        <label>Edge color<input type="color" aria-label="Mesh edge color" value={appearance.meshColor??style.meshColor}
          onChange={e=>change({meshColor:e.target.value})}/></label>
        <button type="button" onClick={()=>change({meshColor:undefined,meshOpacity:undefined})}>Reset mesh style</button>
      </LayerControl>}
      {solids&&<LayerControl label="Transparent solids" visible={!!appearance.ghost} toggle={ghost=>change({ghost})}
        opacity={appearance.shellOpacity??shellOpacity(view)} opacityLabel="Shell opacity" minimum={.01} maximum={.95}
        fade={shellOpacity=>change({shellOpacity})}/>}
      {mesh && solids && appearance.overlay && appearance.ghost && view==="Slice" &&
        <label>On top<select value={appearance.shellBehind?"mesh":"shell"} onChange={event=>change({shellBehind:event.target.value==="mesh"})}>
          <option value="shell">Solid outlines</option><option value="mesh">Mesh overlay</option>
        </select></label>}
      {objects?.map((group,i)=><details key={i} className="field-objects"><summary>{group.title} · {group.items.filter(item=>item.visible).length}/{group.items.length}</summary>
        <label>All geometry<input type="checkbox" checked={group.items.every(item=>item.visible)}
          ref={node=>{if(node)node.indeterminate=group.items.some(item=>item.visible)&&group.items.some(item=>!item.visible)}}
          onChange={e=>group.toggle(null,e.target.checked)}/></label>
        {!solids&&<label>Object opacity<input type="range" min=".05" max="1" step=".05" value={group.opacity} onChange={e=>group.fade(+e.target.value)}/></label>}
        {group.items.map((item,k)=><label key={k} title={item.detail}><span style={{borderLeft:"3px solid "+item.color,paddingLeft:6}}>{item.name}</span>
          <input type="checkbox" aria-label={item.name} checked={item.visible} onChange={e=>group.toggle(k,e.target.checked)}/></label>)}
      </details>)}
    </div></details>}
    <details key={view} open={!gallery && (!inline || !["Slice","Surface","Deformation"].includes(view))} className={streamlineSettings?"field-visual stream-settings":"field-visual"}>
      <summary>{streamlineSettings ? "Streamlines" : inline ? view+" settings" : "Visualization"}
        {streamlineSettings?.count!==undefined && <small>{streamlineSettings.count} paths</small>}
      </summary>
      <div className="viewport-appearance">
      {streamlineSettings?.controls}
      {sampling&&<label>Sampling<select value={sampling.method} onChange={e=>sampling.set(e.target.value)}>
        {sampling.quadratic&&<option value="quadratic">Quadratic · by material</option>}
        <option value="material">By material</option><option value="raw">Raw elements</option><option value="nodal">Smooth across all</option>
      </select></label>}
      {phase&&<label>Phase · {phase.value}°<input aria-label="Phase angle" type="range" min="0" max="359" value={phase.value} onChange={e=>phase.set(+e.target.value)}/></label>}
      {stream&&<>
        <label>Flow<select value={stream.mode} onChange={e=>stream.set(e.target.value,stream.region)}>
          <option>Arrows</option><option>Streamlines</option></select></label>
        <label>Region<select value={stream.region} onChange={e=>stream.set(stream.mode,e.target.value)}>
          <option value="all">Whole sample</option>{stream.regions.map((text,i)=><option key={i} value={i}>{text}</option>)}</select></label>
      </>}

      {capabilities.lines&&capabilities.probes&&toggle("probeSeeds","Seed at probes")}
      {capabilities.lines&&!(capabilities.probes&&appearance.probeSeeds)&&<label>Line density<select value={appearance.density??fieldDefaults.density} onChange={e=>change({density:+e.target.value})}>
        <option value={4}>Low</option><option value={6}>Medium</option><option value={9}>High</option></select></label>}
      {view==="Streamlines"&&capabilities.animate&&toggle("animate","Animate direction")}
      {view==="Slice"&&capabilities.linked&&toggle("linked","Linked section")}
      {view==="Slice" && <>

        <label id="sliceBox">Three planes<input type="checkbox" checked={!!appearance.cross}
          disabled={!!appearance.normal} onChange={e=>change({cross:e.target.checked})}/></label>
      </>}
      {capabilities.oblique && ["Slice","Clip","Volume"].includes(view) && <>
        <PlaneControl normal={appearance.normal} set={normal=>change({normal,cross:false})}/>
      </>}
      {view==="Isosurface" && <label>Three levels<input type="checkbox" checked={!!appearance.nestedLevels}
        onChange={e=>change({nestedLevels:e.target.checked})}/></label>}
      {view==="Volume" && <>
        <div className="spread"><strong>Opacity weights</strong><button onClick={()=>change({transfer:undefined})}>Reset</button></div>
        <OpacityEditor value={appearance.transfer??[0,.5,1]} colors={palettes[appearance.palette as keyof typeof palettes]??palettes.Viridis} change={transfer=>change({transfer})}/>
        {["Low","Middle","High"].map((label,i)=><label key={label}>{label}
          <input type="range" min={0} max={1} step={.01} value={(appearance.transfer??[0,.5,1])[i]}
            onChange={e=>{
              const transfer:[number,number,number]=[...(appearance.transfer??[0,.5,1])];
              transfer[i]=+e.target.value;
              change({transfer});
            }}/>
        </label>)}
      </>}
      {mobility&&<>
        <label data-help="Steady drift from seeds at mobility × field. Playback is rescaled.">Trace positive charges
          <input type="checkbox" checked={!!mobility.value} onChange={e=>mobility.set(e.target.checked?1e-4:undefined)}/>
        </label>
        {mobility.value&&<label>Mobility (m²/V·s)
          <input type="number" step="any" min={1e-12} max={1e4} defaultValue={mobility.value}
            onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur()}}
            onBlur={e=>{if(e.target.validity.valid&&e.target.value)mobility.set(e.target.valueAsNumber);else e.target.value=String(mobility.value)}}/>
        </label>}
      </>}
      {nodalDifference&&<p>Subtract compares nodal averages.</p>}
    </div></details>
    {crop && <GridCrop crop={crop}/>}
    {inline && allowStyleSaving && <details className="plot-style"><summary>Plot style</summary><div className="plot-bookmarks" role="group" aria-label={view+" style"}>
      <button type="button" title="Keep the palette, opacity and overlays for this plot type while the inspector is open"
        onClick={()=>{
          const {palette,transfer,nestedLevels,isolines,ghost,shellBehind,shellOpacity,overlay,meshOpacity,meshColor,
            contourLabels,showMax,arrows,paths,sliceFlow}=appearance;
          saveStyles({...styles,[view]:{palette,transfer,nestedLevels,isolines,ghost,shellBehind,shellOpacity,overlay,
            meshOpacity,meshColor,contourLabels,showMax,arrows,paths,sliceFlow}});
        }}>{saved?"Update style":"Save style"}</button>
      <button type="button" disabled={!saved} onClick={()=>saved&&change(saved)}>Restore style</button>
    </div></details>}
    </div>
  </>;
  return <>
    <FieldViews choices={choices.map(key=>({label:key,icon:gallery?.icon(key),help:fieldViews[key],active:key===view,run:()=>select(key)}))}/>
    {actions}
    {!inline && <PlotSettingsButton/>}
    {settingsHost ? createPortal(controls,settingsHost) : inline ? null :
      <div popover="auto" role="dialog" aria-label="Plot settings" id="plot-settings">{controls}</div>}
  </>;
}

import type { FormEvent } from "react";

// Native number inputs can render a comma even when their DOM value contains a point.
export const decimalInput = {
  type: "text",
  inputMode: "decimal",
  onInput(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    if (!input.value.includes(",")) return;
    const { selectionStart, selectionEnd } = input;
    input.value = input.value.replaceAll(",", ".");
    input.setSelectionRange(selectionStart, selectionEnd);
  },
} as const;

export function decimalValue(text: string) {
  const value = text.trim();
  return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) ? Number(value) : NaN;
}

type PlaneNormal=[number,number,number];
export function PlaneControl({ normal, set }: { normal?: PlaneNormal; set: (n?: PlaneNormal) => void }) {
  const [direction, edit] = useState<PlaneNormal>(normal ?? [1, 1, 1]);
  const [revision, reset] = useState(0);
  useEffect(()=>{
    if(normal && normal.some((n,i)=>Math.abs(n-direction[i]/Math.hypot(...direction))>1e-8)) {
      edit(normal.map(v=>+v.toPrecision(5)) as PlaneNormal);
      reset(value=>value+1);
    }
  },[normal]);
  const length = Math.hypot(...direction);
  return (
    <div>
      <label>
        Oblique plane
        <input
          type="checkbox"
          checked={!!normal}
          disabled={!normal && !length}
          onChange={(e) => set(e.target.checked ? (direction.map((n) => n / length) as PlaneNormal) : undefined)}
        />
      </label>
      {normal && (
        <>
          <div style={{ display: "flex", gap: 3 }}>
            {direction.map((n, i) => (
              <input
                key={3*revision+i}
                style={{ width: "31%" }}
                aria-label={"Normal " + "xyz"[i]}
                {...decimalInput}
                defaultValue={n}
                onBlur={(e) => {
                  e.currentTarget.value = String(n);
                }}
                onChange={(e) => {
                  const value = decimalValue(e.currentTarget.value);
                  if (!Number.isFinite(value)) return;
                  const vec = direction.slice() as PlaneNormal;
                  vec[i] = value;
                  edit(vec);
                  const norm = Math.hypot(...vec);
                  if (norm && Number.isFinite(norm)) set(vec.map((x) => x / norm) as PlaneNormal);
                }}
              />
            ))}
          </div>
          <div role="group" aria-label="Section orientation" style={{display:"flex",gap:4,flexWrap:"wrap",marginBlock:6}}>
            {(["YZ","XZ","XY","Diagonal"] as const).map((name,i)=>
              <button type="button" key={name} onClick={()=>set(i===3?[1/Math.sqrt(3),1/Math.sqrt(3),1/Math.sqrt(3)]:
                [Number(i===0),Number(i===1),Number(i===2)])}>{name}</button>)}
            <button type="button" onClick={()=>set([-normal[0],-normal[1],-normal[2]])}>Reverse normal</button>
          </div>
          <small>{length ? "Normal x, y, z · drag the position slider" : "Enter a nonzero normal to update."}</small>
        </>
      )}
    </div>
  );
}

/** Keep the scene mounted while switching plot tools, legends and readouts. */
export function ScientificViewport({id,className="",tools,scene,scale,playback,analysis}:{
  id?:string;className?:string;tools:ReactNode;scene:ReactNode;
  scale?:ReactNode;playback?:ReactNode;analysis?:ReactNode;
}) {
  return <section id={id} className={"scientific-viewport "+className} aria-label="Scientific viewport">
    {tools}
    {scene}
    {scale}
    {playback}
    {analysis}
  </section>;
}

export function projectAxes(svg:SVGSVGElement,right:number[],down:number[]) {
  const signs=right.map((_,i)=>{
    const a=(i+1)%3,b=(i+2)%3;
    return down[a]*right[b]-right[a]*down[b]<0?-1:1;
  });
  svg.querySelectorAll("polygon").forEach((face,i)=>{
    const corners=[[1,1],[-1,1],[-1,-1],[1,-1]];
    face.setAttribute("points",corners.map(([u,v])=>{
      const c=[...signs];
      c[(i+1)%3]*=u;c[(i+2)%3]*=v;
      return [right,down].map(row=>12*row.reduce((sum,n,k)=>sum+n*c[k],0)).join(",");
    }).join(" "));
  });
  svg.querySelectorAll("g").forEach((group,i)=>{
    const x=right[i],y=down[i];
    group.setAttribute("visibility",Math.hypot(x,y)<.25?"hidden":"visible");
    group.children[0].setAttribute("x2",String(27*x));
    group.children[0].setAttribute("y2",String(27*y));
    group.children[1].setAttribute("transform","translate("+38*x+" "+38*y+")");
  });
}

export function ViewAxes({axes,focus}:{axes?:Ref<SVGSVGElement>;focus?:(axis:string)=>void}) {
  return <svg ref={axes} className="orientation-axes" viewBox="-45 -45 90 90" aria-hidden="true">
    {["X","Y","Z"].map((axis,i)=><g key={axis} color={["#f0747e","#35c79c","#629fff"][i]} fill="currentColor"
      onClick={focus?()=>focus(axis):undefined}>
      <line stroke="currentColor" strokeWidth="1.6"/>
      <text textAnchor="middle" dominantBaseline="central">{axis}</text>
    </g>)}
    {focus&&["X","Y","Z"].map((axis,i)=><polygon key={"face"+axis} fill={["#f0747e","#35c79c","#629fff"][i]}
      onClick={e=>focus((e.shiftKey?"-":"")+axis)}><title>{axis} view · Shift for opposite</title></polygon>)}
    <circle r="3" fill="var(--mute)" onClick={focus?()=>focus("Iso"):undefined}/>
  </svg>;
}

export function ThresholdSlider({value,change,disabled=false,step=.01}:{
  value:number;change:(fraction:number)=>void;disabled?:boolean;step?:number
}) {
  return <input aria-label="Threshold" type="range" min={step} max={1-step}
    step={step} disabled={disabled} value={value} onChange={event=>change(+event.target.value)}/>;
}

/** Persist named plot recipes independently of solver files and result arrays. */
export function ViewLibrary<T>({storageKey, snapshot, apply}: {
  storageKey:string;
  snapshot:()=>T;
  apply:(value:unknown)=>void;
}) {
  const [message, notify] = useState("");
  const [name, rename] = useState("");
  const [entries, update] = useState<[string,unknown][]>(() => {
    try {
      const rows = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(rows) && rows.every(r=>Array.isArray(r) && typeof r[0]==="string"))
        return rows.slice(0,24);
    } catch { /* Storage can be blocked in a private window. */ }
    return [];
  });
  const key=name.trim();
  const current=entries.find(([n])=>n===key);
  function commit(rows:[string,unknown][]) {
    try {
      localStorage.setItem(storageKey,JSON.stringify(rows));
      update(rows);
      notify("Library updated on this device.");
    } catch { notify("Browser storage unavailable or full."); }
  }
  return <details>
    <summary>View templates ({entries.length})</summary>
    <div style={{display:"grid",gap:8,paddingBlock:8}}>
      <input aria-label="Template name" maxLength={54} value={name} placeholder="Name this view"
        onChange={e=>{rename(e.target.value);notify("")}}/>
      <select aria-label="Saved templates" value={current?.[0]??""}
        onChange={e=>{rename(e.target.value);notify("")}}>
        <option value="">Choose a template</option>
        {entries.map(([n])=><option key={n}>{n}</option>)}
      </select>
      <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
        <button type="button" disabled={!key||(!current&&entries.length>=24)}
          onClick={()=>commit([[key,snapshot()],...entries.filter(([n])=>n!==key)])}>
          {current?"Update template":"Save template"}</button>
        <button type="button" disabled={!current} onClick={()=>{
          try {apply(current![1]); notify("View applied.");}
          catch {notify("Incompatible template. Check the fields, units and model regions.");}
        }}>Apply template</button>
        <button type="button" disabled={!current}
          onClick={()=>commit(entries.filter(([n])=>n!==key))}>Delete template</button>
      </div>
      {message && <small role="status">{message}</small>}
    </div>
  </details>;
}
