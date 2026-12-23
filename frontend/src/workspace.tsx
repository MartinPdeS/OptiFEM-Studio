import { ContextHelp } from "./contextHelp";
import { MaterialRegions, RegionCoefficients } from "./materialRegions";
import { decimalInput, decimalValue } from "./decimal";
import { Options } from "./options";
import { triangleArea } from "./model";
import { LinkControl } from "./controls";
import { ExperimentControls, checks, globalDials, type Finding } from "./bench";
import { Experiment } from "./experiment";
import { ModelEquations, PhysicsSections } from "./guide";
import { Inspector, type InspectorPage } from "./inspector";
import type { SectionState } from "./archive";
import { Mode, Modes, physicsKind, PhysicsMark } from "./modes";
import { Modal } from "./controls";
import { Materials, SectionAssignment, ArrayTool, Parameters } from "./design";
import { Dock, useStudies, pythonScript } from "./studies";
import { Lab } from "./lab";
import { resolve, solids } from "./parameters";
import {
  X,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Ruler,
  FlaskConical,
  Copy,
  ClipboardPaste,
  Group as Bundle,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { Shape, faces, numeric } from "./model";
let clipboard: Shape[] = [];
import { useState, useRef, useEffect, ReactNode } from "react";
import {
  Box,
  MousePointer2,
  RectangleHorizontal,
  Circle,
  Hexagon,
  Hand,
  Undo2,
  Redo2,
  Plus,
  Minus,
  Play,
  Square,
  Magnet,
  ChartNoAxesCombined,
  SlidersHorizontal,
} from "lucide-react";
import {
  Project,
  Result,
  Selection,
  Curve,
  Point,
  View,
  Tool,
  color,
  title,
  item,
  tidyShape,
  download,
  clamp,
} from "./model";
import { Profile, Results, Reference, Palette, palettes } from "./analysis";
import { Focus, ImageDown, Grid3x3, Tags, Camera, ScanLine } from "lucide-react";
import { Properties, Check } from "./controls";
import { Drawing } from "./drawing";
import { run, parameterList, Scan as SweepData } from "./solver";
import { catalog, ExampleName } from "./catalog";
import { previews } from "./previews";
import { Sweep } from "./scan";
const tools = {
  select: MousePointer2,
  rectangle: RectangleHorizontal,
  circle: Circle,
  ellipse: Circle,
  polygon: Hexagon,
  pan: Hand,
};
type Props = {
  initial: Project;
  session?: SectionState;
  register: (snapshot?: () => SectionState) => void;
  active: boolean;
  light: boolean;
  change: (p: Project) => void;
  launch: (name: ExampleName) => void;
  save: (p: Project) => void;
};
export function Workspace({ initial, active, light, change, launch, save, session, register }: Props) {
  const [p, set] = useState(initial),
    [node, select] = useState<Selection>(
      session?.view === "result" ? "result" : session?.view === "mesh" ? "mesh" : "domain",
    ),
    [tool, setTool] = useState<Tool>("select"),
    [view, show] = useState<View>(session?.view ?? "design");
  const [result, data] = useState<Result | null>(
      session?.mesh ?? session?.runs.find((r) => r.run === session.runId)?.data ?? null,
    ),
    [field, setField] = useState(session?.field ?? 0),
    [point, probe] = useState<Point | null>(session?.point ?? null),
    [pin, setPin] = useState<Curve | null>(session?.pin ?? null);
  const [path, drawPath] = useState<Point[] | null>(session?.path ?? null),
    [profile, expandProfile] = useState(session?.profile ?? false),
    [contours, contour] = useState(session?.contours ?? false);
  const [bounds, limits] = useState<[number, number] | null>(session?.bounds ?? null);
  const colorControls = useRef<HTMLDivElement>(null);
  const [vertical, direction] = useState(session?.vertical ?? false),
    [snap, snapping] = useState(true),
    [overlay, setOverlay] = useState(session?.overlay ?? false),
    [zoom, zoomTo] = useState(1),
    [fit, reset] = useState(0);
  const [progress, setProgress] = useState(""),
    [error, message] = useState(""),
    [scan, setScan] = useState<SweepData | null>(session?.scan ?? null);
  const [reference, keep] = useState<Reference | null>(session?.reference ?? null),
    [runId, numberRun] = useState(session?.runId ?? 0),
    [paired, pair] = useState(session?.paired ?? true);
  const [palette, recolor] = useState<Palette | "Auto">(session?.palette ?? "Auto"),
    [log, setLog] = useState(session?.log ?? false),
    [outlines, outline] = useState(session?.outlines ?? false);
  const [labels, label] = useState(true),
    [grid, showGrid] = useState(true),
    [focus, expand] = useState(false);
  const studies = useStudies(session);
  useEffect(() => {
    register(() => ({
      path,
      profile,
      contours,
      bounds,
      runs: studies.runs,
      jobs: studies.jobs,
      logs: studies.logs,
      scan,
      view,
      point,
      pin,
      vertical,
      paired,
      outlines,
      field,
      runId: result?.fields.length ? runId : 0,
      palette,
      reference,
      overlay,
      log,
      mesh: result && !studies.runs.some((r) => r.data === result) ? result : null,
    }));
    return () => register();
  });
  const [media, assigning] = useState(false);
  const mode: Mode =
    view === "mesh"
      ? "Mesh"
      : view === "result"
        ? "Results"
        : node === "physics" || node === "boundary"
          ? "Physics"
          : node === "study" || node === "sweep"
            ? "Study"
            : media
              ? "Materials"
              : "Geometry";
  const inspector = useRef<(page: InspectorPage) => void>(null);
  const selectedRegion = useRef<number | "domain">("domain");
  function go(m: Mode) {
    if (typeof node === "number" || node === "domain") selectedRegion.current = node;
    expand(false);
    assigning(m === "Materials");
    if (m === "Materials") {
      let i = selectedRegion.current;
      if (typeof i === "number") {
        while (i >= 0 && p.items[i]?.op !== "layer") i--;
        choose(i >= 0 ? i : "domain");
      } else choose("domain");
      return;
    }
    choose(
      m === "Mesh"
        ? "mesh"
        : m === "Results"
          ? "result"
          : m === "Physics"
            ? "physics"
            : m === "Study"
              ? "study"
              : typeof node === "number"
                ? node
                : mode === "Physics" && typeof selectedRegion.current === "number" && p.items[selectedRegion.current]
                  ? selectedRegion.current
                  : "domain",
    );
  }
  const [dialog, open] = useState(""),
    [extra, multi] = useState<number[]>([]),
    [edge, highlight] = useState(-1),
    [cell, inspect] = useState(-1);
  const [tab, panel] = useState(""),
    [query, search] = useState("");
  const [vectors, arrows] = useState(true);
  const [measuring, measure] = useState(false),
    [distance, read] = useState("");
  const [swap, flip] = useState(localStorage.getItem("layout") !== "left");
  const [keys, assign] = useState<Record<string, string>>(() =>
    JSON.parse(localStorage.getItem("custom-keys") || "{}"),
  );
  const ids =
    typeof node === "number" ? [...new Set([node, ...extra])].filter((i) => p.items[i]).sort((a, b) => a - b) : [];
  const locked = ids.some((i) => p.items[i].locked);
  function pick(list: number[], append = false) {
    if (mode !== "Materials") assigning(false);
    else
      list = [
        ...new Set(
          list
            .map((i) => {
              while (i >= 0 && p.items[i]?.op !== "layer") i--;
              return i;
            })
            .filter((i) => i >= 0),
        ),
      ];

    const all = append ? [...ids.filter((i) => !list.includes(i)), ...list.filter((i) => !ids.includes(i))] : list;
    choose(all.at(-1) ?? "domain");
    multi(all.slice(0, -1));
  }
  function copySelection() {
    if (ids.length) clipboard = structuredClone(ids.map((i) => p.items[i]));
  }
  function paste() {
    if (!clipboard.length) return message("Copy a region first.");
    const next = structuredClone(p);
    for (const s of structuredClone(clipboard)) {
      delete s.group;
      delete s.bind;
      delete s.locked;
      delete s.hidden;
      if (!next.items.length) s.op = "layer";
      s.x += p.w * 0.04;
      s.y += p.h * 0.04;
      s.name = (s.name + " copy").slice(0, 40);
      next.items.push(tidyShape(next, s));
    }
    update(next, next.items.length - 1);
  }
  function changeOrder(offset: number) {
    if (typeof node !== "number" || locked) return;
    const dest = node + offset;
    if (!p.items[dest] || p.items[dest].locked) return;
    const next = structuredClone(p);
    next.items.splice(dest, 0, ...next.items.splice(node, 1));
    if (next.items[0].op !== "layer") return message("The first region must be a layer.");
    update(next, dest);
  }
  function arrange() {
    if (locked) return;
    const ungroup = ids.every((i) => p.items[i].group === p.items[ids[0]].group) && !!p.items[ids[0]]?.group;
    const tag = crypto.randomUUID();
    edit((d) =>
      ids.forEach((i) => {
        if (ungroup) delete d.items[i].group;
        else d.items[i].group = tag;
      }),
    );
  }
  function restore(entry: Reference) {
    update(structuredClone(entry.project), "domain");
    data(entry.data);
    numberRun(entry.run);
    select("result");
    show("result");
    probe(null);
    fitView();
    setField(0);
    setScan(scan);
    panel("");
  }
  function library() {
    open("Commands");
    search("");
  }
  const actions: Record<string, () => void> = {
    Parameters: () => open("Parameters"),
    Materials: () => go("Materials"),
    "Material library": () => open("Material library"),
    Boundaries: () => choose("boundary"),
    Physics: () => choose("physics"),
    "Study settings": () => choose("study"),
    "Preview mesh": () => choose("mesh"),
    "Run study": () => calculate("solve"),
    "Queue configuration": () => {
      studies.queue((v) => [...v, structuredClone(p)]);
      panel("Queue");
    },
    "Study runs": () => inspector.current?.("Runs"),
    Diagnostics: () => panel("Diagnostics"),
    "Undo history": () => panel("Undo history"),
    "Extrude in 3D": () => {
      if ([p.bg, ...p.items.map((s) => s.mat)].some((m) => m.tensor))
        return message("3D material transfer requires scalar indices.");
      const key = crypto.randomUUID();
      localStorage.setItem("extrude-" + key, JSON.stringify(p));
      window.open("/?volume&extrude=" + key, "_blank", "noopener");
    },
    "Export Python": () => pythonScript(p),
    "Save project": () => save(p),
    "Export PNG": exportPNG,
    Paste: paste,
    Undo: () => undo(),
    Redo: () => undo(true),
    "Focus canvas": () => expand((v) => !v),
    "Fit view": fitView,
    "Swap panels": () => {
      flip(!swap);
      localStorage.setItem("layout", swap ? "left" : "right");
    },
    "Shortcut settings": () => open("Shortcuts"),
    "Clear guides": () => edit((d) => delete d.guides),
    ...Object.fromEntries(
      Object.keys(tools).map((id) => [
        "Tool · " + title(id),
        () => {
          choose("domain");
          setTool(id as Tool);
        },
      ]),
    ),
    ...(ids.length
      ? {
          Copy: copySelection,
          Duplicate: duplicate,
          Delete: remove,
          "Create array": () => open("Array"),
          "Raise layer": () => changeOrder(1),
          "Lower layer": () => changeOrder(-1),
          "Group or ungroup": arrange,
        }
      : {}),
    ...(view === "result" ? { "Field explorer": () => open("Field explorer") } : {}),
  };
  const filtered = Object.keys(actions).filter((k) => k.toLowerCase().includes(query.toLowerCase()));
  function invoke(k: string) {
    open("");
    actions[k]?.();
  }
  const current = result?.fields[field];
  const lastField = useRef<string | null>(null);
  useEffect(() => {
    if (current) lastField.current = current.name;
  }, [current]);
  const other =
    reference && current && p.w === reference.project.w && p.h === reference.project.h
      ? reference.data.fields.findIndex((f) => f.name === current.name && f.unit === current.unit)
      : -1;
  const compare = view === "result" && paired && other >= 0 && reference?.run !== runId;
  const previous = compare ? reference!.data.fields[other] : null;
  const minimum = current
    ? Math.min(Math.min(...current.values), previous ? Math.min(...previous.values) : Infinity)
    : 0;
  const maximum = current
    ? Math.max(Math.max(...current.values), previous ? Math.max(...previous.values) : -Infinity)
    : 1;
  const [low, high] = bounds ?? [minimum, maximum];
  const displayKey = useRef({ field, runId, w: p.w, h: p.h });
  useEffect(() => {
    const previous = displayKey.current;
    if (previous.field !== field || previous.runId !== runId) limits(null);
    if (previous.w !== p.w || previous.h !== p.h) drawPath(null);
    displayKey.current = { field, runId, w: p.w, h: p.h };
  }, [field, runId, p.w, p.h]);
  const useLog = log && low >= 0 && high > low;
  const map =
    palette === "Auto"
      ? current?.name === "Temperature" || current?.name === "Joule heating"
        ? "Thermal"
        : "Ocean"
      : palette;
  function exportPNG() {
    const canvases = Array.from(
      document.querySelectorAll<HTMLCanvasElement>(".workspace:not([hidden]) .viewport canvas"),
    );
    const image = document.createElement("canvas");
    image.width = canvases.reduce((v, c) => v + c.width, 0);
    const header = Math.round(42 * devicePixelRatio);
    image.height = header + Math.max(...canvases.map((c) => c.height));
    const ctx = image.getContext("2d")!,
      style = getComputedStyle(document.documentElement);
    ctx.fillStyle = style.getPropertyValue("--area");
    ctx.fillRect(0, 0, image.width, image.height);
    ctx.fillStyle = style.getPropertyValue("--ink");
    ctx.font = 14 * devicePixelRatio + "px sans-serif";
    let x = 0;
    canvases.forEach((canvas, i) => {
      const name = i ? reference!.project.name : p.name;
      ctx.fillText(
        name +
          " · " +
          (current && view === "result" ? "Run " + (i ? reference!.run : runId) + " · " + current.name : title(view)),
        x + 14 * devicePixelRatio,
        header * 0.69,
        canvas.width - 28 * devicePixelRatio,
      );
      ctx.drawImage(canvas, x, header);
      x += canvas.width;
    });
    const link = document.createElement("a");
    link.download = p.name + "-" + view + ".png";
    link.href = image.toDataURL();
    link.click();
  }
  const history = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    worker = useRef<AbortController | null>(null);
  const busy = !!progress;
  const shape = typeof node === "number" ? p.items[node] : null;
  useEffect(() => {
    set((old) => (old.name === initial.name ? old : { ...old, name: initial.name }));
  }, [initial.name]);
  function cancel() {
    worker.current?.abort();
    worker.current = null;
    setProgress("");
  }
  useEffect(
    () => () => {
      worker.current?.abort();
      worker.current = null;
    },
    [],
  );
  function update(next: Project, selection: Selection = node, record = true) {
    try {
      resolve(next);
    } catch (e) {
      message((e as Error).message);
      return;
    }
    if (next.items.length > 24) return message("Use up to 24 shapes.");
    if (record) {
      history.current.push(p);
      if (history.current.length > 80) history.current.shift();
      future.current = [];
    }
    cancel();
    inspect(-1);
    multi([]);
    measure(false);
    if (result?.fields.length && !reference && runId && p.w === next.w && p.h === next.h)
      keep({ data: result, project: p, run: runId });
    const snapshot = JSON.stringify(next);
    const saved = studies.runs.find((r) => JSON.stringify(r.project) === snapshot);
    data(saved?.data ?? null);
    if (saved) numberRun(saved.run);
    setScan(null);
    if (!reference || next.w !== p.w || next.h !== p.h) probe(null);
    setField(0);
    message("");
    setTool("select");
    select(selection === "result" ? "domain" : selection);
    if (view !== "mesh" || selection !== "mesh") show("design");
    set(next);
    change(next);
  }
  function edit(fn: (draft: Project) => void) {
    const next = structuredClone(p);
    fn(next);
    update(next);
  }
  function undo(redo = false) {
    const next = (redo ? future : history).current.pop();
    if (!next) return;
    (redo ? history : future).current.push(p);
    update({ ...next, name: p.name }, "domain", false);
  }
  function remove() {
    if (!ids.length || locked) return;
    const next = structuredClone(p);
    for (const i of ids.slice().reverse()) {
      const [removed] = next.items.splice(i, 1);
      if (removed.op === "layer" && next.items[i]) next.items[i].op = "layer";
    }
    update(next, "domain");
  }
  function duplicate() {
    if (ids.length) {
      copySelection();
      paste();
    }
  }
  function quick() {
    const next = structuredClone(p);
    next.items.push(item(next, "rectangle", 0, 0, p.w * 0.28, p.h * 0.18));
    update(next, next.items.length - 1);
  }
  function fitView() {
    zoomTo(1);
    reset((v) => v + 1);
  }
  async function calculate(
    action: "mesh" | "solve",
    sweep?: { key: string; start: number; end: number; count: number },
  ) {
    if (worker.current) return;
    const job = new AbortController();
    worker.current = job;
    message("");
    setProgress("Preparing model");
    try {
      if (sweep) {
        const param = parameterList(p).find((x) => x.key === sweep.key)!;
        setScan(null);
        const series: SweepData = { key: param.key, unit: param.unit, labels: [], rows: [] };
        for (let i = 0; i < sweep.count; i++) {
          const v = sweep.start + ((sweep.end - sweep.start) * i) / (sweep.count - 1);
          const copy = structuredClone(p);
          param.set(copy, v);
          const report = (stage: string) => setProgress(i + 1 + "/" + sweep.count + " · " + stage);
          report("Starting");
          const out = await run(copy, "solve", job.signal, report);
          if (job.signal.aborted) return;
          studies.record(copy, out);
          if (!out.observables.length) throw Error("No numeric observables for this model.");
          series.labels = out.observables.map(([k]) => k);
          series.rows.push([v, ...out.observables.map(([, n]) => n)]);
          setScan({ ...series, rows: series.rows.slice() });
        }
        return;
      }
      const out = await run(p, action, job.signal, (stage) => {
        setProgress(stage);
        studies.log(stage);
      });
      if (job.signal.aborted) return;
      const dest = action === "solve" ? "result" : "mesh";
      if (action === "solve") {
        numberRun(studies.record(p, out));
        pair(true);
      }
      data(out);
      const retained = out.fields.findIndex((f) => f.name === lastField.current);
      setField(
        retained >= 0
          ? retained
          : p.physics.electric === "static"
            ? Math.max(
                0,
                out.fields.findIndex((f) => f.name === "Electric field"),
              )
            : 0,
      );
      if (!reference) probe(null);
      if (!pin && !reference) direction(out.fields[0]?.name === "Temperature");
      select(dest);
      show(dest);
      setTool("select");
      expand(false);
      fitView();
    } catch (e) {
      if (!job.signal.aborted) {
        message((e as Error).message);
        studies.log((e as Error).message);
        panel("Console");
      }
    } finally {
      if (worker.current === job) {
        worker.current = null;
        setProgress("");
      }
    }
  }
  useEffect(() => {
    if (!active || view !== "mesh" || result || busy || error) return;
    const timer = setTimeout(() => calculate("mesh"), 400);
    return () => clearTimeout(timer);
  }, [active, p, view, result, error]);
  function choose(n: Selection) {
    if (typeof n !== "number" && n !== "domain") assigning(false);
    multi([]);
    measure(false);
    highlight(-1);
    message("");
    setTool("select");
    expand(false);
    if (n === "result" && !result?.fields.length) {
      calculate("solve");
      return;
    }
    if (n === "mesh" && !result) {
      select(n);
      show("mesh");
      calculate("mesh");
      return;
    }
    show(n === "mesh" || n === "result" ? n : "design");
    select(n);
  }
  function resize(e: React.PointerEvent, edge: "left" | "right") {
    const root = document.documentElement;
    const move = (event: PointerEvent) => {
      const px = clamp(
        (edge === "left") !== swap ? event.clientX : innerWidth - event.clientX,
        edge === "left" ? 265 : 285,
        innerWidth * 0.32,
      );
      root.style.setProperty("--" + edge, px + "px");
      localStorage.setItem("optifem-" + edge, String(px));
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.addEventListener("pointermove", move as EventListener);
    const target = e.currentTarget;
    target.addEventListener(
      "lostpointercapture",
      () => target.removeEventListener("pointermove", move as EventListener),
      {
        once: true,
      },
    );
  }
  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if ((e.target as HTMLElement).matches("input,textarea,select")) return;
      const mod = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (mod && k === "k") {
        e.preventDefault();
        library();
        return;
      }
      if (mod && k === "c" && ids.length) {
        e.preventDefault();
        copySelection();
        return;
      }
      if (mod && k === "v") {
        e.preventDefault();
        paste();
        return;
      }
      if (!mod && keys[k] && actions[keys[k]]) {
        invoke(keys[k]);
        return;
      }
      if (k === "escape") {
        measure(false);
      }
      if (!mod && k === "f") {
        e.shiftKey ? expand((v) => !v) : fitView();
        return;
      }
      if (k === "escape" && focus && !busy) {
        expand(false);
        return;
      }
      if (
        !mod &&
        mode === "Geometry" &&
        typeof node === "number" &&
        shape &&
        !locked &&
        tool === "select" &&
        ["arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 0.01 : 0.001;
        edit((d) => {
          for (const i of ids) {
            const s = d.items[i];
            s.x += step * (Number(k === "arrowright") - Number(k === "arrowleft"));
            s.y += step * (Number(k === "arrowup") - Number(k === "arrowdown"));
            tidyShape(d, s);
          }
        });
        return;
      }
      if (mod && k === "s") {
        e.preventDefault();
        save(p);
      } else if (mod && k === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      } else if (mod && k === "d") {
        e.preventDefault();
        duplicate();
      } else if (mod && k === "enter") {
        e.preventDefault();
        calculate("solve");
      } else if (k === "escape" && busy) cancel();
      else if (!mod && tool !== "polygon" && ["delete", "backspace"].includes(k)) remove();
      else if (!mod && mode === "Geometry" && ["v", "r", "c", "e", "p", "h"].includes(k))
        setTool(
          ({ v: "select", r: "rectangle", c: "circle", e: "ellipse", p: "polygon", h: "pan" } as Record<string, Tool>)[
            k
          ],
        );
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function row(id: Selection, label: string, icon: ReactNode, hint?: string) {
    return (
      <button
        key={id}
        title={label}
        className={
          "tree-row " +
          (node === id || (typeof id === "number" && ids.includes(id)) ? "active " : "") +
          (typeof id === "number" ? "child" : "")
        }
        onContextMenu={(e) => {
          e.preventDefault();
          choose(id);
        }}
        onClick={(e) =>
          typeof id === "number"
            ? pick(
                p.items.flatMap((s, i) => (i === id || (s.group && s.group === p.items[id].group) ? [i] : [])),
                e.shiftKey,
              )
            : choose(id)
        }
      >
        {icon}
        <span>{label}</span>
        <small>{hint}</small>
      </button>
    );
  }
  const heading =
    shape?.name ?? (node === "boundary" ? "Boundaries" : node === "result" ? "Results" : title(String(node)));
  const welcome = !p.items.length && mode === "Geometry" && node === "domain" && tool === "select" && !measuring;
  const hint =
    view === "result"
      ? "Click the field to position the probe"
      : view === "mesh"
        ? "Inspect element boundaries before solving"
        : tool === "polygon"
          ? "Click vertices in order. Click the first point to close."
          : tool === "pan"
            ? "Drag the canvas to pan"
            : tool !== "select"
              ? "Drag to draw or click once to place"
              : shape
                ? "Drag dimensions to resize · Double-click for precision"
                : "Choose a drawing tool to add a region";
  function locate(issue: Finding) {
    if (issue.boundary) {
      choose("boundary");
      return;
    }
    go(issue.mode);
    if (issue.item !== undefined) choose(issue.item < 0 ? "domain" : issue.item);
  }
  const regions = (
    <>
      {row("domain", "Domain", <Box />, p.w + " × " + p.h + " µm")}
      {p.items.map((s, i) => {
        const Icon = tools[s.kind];
        return (
          <div key={i} className="layer-row">
            {row(
              i,
              (s.group ? "↳ " : "") + s.name,
              <Icon style={{ color: color(i) }} />,
              s.op !== "layer" ? s.op : p.physics.optical ? (s.mat.tensor ? "εᵣ" : "n " + numeric(s.mat.n, 5)) : "",
            )}
            <button
              title={s.hidden ? "Show in drawing" : "Hide in drawing · still solved"}
              onClick={() => edit((d) => (d.items[i].hidden = !s.hidden))}
            >
              {s.hidden ? <EyeOff /> : <Eye />}
            </button>
            <button title={s.locked ? "Unlock" : "Lock"} onClick={() => edit((d) => (d.items[i].locked = !s.locked))}>
              {s.locked ? <Lock /> : <Unlock />}
            </button>
          </div>
        );
      })}
      {!p.items.length && <p className="empty">No regions yet</p>}
    </>
  );
  return (
    <div hidden={!active} className={"workspace work2 " + (swap ? "swapped " : "") + (focus ? "left-off " : "")}>
      <div className="workflow">
        <Modes solved={!!result?.fields.length} mode={mode} go={go} busy={busy}>
          <Inspector
            openLibrary={() => open("Material library")}
            locate={locate}
            ref={inspector}
            model={p}
            data={result}
            field={field}
            canPublish={mode === "Results"}
            busy={busy}
            archive={() => download(JSON.stringify(studies.runs), "optifem-runs.json")}
            onRun={(i) => (
              <>
                {studies.runs[i].run !== runId && (
                  <button
                    onClick={() => {
                      keep(studies.runs[i]);
                      pair(true);
                    }}
                  >
                    Reference
                  </button>
                )}
                <button onClick={() => studies.queue((old) => [...old, studies.runs[i].project])}>Queue</button>
              </>
            )}
            equations={(rows) =>
              edit((d) => {
                if (rows) d.equations = rows;
                else delete d.equations;
              })
            }
            append={(f) => {
              if (!result) return;
              const next = { ...result, fields: [...result.fields, f] };
              data(next);
              studies.set((old) => old.map((r) => (r.run === runId ? { ...r, data: next } : r)));
              choose("result");
              setField(result.fields.length);
            }}
            runs={studies.runs.map(
              (r) =>
                "#" +
                r.run +
                " · " +
                r.project.name +
                " · " +
                r.data.cells.length +
                " triangles · " +
                numeric(r.data.seconds, 4) +
                " s" +
                (JSON.stringify(r.project) !== JSON.stringify(p) ? " · Earlier inputs" : ""),
            )}
            current={studies.runs.findIndex((r) => r.run === runId)}
            restore={(i) => restore(studies.runs[i])}
            remove={(i) => studies.set((old) => old.filter((_, j) => i !== j))}
          />
        </Modes>
        <button
          className={busy ? "stop" : "primary"}
          id={active ? "solve" : undefined}
          data-help={busy ? "Stop the current calculation." : "Build the mesh and solve the active equations."}
          aria-label={busy ? "Stop" : p.equations ? "Solve equations" : "Solve"}
          onClick={() => (busy ? cancel() : calculate("solve"))}
        >
          {busy ? (
            <>
              <Square />
              Stop
            </>
          ) : (
            <>
              <Play />
              {p.equations ? "Solve equations" : "Solve"}
            </>
          )}
        </button>
      </div>
      <main>
        <div className="model2 dock" key={mode}>
          <nav>
            {mode === "Physics" &&
              !p.equations &&
              (node === "boundary" || p.physics.heat || p.physics.optical || p.physics.electric !== "off") && (
                <PhysicsSections
                  boundaries={node === "boundary"}
                  select={(show) => choose(show ? "boundary" : "physics")}
                />
              )}
            {node === "boundary" && !p.equations && (p.physics.heat || p.physics.electric !== "off") && (
              <div className="edge-options" role="group" aria-label="Domain edge">
                {["All", ...faces].map((face, i) => (
                  <button key={face} aria-pressed={edge === i - 1} onClick={() => highlight(i - 1)}>
                    {face}
                  </button>
                ))}
              </div>
            )}
            {mode === "Geometry" && <ModelEquations model={p} />}
            {(node === "physics" || node === "boundary") && (
              <ModelEquations
                model={p}
                editor={
                  node === "boundary"
                    ? undefined
                    : {
                        dimension: 2,
                        link: (link) => <LinkControl link={link} p={p} edit={edit} />,
                        custom: () => inspector.current?.("Equations"),
                        toggle: (kind) =>
                          edit((d) => {
                            if (kind === "wave") d.physics.optical = !d.physics.optical;
                            else if (kind === "heat") d.physics.heat = !d.physics.heat;
                            else d.physics.electric = d.physics.electric === kind ? "off" : kind;
                          }),
                      }
                }
              />
            )}
            {mode === "Materials" && (
              <MaterialRegions
                caption={
                  p.equations
                    ? "Coefficients"
                    : p.physics.optical
                      ? "Optical model"
                      : p.physics.electric === "current"
                        ? "σ (S/m)"
                        : p.physics.electric === "static"
                          ? "εᵣ"
                          : p.physics.heat
                            ? "k (W/m K)"
                            : "Index"
                }
                select={(id, append) => (id === -1 ? choose("domain") : pick([id], append))}
                regions={[-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))].map((i, region) => {
                  const item = p.items[i],
                    mat = item?.mat ?? p.bg;
                  const description = p.equations
                    ? p.equations.some((row) => row.regions[region])
                      ? "Override"
                      : "Default"
                    : p.physics.optical
                      ? mat.tensor
                        ? "Tensor"
                        : (mat.model && solids[mat.model]?.[0]) || "n = " + numeric(mat.n, 5)
                      : numeric(
                          p.physics.electric === "current"
                            ? mat.sigma
                            : p.physics.electric === "static"
                              ? mat.eps
                              : p.physics.heat
                                ? mat.k
                                : mat.n,
                          5,
                        );
                  return {
                    id: i,
                    name: item?.name ?? "Background",
                    active: i < 0 ? node === "domain" : ids.includes(i),
                    description,
                    tint: i < 0 ? undefined : color(i),
                    locked: item?.locked,
                  };
                })}
              />
            )}
            {mode !== "Physics" && mode !== "Materials" && mode !== "Mesh" && mode !== "Results" && (
              <div className="dock-title">
                {mode}
                {mode === "Geometry" && (
                  <button
                    className="parameter-link"
                    data-help="Define named lengths and use expressions to drive dimensions."
                    onClick={() => open("Parameters")}
                  >
                    Parameters
                  </button>
                )}
              </div>
            )}
            <div className="tree">
              {mode === "Geometry" && regions}
              {mode === "Study" && (
                <>
                  {row("study", "Study setup", <SlidersHorizontal />)}
                  {row("sweep", "Sweep", <ChartNoAxesCombined />, scan ? scan.rows.length + " samples" : "")}
                </>
              )}
            </div>
            {reference && mode !== "Results" && (
              <div className="stored">
                <Camera />
                Run {reference.run} kept
                <button title="Clear stored run" onClick={() => keep(null)}>
                  ×
                </button>
              </div>
            )}
          </nav>
          <aside>
            {mode === "Geometry" && <div className="dock-title">{heading}</div>}
            {mode === "Materials" && (
              <div className="region-editor">
                <strong>{ids.length > 1 ? ids.length + " regions" : node === "domain" ? "Background" : heading}</strong>
                {locked ? (
                  <p>Unlock the selection in Geometry to assign materials.</p>
                ) : (
                  !p.equations && (
                    <SectionAssignment
                      p={p}
                      targets={ids.length ? ids : [-1]}
                      apply={(values) => {
                        edit((d) => {
                          if (ids.length) ids.forEach((id, i) => (d.items[id].mat = structuredClone(values[i])));
                          else d.bg = structuredClone(values[0]);
                        });
                        multi(extra);
                      }}
                    />
                  )
                )}
              </div>
            )}
            {mode === "Study" && node === "study" && (
              <ExperimentControls
                busy={busy}
                ready={!checks(p, result).some((f) => f.severity === "Error")}
                run={() => calculate("solve")}
                variables={[
                  ...globalDials(p, update, message),
                  ...parameterList(p).map((v) => ({ ...v, set: (value: number) => edit((d) => v.set(d, value)) })),
                ]}
              />
            )}
            {mode === "Study" && (
              <Experiment
                base={p}
                apply={(m) => {
                  if (m.format === 2) update(m, "study");
                }}
              />
            )}
            {node === "result" && result && current ? (
              <>
                <Results
                  current={{ project: p, data: result, run: runId }}
                  reference={reference}
                  store={(r) => {
                    keep(r);
                    pair(true);
                  }}
                  compare={compare}
                  toggle={pair}
                  field={field}
                  select={setField}
                  other={other}
                  point={point}
                  probe={probe}
                />
                <ModelEquations model={p} />
              </>
            ) : node === "sweep" ? (
              <Sweep
                project={p}
                busy={busy}
                execute={(key, start, end, count) => calculate("solve", { key, start, end, count })}
                scan={scan}
              />
            ) : (
              <>
                {node === "mesh" && result && cell >= 0 && result.cells[cell] && (
                  <section className="group">
                    Triangle {cell}
                    <p>Nodes · {result.cells[cell].join(", ")}</p>
                    <p>Area · {numeric(triangleArea(result, cell), 5)} µm²</p>
                    <p>
                      Quality {result.quality[cell].toFixed(5)} ·{" "}
                      {p.items[result.labels[cell] - 1]?.name ?? "Background"}
                    </p>
                  </section>
                )}
                {node === "mesh" && !result && error && !busy && (
                  <button onClick={() => calculate("mesh")}>Retry mesh</button>
                )}
                <fieldset disabled={locked} className="inspector">
                  {mode === "Materials" && ids.length > 1 ? (
                    <p>Select one region to inspect its properties.</p>
                  ) : mode === "Materials" && p.equations ? (
                    <RegionCoefficients
                      rows={p.equations}
                      region={
                        typeof node === "number"
                          ? p.items.slice(0, node + 1).filter((item) => item.op === "layer").length
                          : 0
                      }
                    />
                  ) : (
                    <Properties
                      materialsOnly={mode === "Materials"}
                      edge={edge}
                      key={node}
                      node={node}
                      p={p}
                      edit={edit}
                      duplicate={duplicate}
                      remove={remove}
                      result={result}
                    />
                  )}
                </fieldset>
              </>
            )}
          </aside>
        </div>
        <div className="splitter" onPointerDown={(e) => resize(e, "left")} />
        <div className="stage">
          <div
            className="tools"
            hidden={view === "mesh" || (view === "design" && mode !== "Geometry")}
            role="group"
            aria-label="Canvas tools"
          >
            {view === "design" && mode !== "Geometry" ? null : view === "design" ? (
              <>
                {(Object.keys(tools) as Tool[]).map((id, i) => {
                  const Icon = tools[id];
                  return (
                    <button
                      key={id}
                      data-action={id}
                      data-help={
                        title(id) +
                        " (" +
                        "VRCEPH"[i] +
                        ") · " +
                        (id === "select"
                          ? "Click a region to edit it. Shift-click to extend the selection."
                          : id === "polygon"
                            ? "Click vertices, then click the first point to close."
                            : id === "pan"
                              ? "Drag the canvas to pan."
                              : "Drag to draw or click once to place.")
                      }
                      aria-label={title(id)}
                      className={(tool === id ? "active " : "") + id}
                      onClick={() => {
                        measure(false);
                        setTool(id);
                        message("");
                      }}
                    >
                      <Icon />
                      {id !== "pan" && <span>{title(id)}</span>}
                    </button>
                  );
                })}
                <div className="grow" />
                <button
                  className={snap ? "active" : ""}
                  aria-pressed={snap}
                  data-help="Snap to grid · Hold Alt to bypass"
                  onClick={() => snapping(!snap)}
                >
                  <Magnet />
                  Snap
                </button>
              </>
            ) : view === "mesh" ? null : (
              result && (
                <>
                  {focus && (
                    <Options
                      label="Field"
                      id={active ? "field" : undefined}
                      value={field}
                      onPick={(nextValue) => setField(+nextValue)}
                    >
                      {result.fields.map((f, i) => (
                        <option key={f.name} value={i}>
                          {f.name}
                        </option>
                      ))}
                    </Options>
                  )}
                  <label
                    className="palette-picker"
                    data-help="Auto selects Thermal for temperature and Joule heating, and Ocean for other quantities."
                  >
                    <span
                      aria-hidden="true"
                      style={{ background: "linear-gradient(90deg, " + palettes[map].join(",") + ")" }}
                    />
                    <select
                      className="palette"
                      aria-label="Color map"
                      value={palette}
                      onChange={(e) => recolor(e.target.value as Palette | "Auto")}
                    >
                      {["Auto", ...Object.keys(palettes)].map((k) => (
                        <option value={k} key={k}>
                          {k === "Auto" ? "Auto · " + map : k}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={low < 0 || low === high}
                    aria-pressed={useLog}
                    aria-label="Logarithmic color scale · six decades"
                    onClick={() => setLog(!log)}
                  >
                    Log
                  </button>
                  <button
                    aria-label="Show material interfaces"
                    aria-pressed={outlines}
                    onClick={() => outline(!outlines)}
                  >
                    <ScanLine />
                  </button>
                  {current?.planar && <Check label="Arrows" value={vectors} onChange={arrows} />}
                  <Check label="Mesh overlay" value={overlay} onChange={setOverlay} />
                  <div className="grow" />
                  <button
                    className="plot-trigger"
                    popoverTarget={active ? "plot-settings" : undefined}
                    aria-label="Plot settings"
                    data-help="Adjust the color limits or show cell contours."
                  >
                    <SlidersHorizontal />
                    <span>Plot settings</span>
                  </button>
                  <button className="active" onClick={() => open("Field explorer")}>
                    <FlaskConical />
                    Explore
                  </button>
                </>
              )
            )}
          </div>
          {active && view === "result" && current && (
            <div ref={colorControls} popover="auto" role="dialog" aria-label="Plot settings" id="plot-settings">
              <div className="spread">
                <strong>Plot settings</strong>
                <button popoverTarget="plot-settings" popoverTargetAction="hide" aria-label="Close plot settings">
                  <X />
                </button>
              </div>
              <div className="group color-controls">
                <div className="scale-quantity">
                  {current.name} · {current.unit}
                </div>
                <label>
                  Minimum{" "}
                  <input
                    key={"low" + low}
                    aria-label="Minimum"
                    {...decimalInput}
                    defaultValue={low}
                    onBlur={(e) => {
                      const v = decimalValue(e.currentTarget.value);
                      if (v === low) return;
                      if (Number.isFinite(v) && v < high) limits([v, high]);
                      else e.currentTarget.value = String(low);
                    }}
                  />
                </label>
                <label>
                  Maximum{" "}
                  <input
                    key={"high" + high}
                    aria-label="Maximum"
                    {...decimalInput}
                    defaultValue={high}
                    onBlur={(e) => {
                      const v = decimalValue(e.currentTarget.value);
                      if (v === high) return;
                      if (Number.isFinite(v) && v > low) limits([low, v]);
                      else e.currentTarget.value = String(high);
                    }}
                  />
                </label>
                <Check label="Cell contours" value={contours} onChange={contour} />
                <button disabled={!bounds} onClick={() => limits(null)}>
                  Auto range
                </button>
              </div>
            </div>
          )}
          {mode === "Geometry" && ids.length > 0 && (
            <div className="context-tools">
              <small>{ids.length} selected</small>
              <button aria-label="Copy" onClick={copySelection}>
                <Copy />
              </button>
              <button aria-label="Paste" onClick={paste}>
                <ClipboardPaste />
              </button>
              <button disabled={locked} onClick={() => open("Array")}>
                Array
              </button>
              <button aria-label="Group or ungroup" disabled={locked} onClick={arrange}>
                <Bundle />
                Group
              </button>
              {ids.length > 1 && (
                <select
                  aria-label="Align selection"
                  disabled={locked}
                  value=""
                  onChange={(event) => {
                    const [axis, side] = event.target.value.split(":") as ["x" | "y", string];
                    const size = axis === "x" ? "w" : "h";
                    if (ids.some((i) => p.items[i].bind?.[axis]))
                      return message("Clear the position binding before aligning.");
                    if (side === "distribute") {
                      const sorted = [...ids].sort((a, b) => p.items[a][axis] - p.items[b][axis]);
                      const start = p.items[sorted[0]][axis],
                        end = p.items[sorted.at(-1)!][axis];
                      edit((d) =>
                        sorted.forEach(
                          (id, index) => (d.items[id][axis] = start + ((end - start) * index) / (sorted.length - 1)),
                        ),
                      );
                      multi(extra);
                      return;
                    }
                    const left = Math.min(...ids.map((i) => p.items[i][axis] - p.items[i][size] / 2));
                    const right = Math.max(...ids.map((i) => p.items[i][axis] + p.items[i][size] / 2));
                    edit((d) => {
                      for (const i of ids) {
                        const s = d.items[i];
                        s[axis] =
                          side === "min"
                            ? left + s[size] / 2
                            : side === "max"
                              ? right - s[size] / 2
                              : (left + right) / 2;
                      }
                    });
                    multi(extra);
                  }}
                >
                  <option value="" disabled>
                    Align
                  </option>
                  <option value="x:min">Left</option>
                  <option value="x:center">Center x</option>
                  <option value="x:max">Right</option>
                  <option value="y:min">Bottom</option>
                  <option value="y:center">Center y</option>
                  <option value="y:max">Top</option>
                  <option disabled={ids.length < 3} value="x:distribute">
                    Distribute centers X
                  </option>
                  <option disabled={ids.length < 3} value="y:distribute">
                    Distribute centers Y
                  </option>
                </select>
              )}
              <button disabled={locked} aria-label="Raise layer" onClick={() => changeOrder(1)}>
                <ArrowUp />
              </button>
              <button disabled={locked} aria-label="Lower layer" onClick={() => changeOrder(-1)}>
                <ArrowDown />
              </button>
            </div>
          )}
          <div className={"plots " + (compare ? "paired" : "")}>
            {(compare ? [false, true] : [false]).map((ref) => (
              <div key={String(ref)} className="viewport">
                {view === "result" && (compare || focus) && (
                  <div className="run-label">
                    {ref ? "Reference" : "Run"} {ref ? reference!.run : runId}{" "}
                    {compare && " · " + (ref ? reference!.project.name : p.name)}
                  </div>
                )}
                <Drawing
                  editScale={() => {
                    const el = colorControls.current;
                    if (!el) return;
                    if (!el.matches(":popover-open")) el.showPopover();
                    el.querySelector("input")?.focus();
                  }}
                  selectedCell={cell}
                  contours={contours}
                  profile={profile}
                  path={profile ? path : null}
                  drawPath={drawPath}
                  materialsOnly={mode === "Materials"}
                  ids={ids}
                  pick={pick}
                  face={edge}
                  edge={(i) => {
                    if (p.equations || (!p.physics.heat && !p.physics.optical && p.physics.electric === "off")) return;
                    choose("boundary");
                    if (p.physics.heat || p.physics.electric !== "off") highlight(i);
                  }}
                  inspect={(i) => {
                    inspect(i);
                    expand(false);
                  }}
                  measure={measuring}
                  distance={read}
                  editDimension={(k) => {
                    if (typeof node !== "number") return;
                    const el = document.querySelector<HTMLInputElement>(
                      '.workspace:not([hidden]) aside input[aria-label="' +
                        (p.items[node].kind === "circle" ? "Diameter" : k === "w" ? "Width" : "Height") +
                        '"]',
                    );
                    el?.focus();
                    el?.select();
                  }}
                  key={fit}
                  active={active}
                  project={ref ? reference!.project : p}
                  selected={node}
                  view={view}
                  tool={tool}
                  snap={snap}
                  light={light}
                  zoom={zoom}
                  fieldIndex={ref ? other : field}
                  data={ref ? reference!.data : result}
                  reference={ref}
                  palette={map}
                  low={low}
                  high={high}
                  log={useLog}
                  grid={grid}
                  labels={labels}
                  outlines={outlines}
                  vectors={vectors}
                  zoomTo={zoomTo}
                  paired={compare}
                  point={point}
                  vertical={vertical}
                  showMesh={overlay}
                  busy={busy}
                  commit={update}
                  select={choose}
                  probe={probe}
                  message={message}
                  cancel={() => setTool("select")}
                />
                {welcome && (
                  <div className="welcome">
                    <h1>Start a cross section</h1>
                    <p>Drag a shape on the grid or start with a model.</p>
                    <div className="row">
                      <button id={active ? "quick" : undefined} className="primary" onClick={quick}>
                        <Plus />
                        Add rectangle
                      </button>
                    </div>
                    <div className="featured">
                      {catalog.slice(0, 3).map(([name]) => (
                        <button key={name} onClick={() => launch(name)}>
                          <img src={previews[name]} alt="" />
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {busy && (
                  <div className="progress" role="status">
                    <i />
                    {progress}
                  </div>
                )}
              </div>
            ))}
          </div>
          {view === "result" && result && current && (
            <Profile
              path={path}
              drawPath={drawPath}
              expanded={profile}
              expand={expandProfile}
              data={result}
              project={p}
              field={field}
              reference={compare ? reference : null}
              other={other}
              point={point}
              probe={probe}
              vertical={vertical}
              direction={direction}
              pin={pin}
              setPin={setPin}
            />
          )}
          <div className="under">
            <button aria-label="Undo" disabled={!history.current.length} onClick={() => undo()}>
              <Undo2 />
            </button>
            <button aria-label="Redo" disabled={!future.current.length} onClick={() => undo(true)}>
              <Redo2 />
            </button>
            {view === "design" && (
              <>
                <button aria-label="Toggle grid" aria-pressed={grid} onClick={() => showGrid(!grid)}>
                  <Grid3x3 />
                </button>
                <button aria-label="Toggle region labels" aria-pressed={labels} onClick={() => label(!labels)}>
                  <Tags />
                </button>
              </>
            )}
            {view === "design" && (
              <>
                <button
                  aria-label="Measure distance"
                  data-help="Drag between two points to measure the distance in µm."
                  aria-pressed={measuring}
                  onClick={() => {
                    measure(!measuring);
                    setTool("select");
                    read("");
                  }}
                >
                  <Ruler />
                  {measuring ? distance : ""}
                </button>
                <button
                  data-help="Add construction guides"
                  onClick={() => {
                    const input = prompt("Guide intersection x, y (µm)", "0, 0");
                    if (!input) return;
                    const xy = input.split(",").map(Number);
                    if (xy.length === 2 && xy.every(Number.isFinite) && (p.guides?.length ?? 0) < 50)
                      edit((d) => (d.guides = [...(d.guides ?? []), xy as Point]));
                    else message("Enter two coordinates. Up to 50 guide pairs.");
                  }}
                >
                  + Guides
                </button>
              </>
            )}
            <button data-help="Save canvas snapshot" onClick={exportPNG}>
              <ImageDown />
              Snapshot
            </button>
            <div className="grow" />
            <button aria-label="Zoom out" onClick={() => zoomTo(Math.max(0.5, zoom / 1.25))}>
              <Minus />
            </button>
            <button onClick={fitView} data-help="Fit view">
              {Math.round(zoom * 100)}%
            </button>
            <button aria-label="Zoom in" onClick={() => zoomTo(Math.min(6, zoom * 1.25))}>
              <Plus />
            </button>
            <button aria-label="Focus canvas (Shift + F)" aria-pressed={focus} onClick={() => expand(!focus)}>
              <Focus />
            </button>
          </div>
        </div>
      </main>
      {!focus && (
        <Dock
          tab={tab}
          open={panel}
          p={p}
          data={result}
          studies={studies}
          progress={progress}
          undo={history.current}
          rewind={(i) => update(structuredClone(history.current[i]), "domain")}
        />
      )}
      {dialog && (
        <Modal heading={dialog} close={() => open("")}>
          {dialog === "Commands" && (
            <div className="commands">
              <input
                autoFocus
                aria-label="Find command"
                placeholder="Find a command…"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filtered.length) invoke(filtered[0]);
                }}
              />
              {filtered.map((k) => (
                <button key={k} onClick={() => invoke(k)}>
                  {k}
                </button>
              ))}
            </div>
          )}
          {dialog === "Shortcuts" && (
            <div className="commands">
              <p>Assign a single letter or digit to override a shortcut.</p>
              {Object.keys(actions).map((k) => (
                <label key={k}>
                  {k}
                  <input
                    maxLength={1}
                    value={Object.keys(keys).find((key) => keys[key] === k) ?? ""}
                    onChange={(e) => {
                      const n = Object.fromEntries(Object.entries(keys).filter(([, v]) => v !== k));
                      if (e.target.value) n[e.target.value.toLowerCase()] = k;
                      assign(n);
                      localStorage.setItem("custom-keys", JSON.stringify(n));
                    }}
                  />
                </label>
              ))}
            </div>
          )}
          {dialog === "Parameters" && (
            <Parameters
              p={p}
              apply={(next) => {
                update(next);
                open("");
              }}
            />
          )}
          {dialog === "Material library" && <Materials p={p} from={shape?.mat ?? p.bg} />}
          {dialog === "Array" && ids.length > 0 && (
            <ArrayTool
              p={p}
              ids={ids}
              apply={(next) => {
                update(next);
                open("");
              }}
            />
          )}
          {dialog === "Field explorer" && result && current && (
            <Lab p={p} data={result} field={field} refRun={reference} other={other} light={light} map={map} />
          )}
        </Modal>
      )}
      <footer>
        <span id={active ? "state" : undefined}>
          {progress || (result?.fields.length ? "Solved" : result ? "Mesh ready" : "Ready")}
        </span>
        <ContextHelp
          key={mode}
          idle={
            mode === "Materials"
              ? "Select regions to assign a material. Shift-click to select several."
              : mode === "Physics"
                ? !p.equations && (p.physics.heat || p.physics.electric !== "off")
                  ? "Select a domain edge to edit its boundary conditions."
                  : "Review the governing equations and field settings."
                : mode === "Study"
                  ? "Configure a single solve or parameter sweep."
                  : hint
          }
        />
        {result && mode !== "Mesh" && (
          <small>
            {result.cells.length.toLocaleString()} triangles{" "}
            {result.seconds ? " · " + result.seconds.toFixed(2) + " s" : ""}
          </small>
        )}
        <PhysicsMark kind={physicsKind(p)} label />
      </footer>
      {error && (
        <button className="alert" role="alert" onClick={() => message("")}>
          {error} ×
        </button>
      )}
    </div>
  );
}
