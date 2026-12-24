import { Library } from "./MaterialBrowser";
import { applyReference, type Study } from "./library";
import { SpectrumInput } from "./SpectrumInput";
import { opticalSample } from "../spectra";
import { useState } from "react";
import { Star, Trash2 } from "lucide-react";
import { decimalInput, decimalValue } from "../decimal";
import { color, numeric, type Project, type Material } from "../model";
import { indexAt, solids } from "../parameters";
import { MaterialSlope, NumberBox, Choice } from "../controls";
import { MaterialRegions } from "./regions";

export function SectionRegions({
  p,
  ids,
  select,
}: {
  p: Project;
  ids: number[];
  select: (id: number, append: boolean) => void;
}) {
  return (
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
      select={select}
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
          active: i < 0 ? !ids.length : ids.includes(i),
          description,
          tint: i < 0 ? undefined : color(i),
          locked: item?.locked,
        };
      })}
    />
  );
}

const constants: Record<string, number> = {
  Air: 1,
  Water: 1.318,
  "Lithium niobate · extraordinary": 2.14,
  Polymer: 1.5,
};
const presets = [...Object.keys(solids), ...Object.keys(constants)];
function opticalPreset(material: Material, key: string, nm: number): Material {
  const { model, tensor, loss, spectrum, ...base } = material;
  if (!solids[key]) return { ...base, n: constants[key] };
  const [, low, high] = solids[key];
  return { ...base, model: key, n: nm < low || nm > high ? 1 : indexAt(key, nm) };
}

export function SectionAssignment({
  p,
  targets,
  apply,
}: {
  p: Project;
  targets: number[];
  apply: (materials: Material[]) => void;
}) {
  const [custom, refresh] = useState<Record<string, Material>>(() =>
    JSON.parse(localStorage.getItem("user-materials") || "{}"),
  );
  const current = targets.map((i) => p.items[i]?.mat ?? p.bg);
  const copies = [-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))].filter((i) => !targets.includes(i));
  const options = [
    ...Object.keys(custom).map((key) => ({ label: key, materials: current.map(() => custom[key]) })),
    ...copies.map((i) => ({
      label: "Copy from " + (p.items[i]?.name ?? "Background"),
      materials: current.map(() => p.items[i]?.mat ?? p.bg),
    })),
  ];
  const match = Object.keys(custom).find((key) =>
    current.every((mat) =>
      Object.keys({ ...mat, ...custom[key] }).every(
        (k) =>
          (k === "n" && mat.model === custom[key].model && mat.model) ||
          JSON.stringify(mat[k as keyof Material]) === JSON.stringify(custom[key][k as keyof Material]),
      ),
    ),
  );
  const study: Study = { fields: [], nm: p.study.wavelength };
  if (p.physics.optical) study.fields.push("n");
  if (p.physics.heat) study.fields.push("k");
  if (p.physics.electric === "current") study.fields.push("sigma");
  if (p.physics.electric === "static") study.fields.push("eps");
  return (
    <>
      <Library
        study={study}
        editor="My templates"
        target={targets.length > 1 ? targets.length + " regions" : (p.items[targets[0]]?.name ?? "Background")}
        assign={(item) => apply(current.map((mat) => applyReference(mat, item, study)))}
      >
        <Materials p={p} from={current[0]} custom={custom} refresh={refresh} />
      </Library>
      {match && (
        <p>
          Matches template <b>{match}</b>
        </p>
      )}
      {options.length > 0 && (
        <Choice
          label="Assign a copy"
          help="Save templates in Material library. Assigned copies keep their own values."
          value=""
          placeholder="Choose material…"
          choices={Object.fromEntries(options.map((option, i) => [i, option.label]))}
          onChange={(v) => {
            const option = options[+v];
            apply(option.materials);
            const recent: string[] = JSON.parse(localStorage.getItem("recent-media") || "[]");
            const key = option.label;
            if (!option.label.startsWith("Copy from "))
              localStorage.setItem(
                "recent-media",
                JSON.stringify([key, ...recent.filter((k) => k !== key)].slice(0, 4)),
              );
          }}
        />
      )}
    </>
  );
}

