import { MeshPresets } from "./meshPanel";
import { MaterialRegions, RegionCoefficients } from "./materialRegions";
import { Options } from "./options";
import { useState, useMemo } from "react";
import { Box, Square, Triangle, Minus, Plus, RotateCcw, Trash2, Copy } from "lucide-react";
import { NumberBox, Choice, Group } from "./controls";
import {
  BoundaryTarget,
  FaceMode,
  Volume,
  Medium,
  Contact,
  VolumeResult,
  Vec,
  Scalar,
  physicsChoices,
  activePhysics,
} from "./solid";
import { indexAt, solids } from "./parameters";
import {
  assign,
  prepare,
  exterior,
  boundary,
  contactNames,
  contacts,
  namedPlanes,
  faces,
  materialId,
  Run,
  meshSeries,
  convergenceRows,
  peakLabel,
  rescaleGrid,
  wavelengthGrid,
  scatteringCheck,
} from "./project3";
import { color, numeric, download } from "./model";
import { interpolate, DisplayField } from "./tetra";
export type Edit = (change: (p: Volume) => void, id?: number) => void;
type Common = { p: Volume; edit: Edit; selected: number; select: (i: number) => void };
const labels: Record<keyof Medium, [string, string]> = {
  n: ["Refractive index", ""],
  loss: ["Extinction κ", ""],
  eps: ["Relative ε", ""],
  sigma: ["Electrical σ", "S/m"],
  k: ["Thermal k", "W/m K"],
  q: ["Heat source", "W/m³"],
};
export function Materials3({ p, selected, select, edit }: Common) {
  const [extra, setExtra] = useState<number[]>([]);
  const items = [-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))];

  const entry = p.media!.find((m) => m.id === materialId(p, selected))!;
  const optical = entry.model && Object.hasOwn(solids, entry.model) ? solids[entry.model] : null;
  const targets = [selected, ...extra.filter((i) => i !== selected && items.includes(i))];
  const mixed = targets.some((i) => materialId(p, i) !== entry.id);
  const fields: (keyof Medium)[] =
    p.physics === "wave" || p.physics === "scattering"
      ? p.physics === "scattering" && p.irradiance !== undefined
        ? ["n", "loss", "k"]
        : ["n", "loss"]
      : p.physics === "joule"
        ? ["sigma", "k"]
        : p.physics === "heat"
          ? ["k"]
          : p.physics === "static"
            ? ["eps"]
            : ["sigma"];
  return (
    <>
      <MaterialRegions
        caption="Material"
        select={(id, append) => {
          if (append && id !== selected)
            setExtra((old) => (old.includes(id) ? old.filter((i) => i !== id) : [...old, id]));
          else {
            setExtra([]);
            select(id);
          }
        }}
        regions={items.map((i) => {
          const index = p.media!.findIndex((m) => m.id === materialId(p, i));
          const material = p.media![index];
          return {
            id: i,
            name: p.items[i]?.name ?? "Background",
            description: material.name,
            active: targets.includes(i),
            tint: i < 0 ? undefined : color(index),
          };
        })}
      />
      <div className="region-editor">
        <strong>{targets.length > 1 ? targets.length + " regions" : (p.items[selected]?.name ?? "Background")}</strong>
        <Options
          label="Assigned material"
          help="Assign a shared material to the selected regions. Edit its properties in Material library."
          value={mixed ? "" : entry.id}
          onPick={(id) =>
            edit((d) => {
              for (const i of targets) {
                const previous = d.media!.find((m) => m.id === materialId(d, i));
                if (previous) delete previous.custom;
                assign(d, i, id);
              }
            })
          }
        >
          {mixed && (
            <option value="" disabled>
              Mixed materials
            </option>
          )}
          {p.media!.map((material) => (
            <option key={material.id} value={material.id}>
              {material.name}
            </option>
          ))}
        </Options>
      </div>
      {mixed ? null : p.equations ? (
        <RegionCoefficients rows={p.equations} region={items.indexOf(selected)} />
      ) : (
        <Group name="Active properties">
          <fieldset className="material-values">
            {fields.map((k) =>
              k === "n" && optical && (p.wavelength * 1000 < optical[1] || p.wavelength * 1000 > optical[2]) ? (
                <p className="warn" key={k}>
                  Index unavailable at {p.wavelength} µm.
                </p>
              ) : (
                <div className="metric" key={k}>
                  {labels[k][0]}{" "}
                  <b>
                    {numeric(entry.mat[k], 7)} {labels[k][1]}
                  </b>
                </div>
              ),
            )}
          </fieldset>
          {entry.model && (p.physics === "wave" || p.physics === "scattering") && (
            <p>The optical model sets n at {p.wavelength} µm. Set extinction in the material library.</p>
          )}
        </Group>
      )}
    </>
  );
}
export function ProjectMaterials({ p, selected, edit }: Omit<Common, "select">) {
  const [chosen, pick] = useState(materialId(p, selected));
  const [query, filter] = useState("");
  const items = [-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))];
  const id = chosen && p.media!.some((m) => m.id === chosen) ? chosen : materialId(p, selected);
  const entry = p.media!.find((m) => m.id === id)!;
  const assigned = items.filter((i) => materialId(p, i) === entry.id);
  function property(k: keyof Medium) {
    return (
      <NumberBox
        key={k}
        label={labels[k][0]}
        unit={labels[k][1]}
        min={k === "loss" ? 0 : 1e-12}
        value={entry.mat[k]}
        onChange={(v) => edit((d) => (d.media!.find((m) => m.id === entry.id)!.mat[k] = v))}
      />
    );
  }
  function add(copy: boolean) {
    if (p.media!.length >= 100) return;
    const id = crypto.randomUUID();
    const base = copy ? entry.name.slice(0, 35) + " copy" : "Material";
    let name = base;
    for (let n = 2; p.media!.some((m) => m.name === name); n++) name = base + " " + n;
    edit((d) => {
      d.media!.push({
        ...structuredClone(entry),
        custom: undefined,
        id,
        name,
        model: copy ? entry.model : undefined,
        mat: copy ? { ...entry.mat } : { n: 1, loss: 0, k: 1, sigma: 1, eps: 1, q: 0 },
      });
    });
    pick(id);
  }
  const model = entry.model && Object.hasOwn(solids, entry.model) ? solids[entry.model] : null;
  const curve = model
    ? Array.from({ length: 80 }, (_, i) => indexAt(entry.model!, model[1] + ((model[2] - model[1]) * i) / 79))
    : [];
  return (
    <div className="material-manager">
      <div>
        <button
          className="open-materials"
          disabled={p.media!.length >= 100}
          onClick={() => {
            filter("");
            add(false);
          }}
        >
          <Plus />
          New material
        </button>
        <input
          type="search"
          placeholder="Find material"
          aria-label="Find material"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <div className="rows3">
          {p.media!.map((m, j) => {
            if (!m.name.toLowerCase().includes(query.toLowerCase())) return null;
            const matches = items.filter((i) => materialId(p, i) === m.id);
            return (
              <button key={m.id} aria-pressed={entry === m} onClick={() => pick(m.id)}>
                <i style={{ background: color(j) }} />
                {m.name}
                <small>{matches.length || "Unused"}</small>
              </button>
            );
          })}
        </div>
        {!p.media!.some((m) => m.name.toLowerCase().includes(query.toLowerCase())) && <p>No matching materials.</p>}
        <Group name="Used by">
          <p>{assigned.length ? assigned.map((i) => p.items[i]?.name ?? "Background").join(", ") : "Unassigned"}</p>
          <p>
            {assigned.length
              ? "Changes update every region listed here. Duplicate first to make a separate definition."
              : "Assign this material in the Materials tab."}
          </p>
        </Group>
      </div>
      <div key={id}>
        <Group name="Material name">
          <div className="row">
            <input
              aria-label="Material name"
              key={entry.id + entry.name}
              defaultValue={entry.name}
              maxLength={45}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (!name || p.media!.some((m) => m.id !== id && m.name === name)) {
                  e.target.value = entry.name;
                  return;
                }
                if (name !== entry.name)
                  edit((d) => {
                    const material = d.media!.find((m) => m.id === entry.id)!;
                    material.name = name;
                    delete material.custom;
                  });
              }}
            />
            <button
              title="Duplicate material"
              disabled={p.media!.length >= 100}
              onClick={() => {
                filter("");
                add(true);
              }}
            >
              <Copy />
            </button>
            <button
              title="Remove unused material"
              disabled={p.items.some((item) => item.medium === entry.id) || p.background === entry.id}
              onClick={() => edit((d) => (d.media = d.media!.filter((m) => m.id !== entry.id)))}
            >
              <Trash2 />
            </button>
          </div>
        </Group>
        <Group name="Optical properties">
          <Choice
            label="Optical model"
            value={entry.model ?? ""}
            choices={{ "": "Constant n", ...Object.fromEntries(Object.entries(solids).map(([k, v]) => [k, v[0]])) }}
            onChange={(v) => edit((d) => (d.media!.find((m) => m.id === entry.id)!.model = v || undefined))}
          />
          {model && (
            <>
              <svg viewBox="0 0 240 52" className="spark">
                <polyline
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  points={curve
                    .map((v, i) =>
                      [i * 3, 48 - (44 * (v - Math.min(...curve))) / (Math.max(...curve) - Math.min(...curve))].join(
                        ",",
                      ),
                    )
                    .join(" ")}
                />
              </svg>
              <p>
                {model[1]}–{model[2]} nm ·{" "}
                {p.wavelength * 1000 >= model[1] && p.wavelength * 1000 <= model[2]
                  ? "n = " + numeric(entry.mat.n, 6) + " at " + p.wavelength + " µm"
                  : "Wavelength out of range"}
              </p>
            </>
          )}
          {model && <p>Dispersion updates the real index only.</p>}
          {(["n", "loss"] as const).map((k) => (model && k === "n" ? null : property(k)))}
        </Group>
        <Group name="Electrical properties">
          {property("eps")}
          {property("sigma")}
        </Group>
        <Group name="Thermal properties">{property("k")}</Group>
      </div>
    </div>
  );
}
export function Boundaries({
  p,
  r,
  edit,
  contact,
  pick,
  scope,
  method,
  setPicking,
  mark,
}: {
  p: Volume;
  r: VolumeResult | null;
  edit: Edit;
  contact: Contact;
  pick: (key: Contact) => void;
  scope: number;
  method: FaceMode | null;
  setPicking: (selection: { scope: number; method: FaceMode | null } | null) => void;
  mark: (value: BoundaryTarget) => void;
}) {
  const layers = p.items.filter((s) => s.op === "layer");
  const layer = layers[scope - 1];
  const unique = layer?.name && layers.filter((s) => s.name === layer.name).length === 1;
  const planes = layer ? (unique ? namedPlanes(layer) : {}) : faces;
  const value = boundary(p, contact);
  const side =
    typeof value === "string" ? !layer && value : "plane" in value && value.body === layer?.name && value.plane;
  const keys = contacts(p);
  return (
    <Group name="Boundary conditions">
      {keys.map((k) => {
        const target = boundary(p, k);
        const summary =
          typeof target === "string"
            ? "Domain · " + faces[target as keyof typeof faces]
            : "body" in target
              ? target.body +
                " · " +
                ("surface" in target ? "Entire surface" : faces[target.plane as keyof typeof faces])
              : target.meshId === r?.meshId
                ? target.faces.length + (target.faces.length === 1 ? " triangle" : " triangles")
                : "Reselect";
        const label = (
          <>
            <i style={{ background: { terminal: "#faa954", ground: "#44cbbc", sink: "#599eff" }[k] }} />
            <span>
              {k === "terminal" ? "Terminal bias" : contactNames[k]}
              <small>{summary}</small>
            </span>
          </>
        );
        return (
          <div
            className="bc3"
            key={k}
            data-active={keys.length > 1 && contact === k}
            onFocus={(event) => {
              if (event.target.tagName === "INPUT" && contact !== k) pick(k);
            }}
          >
            {keys.length > 1 ? (
              <button
                aria-pressed={contact === k}
                onClick={() => pick(k)}
                data-help={"Choose the surface for " + contactNames[k].toLowerCase() + " below."}
              >
                {label}
              </button>
            ) : (
              <div>{label}</div>
            )}
            {k === "terminal" ? (
              <NumberBox
                label="Terminal bias"
                unit="V"
                value={p.voltage}
                help="Set the potential on the terminal relative to ground."
                onChange={(v) =>
                  edit((d) => {
                    d.voltage = v;
                  })
                }
              />
            ) : k === "sink" ? (
              <NumberBox
                label="Heat sink temperature"
                unit="K"
                value={p.temperature}
                min={0}
                help="Hold the selected heat sink surface at this temperature in kelvin."
                onChange={(v) =>
                  edit((d) => {
                    d.temperature = v;
                  })
                }
              />
            ) : (
              <span className="ground-value" data-help="Ground fixes the reference potential at zero volts.">
                0 V
              </span>
            )}
          </div>
        );
      })}
      {layers.length > 0 && (
        <Choice
          label="Region"
          value={String(scope)}
          choices={{ 0: "Domain", ...Object.fromEntries(layers.map((s, i) => [i + 1, s.name])) }}
          onChange={(v) => setPicking({ scope: +v, method: layers[+v - 1]?.kind === "sphere" ? null : "flat" })}
        />
      )}
      <div className="boundary-options" role="group" aria-label="Apply boundary to">
        <strong>Apply boundary to</strong>
        {layer && (
          <button
            aria-pressed={method === "surface"}
            disabled={!unique}
            data-help="Assign the full boundary of this solid, including interfaces. The selection follows mesh refinement."
            onClick={() => mark({ body: layer.name, surface: true })}
          >
            <Box size={16} />
            Entire surface
          </button>
        )}
        {layer && !unique && <small>Give this solid a unique name to assign its entire surface.</small>}
        {layer?.kind !== "sphere" && (
          <button
            aria-pressed={method === "flat"}
            data-help="Choose a side or click a flat face in the model."
            onClick={() => setPicking({ scope, method: "flat" })}
          >
            <Square size={16} />
            Flat face
          </button>
        )}
        {method === "flat" && Object.keys(planes).length > 0 && (
          <div className="boundary-sides">
            {Object.entries(planes).map(([plane, text]) => (
              <button
                key={plane}
                aria-pressed={side === plane}
                onClick={() => mark(layer ? { body: layer.name, plane } : plane)}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        <button
          disabled={!r}
          aria-pressed={method === "triangles"}
          data-help="Click a triangle on the mesh. Shift-click to add or remove triangles. Reselect after remeshing."
          onClick={() => setPicking({ scope, method: "triangles" })}
        >
          <Triangle size={16} />
          Individual triangles
        </button>
      </div>
      {p.contacts && Object.keys(p.contacts).length > 0 && (
        <button
          onClick={() => {
            setPicking(null);
            edit((d) => delete d.contacts);
          }}
        >
          Reset surfaces
        </button>
      )}
    </Group>
  );
}
export function Sizing({
  p,
  edit,
  targets,
  selected,
  select,
  checking,
  notice,
}: Common & {
  targets?: number[];
  checking: boolean;
  notice: { region?: number; message: string; limited: boolean } | null;
}) {
  const maxIntervals = p.physics === "scattering" ? 2147483647 : 48;
  const steps = p.order === 2 ? [3, 4, 5] : [5, 6.5, 8];
  const grids: Vec[] =
    p.physics === "scattering"
      ? steps.map((n) => wavelengthGrid(p, n))
      : p.physics === "wave"
        ? [
            [3, 3, 12],
            [5, 5, 20],
            [6, 6, 28],
          ]
        : [
            [8, 6, 6],
            [16, 12, 10],
            [24, 18, 14],
          ];
  const spacing = Math.max(...p.size.map((v, i) => v / p.grid[i]));
  const overrides = p.items.filter((s) => s.meshSize).length;
  const layers = p.items.filter((s) => s.op === "layer");
  return (
    <fieldset className="mesh-sizing" disabled={checking} aria-busy={checking}>
      <section className="mesh-block">
        <h3>Global sizing</h3>
        <MeshPresets
          active={
            p.physics === "scattering"
              ? steps.findIndex((n) => p.waveSteps === n)
              : grids.findIndex((grid) => grid.every((n, k) => p.grid[k] === n))
          }
          hints={grids.map((grid, i) =>
            p.physics === "scattering"
              ? steps[i] + " intervals per host wavelength."
              : "Use " + grid.join(" × ") + " base intervals. Local spacings scale with the grid.",
          )}
          apply={(i) =>
            edit((d) => {
              rescaleGrid(d, grids[i]);
              if (d.physics === "scattering") d.waveSteps = steps[i];
            })
          }
        />
        {notice && notice.region === undefined && (
          <small className="mesh-note" role="status">
            {notice.message}
          </small>
        )}
        {p.physics === "scattering" && (
          <>
            <NumberBox
              label="Steps / host λ"
              help="Track wavelength and background index. Automatic refinement adapts to curvature and material wavelength."
              min={2}
              max={24}
              value={p.waveSteps ?? +(p.wavelength / (p.bg.n * spacing)).toPrecision(4)}
              onChange={(v) => edit((d) => (d.waveSteps = v))}
            />
            <p>{p.waveSteps ? "Tracks wavelength and background index." : "Manual grid."}</p>
          </>
        )}
        <NumberBox
          label="Target spacing"
          help="Set the base cell size in µm. Smaller spacing increases the number of elements."
          unit="µm"
          min={Math.max(...p.size) / maxIntervals}
          value={+spacing.toPrecision(6)}
          onChange={(v) =>
            edit((d) =>
              rescaleGrid(d, d.size.map((s) => Math.min(maxIntervals, Math.max(2, Math.ceil(s / v - 1e-6)))) as Vec),
            )
          }
        />
        {(p.physics === "wave" || p.physics === "scattering") && (
          <p>
            {numeric(p.wavelength / Math.max(p.bg.n, ...p.items.map((s) => s.mat.n)) / spacing, 3)} base steps per
            shortest wavelength
          </p>
        )}
        <details className="mesh-axes">
          <summary>
            Axis intervals <span>{p.grid.join(" × ")}</span>
          </summary>
          {["x", "y", "z"].map((axis, i) => (
            <NumberBox
              key={axis}
              label={"N" + axis}
              integer
              min={2}
              max={maxIntervals}
              value={p.grid[i]}
              onChange={(v) =>
                edit((d) => {
                  delete d.waveSteps;
                  d.grid[i] = v;
                })
              }
            />
          ))}
        </details>
      </section>
      {p.items.length > 0 && (
        <section
          className="mesh-block"
          data-help="Use + for a finer mesh and − for a coarser one. Reset returns the region to automatic sizing."
        >
          <h3>
            Local refinement{" "}
            {overrides > 0 && (
              <span>
                {overrides} {overrides === 1 ? "override" : "overrides"}
              </span>
            )}
          </h3>
          {p.items.map((solid, i) => {
            // Axis-aligned boxes have no extra automatic target. Start at the base spacing.
            const target = solid.meshSize || targets?.[i] || spacing;
            const pending = !solid.meshSize && targets?.[i] === undefined;
            const coarser = Math.min(spacing, target * 1.25);
            const finer = target / 1.25;
            return (
              <div className="refinement" role="group" aria-label={solid.name + " refinement"} key={i}>
                {solid.op === "layer" ? (
                  <button
                    className="mesh-region"
                    aria-pressed={selected === i}
                    data-help="Highlight this region in the Elements view."
                    onClick={() => select(selected === i ? -1 : i)}
                  >
                    <i style={{ background: selected === i ? "#f6b95e" : color(layers.indexOf(solid) * 2) }} />
                    {solid.name}
                  </button>
                ) : (
                  <span>{solid.name}</span>
                )}
                {!!solid.meshSize && (
                  <button
                    aria-label={"Reset " + solid.name + " to automatic sizing"}
                    data-help="Remove the local override and restore automatic sizing."
                    onClick={() =>
                      edit((d) => {
                        delete d.items[i].meshSize;
                      }, i)
                    }
                  >
                    <RotateCcw />
                  </button>
                )}
                <div>
                  <button
                    aria-label={"Less refinement for " + solid.name}
                    data-help="Increase local spacing by up to 25%, limited by the base spacing."
                    disabled={pending || coarser <= target}
                    onClick={() => edit((d) => (d.items[i].meshSize = +coarser.toPrecision(12)), i)}
                  >
                    <Minus />
                  </button>
                  <output className={solid.meshSize ? "manual" : ""}>
                    {!solid.meshSize && <small className={pending ? "" : "mesh-auto"}>Auto</small>}
                    {!pending && <span>{numeric(target, 4)} µm</span>}
                  </output>
                  <button
                    aria-label={"More refinement for " + solid.name}
                    data-help={
                      notice?.region === i && notice.limited
                        ? "Coarsen another region or the base grid to allow more refinement."
                        : "Reduce spacing by up to 20%. Studio checks the mesh budget before applying a change."
                    }
                    disabled={pending || finer < 1e-6 || (notice?.region === i && notice.limited)}
                    onClick={() => edit((d) => (d.items[i].meshSize = +finer.toPrecision(12)), i)}
                  >
                    <Plus />
                  </button>
                </div>
                {notice?.region === i && (
                  <small className="mesh-note" role="status">
                    {notice.message}
                  </small>
                )}
              </div>
            );
          })}
        </section>
      )}
    </fieldset>
  );
}
export type StudyKind = "single" | "sweep" | "convergence" | "sensitivity" | "pml";
export type Series = { kind: StudyKind; key: string; start: number; end: number; count: number };
export function parameters(p: Volume) {
  const values: Record<string, [number, string]> = {};
  p.equations?.forEach((row, i) => {
    for (const k of ["diffusion", "reaction", "source"] as const) values["eq." + i + "." + k] = [row[k], "SI"];
  });
  if (!p.equations && (p.physics === "wave" || p.physics === "scattering")) values.wavelength = [p.wavelength, "µm"];
  if (!p.equations && p.physics === "scattering" && p.irradiance !== undefined)
    values.irradiance = [p.irradiance, "W/m²"];
  if (!p.equations && contacts(p).includes("terminal")) values.voltage = [p.voltage, "V"];
  if (!p.equations && contacts(p).includes("sink")) values.temperature = [p.temperature, "K"];
  p.items.forEach((s, i) => {
    if (!s.bindings?.[0]) values["size" + i] = [s.size[0], "µm"];
  });
  return values;
}
export function variants(p: Volume, study: Series) {
  const { kind, key, count, start, end } = study;
  if (kind === "single") return [p];
  const list =
    kind === "pml"
      ? [4, 8, 12, 16]
      : kind === "convergence"
        ? [0.6, 0.8, 1]
        : Array.from(
            { length: kind === "sensitivity" ? 2 : count },
            (_, i) => start + ((end - start) * i) / (kind === "sensitivity" ? 1 : count - 1),
          );
  return list.map((v) => {
    const d = structuredClone(p);
    if (kind === "pml") d.pml = v;
    else if (kind === "convergence") {
      // Hold longitudinal spacing fixed if changing it would also change PML thickness.
      if (v !== 1)
        rescaleGrid(
          d,
          p.grid.map((n, i) => (i === 2 && p.physics === "wave" && p.pml ? n : Math.max(2, Math.round(n * v)))) as Vec,
        );
    } else if (key.startsWith("eq.")) {
      const [, index, coefficient] = key.split(".");
      if (
        !d.equations?.[+index] ||
        !(coefficient === "diffusion" || coefficient === "reaction" || coefficient === "source")
      )
        throw Error("Choose a valid equation term.");
      d.equations[+index][coefficient] = v;
    } else if (key.startsWith("size")) {
      const s = d.items[+key.slice(4)];
      s.size[0] = v;
      if (s.kind === "cylinder" || s.kind === "sphere") s.size[1] = v;
      if (s.kind === "sphere") s.size[2] = v;
    } else if (key === "wavelength" || key === "voltage" || key === "temperature" || key === "irradiance") d[key] = v;
    return prepare(d);
  });
}

export function ResourcePanel({ p, edit, mesh }: { p: Volume; edit: Edit; mesh: VolumeResult | null }) {
  const stats = mesh?.resources;
  const bricks = p.grid.reduce((v, n) => v * (n + 2 * (p.shell ?? 2)), 1);
  return (
    <Group name="Solve estimate">
      <div className="metric">
        Base cells · incl. PML<b>{bricks.toLocaleString()}</b>
      </div>
      {stats && mesh && (
        <>
          <div className="metric">
            Fitted tetrahedra<b>{mesh.quality.total.toLocaleString()}</b>
          </div>
          <div className="metric">
            Free DOFs · {stats.method}
            <b>{stats.unknowns.toLocaleString()}</b>
          </div>
          <div className="metric">
            Peak / budget
            <b>
              {stats.peakMiB.toLocaleString("en-US")} / {stats.budgetMiB.toLocaleString("en-US")} MiB
            </b>
          </div>
          <div className="memory-track">
            <span
              style={{
                width: Math.min(100, (100 * stats.peakMiB) / Math.max(stats.budgetMiB, 1)) + "%",
                background: stats.peakMiB > stats.budgetMiB ? "#e79144" : "var(--accent)",
              }}
            />
          </div>
          <div className="metric">
            Time per solve
            <b>
              ~
              {stats.seconds < 60
                ? Math.max(1, Math.round(stats.seconds)) + " s"
                : numeric(stats.seconds / 60, 2) + " min"}
            </b>
          </div>
        </>
      )}
      <Group name="Resource limits">
        <NumberBox
          label="Available RAM share"
          help="Allow 5–80% of available RAM per job. The default is 40%. Estimates vary with hardware and convergence."
          unit="%"
          min={5}
          max={80}
          value={p.ramPercent ?? 40}
          onChange={(v) => edit((d) => (d.ramPercent = v))}
        />
        <NumberBox
          label="Time budget"
          help="Set a time limit for the estimate. Zero disables the check. Actual time depends on hardware and convergence."
          unit="min"
          min={0}
          max={1440}
          value={p.maxMinutes ?? 0}
          onChange={(v) => edit((d) => (d.maxMinutes = v))}
        />
        {stats && (
          <p>
            {stats.fallback ? "Assumed" : "Available"} RAM {stats.availableMiB.toLocaleString("en-US")} MiB ·{" "}
            {stats.fallback ? "fallback" : "at preview"}
          </p>
        )}
      </Group>
    </Group>
  );
}
export function Study3({ p, study, setStudy }: { p: Volume; study: Series; setStudy: (s: Series) => void }) {
  const params = parameters(p);
  const key = study.key in params ? study.key : Object.keys(params)[0];
  function update(k: string, kind: StudyKind) {
    const [v] = params[k];
    const delta = Math.abs(v) * (kind === "sensitivity" ? 0.01 : 0.1) || 0.01;
    setStudy({ ...study, key: k, kind, start: v - delta, end: v + delta });
  }
  return (
    <>
      <b>{p.equations ? "Custom equations" : physicsChoices[activePhysics(p)]}</b>
      <Group name="Study setup">
        <Choice
          label="Study type"
          help={
            study.kind === "pml"
              ? "Compare 4, 8, 12 and 16 output layers."
              : "Choose a single solve or compare solutions across parameter values or mesh sizes."
          }
          value={study.kind}
          choices={{
            single: "Single solve",
            sweep: "Parameter sweep",
            convergence: "Mesh convergence",
            sensitivity: "Sensitivity",
            ...(!p.equations && p.physics === "wave" ? { pml: "PML sweep" } : {}),
          }}
          onChange={(k) => update(key, k as StudyKind)}
        />
        {["sweep", "sensitivity"].includes(study.kind) && (
          <>
            <Choice
              label="Parameter"
              value={key}
              choices={Object.fromEntries(
                Object.keys(params).map((k) => [
                  k,
                  k.startsWith("eq.")
                    ? p.equations![+k.split(".")[1]].name + " · " + k.split(".")[2]
                    : k.startsWith("size")
                      ? p.items[+k.slice(4)].name + " · size X"
                      : k,
                ]),
              )}
              onChange={(k) => update(k, study.kind)}
            />
            <NumberBox
              label="Start"
              unit={params[key][1]}
              value={study.start}
              onChange={(v) => setStudy({ ...study, start: v })}
            />
            <NumberBox
              label="End"
              unit={params[key][1]}
              value={study.end}
              onChange={(v) => setStudy({ ...study, end: v })}
            />
            {study.kind === "sweep" && (
              <NumberBox
                label="Samples"
                integer
                min={2}
                max={32}
                value={study.count}
                onChange={(v) => setStudy({ ...study, count: v })}
              />
            )}
          </>
        )}
        {study.kind === "convergence" && (
          <p>
            Compare 60%, 80% and 100% of the current intervals with scaled local spacing.
            {p.physics === "scattering" &&
              " Checks both changes in all three cross sections and final energy mismatch against 3%. PML thickness also varies."}
            {p.physics === "wave" && p.pml > 0 ? " Z stays fixed to preserve PML depth." : ""}
          </p>
        )}
      </Group>
    </>
  );
}
export function Profile({ points, r, field }: { points: Vec[]; r: VolumeResult; field: DisplayField }) {
  const line = useMemo(() => {
    if (points.length < 2) return [];
    const [a, b] = points.slice(-2);
    const length = Math.hypot(...a.map((v, k) => b[k] - v));
    return Array.from({ length: 101 }, (_, i) => [
      (length * i) / 100,
      interpolate(r, field.values, a.map((v, k) => v + ((b[k] - v) * i) / 100) as Vec, field.corner),
    ]);
  }, [r, field, points]);
  if (!line.length) return null;
  const min = Math.min(...line.map((v) => v[1])),
    max = Math.max(...line.map((v) => v[1]));
  return (
    <Group name="Last two probes">
      <svg viewBox="0 0 244 84" className="spark">
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          points={line.map(([, v], i) => [2 + i * 2.4, 80 - (76 * (v - min)) / (max - min || 1)].join(",")).join(" ")}
        />
      </svg>
      <p>
        {numeric(line.at(-1)![0])} µm · {numeric(min)} – {numeric(max)} {field.unit}
      </p>
      <button
        onClick={() =>
          download(
            "distance_um," + field.name + " (" + field.unit + ")\n" + line.map((row) => row.join(",")).join("\n"),
            "profile.csv",
          )
        }
      >
        Export profile
      </button>
    </Group>
  );
}

export function Integrals({ r, p, field }: { r: VolumeResult; p: Volume; field: Scalar }) {
  const [region, select] = useState(0);
  const total = useMemo(() => {
    let volume = 0,
      area = 0,
      bulk = 0,
      border = 0;
    r.cells.forEach((tet, i) => {
      if (region && r.labels[i] !== region) return;
      volume += r.volumes[i];
      bulk += r.volumes[i] * (field.cellValues?.[i] ?? tet.reduce((v, j) => v + field.values[j] / 4, 0));
    });
    for (const [a, b, c] of exterior(r, region)) {
      const u = r.points[a].map((v, k) => v - r.points[c][k]),
        v = r.points[b].map((x, k) => x - r.points[c][k]);
      const measure = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
      area += measure;
      border += (measure * (field.values[a] + field.values[b] + field.values[c])) / 3;
    }
    return { volume, area, bulk, border };
  }, [region, field, r]);
  return (
    <Group name="Integrals" help="Surface integrals use interpolated nodal values over the whole fitted boundary.">
      <Choice
        label="Region"
        value={String(region)}
        choices={{
          0: "Domain",
          ...Object.fromEntries(p.items.filter((s) => s.op === "layer").map((s, i) => [i + 1, s.name])),
        }}
        onChange={(s) => select(+s)}
      />
      <div className="metric">
        Volume <b>{numeric(total.volume, 6)} µm³</b>
      </div>
      <div className="metric">
        Volume integral{" "}
        <b>
          {numeric(total.bulk * 1e-18, 6)} ({field.unit}) m³
        </b>
      </div>
      <div className="metric">
        Surface area <b>{numeric(total.area, 6)} µm²</b>
      </div>
      <div className="metric">
        Surface integral{" "}
        <b>
          {numeric(total.border * 1e-12, 6)} ({field.unit}) m²
        </b>
      </div>
    </Group>
  );
}

export function ProbeInput({ size, add }: { size: Vec; add: (pt: Vec) => void }) {
  const [point, setPoint] = useState<Vec>([0, 0, 0]);
  return (
    <section className="point-input">
      <h3>
        Point probe <span>µm</span>
      </h3>
      <div className="probe-grid">
        {["X", "Y", "Z"].map((k, i) => (
          <NumberBox
            key={k}
            label={"Probe " + k}
            unit="µm"
            min={-size[i] / 2}
            max={size[i] / 2}
            value={point[i]}
            onChange={(v) => setPoint((pt) => pt.map((x, j) => (j === i ? v : x)) as Vec)}
          />
        ))}
        <button
          aria-label="Add probe"
          data-help="Add a measurement at these coordinates. Two or more probes form a line profile."
          onClick={() => add(point)}
        >
          <Plus />
        </button>
      </div>
    </section>
  );
}

export function Convergence({ runs, run }: { runs: Run[]; run: Run }) {
  const series = useMemo(() => meshSeries(runs, run), [runs, run]);
  const [selected, select] = useState("");
  const choices = [
    ...run.data.metrics
      .map(([name]) => name)
      .filter((name) => !name.includes("phase") && !["Free edges", "Min. steps / λ"].includes(name)),
    ...run.data.fields.map(peakLabel),
  ];
  const quantity = choices.includes(selected) ? selected : choices[0];
  const rows = useMemo(() => (series.length > 1 ? convergenceRows(series, quantity) : []), [series, quantity]);
  if (!rows.length) return null;
  const check = run.project.physics === "scattering" ? scatteringCheck(series) : undefined;
  const low = Math.min(...rows.map((r) => r.value)),
    high = Math.max(...rows.map((r) => r.value));
  const first = rows[0],
    last = rows.at(-1)!;
  const plot = rows.map((r) => [
    6 + (228 * (r.count - first.count)) / (last.count - first.count || 1),
    high === low ? 27 : 48 - (42 * (r.value - low)) / (high - low),
  ]);
  return (
    <Group name="Mesh convergence">
      {check && (
        <p className={check.stable ? "" : "warn"}>
          {check.stable ? "Stable within 3%" : "Refinement needed"} · three finest meshes
          <br />
          Largest area changes {check.changes.map((v) => numeric(v, 3) + "%").join(" → ")}
          <br />
          Final energy mismatch {numeric(check.mismatch, 3)}%
        </p>
      )}
      <Options label="Convergence quantity" value={quantity} onPick={(nextValue) => select(nextValue)}>
        {choices.map((q) => (
          <option key={q}>{q}</option>
        ))}
      </Options>
      {last.count !== first.count && (
        <svg viewBox="0 0 240 54" className="spark" aria-label={quantity + " by tetrahedron count"}>
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            points={plot.map((pt) => pt.join(",")).join(" ")}
          />
          {plot.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={rows[i].id === run.id ? 4 : 2.5} fill="currentColor">
              <title>
                {rows[i].count.toLocaleString()} cells · {numeric(rows[i].value, 7)}
              </title>
            </circle>
          ))}
        </svg>
      )}
      <table className="convergence3">
        <thead>
          <tr>
            <th>Run</th>
            <th>Tets</th>
            <th>Value</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} aria-current={r.id === run.id}>
              <td>#{r.id}</td>
              <td>{r.count.toLocaleString()}</td>
              <td title={String(r.value)}>{numeric(r.value, 5)}</td>
              <td title={r.change === undefined ? "" : "Absolute change " + numeric(r.change, 6)}>
                {r.change === undefined
                  ? "—"
                  : r.percent === undefined
                    ? "Δ " + numeric(r.change, 3)
                    : numeric(r.percent, 3) + "%"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Change from previous row · {quantity.startsWith("Peak") ? "unsmoothed peak" : "solver metric"}</p>
    </Group>
  );
}
