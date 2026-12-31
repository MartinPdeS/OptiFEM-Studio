import { FeatureHistory } from "./FeatureHistory";
import { TreeHeader } from "../vendor/scientific-studio/components";
import { SelectionEditor } from "./SelectionEditor";
import { useState, useRef } from "react";
import {
  Boxes,
  Layers,
  Activity,
  Triangle,
  ChartLine,
  Variable,
  Workflow,
  NotebookTabs,
} from "lucide-react";
import type { Project } from "./model";
import type { Volume } from "./solid";
import type { Mode } from "./modes";
import type { useStudyBook } from "./StudyEntry";
import { CompareModels, type Snapshot } from "./CompareModels";
import "./modelTree.css";

export function ModelTree({
  close,
  model,
  selected,
  mode,
  book,
  runs,
  busy,
  go,
  pick,
  apply,
  commit,
  group,
  parameters,
  commands,
  restore,
}: {
  close: () => void;
  model: Project | Volume;
  selected: number;
  mode: Mode;
  book: ReturnType<typeof useStudyBook>;
  runs: Snapshot[];
  busy: boolean;
  go: (mode: Mode) => void;
  pick: (i: number, material: boolean) => void;
  group: (indices: number[]) => void;
  commit: (draft: Project | Volume) => void;
  apply: (i: number, name: string, folder?: string) => void;
  parameters: () => void;
  commands: () => void;
  restore: (i: number) => void;
}) {
  const [menu, context] = useState(-1);
  const [compare, show] = useState(false);
  const drag = useRef(-1);
  const item = model.items[menu];
  const folders = [...new Set(model.items.map((s) => s.folder).filter((x): x is string => !!x))];
  const inputs = model.parameters?.split("\n").filter((x) => x.trim()) ?? [];
  const links = model.items.map((s) =>
    "center" in s ? [...(s.bindings ?? []), ...(s.centerBindings ?? [])] : Object.values(s.bind ?? {}),
  );
  const domain = model.format === 3 ? model.bindings : Object.values(model.domainBindings ?? {});
  const [trace, follow] = useState("");
  const names = inputs.map(line => line.split("=")[0].trim());
  const dependencies = inputs.map(line =>
    new Set((line.split("=")[1] ?? "").match(/[A-Za-z_]\w*/g) ?? []));
  const affected = new Set([trace]);
  // One level per edge so indirect changes remain visible even for forward references.
  const paths: string[][] = [];
  if (trace && names.includes(trace)) {
    let level = [trace];
    while (level.length) {
      paths.push(level);
      level = names.filter((name, i) => !affected.has(name) &&
        level.some(input => dependencies[i].has(input)));
      for (const name of level) affected.add(name);
    }
  }
  const usesAffected = (text: string) => text.match(/[A-Za-z_]\w*/g)?.some(name => affected.has(name));
  const physics =
    model.equations?.map((row) => row.name) ??
    (model.format === 3
      ? model.physics === "joule"
        ? ["Electric currents", "Heat transfer"]
        : [
            {
              fluid: "Fluid flow",
              solid: "Solid mechanics",
              heat: "Heat transfer",
              wave: "Electromagnetics",
              scattering: "Scattering",
              static: "Electrostatics",
              current: "Electric currents",
            }[model.physics],
          ]
      : [
          model.physics.optical && "Optics",
          model.physics.electric === "current" && "Electric currents",
          model.physics.electric === "static" && "Electrostatics",
          model.physics.heat && "Heat transfer",
          model.flow && "Fluid flow",
        ].filter(Boolean));
  const coupling =
    model.format === 3
      ? [
          model.physics === "fluid" && model.fluid?.buoyancy && "Buoyancy and heat transfer",
          model.physics === "joule" && "Joule heating",
          model.feedback && "Thermal feedback",
          model.structural && "Thermal expansion",
          model.opticalFeedback && "Optical feedback",
        ].filter(Boolean)
      : [
          model.coupling?.joule && "Joule heating",
          model.coupling?.thermal && "Thermo-optic effect",
          model.coupling?.pockels && "Pockels effect",
        ].filter(Boolean);
  const latest = runs[0];
  function part(i: number) {
    const s = model.items[i];
    return (
      <div
        key={i}
        className="tree-part"
        draggable={!busy}
        onDragStart={(e) => {
          drag.current = i;
          e.dataTransfer.setData("text/plain", s.name);
        }}
        onDragEnd={() => (drag.current = -1)}
        onContextMenu={(e) => {
          e.preventDefault();
          context(i);
        }}
      >
        <button
          title={[s.op, ...links[i].filter(Boolean)].join(" · ")}
          aria-current={selected === i}
          onClick={() => pick(i, false)}
        >
          {s.name}
        </button>
        <button aria-label={"Actions for " + s.name} onClick={() => context(menu === i ? -1 : i)}>
          •••
        </button>
        {menu === i && item && (
          <div
            className="tree-actions"
            onKeyDown={(e) => {
              if (e.key === "Escape") menu < 0 ? close() : context(-1);
            }}
          >
            <button
              onClick={() => {
                pick(i, true);
                context(-1);
              }}
            >
              Edit material
            </button>
            <button
              disabled={busy}
              onClick={() => {
                const name = prompt("Part name", s.name)?.trim();
                if (name && name.length <= 100) apply(i, name, s.folder);
                context(-1);
              }}
            >
              Rename
            </button>
            <button
              disabled={busy}
              onClick={() => {
                const name = prompt("Named selection", s.folder)?.trim();
                if (name && name.length <= 100) apply(i, s.name, name);
                context(-1);
              }}
            >
              Assign selection
            </button>
            {s.folder && (
              <button
                disabled={busy}
                onClick={() => {
                  apply(i, s.name);
                  context(-1);
                }}
              >
                Remove from selection
              </button>
            )}
            <button onClick={() => context(-1)}>Close</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div
      className="model-tree"
      onKeyDown={(e) => {
        if (e.key === "Escape") menu < 0 ? close() : context(-1);
      }}
    >
      <TreeHeader name={model.name} expanded toggle={close}
        commands={commands} compare={runs.length?()=>show(true):undefined} />
        <div className="tree-content">
          <details>
            <summary>
              <Variable />
              Parameters <small>{inputs.length}</small>
            </summary>
            <button disabled={busy} onClick={parameters}>
              Edit expressions
            </button>
            {!!inputs.length && <details>
              <summary>Trace dependencies</summary>
              <select aria-label="Trace parameter" value={trace} onChange={event => follow(event.target.value)}>
                <option value="">Select a parameter</option>
                {names.map(name => <option key={name}>{name}</option>)}
              </select>
              {!!paths.length && <div className="parameter-trace">
                {paths.map((level, depth) => <div key={depth}>
                  {level.map(name => <button key={name} onClick={() => follow(name)}
                    title={inputs[names.indexOf(name)]}>{name}</button>)}
                </div>)}
                {domain?.some(usesAffected) && <button onClick={() => pick(-1, false)}>Domain</button>}
                {model.items.map((item, i) => links[i].some(usesAffected) &&
                  <button key={i} onClick={() => pick(i, false)}>{item.name}</button>)}
              </div>}
            </details>}
            {inputs.map((line, j) => {
              const name = line.split("=")[0].trim();
              const uses = (text: string) => text.match(/[A-Za-z_]\w*/g)?.includes(name);
              const dependent = [
                ...names.filter((_, i) => dependencies[i].has(name)),
                ...(domain?.some(uses) ? ["Domain"] : []),
                ...model.items.filter((_, i) => links[i].some(uses)).map((x) => x.name),
              ];
              return (
                <button key={j} onClick={parameters}>
                  {line}
                  <small>{dependent.length ? " → " + dependent.join(", ") : " · Unused"}</small>
                </button>
              );
            })}
          </details>
          {model.format===3 && !!model.items.length && <FeatureHistory model={model} busy={busy} commit={commit}/>}
          <details open={mode === "Geometry"}>
            <summary>
              <Boxes />
              Geometry <small>{model.items.length}</small>
            </summary>
            <button onClick={() => pick(-1, false)}>Domain</button>
            {!busy && !!model.items.length && <SelectionEditor
              key={JSON.stringify(model.items.map(s=>[s.name,s.folder]))+selected}
              model={model} selected={selected} commit={commit}/>}
            {model.format === 3 && !!folders.length && <button onClick={() => group([])}>Show all parts</button>}
            {folders.map((folder) => (
              <details
                key={folder}
                open
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const i = drag.current;
                  if (i >= 0 && !busy) apply(i, model.items[i].name, folder);
                }}
              >
                <summary title="Drop a part here to add it to this selection">{folder}</summary>
                <button onClick={() => group(model.items.flatMap((s, i) => (s.folder === folder ? [i] : [])))}>
                  {model.format === 3 ? "Isolate selection" : "Select all members"}
                </button>
                {model.items.map((s, i) => s.folder === folder && part(i))}
              </details>
            ))}
            {model.items.map((s, i) => !s.folder && part(i))}
          </details>
          <details>
            <summary>
              <Layers />
              Materials
            </summary>
            <button onClick={() => pick(-1, true)}>Background</button>
            {model.items.map(
              (s, i) =>
                s.op === "layer" && (
                  <button key={i} onClick={() => pick(i, true)}>
                    {s.name}
                  </button>
                ),
            )}
          </details>
          <details>
            <summary>
              <Activity />
              Physics
            </summary>
            <button onClick={() => go("Physics")}>Configure physics</button>
            {physics.map((name, i) => (
              <button key={i} onClick={() => go("Physics")}>
                {name}
              </button>
            ))}
          </details>
          {!!coupling.length && (
            <details>
              <summary>
                <Workflow />
                Multiphysics
              </summary>
              {coupling.map((name, i) => (
                <button key={i} onClick={() => go("Physics")}>
                  {name}
                </button>
              ))}
            </details>
          )}
          <button aria-current={mode === "Mesh"} onClick={() => go("Mesh")}>
            <Triangle />
            Mesh
          </button>
          <details>
            <summary>
              <NotebookTabs />
              Studies <small>{book.plans.length}</small>
            </summary>
            <button disabled={busy} onClick={() => book.launch.current(-1)}>
              New study
            </button>
            {book.plans.map((s, i) => (
              <button key={i} disabled={busy} onClick={() => book.launch.current(i)}>
                {s.title}
                {JSON.stringify(s.source) !== JSON.stringify(model) && <small> · Saved inputs</small>}
              </button>
            ))}
          </details>
          <details open={mode === "Results"}>
            <summary>
              <ChartLine />
              Results <small>{runs.length}</small>
            </summary>
            {runs.length === 0 && <button onClick={() => go("Study")}>Set up solver</button>}
            {runs.map((r, i) => (
              <button key={i} disabled={busy} onClick={() => restore(i)}>
                {r.title}
              </button>
            ))}
          </details>
        </div>
      {latest && runs.every((r) => r.title.includes("Earlier inputs")) && (
        <small className="tree-stale">Inputs changed · Solve to update</small>
      )}
      {compare && <CompareModels model={model} runs={runs} close={() => show(false)} />}
    </div>
  );
}