function Materials({
  p,
  from,
  custom,
  refresh,
}: {
  p: Project;
  from: Material;
  custom: Record<string, Material>;
  refresh: (templates: Record<string, Material>) => void;
}) {
  const [m, set] = useState<Material>(() => structuredClone(from)),
    [q, search] = useState(""),
    [name, title] = useState(""),
    [error, warn] = useState("");

  const [stars, star] = useState<string[]>(() => JSON.parse(localStorage.getItem("stars") || "[]"));
  const [recent] = useState<string[]>(() => JSON.parse(localStorage.getItem("recent-media") || "[]"));
  const entries = Object.keys(custom);
  const [draftName, rename] = useState("");
  const score = (k: string) => (stars.includes(k) ? 10 : 0) + (recent.includes(k) ? 5 - recent.indexOf(k) : 0);
  const model = m.model ? solids[m.model] : null;
  const nm = p.study.wavelength;
  const invalid = model && (nm < model[1] || nm > model[2]);
  const curve = model
    ? Array.from({ length: 101 }, (_, i) => indexAt(m.model!, model[1] + ((model[2] - model[1]) * i) / 100))
    : [];
  const lo = Math.min(...curve),
    hi = Math.max(...curve);
  const store = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
  return (
    <div className="media-browser">
      <section>
        <input
          type="search"
          placeholder="Search templates"
          aria-label="Search templates"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <button
          onClick={() => {
            set(structuredClone(from));
            title("");
            rename("");
            warn("");
          }}
        >
          New from selection
        </button>
        {entries
          .filter((k) => k.toLowerCase().includes(q.toLowerCase()))
          .sort((a, b) => score(b) - score(a))
          .map((k) => (
            <div key={k} className="material-row">
              <button
                className={name === k ? "active" : ""}
                onClick={() => {
                  warn("");
                  const copy = structuredClone(custom[k]);
                  if (copy.spectrum) {
                    try {
                      Object.assign(copy, opticalSample(copy.spectrum, nm));
                    } catch (e) {
                      warn((e as Error).message);
                      return;
                    }
                  }
                  title(k);
                  rename(k);
                  set(copy);
                }}
              >
                {k}
                {recent.includes(k) && <small>Recent</small>}
              </button>
              <button
                title="Favorite"
                aria-pressed={stars.includes(k)}
                onClick={() => {
                  const s = stars.includes(k) ? stars.filter((n) => n !== k) : [...stars, k];
                  star(s);
                  store("stars", s);
                }}
              >
                <Star />
              </button>
              {custom[k] && (
                <button
                  title="Delete material"
                  onClick={() => {
                    const copy = { ...custom };
                    delete copy[k];
                    refresh(copy);
                    store("user-materials", copy);
                  }}
                >
                  <Trash2 />
                </button>
              )}
            </div>
          ))}
      </section>
      <section>
        <h3>{name || "New material"}</h3>
        <p>Save a template in this browser, then assign copies in Materials.</p>
        {!m.tensor && !m.spectrum && (
          <Choice
            label="Optical preset"
            help="Replace the optical index and extinction only. Constant presets are illustrative near 1550 nm."
            value={m.model ?? Object.keys(constants).find((key) => m.n === constants[key] && !m.loss) ?? ""}
            choices={{ "": "Constant n", ...Object.fromEntries(presets.map((key) => [key, solids[key]?.[0] ?? key])) }}
            onChange={(key) => {
              if (key) set(opticalPreset(m, key, nm));
              else {
                const { model, ...rest } = m;
                set(rest);
              }
            }}
          />
        )}
        {!m.tensor && !model && (
          <SpectrumInput
            table={m.spectrum}
            nm={nm}
            apply={(spectrum) => {
              if (spectrum) set({ ...m, spectrum, ...opticalSample(spectrum, nm) });
              else {
                const { spectrum, ...rest } = m;
                set(rest);
              }
            }}
          />
        )}
        {m.spectrum ? (
          <p>
            n = {numeric(m.n, 6)} · κ = {numeric(m.loss ?? 0, 6)} at {nm} nm
          </p>
        ) : model ? (
          <>
            <div className="spread">
              <b>{model[0]} · Sellmeier</b>
              <a href={"https://refractiveindex.info/?shelf=main&book=" + model[5]} target="_blank" rel="noreferrer">
                Source ↗
              </a>
            </div>
            <div className="plot">
              <small>n {numeric(hi)}</small>
              <svg viewBox="0 0 320 80">
                <polyline
                  fill="none"
                  stroke="var(--blue)"
                  strokeWidth="2"
                  points={curve.map((v, i) => [i * 3.2, 77 - (74 * (v - lo)) / (hi - lo)].join(",")).join(" ")}
                />
              </svg>
              <small>n {numeric(lo)}</small>
            </div>
            <p>
              {model[1]}–{model[2]} nm ·{" "}
              {invalid ? "Outside validity range" : "n = " + numeric(indexAt(m.model!, nm), 8) + " at " + nm + " nm"}
            </p>
          </>
        ) : (
          <>
            <NumberBox
              label="Index n"
              help="Constant presets are illustrative near 1550 nm. For tensors, n sets the automatic solver target."
              value={m.n}
              min={0.0001}
              onChange={(n) => set({ ...m, n })}
            />
          </>
        )}
        {!m.tensor && !m.spectrum && (
          <NumberBox label="Extinction κ" min={0} value={m.loss ?? 0} onChange={(loss) => set({ ...m, loss })} />
        )}
        <button
          onClick={() => {
            const { tensor, model, loss, spectrum, ...base } = m;
            set(
              tensor ? base : { ...base, tensor: [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? m.n ** 2 : 0))) },
            );
          }}
        >
          {m.tensor ? "Use scalar index" : "Edit relative permittivity tensor"}
        </button>
        {m.tensor && (
          <div className="matrix">
            {m.tensor.map((row, i) =>
              row.map((v, j) => (
                <input
                  {...decimalInput}
                  key={name + (3 * i + j)}
                  aria-label={"ε" + i + j}
                  defaultValue={i > j ? undefined : v}
                  disabled={i > j}
                  value={i > j ? v : undefined}
                  onBlur={(e) => {
                    const next = decimalValue(e.currentTarget.value);
                    if (!Number.isFinite(next)) {
                      e.currentTarget.value = String(v);
                      return;
                    }
                    const tensor = structuredClone(m.tensor!);
                    tensor[i][j] = tensor[j][i] = next;
                    set({ ...m, tensor });
                  }}
                />
              )),
            )}
          </div>
        )}
        {p.transient && (
          <NumberBox
            label="Heat capacity"
            unit="J/m³/K"
            value={m.capacity ?? 2e6}
            min={1}
            help="Volumetric heat capacity ρc. The default is 2 MJ/(m³ K)."
            onChange={(capacity) => set({ ...m, capacity })}
          />
        )}

        {(
          [
            ["k", "Thermal k", "W/m/K"],
            ["sigma", "Conductivity", "S/m"],
            ["eps", "Static permittivity", "εᵣ"],
            ["dn", "dn/dT", "1/K"],
            ["r", "Pockels r₁₁", "pm/V"],
            ["q", "Heat source", "W/m³"],
          ] as const
        ).map(([k, label, unit]) => (
          <NumberBox key={k} label={label} unit={unit} value={m[k]} onChange={(v) => set({ ...m, [k]: v })} />
        ))}
        {p.feedback !== undefined && (
          <MaterialSlope fallback={p.feedback} value={m.alpha} set={(alpha) => set({ ...m, alpha })} />
        )}
        <label>
          Material name
          <input
            aria-label="Material name"
            value={draftName}
            maxLength={45}
            onChange={(e) => {
              rename(e.target.value);
              warn("");
            }}
          />
        </label>
        <button
          className="primary"
          disabled={!!invalid || !draftName.trim()}
          onClick={() => {
            const n = draftName.trim();
            if (n in Object.prototype || (n !== name && Object.hasOwn(custom, n)))
              return warn("Choose a unique material name.");
            const next = { ...custom, [n]: structuredClone(m) };
            store("user-materials", next);
            refresh(next);
            title(n);
            warn("Saved. Assign a copy in Materials.");
          }}
        >
          {custom[name] && name === draftName.trim() ? "Update template" : "Save template"}
        </button>
        {error}
      </section>
    </div>
  );
}
