import { Materials3, ProjectMaterials } from "./materials/volume";
import { MeshQuality } from "./meshPanel";
import { Options } from "./options";
import { ExperimentControls, checks, Promote, globalDials } from "./bench";
import { Experiment } from "./experiment";
import { ModelEquations, PhysicsSections } from "./guide";
import { PlaneControl } from "./plane";
import { Inspector, type InspectorPage } from "./inspector";
import { saveArchive, openArchive, type VolumeState } from "./archive";
import { StudioBar } from "./StudioBar";
import { StudioFooter, SolveAction, Modes, Mode, modes } from "./modes";
import { Cad, Tool } from "./cad";
import {
  Issue,
  Run,
  contacts,
  contactNames,
  boundary,
  prepare,
  validate,
  difference,
  meshLimit,
  meshCandidates,
} from "./project3";
import {
  ProbeInput,
  Convergence,
  Integrals,
  Boundaries,
  Sizing,
  Study3,
  ResourcePanel,
  Profile,
  Series,
  variants,
  parameters,
} from "./panels3";
import { Contact, FaceMode, BoundaryTarget } from "./solid";
import {
  SlidersHorizontal,
  X,
  Eye,
  EyeOff,
  Plus,
  Redo2,
  MousePointer2,
  Move3d,
  Scaling,
  RotateCw,
  Magnet,
  ChevronDown,
} from "lucide-react";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  Box,
  Download,
  Play,
  Square,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
  Undo2,
  Grid3X3,
  Scan,
  Maximize2,
  Minimize2,
  Camera,
  Orbit,
  Waypoints,
  CircleDot,
  Cylinder,
  Triangle,
} from "lucide-react";
import { Chart } from "./presets";
import { Gallery } from "./gallery";
import { ProbeTool, ResistivitySlope, Check, NumberBox, Choice, Group, ResultFields, Modal } from "./controls";
import { color, download, numeric, parse } from "./model";
import {
  Vec,
  Volume,
  Body,
  body,
  examples,
  volumeCatalog,
  preset,
  physicsChoices,
  activePhysics,
  selectPhysics,
  VolumeResult,
  parseVolume,
  extrude,
} from "./solid";
import { displayField, extremePoint } from "./tetra";
import { interpolate, roundLayers } from "./surfaces";
import { views, volumeFigure } from "./volumeView";
import { runJob } from "./solver";
import "./volume.css";

const meshDisplays = { wire: "Elements", quality: "Quality", size: "Cell size" } as const;

function meshDisplay(saved?: string): keyof typeof meshDisplays {
  if (saved === "poor") return "quality";
  return saved === "size" || saved === "quality" ? saved : "wire";
}

