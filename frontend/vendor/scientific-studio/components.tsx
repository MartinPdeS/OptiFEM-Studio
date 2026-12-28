import { studioDesign } from "./design";
import { Fragment, useSyncExternalStore, type ReactNode, type KeyboardEvent } from "react";
import {
  Minus,
  Camera,
  Scan,
  Tags,
  Aperture,
  Undo2,
  Redo2,
  FileOutput,
  Columns2,
  FolderTree,
  Grid3X3,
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
  Clock,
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
  checks: CircleCheck,
  queue: Clock,

  lab: Cable,
};
export type NavigationItem = {
  key: string;
  section?: "Model" | "Compute" | "Analyze";
  label: string;
  icon: keyof typeof symbols;
  help?: string;
  disabled?: boolean;
  utility?: boolean;
};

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

type ExportProps = { python: () => void; publish: () => void; publishHelp?: string };
export function ExportActions({
  python,
  publish,
  publishHelp = "Export the project, figures, code and data.",
}: ExportProps) {
  return (
    <>
      <button
        type="button"
        className="railAction"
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
        className="railAction"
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
    </>
  );
}

export function WorkspaceNavigation({
  exports,
  items,
  active,
  select,
}: {
  exports?: ExportProps;
  items: NavigationItem[];
  active: string;
  select: (key: string) => void;
}) {
  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const host = event.currentTarget.parentElement!;
    const buttons = Array.from(
      host.querySelectorAll<HTMLButtonElement>(":scope > button[data-studio-nav]:enabled"),
    );
    const index = buttons.indexOf(event.currentTarget);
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
    <>
      {items.map((item) => {
        const Icon = symbols[item.icon];
        return (
          <Fragment key={item.key}>
            {item.section && <small className="waypoint">{item.section}</small>}
            <button
              type="button"
              className={item.utility ? "railAction" : undefined}
              data-studio-nav=""
              data-view={item.utility ? undefined : item.key}
              aria-pressed={item.utility ? undefined : item.key === active}
              aria-label={item.label}
              title={item.label}
              data-help={item.help}
              disabled={item.disabled}
              onKeyDown={navigate}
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
      {exports && <ExportActions {...exports} />}
    </>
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
              title={label}
              data-help={label}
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

type FieldChoice = { label: string; help: string; active: boolean; run: () => void; icon?: ReactNode };
export function FieldViews({ choices, label = "Field view" }: { choices: FieldChoice[]; label?: string }) {
  return choices.length ? (
    <div role="group" aria-label={label} className="result-group view-choices">
      {choices.map(({ label, active, help, icon, run }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          aria-pressed={active}
          data-help={help}
          title={help}
          onClick={run}
        >
          {icon}
          <span>{label}</span>
        </button>
      ))}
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
