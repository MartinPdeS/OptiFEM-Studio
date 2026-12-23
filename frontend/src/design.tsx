import { decimalInput, decimalValue } from "./decimal";
import { useState } from "react";
import { Project, Material, numeric } from "./model";
import { expressions, indexAt, resolve, solids } from "./parameters";
import { NumberBox, Choice } from "./controls";
import { Star, Trash2 } from "lucide-react";

export function Parameters({ p, apply }: { p: Project; apply: (v: Project) => void }) {
  const [draft, set] = useState(() => structuredClone(p));
  const [error, warn] = useState("");
  let vars: [string, [number, number]][] = [];
  let issue = "";
  try {
    vars = [...expressions(draft.parameters ?? "").vars];
    resolve(structuredClone(draft));
  } catch (e) {
    issue = (e as Error).message;
  }
  return (
    <div className="settings">
      <textarea
        aria-label="Parameters" data-help="Define one value per line in order. Units include nm, µm, mm and m."
        maxLength={4096}
        rows={5}
        value={draft.parameters ?? ""}
        onChange={(e) => set({ ...draft, parameters: e.target.value })}
        placeholder={"width = 500 nm\ngap = 150 nm\npitch = width + gap"}
      />
      {vars.map(([key, [v, d]]) => (
        <div key={key} className="metric">
          {key}
          <b>
            {numeric(v, 8)} {d === 1 ? "µm" : d ? "µm^" + d : ""}
          </b>
        </div>
      ))}
      <div className="bindings" data-help="Use a name or expression like −pitch / 2. Clear the binding to edit the dimension directly.">
        {draft.items.map((s, i) => (
          <fieldset key={i}>
            <legend>{s.name}</legend>
            {(["x", "y", "w", "h"] as const).map((k) =>
              s.kind === "circle" && k === "h" ? null : (
                <label key={k}>
                  {{ x: "Center x", y: "Center y", w: s.kind === "circle" ? "Diameter" : "Width", h: "Height" }[k]}
                  <input
                    aria-label={s.name + " " + k}
                    maxLength={100}
                    value={s.bind?.[k] ?? ""}
                    placeholder={numeric(s[k], 10) + " µm"}
                    onChange={(e) => {
                      const next = structuredClone(draft);
                      next.items[i].bind = { ...s.bind, [k]: e.target.value };
                      set(next);
                    }}
                  />
                </label>
              ),
            )}
          </fieldset>
        ))}
      </div>
      {(issue || error) && <p role="alert">{issue || error}</p>}
      <button
        className="primary"
        disabled={!!issue}
        onClick={() => {
          try {
            apply(resolve(structuredClone(draft)));
          } catch (e) {
            warn((e as Error).message);
          }
        }}
      >
        Apply parameters
      </button>
    </div>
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
  const { model, tensor, loss, ...base } = material;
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
  const custom: Record<string, Material> = JSON.parse(localStorage.getItem("user-materials") || "{}");
  const current = targets.map((i) => p.items[i]?.mat ?? p.bg);
  const copies = [-1, ...p.items.flatMap((s, i) => (s.op === "layer" ? [i] : []))].filter((i) => !targets.includes(i));
  const options = [
    ...Object.keys(custom).map((key) => ({ label: key, materials: current.map(() => custom[key]) })),
    ...copies.map((i) => ({
      label: "Copy from " + (p.items[i]?.name ?? "Background"),
      materials: current.map(() => p.items[i]?.mat ?? p.bg),
    })),
    ...(p.physics.optical
      ? presets
          .filter(
            (key) => !solids[key] || (p.study.wavelength >= solids[key][1] && p.study.wavelength <= solids[key][2]),
          )
          .map((key) => ({
            label: solids[key]?.[0] ?? key,
            materials: current.map((mat) => opticalPreset(mat, key, p.study.wavelength)),
          }))
      : []),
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
  return (
    <>
      {match && (
        <p>
          Matches template <b>{match}</b>
        </p>
      )}
      {options.length > 0 && (
        <Choice
          label="Assign a copy" help="Save templates in Material library. Assigned copies keep their own values."
          value=""
          placeholder="Choose material…"
          choices={Object.fromEntries(options.map((option, i) => [i, option.label]))}
          onChange={(v) => {
            const option = options[+v];
            apply(option.materials);
            const recent: string[] = JSON.parse(localStorage.getItem("recent-media") || "[]");
            const key = presets.find((k) => solids[k]?.[0] === option.label) ?? option.label;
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

export function Materials({ p, from }: { p: Project; from: Material }) {
  const [m, set] = useState<Material>(structuredClone(from)),
    [q, search] = useState(""),
    [name, title] = useState(""),
    [error, warn] = useState("");
  const [custom, refresh] = useState<Record<string, Material>>(() =>
    JSON.parse(localStorage.getItem("user-materials") || "{}"),
  );
  const [stars, star] = useState<string[]>(() => JSON.parse(localStorage.getItem("stars") || "[]"));
  const [recent] = useState<string[]>(() => JSON.parse(localStorage.getItem("recent-media") || "[]"));
  const entries = [...presets, ...Object.keys(custom)];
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
          placeholder="Search materials"
          aria-label="Search materials"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {entries
          .filter((k) => ((solids[k]?.[0] || "") + " " + k).toLowerCase().includes(q.toLowerCase()))
          .sort((a, b) => score(b) - score(a))
          .map((k) => (
            <div key={k} className="material-row">
              <button
                className={name === k ? "active" : ""}
                onClick={() => {
                  title(k);
                  rename(custom[k] ? k : "");
                  warn("");
                  if (custom[k]) {
                    set(structuredClone(custom[k]));
                    return;
                  }
                  set(opticalPreset(m, k, nm));
                }}
              >
                {solids[k]?.[0] ?? k}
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
        <h3>{name ? (solids[name]?.[0] ?? name) : "New material"}</h3>
        <p>Save a template in this browser, then assign copies in Materials.</p>
        {model ? (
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
            <button
              onClick={() => {
                const { model, ...rest } = m;
                set(rest);
              }}
            >
              Use constant index
            </button>
          </>
        ) : (
          <>
            <NumberBox label="Index n" value={m.n} min={0.0001} onChange={(n) => set({ ...m, n })} />
            <p>Constant presets are illustrative near 1550 nm. For tensors, n sets the automatic solver target.</p>
          </>
        )}
        {!m.tensor && (
          <NumberBox label="Extinction κ" min={0} value={m.loss ?? 0} onChange={(loss) => set({ ...m, loss })} />
        )}
        <button
          onClick={() => {
            const { tensor, model, loss, ...base } = m;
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
        <p>Optical presets keep your electrical and thermal coefficients.</p>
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
            if (presets.includes(n) || n in Object.prototype || (n !== name && Object.hasOwn(custom, n)))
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

export function ArrayTool({ p, ids, apply }: { p: Project; ids: number[]; apply: (p: Project) => void }) {
  const [cols, c] = useState(2),
    [rows, r] = useState(1),
    [dx, x] = useState(p.items[ids[0]].w * 1.25),
    [dy, y] = useState(p.items[ids[0]].h * 1.25),
    [radial, toggle] = useState(false);
  const next = structuredClone(p);
  for (let i = 1; i < cols * (radial ? 1 : rows) && next.items.length <= 24; i++)
    for (const id of ids) {
      const s = structuredClone(p.items[id]),
        angle = (2 * Math.PI * i) / cols;
      if (radial) {
        const a = s.x - dx,
          b = s.y - dy;
        s.x = dx + a * Math.cos(angle) - b * Math.sin(angle);
        s.y = dy + a * Math.sin(angle) + b * Math.cos(angle);
      } else {
        s.x += (i % cols) * dx;
        s.y += Math.floor(i / cols) * dy;
      }
      delete s.bind;
      delete s.group;
      s.name = (s.name + " " + (i + 1)).slice(0, 40);
      next.items.push(s);
    }
  const invalid =
    next.items.length > 24 ||
    next.items.some((s) => 2 * Math.abs(s.x) + s.w > p.w + 1e-10 || 2 * Math.abs(s.y) + s.h > p.h + 1e-10);
  return (
    <div className="group">
      <div className="row">
        <button className={!radial ? "active" : ""} onClick={() => toggle(false)}>
          Rectangular
        </button>
        <button className={radial ? "active" : ""} onClick={() => toggle(true)}>
          Circular
        </button>
      </div>
      <NumberBox label={radial ? "Instances" : "Columns"} integer min={1} max={24} value={cols} onChange={c} />
      {!radial && <NumberBox label="Rows" integer min={1} max={24} value={rows} onChange={r} />}
      <NumberBox label={radial ? "Pivot x" : "Pitch x"} unit="µm" value={dx} onChange={x} />
      <NumberBox label={radial ? "Pivot y" : "Pitch y"} unit="µm" value={dy} onChange={y} />
      <svg className="array-preview" viewBox={[-p.w / 2, -p.h / 2, p.w, p.h].join(" ")}>
        {next.items.map((s, i) => (
          <rect
            key={i}
            x={s.x - s.w / 2}
            y={-s.y - s.h / 2}
            width={s.w}
            height={s.h}
            fill={i < p.items.length ? "var(--axis)" : "var(--blue)"}
          />
        ))}
      </svg>
      <p>
        {invalid
          ? "Fit up to 24 regions within the domain."
          : "Bounding boxes · Copies keep orientation and use fixed dimensions."}
      </p>
      <button
        className="primary"
        disabled={invalid || next.items.length === p.items.length}
        onClick={() => apply(next)}
      >
        Create array
      </button>
    </div>
  );
}