const axes = ["x", "y", "z"];
const kinds = { box: "Box", cylinder: "Cylinder", sphere: "Sphere", extrusion: "Extrusion" };
export function VolumeStudio({ initial }: { initial?: { model: Volume; state: VolumeState } }) {
  const session = initial?.state;
  const [draft, set] = useState<Volume>(
    () =>
      initial?.model ??
      prepare(
        (() => {
          try {
            const params = new URLSearchParams(location.search);
            const example = examples.find((name) => name === params.get("example"));
            if (example) {
              const model = preset(example);
              if (example === "Mie sphere" && params.has("heating")) model.irradiance = 1e9;
              return model;
            }
            const key = params.get("extrude");
            if (key && /^[a-f0-9-]+$/.test(key)) {
              const value = localStorage.getItem("extrude-" + key);
              if (value) {
                localStorage.removeItem("extrude-" + key);
                return extrude(parse(JSON.parse(value)));
              }
            }
            const saved = sessionStorage.getItem("ofem-volume");
            if (saved) return parseVolume(JSON.parse(saved));
          } catch {}
          return preset(examples[0]);
        })(),
      ),
  );
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.has("example")) {
      url.searchParams.delete("example");
      url.searchParams.delete("heating");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  const [materialLibrary, openMaterialLibrary] = useState(false);
  const [selected, select] = useState(session?.selected ?? -1),
    [mesh, setResult] = useState<VolumeResult | null>(session?.mesh ?? null),
    [error, fail] = useState(""),
    [stage, status] = useState(""),
    [view, show] = useState(session?.view ?? "Solids"),
    [fieldIndex, pick] = useState(session?.fieldIndex ?? 0),
    [axis, orient] = useState(session?.axis ?? 2),
    [position, move] = useState(session?.position ?? 0.5),
    [level, threshold] = useState(session?.level ?? 0.45),
    [light, theme] = useState(localStorage.getItem("theme") === "light");
  const [probes, setProbes] = useState<Vec[]>(session?.probes ?? []);
  const [placingProbe, setPlacingProbe] = useState(false);
  function inspect(point: Vec | null) {
    setPlacingProbe(false);
    setProbes((old) => (point ? [...old, point].slice(-12) : []));
  }
  const [mode, workspace] = useState<Mode>(session?.runId ? "Results" : session?.view === "Mesh" ? "Mesh" : "Geometry");
  const [tool, changeTool] = useState<Tool>("select");
  const [hidden, hide] = useState<number[]>(session?.hidden ?? []);
  const [snap, snapping] = useState(false);
  const [adding, addMenu] = useState(false);
  const [multi, second] = useState(-1);
  const [context, menu] = useState<[number, number] | null>(null);
  const [library, browse] = useState(false);
  const [keymap, commands] = useState(false);
  const [editingFaces, setEditingFaces] = useState(false);
  const [contact, chooseContact] = useState<Contact>("sink");
  const [configs, saveConfigs] = useState<{ name: string; project: Volume; study: Series }[]>(session?.configs ?? []);
  const [configName, titleConfig] = useState("");
  const [picking, setPicking] = useState<{ scope: number; method: FaceMode | null } | null>(null);
  const [runs, store] = useState<Run[]>(session?.runs ?? []),
    [runId, setRunId] = useState(session?.runId ?? 0),
    [refId, compareTo] = useState(session?.refId ?? 0);
  const inspector = useRef<(page: InspectorPage) => void>(null);
  const serial = useRef(Math.max(0, ...runs.map((r) => r.id)));
  const [study, setStudy] = useState<Series>(session?.study ?? { kind: "single", key: "", start: 0, end: 1, count: 4 });
  const [report, summary] = useState<string[]>(session?.report ?? []);
  const [meshView, setMeshView] = useState(session?.meshView ?? "Full mesh");
  const [quality, qualityMode] = useState(meshDisplay(session?.quality));
  const [panelWidth, width] = useState(306);
  const [manual, range] = useState(session?.manual ?? false),
    [low, lower] = useState(session?.low ?? 0),
    [high, upper] = useState(session?.high ?? 1);
  const [pair, paired] = useState(session?.pair ?? false);
  const [log, logarithm] = useState(session?.log ?? false);
  const run = mode === "Results" ? (runs.find((r) => r.id === runId) ?? runs[0]) : undefined;
  const reference = runs.find((r) => r.id === refId);
  const p = run?.project ?? draft;
  const result = run?.data ?? mesh;
  const issues = validate(draft, mesh);
  const [checkingSize, setCheckingSize] = useState(false);
  const [sizingNotice, setSizingNotice] = useState<{ region?: number; message: string; limited: boolean } | null>(null);
  const blocked = checkingSize || !!(issues.length || mesh?.resources?.warning || meshLimit(error));
  const warning = error || (mode !== "Results" && !stage && mesh?.resources?.warning) || "";

  const cad = mode !== "Results" && mode !== "Mesh";
  const activeContact = contacts(p).includes(contact) ? contact : (contacts(p)[0] ?? "terminal");
  const assignment = boundary(p, activeContact);
  const layers = p.items.filter((s) => s.op === "layer");
  const selectedRegion =
    picking?.scope ??
    (typeof assignment === "string"
      ? 0
      : "body" in assignment
        ? layers.findIndex((s) => s.name === assignment.body) + 1
        : (assignment.region ?? 0));
  const scope = layers[selectedRegion - 1] ? selectedRegion : 0;
  const faceMode: FaceMode | null = picking
    ? picking.method
    : typeof assignment === "string"
      ? "flat"
      : "body" in assignment
        ? "surface" in assignment
          ? "surface"
          : "flat"
        : "triangles";
  const stale = run && JSON.stringify(run.project) !== JSON.stringify(draft);
  const [savedRegion, changeSavedRegion] = useState({run:0, region:0});
  const region = stale ? (savedRegion.run === runId ? savedRegion.region : 0)
    : Math.max(0, layers.indexOf(p.items[selected]) + 1);
  const future = useRef<Volume[]>([]);
  const [options, configure] = useState<VolumeState["options"]>(
    session?.options ?? {
      ghost: false,
      overlay: false,
      cross: false,
      arrows: 0,
      grid: true,
      frame: false,
      paths: true,
      local: true,
      camera: "iso",
      palette: "Viridis",
      revision: 0,
    },
  );
  const [left, toggleLeft] = useState(true);
  const expanded = !left;
  const [solving, setSolving] = useState(false);
  const preview = useRef<number | undefined>(undefined);
  const history = useRef<Volume[]>([]),
    active = useRef<AbortController | null>(null),
    input = useRef<HTMLInputElement>(null);
  const rawField = run?.data.fields[fieldIndex];
  const [relative, percent] = useState(session?.relative ?? false);
  const delta = useMemo(
    () => (run && reference && rawField ? difference(run, reference, rawField, relative && !pair) : undefined),
    [run, reference, rawField, relative, pair],
  );
  const [sampling, setSampling] = useState(session?.sampling ?? "quadratic");
  const supportsSampling = view === "Slice" || view === "Clip" || view === "Surface";
  const quadratic = view === "Slice" && !!rawField?.quadratic;
  const method = !supportsSampling ? "nodal" : sampling === "quadratic" && !quadratic ? "material" : sampling;
  const source = pair ? rawField : (delta ?? rawField);
  const field = useMemo(
    () => (run && source ? displayField(run.data, source, method) : undefined),
    [run, source, method],
  );
  const companion = useMemo(() => {
    if (!pair || !reference || !delta) return;
    const other = reference.data.fields.find((f) => f.name === field?.name && f.unit === field?.unit);
    return other ? displayField(reference.data, other, method) : undefined;
  }, [pair, reference, delta, field, method]);
  const extent = useMemo(() => {
    if (manual && high > low) return [low, high];
    if (!companion || !field) return;
    return [Math.min(field.limits[0], companion.limits[0]), Math.max(field.limits[1], companion.limits[1])];
  }, [manual, high, low, field, companion]);
  const balance = result?.ports
    ? Object.values(result.ports)
        .flat()
        .reduce((sum, v) => sum + v * v, 0)
    : 0;
  useEffect(() => setPlacingProbe(false), [mode, view, runId, fieldIndex]);
  const current = p.items[selected];
  const round = current?.kind === "sphere" || current?.kind === "cylinder";
  const viewing = !!field && view !== "Solids" && view !== "Mesh";
  const curved = roundLayers(p);
  const surface = curved.length > 0;
  const flow = result?.fields.find((f) => f.vectors);
  const [min, max] = field?.limits ?? [0, 0];
  const signed = min < 0 && max > 0;
  const cameraButtons = ["iso", "x", "y", "z"];
  const webgl = useMemo(() => !!document.createElement("canvas").getContext("webgl2"), []);
  const scattering = !p.equations && p.physics === "scattering",
    wave = !p.equations && p.physics === "wave";
  const modelKind = p.equations ? "equations" : scattering && p.irradiance !== undefined ? "coupled" : activePhysics(p);
  const boundaries = mode === "Physics" && !wave && !scattering && !p.equations && editingFaces;
  const canvas = useRef<HTMLDivElement>(null);
  const [compact, resize] = useState(window.innerWidth <= 800);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect.width < 570));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, []);
  const figure = useMemo(
    () =>
      !cad && result && (mode === "Mesh" || field)
        ? volumeFigure(
            p,
            result,
            view,
            field,
            axis,
            position,
            level,
            light,
            selected,
            compact || !!companion,
            {
              ...options,
              meshView,
              quality,
              range: extent,
              paths: options.paths && (!delta || pair),
              log: log && !signed,
            },
            probes,
          )
        : null,
    [
      p,
      result,
      view,
      field,
      axis,
      position,
      level,
      light,
      selected,
      compact,
      options,
      probes,
      quality,
      meshView,
      extent,
      delta,
      pair,
      cad,
      log,
      signed,
    ],
  );
  const otherPlot = useMemo(
    () =>
      companion && reference
        ? volumeFigure(
            reference.project,
            reference.data,
            view,
            companion,
            axis,
            position,
            level,
            light,
            -1,
            true,
            { ...options, quality, range: extent, log: log && !signed },
            probes,
          )
        : null,
    [companion, reference, view, axis, position, level, light, options, quality, extent, log, signed, probes],
  );
  useEffect(() => {
    document.documentElement.classList.toggle("light", light);
  }, [light]);
  function replace(next: Volume, id = selected, record = true, fitted?: VolumeResult) {
    const ready = prepare(next);
    setSizingNotice(null);
    if (new Blob([JSON.stringify(ready)]).size > 130000) {
      fail("Too many faces. Select a smaller patch or use a domain plane.");
      return;
    }
    if (record) {
      future.current = [];
      history.current.push(draft);
      if (history.current.length > 60) history.current.shift();
    }
    active.current?.abort();
    const snapshot = JSON.stringify(ready);
    const saved = runs.find((r) => JSON.stringify(r.project) === snapshot);
    setResult(fitted ?? saved?.data ?? null);
    if (saved) setRunId(saved.id);
    inspect(null);
    second(-1);
    set(ready);
    if (mode === "Results") workspace("Geometry");
    if (!next.items.length && meshView === "Solids") setMeshView("Full mesh");
    if (next.items.length !== draft.items.length) {
      hide([]);
      changeTool(id >= 0 ? "translate" : "select");
      setPicking(null);
    }
    if (
      next.physics !== draft.physics ||
      next.items.length !== draft.items.length ||
      !Object.hasOwn(parameters(ready), study.key)
    )
      setStudy({ ...study, kind: "single", key: "" });
    select(id);
    pick(0);
    show(view === "Mesh" ? "Mesh" : "Solids");
    fail("");
  }
  function edit(change: (draft: Volume) => void, id = selected) {
    const next = structuredClone(draft);
    change(next);
    replace(next, id);
  }
  function choose(i: number) {
    second(-1);
    select(i);
    changeTool(i >= 0 ? "translate" : "select");
    toggleLeft(true);
  }
  const previousResultView = useRef("Slice");
  function go(m: Mode) {
    if (mode === "Results") previousResultView.current = view;
    second(-1);
    if (checkingSize && m !== "Mesh") active.current?.abort();
    workspace(m);
    setEditingFaces(false);
    toggleLeft(true);
    menu(null);
    changeTool(m === "Geometry" && selected >= 0 ? "translate" : "select");
    if (m === "Materials" && draft.items[selected]?.op !== "layer") select(-1);
    if (m === "Physics") setPicking(null);
    if (m === "Results") {
      show(previousResultView.current);
    } else show(m === "Mesh" ? "Mesh" : "Solids");
  }
  function load(next: Volume) {
    replace(next, -1);
    setMeshView("Full mesh");
    go("Geometry");
    setStudy({ ...study, kind: "single", key: "" });
    saveConfigs([]);
    titleConfig("");
    store([]);
    summary([]);
    compareTo(0);
    hide([]);
    setPicking(null);
    configure({ ...options, camera: "iso", pose: undefined, normal: undefined, revision: options.revision + 1 });
  }
  function undo(redo: boolean) {
    const next = (redo ? future : history).current.pop();
    if (next) {
      (redo ? history : future).current.push(draft);
      replace(next, -1, false);
      go("Geometry");
    }
  }
  function create(kind: Body["kind"]) {
    if (draft.items.length >= 24) {
      fail("Use up to 24 solids.");
      return;
    }
    go("Geometry");
    addMenu(false);
    const length = Math.min(...draft.size) * 0.55;
    const solid = body(kind, [length, length, length]);
    solid.name += " " + (draft.items.length + 1);
    if (draft.physics === "heat" || draft.physics === "joule") solid.mat.q = 1e14;
    edit((d) => d.items.push(solid), draft.items.length);
  }
  function duplicate() {
    if (!current || p.items.length >= 24) return;
    const copy = structuredClone(current);
    copy.name += " copy";
    copy.op = "layer";
    const k = p.size.findIndex((v, i) => v > current.size[i] * 1.25);
    if (k >= 0) copy.center[k] = (current.center[k] > 0 ? -1 : 1) * (p.size[k] - current.size[k]) * 0.45;
    edit((d) => d.items.push(copy), p.items.length);
  }
  function remove() {
    if (!current) return;
    edit((d) => {
      d.items.splice(selected, 1);
      if (current.op === "layer" && d.items[selected]) d.items[selected].op = "layer";
    }, -1);
  }
  function mark(value: BoundaryTarget | Vec[], append = false) {
    if (Array.isArray(value) && (!mesh || !value.length)) return;
    if (!Array.isArray(value)) setPicking(null);
    edit((d) => {
      const previous = boundary(d, activeContact);
      if (typeof value === "string") {
        (d.contacts ??= {})[activeContact] = value;
        if (
          activeContact !== "sink" &&
          typeof boundary(d, activeContact === "terminal" ? "ground" : "terminal") === "string"
        ) {
          d.electrodes = value[0];
          d.contacts[activeContact === "terminal" ? "ground" : "terminal"] =
            value[0] + (value.endsWith("min") ? "_max" : "_min");
        }
      } else if (!Array.isArray(value)) (d.contacts ??= {})[activeContact] = value;
      else {
        const faces = new Map<string, Vec>();
        if (append && typeof previous !== "string" && "meshId" in previous && previous.meshId === mesh!.meshId)
          for (const f of previous.faces) faces.set(f.join(), f);
        for (const f of value) if (!faces.delete(f.join())) faces.set(f.join(), f);
        if (faces.size)
          (d.contacts ??= {})[activeContact] = { meshId: mesh!.meshId, region: scope, faces: [...faces.values()] };
        else if (d.contacts) delete d.contacts[activeContact];
      }
    });
  }
  function jump(issue: Issue) {
    go(issue.mode);
    if (issue.mode === "Physics") setEditingFaces(true);
    if (issue.item !== undefined) choose(issue.item);
  }
  function displayRun(out: Run) {
    fail("");
    setRunId(out.id);
    compareTo(0);
    pick(
      out.project.physics === "scattering" && out.project.irradiance !== undefined
        ? Math.max(
            0,
            out.data.fields.findIndex((f) => f.name === "Temperature"),
          )
        : 0,
    );
    inspect(null);
    workspace("Results");
    toggleLeft(true);
    range(false);
    logarithm(false);
    show(roundLayers(out.project).length && out.project.physics === "static" ? "Surface" : "Slice");
    if (out.project.physics === "scattering") {
      const [azimuth, elevation] = (out.project.angles ?? [0, 0, 0]).map((v) => (v * Math.PI) / 180);
      const normal =
        Math.abs(Math.sin(elevation)) < 0.5 ? 2 : Math.abs(Math.cos(azimuth)) > Math.abs(Math.sin(azimuth)) ? 1 : 0;
      orient(normal);
      configure((old) => ({ ...old, camera: ["x", "y", "z"][normal], revision: old.revision + 1 }));
    } else orient(out.project.physics === "wave" || out.project.name === "Thermal vias" ? 1 : 2);
    move(0.5);
  }
  function resizeMesh(change: (model: Volume) => void, region?: number) {
    if (!mesh) {
      edit(change, region);
      return;
    }
    const candidate = structuredClone(draft);
    change(candidate);
    void calculate(false, { sizing: { model: prepare(candidate), region } });
  }
  async function calculate(
    solve: boolean,
    { batch, fit, sizing }: { batch?: boolean; fit?: boolean; sizing?: { model: Volume; region?: number } } = {},
  ) {
    if (solve && blocked) return;
    active.current?.abort();
    window.clearTimeout(preview.current);
    setSolving(solve);
    setCheckingSize(!!sizing);
    const controller = new AbortController();
    active.current = controller;
    fail("");
    try {
      if (sizing && mesh) {
        const { model, region } = sizing;
        const before =
          region === undefined
            ? 0
            : draft.items[region].meshSize ||
              mesh.localTargets?.[region] ||
              Math.max(...draft.size.map((v, i) => v / draft.grid[i]));
        const requested = region === undefined ? 0 : (model.items[region].meshSize ?? 0);
        const finer = requested > 0 && requested < before;
        let limit = "";
        status("Checking mesh");
        // Probe only this solid. A global fit could silently coarsen unrelated regions.
        for (const fraction of finer ? [1, 0.75, 0.5, 0.25] : [1]) {
          if (controller.signal.aborted) return;
          if (fraction !== 1 && region !== undefined)
            model.items[region].meshSize = +(before + (requested - before) * fraction).toPrecision(12);
          let data: VolumeResult;
          try {
            data = await runJob<VolumeResult>(model, "mesh", controller.signal, () => {});
          } catch (reason) {
            const message = (reason as Error).message;
            if (!meshLimit(message)) throw reason;
            limit = message;
            continue;
          }
          if (controller.signal.aborted) return;
          if (data.resources?.warning) {
            limit = data.resources.warning;
            continue;
          }
          if (fraction !== 1 && data.meshId === mesh.meshId) continue;
          replace(model, region ?? selected, true, data);
          if (fraction !== 1)
            setSizingNotice({ region, limited: true, message: "Smaller step applied · refinement limit reached" });
          return;
        }
        if (controller.signal.aborted) return;
        const cap = limit.match(/(?:within|exceeds) ([\d,]+) tetrahedra/i)?.[1];
        setSizingNotice({
          region,
          limited: finer,
          message: cap ? "Mesh kept · limit of " + cap + " tetrahedra" : "Mesh kept · next step exceeds budget",
        });
        return;
      }
      if (fit) {
        status("Fitting mesh");
        for (const candidate of meshCandidates(draft)) {
          let fitted: VolumeResult;
          try {
            fitted = await runJob<VolumeResult>(candidate, "mesh", controller.signal, () => {});
          } catch (reason) {
            if (meshLimit((reason as Error).message)) continue;
            throw reason;
          }
          if (controller.signal.aborted) return;
          if (fitted.resources?.warning) continue;
          replace(candidate, selected, true, fitted);
          go("Mesh");
          return;
        }
        throw Error("No mesh fit the budget. Adjust intervals or simplify geometry.");
      }
      const inputs = batch ? variants(draft, study) : [draft];
      if (
        batch &&
        study.kind === "convergence" &&
        new Set(inputs.map((model) => model.grid.join())).size < inputs.length
      )
        throw Error("Increase base intervals for three distinct meshes.");
      if (batch && study.kind === "sensitivity" && study.start === study.end) throw Error("Choose distinct endpoints.");
      const results: Run[] = [];
      for (const model of inputs) {
        const prefix = inputs.length > 1 ? results.length + 1 + "/" + inputs.length + " · " : "";
        if (solve && validate(model).length) throw Error(prefix + validate(model)[0].message);
        status(prefix + (solve ? "Solving" : "Meshing"));
        const data = await runJob<VolumeResult>(model, solve ? "solve" : "mesh", controller.signal, (msg) =>
          status(prefix + msg),
        );
        if (controller.signal.aborted) return;
        if (!solve) {
          setResult(data);
          return;
        }
        const out = { id: ++serial.current, project: model, data, time: new Date().toLocaleTimeString() };
        results.push(out);
        store((prev) => [out, ...prev]);
        if (model === draft) setResult(data);
      }
      const first = results[0],
        last = results.at(-1)!;
      const metric = (run: Run) => run.data.metrics[0]?.[1] ?? Math.max(...run.data.fields[0].values);
      const report =
        inputs.length > 1 && study.kind !== "convergence"
          ? [
              first.data.metrics[0]?.[0] ?? "Peak " + first.data.fields[0].name,
              ...results.map((o) => {
                const v = study.kind === "pml" ? o.project.pml + " layers" : parameters(o.project)[study.key].join(" ");
                return "#" + o.id + " · " + v + " → " + numeric(metric(o), 6);
              }),
            ]
          : [];
      if (results.length > 1 && study.kind === "sensitivity")
        report.push(
          "Slope per " +
            parameters(draft)[study.key][1] +
            " · " +
            numeric((metric(last) - metric(first)) / (study.end - study.start), 6),
        );
      if (batch && study.kind === "convergence") setResult(last.data);
      summary(report);
      displayRun(last);
      const baseline = reference ?? runs[0];
      if (
        inputs.length === 1 &&
        baseline &&
        JSON.stringify(baseline.project) !== JSON.stringify(last.project) &&
        baseline.project.size.every((v, i) => v === last.project.size[i]) &&
        last.data.fields.some((f) => baseline.data.fields.some((g) => g.name === f.name && g.unit === f.unit))
      ) {
        compareTo(baseline.id);
        paired(true);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        if (sizing)
          setSizingNotice({
            region: sizing.region,
            limited: false,
            message: (e as Error).message + " Current mesh kept.",
          });
        else fail((e as Error).message);
      }
    } finally {
      if (controller === active.current) {
        status("");
        setCheckingSize(false);
        setSolving(false);
        active.current = null;
      }
    }
  }
  useEffect(() => {
    try {
      sessionStorage.setItem("ofem-volume", JSON.stringify(draft));
    } catch {
      fail("Session storage unavailable. Save your project to a file.");
    }
    if (!mesh && !run)
      preview.current = window.setTimeout(() => {
        if (!active.current) calculate(false);
      }, 300);
    return () => {
      window.clearTimeout(preview.current);
      active.current?.abort();
    };
  }, [draft]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (library || document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        setPlacingProbe(false);
        commands(false);
        addMenu(false);
        menu(null);
        changeTool("select");
      }
      if ((e.target as HTMLElement)?.matches("input,textarea,select") || solving) return;
      const control = e.ctrlKey || e.metaKey,
        k = e.key.toLowerCase();
      if (control && k === "k") {
        e.preventDefault();
        commands(true);
      }
      if (control && k === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      }
      if (control && k === "s") {
        e.preventDefault();
        document.querySelector<HTMLButtonElement>(".work3 .bar .save-project")?.click();
        return;
      }
      if (control && k === "enter") {
        e.preventDefault();
        calculate(true, { batch: mode === "Study" });
        return;
      }
      if (e.shiftKey && k === "f") {e.preventDefault();toggleLeft(!left);return;}
      if (mode !== "Geometry") return;
      if (!control && k === "v") changeTool("select");
      if (control && k === "d") {
        e.preventDefault();
        duplicate();
      }
      if (k === "delete" || k === "backspace") {
        e.preventDefault();
        remove();
      }
      if (
        !control &&
        current &&
        ["g", "s", "r"].includes(k) &&
        (k !== "r" || ["box", "extrusion"].includes(current.kind))
      )
        changeTool(k === "g" ? "translate" : k === "s" ? "scale" : "rotate");
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const cutNormal = ["Slice", "Clip"].includes(view) ? options.normal : undefined;
  const sample = Math.round(position * 1000);
  const count = p.grid[0] * p.grid[1] * (p.grid[2] + (wave ? p.pml : 0));
  const multimode = wave && Math.max(p.size[0], p.size[1]) * p.bg.n >= p.wavelength / 2;
  const powerNotice = multimode && (
    <p
      className="warn"
      tabIndex={0}
      data-help="Other wave patterns can carry power too. A shortfall in reflected plus transmitted power does not necessarily mean the material absorbed it."
    >
      This guide may carry other wave patterns at this wavelength. Reflection and transmission count only the input pattern (TEM).
    </p>
  );
  function selectRegion(index: number) {
    if (mode !== "Geometry" && (mode !== "Materials" || (index >= 0 && draft.items[index]?.op !== "layer")))
      go("Geometry");
    choose(index);
  }
  const hasTools = mode === "Geometry" || mode === "Mesh" || mode === "Results" || boundaries || !webgl;
  const focusButton = !compact && (
    <button title={expanded ? "Restore panels" : "Focus viewport"} onClick={() => toggleLeft(expanded)}>
      {expanded ? <Minimize2 /> : <Maximize2 />}
    </button>
  );
  const regions = (
    <div className="tree3">
      <button aria-pressed={selected < 0} onClick={() => selectRegion(-1)}>
        <Box />
        Domain{selected >= 0 && <small>{draft.size.join(" × ")} µm</small>}
      </button>
      {draft.items.map((s, i) => {
        const Icon =
          s.kind === "box" ? Box : s.kind === "sphere" ? CircleDot : s.kind === "cylinder" ? Cylinder : Triangle;
        return (
          <div
            key={i}
            className={s.op === "layer" ? "" : "operand3"}
            onContextMenu={(e) => {
              e.preventDefault();
              selectRegion(i);
              menu([e.clientX, Math.min(innerHeight - 180, e.clientY)]);
            }}
          >
            <button
              aria-pressed={selected === i || multi === i}
              onClick={(e) => {
                if (
                  e.shiftKey &&
                  selected >= 0 &&
                  i !== selected &&
                  draft.items[selected]?.op === "layer" &&
                  s.op === "layer"
                )
                  second(i);
                else selectRegion(i);
              }}
            >
              <Icon
                style={{
                  color: color((draft.items.slice(0, i + 1).filter((t) => t.op === "layer").length - 1) * 2),
                }}
              />
              <span>
                {s.op !== "layer" ? s.op + " · " : ""}
                {s.name}
              </span>
            </button>
            <button
              title={hidden.includes(i) ? "Show solid" : "Hide in viewport · still solved"}
              onClick={() => hide(hidden.includes(i) ? hidden.filter((j) => i !== j) : [...hidden, i])}
            >
              {hidden.includes(i) ? <EyeOff /> : <Eye />}
            </button>
          </div>
        );
      })}
      {hidden.length > 0 && <button onClick={() => hide([])}>Show all</button>}
    </div>
  );
  return (
    <div
      data-physics={modelKind}
      className={"vol work3" + (left ? "" : " no-model")}
      style={{ "--panel3": panelWidth + "px" } as React.CSSProperties}
      onPointerDown={() => {
        menu(null);
        addMenu(false);
      }}
    >
      <StudioBar
        dimension="3D"
        light={light}
        onHome={() => location.assign("/")}
        onExamples={() => browse(true)}
        disableExamples={solving}
        onOpen={() => input.current?.click()}
        onTheme={() => theme(!light)}
        onSave={() => {
          const plot = document.querySelector(".plots3 .js-plotly-plot") as
            | (HTMLElement & { layout?: { scene?: { camera?: object } } })
            | null;
          const pose = plot?.dataset.pose ? JSON.parse(plot.dataset.pose) : plot?.layout?.scene?.camera;
          saveArchive(
            {
              kind: "volume",
              model: draft,
              state: {
                runs,
                runId: run?.id ?? 0,
                refId,
                selected,
                fieldIndex,
                view,
                axis,
                position,
                level,
                options: { ...options, pose },
                probes,
                hidden,
                quality,
                meshView,
                configs,
                study,
                report,
                mesh: mesh && !run ? mesh : null,
                pair,
                relative,
                sampling,
                manual,
                low,
                high,
                log,
              },
            },
            draft.name,
          ).catch((e) => fail(e.message));
        }}
        actions={<>
          <div className="bar-history">
            <button aria-label="Undo" disabled={!history.current.length} onClick={() => undo(false)}>
              <Undo2 />
            </button>
            <button aria-label="Redo" disabled={!future.current.length} onClick={() => undo(true)}>
              <Redo2 />
            </button>
          </div>
          <SolveAction busy={solving} blocked={blocked}
            label={mode === "Study" && study.kind !== "single" ? "Run study" : draft.equations ? "Solve equations" : "Solve"}
            action={() => solving ? active.current?.abort() : calculate(true, {batch:mode === "Study"})} />
        </>}
      >
        <input
          aria-label="Volume name"
          maxLength={70}
          key={draft.name}
          defaultValue={draft.name}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = draft.name;
            if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const name = e.target.value.trim() || draft.name;
            e.target.value = name;
            if (name !== draft.name) replace({ ...draft, name });
          }}
        />
      </StudioBar>
      <input
        ref={input}
        hidden
        type="file"
        accept=".ofem"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const archive = await openArchive(file);
            if (archive.kind === "guided") throw Error();
            if (archive.kind === "section") {
              const next = extrude(archive.model);
              load(next);
              return;
            }
            load(archive.model);
            history.current = [];
            future.current = [];
            const state = archive.state;
            serial.current = Math.max(0, ...state.runs.map((r) => r.id));
            store(state.runs);
            setRunId(state.runId);
            select(state.selected ?? -1);
            compareTo(state.refId);
            pick(state.fieldIndex);
            orient(state.axis);
            move(state.position);
            threshold(state.level);
            configure(state.options);
            setProbes(state.probes);
            hide(state.hidden);
            qualityMode(meshDisplay(state.quality));
            setMeshView(state.meshView);
            saveConfigs(state.configs);
            setStudy(state.study);
            summary(state.report);
            setResult(state.mesh);
            paired(state.pair);
            percent(state.relative ?? false);
            setSampling(state.sampling);
            range(state.manual);
            lower(state.low);
            upper(state.high);
            logarithm(state.log);
            workspace(state.runId ? "Results" : state.view === "Mesh" ? "Mesh" : "Geometry");
            show(state.view);
          } catch (e) {
            fail(
              e instanceof Error && e.message.startsWith("Extrusion")
                ? e.message
                : "Choose a valid 2D or 3D Studio .ofem archive.",
            );
          }
        }}
      />
      <Modes solved={!!runs.length} mode={mode} go={go} busy={solving}>
        <Inspector
          openLibrary={() => openMaterialLibrary(true)}
          locate={jump}
          ref={inspector}
          model={draft}
          solved={run?.project}
          data={result}
          field={fieldIndex}
          canPublish={!!run}
          busy={solving}
          bind={(next) => replace(next)}
          equations={(rows) => {
            edit((d) => {
              if (rows) d.equations = rows;
              else delete d.equations;
            });
            setStudy({ ...study, kind: "single", key: "" });
            go("Study");
          }}
          append={(f) => {
            if (!run) return;
            store((old) =>
              old.map((r) => (r.id === run.id ? { ...r, data: { ...r.data, fields: [...r.data.fields, f] } } : r)),
            );
            pick(run.data.fields.length);
            compareTo(0);
            show("Slice");
          }}
          runs={runs.map(
            (r) =>
              "#" +
              r.id +
              " · " +
              r.project.name +
              " · " +
              r.time +
              (JSON.stringify(r.project) !== JSON.stringify(draft) ? " · Earlier inputs" : ""),
          )}
          current={runs.findIndex((r) => r.id === run?.id)}
          restore={(i) => displayRun(runs[i])}
          remove={(i) => {
            store((old) => old.filter((_, j) => i !== j));
            if (runs[i].id === refId) compareTo(0);
          }}
        />
      </Modes>
      <section className="v-layout">
        <aside className="v-left" key={mode}>
          {mode === "Geometry" && <ModelEquations model={p} />}
          {mode === "Geometry" && (
            <>
              <div className="title3">
                <strong>Solids</strong>
                <div onPointerDown={(e) => e.stopPropagation()}>
                  <button
                    className="parameter-link"
                    data-help="Define named lengths and use expressions to drive dimensions."
                    onClick={() => inspector.current?.("Parameters")}
                  >
                    Parameters
                  </button>
                  <button className="add3" aria-expanded={adding} onClick={() => addMenu(!adding)}>
                    <Plus />
                    Add
                    <ChevronDown />
                  </button>
                  {adding && (
                    <div className="addlist3">
                      {Object.entries(kinds).map(([k, name], i) => {
                        const Icon = [Box, Cylinder, CircleDot, Triangle][i];
                        return (
                          <button key={k} onClick={() => create(k as Body["kind"])}>
                            <Icon />
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              {draft.items.length > 0 && regions}
              {multi >= 0 && (
                <Group name={"Combine with " + p.items[multi].name}>
                  <div className="segments3">
                    {axes.map((axis, i) => (
                      <button
                        key={axis}
                        onClick={() => {
                          edit((d) => (d.items[multi].center[i] = d.items[selected].center[i]));
                          second(multi);
                        }}
                      >
                        Align {axis}
                      </button>
                    ))}
                  </div>
                  <div className="segments3">
                    {(["union", "subtract", "intersect"] as const).map((op) => (
                      <button
                        key={op}
                        disabled={p.items[multi + 1]?.op !== undefined && p.items[multi + 1].op !== "layer"}
                        onClick={() =>
                          edit(
                            (d) => {
                              const [operand] = d.items.splice(multi, 1);
                              operand.op = op;
                              let at = selected - (multi < selected ? 1 : 0) + 1;
                              while (d.items[at] && d.items[at].op !== "layer") at++;
                              d.items.splice(at, 0, operand);
                            },
                            selected - (multi < selected ? 1 : 0),
                          )
                        }
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </Group>
              )}
              <Group name={current ? kinds[current.kind] : draft.items.length ? undefined : "Domain"}>
                {current && (
                  <>
                    <div className="solid-actions">
                      <input
                        aria-label="Solid name"
                        key={selected + current.name}
                        defaultValue={current.name}
                        maxLength={50}
                        onBlur={(e) => {
                          if (e.target.value !== current.name) edit((d) => (d.items[selected].name = e.target.value));
                        }}
                      />
                      <div className="row">
                        {[-1, 1].map((offset) => (
                          <button
                            key={offset}
                            title={offset < 0 ? "Move up" : "Move down"}
                            disabled={
                              !p.items[selected + offset] ||
                              (offset === -1 && selected === 1 && current.op !== "layer") ||
                              (offset === 1 && selected === 0 && p.items[1]?.op !== "layer")
                            }
                            onClick={() =>
                              edit((d) => {
                                d.items.splice(selected + offset, 0, ...d.items.splice(selected, 1));
                              }, selected + offset)
                            }
                          >
                            {offset < 0 ? <ArrowUp /> : <ArrowDown />}
                          </button>
                        ))}
                        <button aria-label="Duplicate" disabled={p.items.length >= 24} onClick={duplicate}>
                          <Copy />
                        </button>
                        <button aria-label="Delete solid" onClick={() => remove()}>
                          <Trash2 />
                        </button>
                      </div>
                    </div>
                    {selected > 0 && (
                      <Choice
                        label="Combine"
                        value={current.op}
                        choices={{ layer: "Layer", union: "Union", subtract: "Subtract", intersect: "Intersect" }}
                        onChange={(s) => edit((d) => (d.items[selected].op = s as Body["op"]))}
                      />
                    )}
                    <fieldset className="geometry-vector">
                      <legend>Center</legend>
                      {axes.map((a, i) => (
                        <NumberBox
                          key={a}
                          shortLabel={a.toUpperCase()}
                          label={"Center " + a}
                          unit="µm"
                          value={current.center[i]}
                          onChange={(v) => edit((d) => (d.items[selected].center[i] = v))}
                        />
                      ))}
                    </fieldset>
                  </>
                )}
                <fieldset className={round ? "geometry-round" : "geometry-vector"}>
                  <legend>Size</legend>
                  {axes.map((a, i) => {
                    if (round && (i === 1 || (i === 2 && current.kind === "sphere"))) return null;
                    const binding = (current ?? p).bindings?.[i];
                    if (binding)
                      return (
                        <div className="metric" key={a}>
                          <span>
                            {round ? (i === 0 ? "Diameter" : "Depth") : a.toUpperCase()} · {binding}
                          </span>
                          <b>
                            {(current ?? p).size[i]} µm
                          </b>
                        </div>
                      );
                    return (
                      <NumberBox
                        key={a}
                        shortLabel={round ? undefined : a.toUpperCase()}
                        label={round && i === 0 ? "Diameter" : i === 2 ? "Depth" : "Size " + a}
                        unit="µm"
                        value={(current ?? p).size[i]}
                        min={0.001}
                        onChange={(v) =>
                          edit((d) => {
                            const size = (d.items[selected] ?? d).size;
                            size[i] = v;
                            if (round && i === 0) {
                              size[1] = v;
                              if (current.kind === "sphere") size[2] = v;
                            }
                          })
                        }
                      />
                    );
                  })}
                </fieldset>
                {current && (current.kind === "box" || current.kind === "extrusion") && (
                  <NumberBox
                    label="Rotation Z"
                    unit="°"
                    value={current.angle ?? 0}
                    min={-360}
                    max={360}
                    onChange={(v) => edit((d) => (d.items[selected].angle = v))}
                  />
                )}
                {current?.kind === "extrusion" && (
                  <label className="footprint">
                    Footprint · normalized xy
                    <textarea
                      key={JSON.stringify(current.points)}
                      defaultValue={current.points.map((pt) => pt.join(", ")).join("\n")}
                      onBlur={(e) => {
                        const points = e.target.value
                          .trim()
                          .split("\n")
                          .map((row) => row.split(",").map(Number));
                        if (
                          points.length < 3 ||
                          points.length > 32 ||
                          points.some(
                            (pt) => pt.length !== 2 || pt.some((v) => !Number.isFinite(v) || Math.abs(v) > 0.5),
                          )
                        )
                          return fail("Use 3–32 x,y lines with coordinates from −0.5 to 0.5.");
                        edit((d) => (d.items[selected].points = points as [number, number][]));
                      }}
                    />
                  </label>
                )}
                <Promote
                  values={(current ?? p).size
                    .map((value, i) => ({
                      name: round ? (i === 0 ? "diameter" : "depth") : "size" + axes[i].toUpperCase(),
                      value,
                      axis: i,
                    }))
                    .filter(
                      (v) =>
                        !(current ?? p).bindings?.[v.axis] &&
                        (!current ||
                          (current.kind !== "sphere" && current.kind !== "cylinder") ||
                          v.axis === 0 ||
                          (current.kind === "cylinder" && v.axis === 2)),
                    )}
                  source={p.parameters ?? ""}
                  apply={(text, name, index) =>
                    edit((d) => {
                      d.parameters = text;
                      ((d.items[selected] ?? d).bindings ??= ["", "", ""])[index] = name;
                    })
                  }
                />
              </Group>
            </>
          )}
          {mode === "Materials" && <Materials3 key={selected} p={p} edit={edit} selected={selected} select={choose} />}
          {mode === "Physics" && !p.equations && !wave && !scattering && (
            <PhysicsSections boundaries={boundaries} select={setEditingFaces} />
          )}
          {mode === "Physics" && (
            <ModelEquations
              model={p}
              editor={
                boundaries
                  ? undefined
                  : {
                      dimension: 3,
                      custom: () => inspector.current?.("Equations"),
                      select: (kind) =>
                        edit((d) => {
                          selectPhysics(d, kind);
                          if (kind === "scattering" && !d.waveSteps && count > 512)
                            d.waveSteps = d.order === 2 ? 4 : 6.5;
                          if (kind === "wave" && count > 1500) d.grid = [6, 6, 20];
                        }),
                    }
              }
            />
          )}
          {boundaries && (
            <Boundaries
              p={p}
              edit={edit}
              r={mesh}
              contact={activeContact}
              pick={(key) => {
                chooseContact(key);
                setPicking(null);
              }}
              scope={scope}
              method={faceMode}
              setPicking={setPicking}
              mark={mark}
            />
          )}
          {mode === "Physics" && !boundaries && !p.equations && (
            <>
              {(scattering || wave) && (
                <Group name="Excitation">
                  <NumberBox
                    label="Vacuum wavelength"
                    help="Wavelength in free space. A wider guide or shorter wavelength can allow additional wave patterns."
                    unit="µm"
                    min={0.001}
                    value={p.wavelength}
                    onChange={(v) => edit((d) => (d.wavelength = v))}
                  />
                  {scattering ? (
                    <>
                      <Check
                        label="Absorption → temperature"
                        help="Use absorbed light as the only heat source. Set the incoming intensity and outer wall temperature."
                        value={p.irradiance !== undefined}
                        onChange={(v) =>
                          edit((d) => {
                            if (v) d.irradiance = 1e9;
                            else delete d.irradiance;
                          })
                        }
                      />
                      {p.irradiance !== undefined && (
                        <>
                          <NumberBox
                            label="Irradiance"
                            help="Set thermal conductivity k in Material library. Optical fields stay normalized to 1 V/m."
                            unit="W/m²"
                            min={0}
                            max={1e16}
                            value={p.irradiance}
                            onChange={(v) => edit((d) => (d.irradiance = v))}
                          />
                          <NumberBox
                            label="All outer walls"
                            unit="K"
                            min={0}
                            value={p.temperature}
                            onChange={(v) => edit((d) => (d.temperature = v))}
                          />
                        </>
                      )}
                      {["Azimuth", "Elevation", "Polarization"].map((label, i) => (
                        <NumberBox
                          key={label}
                          label={label}
                          help={["Direction from +X toward +Y.", "Angle toward +Z.", "Rotation of the electric field about the wave vector."][i]}
                          unit="°"
                          min={-360}
                          max={360}
                          value={p.angles?.[i] ?? 0}
                          onChange={(v) =>
                            edit((d) => {
                              d.angles ??= [0, 0, 0];
                              d.angles[i] = v;
                            })
                          }
                        />
                      ))}
                      <NumberBox
                        label="Ellipticity"
                        help="0° is linear polarization. ±45° is circular."
                        unit="°"
                        min={-45}
                        max={45}
                        value={p.ellipticity ?? 0}
                        onChange={(v) => edit((d) => (d.ellipticity = v))}
                      />
                      <p>Incident field · 1 V/m</p>
                      <Choice
                        label="PML per side"
                        value={String(p.shell ?? 2)}
                        choices={{ 2: "2 layers", 3: "3 layers", 4: "4 layers", 5: "5 layers", 6: "6 layers" }}
                        onChange={(v) => edit((d) => (d.shell = Number(v)))}
                      />
                      <Choice
                        label="Nédélec"
                        help="Local second order adds detail on scatterer edges and faces, with a limit of 16,000 tetrahedra."
                        value={String(p.order ?? 1)}
                        choices={{ 1: "First order", 2: "Local second order" }}
                        onChange={(v) =>
                          edit((d) => {
                            d.order = Number(v);
                            if (d.waveSteps) d.waveSteps = d.order === 2 ? 4 : 6.5;
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <Choice
                        label="Output"
                        help="Matched uses the input wave’s impedance. A perfectly matched layer (PML) absorbs outgoing waves beyond the +Z end. The number sets its thickness in mesh cells."
                        value={String(p.pml)}
                        choices={{ 0: "Matched", 4: "PML · 4", 8: "PML · 8", 12: "PML · 12", 16: "PML · 16" }}
                        onChange={(s) => edit((d) => (d.pml = Number(s)))}
                      />
                      <p
                        tabIndex={0}
                        data-help="In a transverse electromagnetic (TEM) wave, both fields point across the guide. The walls at ±Y are perfect electric conductors. The walls at ±X are perfect magnetic conductors."
                      >
                        The wave travels along +Z. The electric field points along Y (1 V/m).
                      </p>
                      {powerNotice}
                    </>
                  )}
                </Group>
              )}

              {p.physics === "joule" && p.feedback !== undefined && (
                <Group name="Resistivity">
                  <ResistivitySlope
                    value={p.feedback}
                    set={(value) =>
                      edit((d) => {
                        d.feedback = value;
                      })
                    }
                  />
                </Group>
              )}
              {contacts(p).includes("sink") && (
                <Group name="Heat generation" help="Set the heat released per unit volume in each region.">
                  {[-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))].map((i) => (
                    <NumberBox
                      key={i}
                      label={p.items[i]?.name ?? "Background"}
                      value={(p.items[i]?.mat ?? p.bg).q}
                      unit="W/m³"
                      onChange={(v) => edit((d) => ((d.items[i]?.mat ?? d.bg).q = v))}
                    />
                  ))}
                </Group>
              )}
              <Group name="Solver settings">
                {!wave && !scattering && (
                  <>
                    <Choice
                      label="Compute"
                      help="Select the solver and hardware. Auto keeps double precision. Choose Metal explicitly on a Mac."
                      value={p.compute!}
                      choices={{
                        cpu: "CPU · CG",
                        direct: "CPU · LU",
                        auto: "Auto · CG",
                        metal: "Metal GPU",
                        cuda: "CUDA GPU",
                      }}
                      onChange={(v) => edit((d) => (d.compute = v as Volume["compute"]))}
                    />
                    <NumberBox
                      label="CPU workers"
                      help="Choose how many CPU workers can share assembly. A single source may use fewer workers."
                      value={p.workers!}
                      min={1}
                      max={64}
                      integer
                      onChange={(v) => edit((d) => (d.workers = v))}
                    />
                    <details className="computeGuide">
                      <summary>CPU vs GPU</summary>
                      <div className="computeBody">
                        <p>
                          <b>Multicore CPU</b> shares assembly across workers. A single source may use fewer than six.
                        </p>
                        <p>
                          <b>GPU</b> can help on large meshes. Apple Metal uses mixed precision. NVIDIA CUDA uses double
                          precision.
                        </p>
                        <p>
                          <b>Auto</b> keeps double precision. On a Mac, choose Metal to use the GPU.
                        </p>
                        <div className="computeSample">
                          <strong>Example · six sources</strong>
                          <div>
                            CPU · 6 workers <b>44.5 ms</b>
                          </div>
                          <div>
                            GPU · Metal <b>94.5 ms</b>
                          </div>
                          <small>13,824 nodes · Apple Silicon · median of three warm diffusion solves.</small>
                        </div>
                      </div>
                    </details>
                  </>
                )}
                {(wave || scattering) && (
                  <Choice
                    label="Linear solver"
                    value={p.linearSolver ?? "auto"}
                    choices={{ auto: "Automatic", direct: "Sparse LU", iterative: "GMRES", fgmres: "Flexible GMRES" }}
                    onChange={(v) => edit((d) => (d.linearSolver = v as Volume["linearSolver"]))}
                  />
                )}
              </Group>
            </>
          )}
          {mode === "Mesh" && (
            <>
              <Sizing
                p={p}
                edit={resizeMesh}
                checking={checkingSize || solving || (!mesh && !error)}
                notice={sizingNotice}
                selected={quality === "wire" ? selected : -1}
                select={(i) => {
                  select(i);
                  qualityMode("wire");
                }}
                targets={mesh?.localTargets}
              />
              {wave && <p className="warn">Refine the mesh and check that reflection and transmission stay stable.</p>}
              {scattering && <ResourcePanel p={p} mesh={mesh} edit={edit} />}
              {mesh && <MeshQuality result={mesh} />}
              {!mesh && error && !stage && <button onClick={() => calculate(false)}>Retry mesh</button>}
            </>
          )}
          {mode === "Study" && (
            <>
              <Study3 p={draft} study={study} setStudy={setStudy} />
              <ExperimentControls
                busy={solving}
                ready={!checks(draft, mesh).some((f) => f.severity === "Error")}
                run={() => calculate(true)}
                variables={[
                  ...globalDials(draft, replace, fail),
                  ...Object.entries(parameters(draft)).map(([key, [value, unit]]) => ({
                    key: key.startsWith("size")
                      ? draft.items[+key.slice(4)].name + " · size X (" + (+key.slice(4) + 1) + ")"
                      : key,
                    value,
                    unit,
                    set: (v: number) => {
                      try {
                        replace(variants(draft, { kind: "sweep", key, start: v, end: v, count: 2 })[0]);
                      } catch (e) {
                        fail((e as Error).message);
                      }
                    },
                  })),
                ]}
              />
              <Experiment
                base={draft}
                apply={(m) => {
                  if (m.format === 3) replace(m, selected);
                }}
              />
              {scattering && <ResourcePanel p={p} mesh={mesh} edit={edit} />}
              <Group name="Configurations" help="Keep and restore study inputs for this tab.">
                <div className="row">
                  <input
                    aria-label="Configuration name"
                    placeholder="Name"
                    value={configName}
                    maxLength={45}
                    onChange={(e) => titleConfig(e.target.value)}
                  />
                  <button
                    title="Keep study inputs"
                    disabled={configs.length >= 12 || !configName.trim()}
                    onClick={() => {
                      saveConfigs([...configs, { name: configName.trim(), project: draft, study }]);
                      titleConfig("");
                    }}
                  >
                    <Plus />
                  </button>
                </div>
                {configs.map((config, i) => (
                  <div className="config3" key={i}>
                    <button
                      title="Restore study inputs"
                      onClick={() => {
                        replace(config.project, -1);
                        setStudy(config.study);
                        setPicking(null);
                        hide([]);
                      }}
                    >
                      {config.name}
                      <small>{config.study.kind}</small>
                    </button>
                    <button title="Remove configuration" onClick={() => saveConfigs(configs.filter((_, k) => k !== i))}>
                      <Trash2 />
                    </button>
                  </div>
                ))}
              </Group>
            </>
          )}
          {mode === "Results" && (
            <>
              {!run ? (
                <>
                  <p>Run a study to inspect fields and measurements.</p>
                </>
              ) : (
                <>
                  {field && (
                    <ResultFields
                      label="3D field"
                      fields={run.data.fields}
                      run={run.id}
                      index={fieldIndex}
                      select={(next) => {
                        pick(next);
                        range(false);
                        logarithm(false);
                        if (view === "Streamlines" && !run.data.fields[next].vectors) show("Slice");
                      }}
                      field={field}
                      min={min}
                      max={max}
                      locate={value => {
                        const at = extremePoint(run.data, field, value);
                        if (!at) return;
                        inspect(at);
                        if (view === "Slice" || view === "Clip") {
                          const n = options.normal;
                          const fraction = n ? n.reduce((sum,v,k) => sum + v*at[k],0) /
                            n.reduce((sum,v,k) => sum + Math.abs(v)*p.size[k],0) : at[axis]/p.size[axis];
                          move(Math.max(view === "Clip" ? 0.001 : 0, Math.min(1, fraction + 0.5)));
                        }
                      }}
                    />
                  )}
                  {stale && (
                    <div className="stale3">
                      Viewing saved inputs{" "}
                      <button
                        onClick={() => {
                          replace(run.project, -1);
                          go("Geometry");
                        }}
                      >
                        Restore
                      </button>
                    </div>
                  )}
                  {runs.length > 1 && (
                    <Choice
                      label="Compare with"
                      value={String(refId)}
                      choices={{
                        0: "None",
                        ...Object.fromEntries(
                          runs.filter((r) => r !== run).map((o) => [o.id, "#" + o.id + " · " + o.time]),
                        ),
                      }}
                      onChange={(v) => {
                        compareTo(+v);
                        paired(true);
                        range(false);
                        if (view === "Streamlines") show("Slice");
                      }}
                    />
                  )}
                  {reference && (delta || relative) && (
                    <Choice
                      label="Comparison"
                      value={pair ? "pair" : relative ? "percent" : "diff"}
                      choices={{ pair: "Side by side", diff: "Subtract", percent: "Δ / peak |ref| (%)" }}
                      onChange={(v) => {
                        paired(v === "pair");
                        percent(v === "percent");
                        range(false);
                        logarithm(false);
                      }}
                    />
                  )}
                  {reference && !delta && (
                    <p className="warn">
                      Use matching fields and domains, with a nonzero reference for percentages. Showing original.
                    </p>
                  )}
                  {result?.fields.length ? (
                    <>
                      <section className="measure3">
                        {field && <ProbeInput key={run.id} size={p.size} add={inspect} />}
                        {field &&
                          probes.map((probe, i) => (
                            <div className="v-probe" key={i}>
                              <div className="spread">
                                <span className="probe-id">{i + 1}</span>
                                <code>{probe.map((v) => numeric(v, 4)).join(", ")} µm</code>
                                <button
                                  aria-label={"Remove probe " + (i + 1)}
                                  onClick={() => setProbes(probes.filter((_, k) => k !== i))}
                                >
                                  ×
                                </button>
                              </div>
                              <strong>
                                {numeric(interpolate(result, field.values, probe, field.corner), 6)} {field.unit}
                                {reference && companion && (
                                  <small>
                                    {" "}
                                    · Ref{" "}
                                    {numeric(
                                      interpolate(reference.data, companion.values, probe, companion.corner),
                                      6,
                                    )}{" "}
                                    {companion.unit}
                                  </small>
                                )}
                              </strong>
                            </div>
                          ))}
                        {probes.length === 2 && <div className="metric">Distance
                          <b>{numeric(Math.hypot(...probes[0].map((x,i) => x-probes[1][i])))} µm</b></div>}
                        {field && probes.length > 1 && <Profile points={probes} r={result} field={field} />}
                        {field && <Integrals key={run.id} p={p} r={result} field={field} region={region}
                          select={i => stale ? changeSavedRegion({run:run.id,region:i}) : choose(i ? p.items.indexOf(layers[i-1]) : -1)} />}
                        {field && min === max && (
                          <p className="warn">{view === "Slice" ? "Constant field." : "Constant field. Use Slice."}</p>
                        )}
                      </section>
                      <section className="reading3">
                        <h3>Solution metrics</h3>
                        <div className="metric">
                          Solved at<b>{run.time}</b>
                        </div>
                        {result.resources?.elapsedSeconds !== undefined && (
                          <div className="metric">
                            Solve time<b>{numeric(result.resources.elapsedSeconds, 3)} s</b>
                          </div>
                        )}
                        {result.studySeconds !== undefined && (
                          <div className="metric">
                            Study time<b>{numeric(result.studySeconds, 3)} s</b>
                          </div>
                        )}
                        {result.electricResidual !== undefined && (
                          <div className="metric">
                            Free-node imbalance
                            <b>
                              {result.electricResidual.toExponential(2)} {p.physics === "static" ? "C" : "A"}
                            </b>
                          </div>
                        )}
                        {result.heatImbalance !== undefined && (
                          <div className="metric">
                            Heat imbalance<b>{result.heatImbalance.toPrecision(3)}%</b>
                          </div>
                        )}
                        {result.thermalResidual !== undefined && (
                          <div className="metric">
                            Heat residual<b>{result.thermalResidual.toExponential(2)} W</b>
                          </div>
                        )}
                        {result.peakBytes && (
                          <div className="metric">
                            Worker peak<b>{Math.ceil(result.peakBytes / 1048576).toLocaleString()} MiB</b>
                          </div>
                        )}
                        {result.linearSolve && (
                          <p>
                            {["iterative", "fgmres"].includes(result.linearSolve.method)
                              ? (result.linearSolve.method === "fgmres" ? "FGMRES" : "GMRES") +
                                " · " +
                                result.linearSolve.iterations +
                                " iterations"
                              : result.linearSolve.method === "zero"
                                ? "Zero source"
                                : "Sparse LU"}
                          </p>
                        )}
                        {result.compute && <div>Compute · {result.compute}</div>}
                        {result.metrics.map(([key, value]) => (
                          <div className="metric" key={key}>
                            {key}
                            <b>{numeric(value, 6)}</b>
                          </div>
                        ))}
                        {wave && (
                          <>
                            <div className="metric" tabIndex={0} data-help="Sum of the reflected and transmitted fractions of input power in the transverse electromagnetic (TEM) mode, |S₁₁|² + |S₂₁|².">
                              Reflected + transmitted<b>{numeric(balance, 6)}</b>
                            </div>
                            {balance > 1.001 && (
                              <p className="warn">Power exceeds input. Check grid and termination convergence.</p>
                            )}
                            {powerNotice}
                          </>
                        )}
                        {wave && result.metrics.at(-1)![1] < 8 && (
                          <p className="warn">
                            Under 8 steps per material wavelength. Refine before interpreting powers.
                          </p>
                        )}
                      </section>
                      {result.farField && (
                        <Group name="Far field · µm²/sr">
                          <FarPattern rows={result.farField} angles={p.angles} elliptical={!!p.ellipticity} />
                          <button
                            className="soft"
                            onClick={() =>
                              download(
                                [
                                  "sx,sy,sz,differential_um2_per_sr,weight_sr",
                                  ...result.farField!.map((row) => row.join(",")),
                                ].join("\n"),
                                p.name + "-far-field.csv",
                              )
                            }
                          >
                            Export angular data
                          </button>
                          <p className="warn">Check mesh convergence in Study. Vary PML thickness separately.</p>
                        </Group>
                      )}
                      <Convergence runs={runs} run={run} />
                      {report.length > 0 && (
                        <Group name="Study series">
                          {report.map((line, i) => (
                            <p key={i}>{line}</p>
                          ))}
                        </Group>
                      )}
                      <ModelEquations model={p} />
                      <section className="measure3">
                        <button
                          className="fields-export"
                          onClick={() => download(JSON.stringify({ project: p, ...result }), p.name + "-fields.json")}
                        >
                          <Download />
                          Export fields
                        </button>
                      </section>
                    </>
                  ) : null}
                </>
              )}
            </>
          )}
        </aside>
        <div
          className="splitter"
          onPointerDown={(e) => {
            const el = e.currentTarget;
            el.setPointerCapture(e.pointerId);
            el.onpointermove = (ev) =>
              width(Math.max(255, Math.min(460, innerWidth > 800 ? innerWidth - ev.clientX : ev.clientX)));
            el.onlostpointercapture = () => (el.onpointermove = null);
          }}
        />
        <section className="v-center">
          <div className="v-tools" hidden={!hasTools}>
            {mode === "Geometry" && (
              <>
                {(["select", "translate", "scale", "rotate"] as const).map((t, i) => {
                  const Icon = [MousePointer2, Move3d, Scaling, RotateCw][i];
                  return (
                    <button
                      key={t}
                      data-help={
                        [
                          "Hide the handles. Select a solid to show its move arrows. Shift-click a second layer to combine.",
                          "Drag an arrow to move. Alt-drag to copy. Command-click for Scale handles (Ctrl on Windows or Linux).",
                          "Drag a handle to resize the selected solid.",
                          "Rotate a box or extrusion around the z axis.",
                        ][i]
                      }
                      aria-pressed={tool === t}
                      disabled={i > 0 && (!current || (i === 3 && !["box", "extrusion"].includes(current.kind)))}
                      onClick={() => changeTool(t)}
                    >
                      <Icon />
                      {["Select", "Move", "Scale", "Rotate Z"][i]}
                    </button>
                  );
                })}
                <button
                  aria-pressed={snap}
                  data-help="Snap transformations to increments."
                  onClick={() => snapping(!snap)}
                >
                  <Magnet />
                  Snap
                </button>
              </>
            )}
            {boundaries && (
              <span>Assign {contactNames[activeContact].toLowerCase()} · {layers[scope - 1]?.name ?? "Domain"}</span>
            )}
            {mode === "Mesh" &&
              (Object.keys(meshDisplays) as (keyof typeof meshDisplays)[]).map((key) => (
                <button key={key} aria-pressed={quality === key} onClick={() => qualityMode(key)}>
                  {meshDisplays[key]}
                </button>
              ))}
            {mode === "Results" && viewing && view !== "Streamlines" && (
              <ProbeTool active={placingProbe} toggle={() => setPlacingProbe(!placingProbe)} />
            )}
            {mode === "Results" &&
              field &&
              views
                .slice(2)
                .filter((v) => (v !== "Surface" || !!p.items.length) && (v !== "Streamlines" || (flow && !delta)))
                .map((v) => (
                  <button
                    key={v}
                    aria-pressed={view === v}
                    onClick={() => {
                      if (v === "Streamlines" && !field.vectors) {
                        const vector = wave
                          ? (result!.fields.find((f) => f.name === "Power flow" && f.vectors) ?? flow)
                          : flow;
                        pick(result!.fields.indexOf(vector!));
                        range(false);
                        logarithm(false);
                      }
                      show(v);
                    }}
                  >
                    {v}
                  </button>
                ))}
            <span className="grow" />
            {viewing && (
              <button
                className="plot-trigger"
                popoverTarget="plot-settings"
                aria-label="Plot settings"
                title="Plot settings"
              >
                <SlidersHorizontal />
                <span>Plot settings</span>
              </button>
            )}
            {hasTools && focusButton}
          </div>
          {viewing && (
            <div popover="auto" role="dialog" aria-label="Plot settings" id="plot-settings">
              <div className="spread">
                <strong>Plot settings</strong>
                <button popoverTarget="plot-settings" popoverTargetAction="hide" aria-label="Close plot settings">
                  <X />
                </button>
              </div>
              <div className="group">
                {!signed && (
                  <label>
                    Color scale
                    <select
                      aria-label="Color scale"
                      value={options.palette}
                      onChange={(e) => configure({ ...options, palette: e.target.value })}
                    >
                      {["Viridis", "Ocean", "Thermal", "Gray", "Balance"].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                )}
                {view === "Surface" && !field?.corner && surface && p.items.length === 1 && (
                  <button
                    aria-pressed={options.local}
                    onClick={() => configure({ ...options, local: !options.local })}
                    title="Fit color limits to interpolated surface values"
                  >
                    Surface range
                  </button>
                )}
                {view === "Surface" && flow && (!delta || pair) && (
                  <button
                    aria-pressed={options.paths}
                    title={flow.name + " streamlines"}
                    onClick={() => configure({ ...options, paths: !options.paths })}
                  >
                    <Waypoints />
                    {flow.name} lines
                  </button>
                )}
                {supportsSampling && field.cellValues && (
                  <Choice
                    label="Sampling"
                    value={method}
                    choices={{
                      ...(quadratic ? { quadratic: "Quadratic · by material" } : {}),
                      material: "By material",
                      raw: "Raw elements",
                      nodal: "Smooth across all",
                    }}
                    onChange={(value) => {
                      setSampling(value);
                      range(false);
                      logarithm(false);
                    }}
                  />
                )}
                {supportsSampling && delta && !pair && rawField?.cellValues && <p>Subtract compares nodal averages.</p>}
                {view === "Slice" && (
                  <>
                    <label>
                      Three planes
                      <input
                        type="checkbox"
                        checked={options.cross}
                        disabled={!!options.normal}
                        onChange={(e) => configure({ ...options, cross: e.target.checked })}
                      />
                    </label>
                    {field.vectors && (
                      <Choice
                        label="Direction arrows"
                        value={String(options.arrows)}
                        choices={{ 0: "Off", 6: "Sparse", 12: "Normal", 18: "Dense" }}
                        onChange={(v) => configure({ ...options, arrows: +v })}
                      />
                    )}
                  </>
                )}
                {["Slice", "Clip"].includes(view) && (
                  <PlaneControl
                    normal={options.normal}
                    set={(normal) => configure({ ...options, normal, cross: false })}
                  />
                )}
                {["Slice", "Clip"].includes(view) && (
                  <>
                    {view === "Slice" && (
                      <label className="check">
                        Transparent solids
                        <input
                          type="checkbox"
                          checked={!!options.ghost}
                          onChange={(event) => configure({ ...options, ghost: event.target.checked })}
                        />
                      </label>
                    )}
                    <label>
                      Mesh overlay
                      <input
                        type="checkbox"
                        checked={options.overlay}
                        onChange={(e) => configure({ ...options, overlay: e.target.checked })}
                      />
                    </label>
                  </>
                )}
                <label>
                  Manual limits
                  <input
                    type="checkbox"
                    checked={manual}
                    onChange={(e) => {
                      range(e.target.checked);
                      lower(min);
                      upper(max);
                    }}
                  />
                </label>
                {manual && (
                  <>
                    <NumberBox label="Lower" fixedUnit unit={field.unit} value={+low.toPrecision(9)} onChange={lower} />
                    <NumberBox label="Upper" fixedUnit unit={field.unit} value={+high.toPrecision(9)} onChange={upper} />
                    {high <= low && <p className="warn">Upper must exceed lower.</p>}
                  </>
                )}
                {min > 0 && (
                  <label>
                    Log colors
                    <input type="checkbox" checked={log} onChange={(e) => logarithm(e.target.checked)} />
                  </label>
                )}
              </div>
            </div>
          )}
          {warning && (
            <div role="alert">
              {warning}
              {meshLimit(warning) && (
                <button
                  className="fit-mesh"
                  title="Try coarser spacing and intervals. Review the mesh before solving."
                  onClick={() => calculate(false, { fit: true })}
                >
                  Fit mesh to budget
                </button>
              )}
            </div>
          )}
          {!warning && issues.length > 0 && mode !== "Study" && mode !== "Results" && (
            <div role="status" className="model-warning">
              {issues[0].message}
            </div>
          )}
          <div
            ref={canvas}
            className="v-canvas"
            onClickCapture={e => {
              if (!viewing || !(e.target as Element).closest(".colorbar")) return;
              const panel = document.getElementById("plot-settings");
              if (panel && !panel.matches(":popover-open")) panel.showPopover();
              range(true);
              if (!manual) {lower(min);upper(max);}
              requestAnimationFrame(()=>panel?.querySelector<HTMLInputElement>('[aria-label="Lower"]')?.focus());
            }}
            onPointerDownCapture={e => {
              if (!e.shiftKey || e.button !== 0 || !["Clip","Slice"].includes(view) || !(e.target as Element).closest(".plots3")) return;
              e.stopPropagation();
              const el = e.currentTarget;
              el.setPointerCapture(e.pointerId);
              const start = e.clientY;
              el.onpointermove = event => {
                if (event.pointerId === e.pointerId)
                  move(Math.max(view === "Clip" ? .001 : 0, Math.min(1, position + (start-event.clientY)/el.clientHeight)));
              };
              el.onlostpointercapture = () => {el.onpointermove=null;el.onlostpointercapture=null;};
            }}
            data-help={
              view !== "Solids"
                ? placingProbe ? "Click the field to place one probe. Escape cancels." : undefined
                : boundaries
                  ? faceMode === "triangles"
                    ? "Click a triangle. Shift-click to add or remove triangles."
                    : faceMode === "flat"
                      ? "Click a flat face in the model."
                      : faceMode === "surface"
                        ? "The highlighted surface follows the solid when you remesh."
                        : "Choose how much of the region to select."
                  : mode === "Materials"
                    ? "Select a solid to assign a material. Drag to orbit and scroll to zoom."
                    : mode === "Geometry"
                      ? current
                        ? current.kind === "box" && !current.angle
                          ? "Drag an arrow to move. Command-drag a face to resize (Ctrl on Windows or Linux). Shift-drag a face to add a pad."
                          : "Drag an arrow to move. Command-click for Scale handles (Ctrl on Windows or Linux)."
                        : "Shift-click two layers to combine them. Drag to orbit and scroll to zoom."
                      : undefined
            }
          >
            {!webgl ? (
              <p>Enable WebGL 2 for 3D rendering. Solves and exports remain available.</p>
            ) : cad ? (
              <Cad
                p={draft}
                r={mode === "Physics" || p.items.some((s) => s.op !== "layer") ? mesh : null}
                mode={mode}
                selected={selected}
                hidden={hidden}
                light={light}
                tool={tool}
                snap={snap}
                camera={options.camera}
                revision={options.revision}
                grid={options.grid}
                frame={options.frame}
                contact={activeContact}
                scope={boundaries && (scope > 0 || faceMode === "triangles") ? scope : -1}
                method={faceMode}
                choose={(index, add, scale) => {
                  if (
                    add &&
                    mode === "Geometry" &&
                    index >= 0 &&
                    selected >= 0 &&
                    selected !== index &&
                    p.items[index]?.op === "layer" &&
                    current?.op === "layer"
                  )
                    second(index);
                  else {
                    choose(index);
                    if (scale && index >= 0 && mode === "Geometry") changeTool("scale");
                  }
                }}
                editContacts={key => { chooseContact(key); setPicking(null); setEditingFaces(true); }}
                insert={body => {
                  if (draft.items.length < 24) edit(d => d.items.push(body),draft.items.length);
                }}
                commit={(i, s) => edit((d) => (d.items[i] = s), i)}
                menu={(id, x, y) => {
                  choose(id);
                  menu([Math.min(x, innerWidth - 190), Math.min(y, innerHeight - 175)]);
                }}
                mark={boundaries && (faceMode === "flat" || faceMode === "triangles") ? mark : undefined}
              />
            ) : figure ? (
              <div className={otherPlot ? "plots3 twin" : "plots3"} data-probing={placingProbe}>
                <div>
                  {otherPlot && <strong>#{runId}</strong>}
                  <Chart
                    fig={figure}
                    interactive
                    click={({ x, y, z, data }) => {
                      if (mode === "Mesh" && typeof data?.meta === "number") {
                        choose(data.meta);
                        return;
                      }
                      if (
                        viewing && placingProbe &&
                        typeof z === "number" &&
                        [x, y, z].every(Number.isFinite) &&
                        data?.type !== "scatter3d"
                      ) {
                        inspect([x, y, z]);
                        toggleLeft(true);
                      }
                    }}
                  />
                </div>
                {otherPlot && (
                  <div>
                    <strong>#{refId}</strong>
                    <Chart
                      fig={otherPlot}
                      interactive
                      click={({ x, y, z, data }) => {
                        if (placingProbe && typeof z === "number" && [x, y, z].every(Number.isFinite) && data?.type !== "scatter3d") {
                          inspect([x, y, z]);
                          toggleLeft(true);
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            ) : (
              <p>
                {error
                  ? "Adjust the model to rebuild the mesh."
                  : stage ||
                    (mode === "Results" && !run ? "Choose Solve to compute the first solution." : "Updating geometry")}
              </p>
            )}
            {(figure || cad) && webgl && (
              <>
                {viewing && (view === "Surface" || view === "Streamlines") && (
                  <div className="view-corner result-caption">
                    <span>
                      {view === "Surface"
                        ? field.corner
                          ? "Fitted faces · " + field.unit
                          : "Interpolated on boundary"
                        : "Interpolated trajectories"}
                    </span>
                  </div>
                )}
                <div className="view-cameras">
                  {cameraButtons.map((key) => (
                    <button
                      key={key}
                      aria-label={key === "iso" ? "Reset isometric view" : "Look along " + key}
                      onClick={() => {
                        document
                          .querySelectorAll<HTMLElement>(".plots3 .js-plotly-plot")
                          .forEach((el) => delete el.dataset.pose);
                        configure({ ...options, camera: key, pose: undefined, revision: options.revision + 1 });
                      }}
                    >
                      {key === "iso" ? <Orbit /> : key.toUpperCase()}
                    </button>
                  ))}
                </div>
                <div className="view-actions">
                  {!hasTools && focusButton}
                  <button
                    aria-label="Axes and grid"
                    aria-pressed={options.grid}
                    onClick={() => configure({ ...options, grid: !options.grid })}
                  >
                    <Grid3X3 />
                  </button>
                  <button
                    aria-label="Domain frame"
                    aria-pressed={options.frame}
                    onClick={() => configure({ ...options, frame: !options.frame })}
                  >
                    <Scan />
                  </button>
                  <button
                    aria-label="Download plot as PNG"
                    onClick={async () => {
                      const el = canvas.current?.querySelector<HTMLElement>(".chart");
                      const design = canvas.current?.querySelector<HTMLCanvasElement>(".cad canvas");
                      if (design) {
                        const a = document.createElement("a");
                        a.href = design.toDataURL();
                        a.download = p.name + ".png";
                        a.click();
                        return;
                      }
                      if (el && window.Plotly)
                        try {
                          const plot = new Image();
                          plot.src = await window.Plotly.toImage(el, {
                            format: "png",
                            width: 1200,
                            height: 840,
                            scale: 1.5,
                          });
                          await plot.decode();
                          const sheet = document.createElement("canvas");
                          sheet.width = 1800;
                          sheet.height = 1350;
                          const pen = sheet.getContext("2d")!;
                          pen.fillStyle = light ? "#ffffff" : "#101a28";
                          pen.fillRect(0, 0, sheet.width, sheet.height);
                          pen.fillStyle = light ? "#152535" : "#e0eaf8";
                          pen.font = "600 30px system-ui";
                          pen.fillText(p.name + "  ·  " + view, 42, 48, 1650);
                          pen.font = "22px system-ui";
                          pen.fillStyle = light ? "#435972" : "#a8c6df";
                          const quantity = viewing ? field.name + " (" + field.unit + ")" : p.size.join(" × ") + " µm";
                          const extra =
                            view === "Surface" && options.paths && flow ? "  ·  " + flow.name + " lines" : "";
                          pen.fillText(
                            (p.equations ? "Custom equations" : physicsChoices[activePhysics(p)]) +
                              "  ·  " +
                              quantity +
                              extra,
                            42,
                            85,
                            1650,
                          );
                          pen.drawImage(plot, 0, 90, 1800, 1260);
                          const anchor = document.createElement("a");
                          anchor.href = sheet.toDataURL("image/png");
                          anchor.download = p.name + "-" + view + ".png";
                          anchor.click();
                        } catch {
                          fail("Could not export this plot.");
                        }
                    }}
                  >
                    <Camera />
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="v-controls" hidden={view === "Solids" || (view === "Surface" && !expanded)}>
            {expanded && viewing && (
              <Options
                label="3D field"
                value={fieldIndex}
                onPick={(nextValue) => {
                  pick(+nextValue);
                  range(false);
                  logarithm(false);
                }}
              >
                {result!.fields.map((f, i) => (
                  <option key={i} value={i} disabled={view === "Streamlines" && !f.vectors}>
                    {f.name} · {f.unit}
                  </option>
                ))}
              </Options>
            )}
            {view === "Mesh" &&
              ["Full mesh", "Solids", "Section"].map((name) => (
                <button
                  key={name}
                  disabled={name === "Solids" && !p.items.length}
                  aria-pressed={meshView === name}
                  onClick={() => setMeshView(name)}
                >
                  {name}
                </button>
              ))}
            {(["Slice", "Clip", "Streamlines"].includes(view) || (view === "Mesh" && meshView === "Section")) && (
              <>
                {axes.map((a, i) => (
                  <button
                    aria-pressed={!cutNormal && axis === i}
                    key={a}
                    onClick={() => {
                      orient(i);
                      configure({ ...options, normal: undefined });
                    }}
                  >
                    {a.toUpperCase()}
                  </button>
                ))}
                <input
                  aria-label="Plane position"
                  data-help="Move the section along the selected normal, or Shift-drag up and down in the viewport."
                  type="range"
                  min={view === "Clip" || view === "Mesh" ? 1 : 0}
                  max={1000}
                  value={sample}
                  onChange={(e) => move(+e.target.value / 1000)}
                />
                <span>
                  {numeric(
                    (sample / 1000 - 0.5) *
                      (cutNormal ? cutNormal.reduce((sum, n, i) => sum + Math.abs(n) * p.size[i], 0) : p.size[axis]),
                  )}{" "}
                  µm
                </span>
              </>
            )}
            {["Isosurface", "Volume"].includes(view) && field && (
              <>
                <span>Level</span>
                <input
                  aria-label="Threshold"
                  type="range"
                  min={0.01}
                  max={0.99}
                  step={0.01}
                  value={level}
                  onChange={(e) => threshold(+e.target.value)}
                />
                <span>
                  {numeric(min + level * (max - min))} {field.unit}
                </span>
              </>
            )}
          </div>
        </section>
      </section>
      {context && (
        <div
          className="pop3"
          style={{ left: context[0], top: context[1] }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => menu(null)}
        >
          <button onClick={() => hide(p.items.map((_, j) => j).filter((j) => j !== selected))}>Isolate</button>
        </div>
      )}
      {materialLibrary && (
        <Modal heading="Material library" close={() => openMaterialLibrary(false)}>
          <ProjectMaterials p={draft} selected={draft.items[selected]?.op === "layer" ? selected : -1} edit={edit} />
        </Modal>
      )}
      {library && (
        <Modal heading="3D examples" close={() => browse(false)}>
          <Gallery
            catalog={volumeCatalog}
            note="Replaces current model and results"
            open={(name) => {
              load(preset(name));
              orient(2);
              move(0.5);
              browse(false);
            }}
          />
        </Modal>
      )}
      {keymap && (
        <Modal heading="Commands" close={() => commands(false)}>
          <div className="commands" onClick={() => commands(false)}>
            {modes
              .filter((m) => m !== mode && (m !== "Results" || runs.length))
              .map((m) => (
                <button key={m} onClick={() => go(m)}>
                  {m}
                </button>
              ))}
            {Object.keys(kinds).map((k) => (
              <button key={k} onClick={() => create(k as Body["kind"])}>
                Add {k}
              </button>
            ))}
          </div>
        </Modal>
      )}
      <StudioFooter
        mode={mode}
        kind={modelKind}
        status={stage || (warning ? "Check model" : stale ? "Saved result" : result?.fields.length ? "Solved" : "Ready")}
        busy={!!stage}
        issue={!!warning}
        detail={stage || warning || (stale ? "This saved result uses a different model. Counts describe the displayed run." : undefined)}
        mesh={result}
        elements="tetrahedra"
        idle={
          mode === "Materials"
            ? "Colors show material assignments. Edit properties in the material library."
            : mode === "Physics" && scattering
              ? "Plane wave with absorbing layers on all six sides."
              : view === "Solids"
                ? "Drag to orbit · Scroll to zoom"
                : mode === "Mesh"
                  ? "Select a region to highlight it in Elements."
                  : undefined
        }
      />
    </div>
  );
}

function FarPattern({
  rows,
  angles,
  elliptical,
}: {
  elliptical: boolean;
  angles?: Vec;
  rows: NonNullable<VolumeResult["farField"]>;
}) {
  const [a, e] = (angles ?? [0, 0, 0]).map((v) => (v * Math.PI) / 180);
  const direction = [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)];
  const peak = Math.max(...rows.map((row) => row[3]));
  const n = Math.sqrt(rows.length / 2);
  return (
    <>
      <svg
        role="img"
        aria-label="Differential scattering in electric and magnetic planes"
        viewBox="0 0 260 218"
        style={{ width: "100%" }}
      >
        {[30, 60, 90].map((r) => (
          <circle key={r} cx="130" cy="109" r={r} fill="none" stroke="currentColor" opacity=".24" />
        ))}
        <path d="M40 109h180 M130 19v180" stroke="currentColor" opacity=".3" />
        <g fontSize="11" fill="currentColor" textAnchor="middle">
          <text x="237" y="113">
            0°
          </text>
          <text x="19" y="113">
            180°
          </text>
          <text x="130" y="13">
            90°
          </text>
          <text x="130" y="213">
            270°
          </text>
        </g>
        {[0, n / 2].map((offset, i) => {
          const pairs = Array.from({ length: n }, (_, j) => [rows[2 * n * j + offset], rows[2 * n * j + offset + n]]);
          const points = [...pairs.map((pair) => pair[0]), ...pairs.reverse().map((pair) => pair[1])].map((row, j) => {
            const c = Math.max(-1, Math.min(1, row[0] * direction[0] + row[1] * direction[1] + row[2] * direction[2]));
            const radius = peak ? (90 * row[3]) / peak : 0;
            return [130 + radius * c, 109 + (j < n ? -1 : 1) * radius * Math.sqrt(1 - c * c)].join(",");
          });
          return (
            <polygon
              key={offset}
              points={points.join(" ")}
              fill="none"
              stroke={i ? "#48b6bf" : "#ad8df4"}
              strokeWidth="2"
            >
              <title>{elliptical ? (i ? "90° cut" : "0° cut") : i ? "H plane" : "E plane"}</title>
            </polygon>
          );
        })}
      </svg>
      <p>
        <span style={{ color: "#ad8df4" }}>{elliptical ? "0° cut" : "E plane"}</span> ·{" "}
        <span style={{ color: "#48b6bf" }}>{elliptical ? "90° cut" : "H plane"}</span> · 0° forward
        <br />
        Outer ring {numeric(peak, 4)} µm²/sr
      </p>
    </>
  );
}
