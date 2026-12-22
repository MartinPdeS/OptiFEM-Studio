import { expressions, solids } from "./parameters";
import { ReactNode, useEffect, useRef } from "react";
import {
  Copy,
  Trash2,
  FlipHorizontal2,
  FlipVertical2,
  AlignCenterHorizontal,
  AlignCenterVertical,
  RotateCw,
  CornerDownLeft,
  X,
} from "lucide-react";
import { Project, Selection, Result, Material, faces, title, numeric } from "./model";

export function Feedback({ value, set }: { value?: number; set: (value?: number) => void }) {
  return (
    <>
      <Check
        label="Temperature → resistivity"
        value={value !== undefined}
        onChange={(checked) => set(checked ? 0.0039 : undefined)}
      />
      {value !== undefined && (
        <>
          <NumberBox label="Resistivity slope" unit="1/K" value={value} min={-1} max={1} onChange={set} />
          <p>All regions · reference 293.15 K. Iterate DC and heat to a 0.0001 K cell temperature defect.</p>
        </>
      )}
    </>
  );
}
export function NumberBox({
  label,
  value,
  onChange,
  unit = "",
  min = -1e18,
  max = 1e18,
  integer = false,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  unit?: string;
  min?: number;
  max?: number;
  integer?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.value = String(value);
  }, [value]);
  return (
    <label className="number">
      <span>{label}</span>
      <div>
        <input
          ref={ref}
          aria-label={label}
          type={unit === "µm" ? "text" : "number"}
          title={unit === "µm" ? "Length in µm, e.g. 500 nm or 1 µm / 2" : undefined}
          step={integer ? 1 : "any"}
          min={min}
          max={max}
          defaultValue={value}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.value = String(value);
            if (["Enter", "Escape"].includes(e.key)) e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const el = e.currentTarget;
            let n = el.valueAsNumber;
            if (unit === "µm") {
              try {
                const raw = el.value.trim().replace(",", ".");
                n = raw && Number.isFinite(Number(raw)) ? Number(raw) : expressions("").length(raw);
              } catch {
                n = NaN;
              }
            }
            if (!Number.isFinite(n) || n < min || n > max || !el.checkValidity()) {
              el.value = String(value);
              return;
            }
            el.value = String(value);
            if (value !== n) onChange(n);
          }}
        />
        {unit && <small>{unit}</small>}
      </div>
    </label>
  );
}
export function Choice({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: Record<string, string>;
  onChange: (v: string) => void;
}) {
  return (
    <label>
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(choices).map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Check({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
export function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="group">
      <h3>{name}</h3>
      {children}
    </section>
  );
}
export function Modal({ close, heading, children }: { close: () => void; heading: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="modal">
        <header>
          <h2>{heading}</h2>
          <button aria-label="Close dialog" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
type Scalar = Exclude<keyof Material, "tensor" | "model">;
function Medium({
  mat,
  project,
  change,
  setModel,
}: {
  setModel: (model: string) => void;
  mat: Material;
  project: Project;
  change: (k: Scalar, v: number) => void;
}) {
  const { electric, heat, optical } = project.physics;
  function value(k: Scalar, label: string, unit: string, min?: number) {
    return (
      <NumberBox
        label={label}
        unit={unit}
        value={k === "n" && mat.model ? +mat.n.toPrecision(8) : (mat[k] ?? 0)}
        onChange={(v) => change(k, v)}
        min={min}
      />
    );
  }
  return (
    <Group name="Material">
      {optical && (
        <>
          {mat.tensor ? (
            <p>Tensor εᵣ</p>
          ) : (
            <>
              <Choice
                label="Optical model"
                value={mat.model ?? ""}
                choices={{
                  "": "Custom values",
                  ...Object.fromEntries(Object.entries(solids).map(([id, m]) => [id, m[0]])),
                }}
                onChange={setModel}
              />
              <fieldset className="material-values" disabled={!!mat.model}>
                {value("n", "Refractive index", "", 0.0001)}
              </fieldset>
            </>
          )}
        </>
      )}
      {electric === "static" && value("eps", "Permittivity", "εᵣ", 1e-12)}
      {electric === "current" && value("sigma", "Conductivity", "S/m", 1e-18)}
      {heat && (
        <>
          {value("k", "Thermal k", "W/m/K", 1e-12)}
          {value("q", "Heat source", "W/m³")}
          {optical && value("dn", "dn/dT", "1/K")}
        </>
      )}
      {optical && electric !== "off" && value("r", "Pockels r₁₁", "pm/V")}
      <p>Illustrative constants. Set properties for your material and wavelength.</p>
    </Group>
  );
}
type Edit = (fn: (p: Project) => void) => void;
type Props = {
  materialsOnly?: boolean;
  edge: number;
  p: Project;
  node: Selection;
  edit: Edit;
  remove: () => void;
  duplicate: () => void;
  mesh: () => void;
  result: Result | null;
};
export function Properties({ materialsOnly, edge, p, node, edit, remove, duplicate, mesh, result }: Props) {
  const physics = p.physics,
    study = p.study;
  let material = null;
  if (typeof node === "number" || node === "domain") {
    const region = typeof node === "number" ? p.items[node] : null;
    if (!region || region.op === "layer")
      material = (
        <Medium
          project={p}
          mat={region?.mat ?? p.bg}
          setModel={(model) =>
            edit((d) => {
              (typeof node === "number" ? d.items[node].mat : d.bg).model = model || undefined;
            })
          }
          change={(k, v) =>
            edit((d) => {
              (typeof node === "number" ? d.items[node].mat : d.bg)[k] = v;
            })
          }
        />
      );
  }
  if (materialsOnly) return material ?? <p>Choose the base layer to edit this material.</p>;
  if (node === "domain")
    return (
      <>
        <Group name="Simulation domain">
          {(["w", "h"] as const).map((k) => (
            <NumberBox
              key={k}
              label={k === "w" ? "Width" : "Height"}
              unit="µm"
              min={0.001}
              max={1e5}
              value={p[k]}
              onChange={(v) => edit((d) => (d[k] = v))}
            />
          ))}
          <p>Centered at (0, 0). The background fills the entire domain.</p>
        </Group>
        {material}
      </>
    );
  if (typeof node === "number") {
    const s = p.items[node];
    if (!s) return null;
    const keys = s.kind === "circle" ? (["x", "y", "w"] as const) : (["x", "y", "w", "h"] as const);
    return (
      <>
        <Group name={title(s.kind)}>
          <input
            key={s.name}
            maxLength={40}
            aria-label="Object name"
            defaultValue={s.name}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            onBlur={(e) => {
              const value = e.target.value.trim();
              if (value && value !== s.name) edit((d) => (d.items[node].name = value));
            }}
          />
          <div className="arrange">
            <button title="Center horizontally" onClick={() => edit((d) => (d.items[node].x = 0))}>
              <AlignCenterHorizontal />
            </button>
            <button title="Center vertically" onClick={() => edit((d) => (d.items[node].y = 0))}>
              <AlignCenterVertical />
            </button>
            <button
              title="Reflect across y axis"
              onClick={() =>
                edit((d) => {
                  const a = d.items[node];
                  a.x = -a.x;
                  a.points = a.points.map(([x, y]) => [-x, y]);
                })
              }
            >
              <FlipHorizontal2 />
            </button>
            <button
              title="Reflect across x axis"
              onClick={() =>
                edit((d) => {
                  const a = d.items[node];
                  a.y = -a.y;
                  a.points = a.points.map(([x, y]) => [x, -y]);
                })
              }
            >
              <FlipVertical2 />
            </button>
            <button
              title="Rotate 90° clockwise"
              disabled={s.h + 2 * Math.abs(s.x) > p.w || s.w + 2 * Math.abs(s.y) > p.h || s.kind === "circle"}
              onClick={() =>
                edit((d) => {
                  const a = d.items[node];
                  [a.w, a.h] = [a.h, a.w];
                  a.points = a.points.map(([x, y]) => [y, -x]);
                })
              }
            >
              <RotateCw />
            </button>
          </div>
          {keys.map((k) =>
            s.bind?.[k] ? (
              <div key={k} className="metric">
                {k} = {s.bind[k]}
                <b>{s[k]} µm</b>
              </div>
            ) : (
              <NumberBox
                key={k}
                label={{ x: "Center x", y: "Center y", w: s.kind === "circle" ? "Diameter" : "Width", h: "Height" }[k]}
                value={s[k]}
                unit="µm"
                min={k === "w" || k === "h" ? 0.000001 : -1e5}
                max={1e5}
                onChange={(v) =>
                  edit((d) => {
                    d.items[node][k] = v;
                    if (k === "w" && s.kind === "circle") d.items[node].h = v;
                  })
                }
              />
            ),
          )}
          {node > 0 && (
            <Choice
              label="Combine"
              value={s.op}
              choices={{ layer: "New layer", union: "Union", subtract: "Subtract", intersect: "Intersect" }}
              onChange={(v) => edit((d) => (d.items[node].op = v as typeof s.op))}
            />
          )}
          <div className="row">
            <button onClick={duplicate}>
              <Copy />
              Duplicate
            </button>
            <button onClick={remove}>
              <Trash2 />
              Delete
            </button>
          </div>
        </Group>
        {material}
        {s.op !== "layer" && (
          <Group name="Combined region">
            <p>This shape modifies the preceding layer and shares its material.</p>
          </Group>
        )}
      </>
    );
  }
  if (p.equations && (node === "physics" || node === "boundary"))
    return <p>Custom equations active · Model tree → Equations</p>;
  if (node === "physics")
    return (
      <>
        <Group name="Physics">
          <Check label="Optical modes" value={physics.optical} onChange={(v) => edit((d) => (d.physics.optical = v))} />
          <Check label="Heat transfer" value={physics.heat} onChange={(v) => edit((d) => (d.physics.heat = v))} />
          <Choice
            label="Electrical"
            value={physics.electric}
            choices={{ off: "Off", current: "DC current", static: "Electrostatics" }}
            onChange={(v) => edit((d) => (d.physics.electric = v as typeof physics.electric))}
          />
        </Group>
        {((physics.heat && physics.electric === "current") ||
          (physics.optical && (physics.heat || physics.electric !== "off"))) && (
          <Group name="Coupling">
            {(["joule", "thermal", "pockels"] as const).map((key) => {
              const active =
                key === "joule"
                  ? physics.heat && physics.electric === "current"
                  : physics.optical && (key === "thermal" ? physics.heat : physics.electric !== "off");
              if (!active) return null;
              const connected = p.coupling?.[key] ?? true;
              const messages = {
                joule: "DC current → Joule heat",
                thermal: "Temperature → Optical index",
                pockels: "Electric field → Pockels effect",
              };
              return (
                <div key={key} className="connection">
                  <Check
                    label={messages[key]}
                    value={connected}
                    onChange={(v) =>
                      edit((d) => {
                        (d.coupling ??= { joule: true, thermal: true, pockels: true })[key] = v;
                        if (!v && key === "joule") delete d.feedback;
                      })
                    }
                  />
                  {connected && key === "joule" && (
                    <Feedback
                      value={p.feedback}
                      set={(value) =>
                        edit((d) => {
                          if (value === undefined) delete d.feedback;
                          else d.feedback = value;
                        })
                      }
                    />
                  )}
                  {connected &&
                    key !== "joule" &&
                    ![p.bg, ...p.items.map((s) => s.mat)].some((m) => (key === "thermal" ? m.dn : m.r)) && (
                      <p>Set {key === "thermal" ? "dn/dT" : "r₁₁"} in Materials for this link to have an effect.</p>
                    )}
                </div>
              );
            })}
          </Group>
        )}
      </>
    );
  if (node === "boundary")
    return (
      <>
        {(["electric", "heat"] as const).map((key) => {
          const heat = key === "heat";
          if (heat ? !physics.heat : physics.electric === "off") return null;
          return (
            <Group key={key} name={heat ? "Heat transfer" : "Electrical"}>
              {p.bc[key].map((c, i) => (
                <div className={edge === i ? "face selected-face" : "face"} key={i} hidden={edge >= 0 && edge !== i}>
                  <Choice
                    label={faces[i]}
                    choices={{
                      free: "Insulated",
                      fixed: heat ? "Temperature" : "Potential",
                      flux: "Inward flux",
                      ...(heat ? { film: "Convection" } : {}),
                    }}
                    value={c.type}
                    onChange={(v) =>
                      edit((d) => {
                        const b = d.bc[key][i];
                        b.type = v as typeof c.type;
                        if (v === "film" && b.value <= 0) b.value = 10;
                        if (v === "fixed" && heat && !b.value) b.value = 293.15;
                      })
                    }
                  />
                  {c.type !== "free" && (
                    <NumberBox
                      label={c.type === "film" ? "Film h" : c.type === "fixed" ? "Value" : "Flux"}
                      value={c.value}
                      unit={
                        c.type === "film"
                          ? "W/m²/K"
                          : c.type === "fixed"
                            ? heat
                              ? "K"
                              : "V"
                            : heat
                              ? "W/m²"
                              : physics.electric === "static"
                                ? "C/m²"
                                : "A/m²"
                      }
                      onChange={(v) => edit((d) => (d.bc[key][i].value = v))}
                    />
                  )}
                  {c.type === "film" && (
                    <NumberBox
                      label="Ambient"
                      unit="K"
                      value={c.ambient}
                      min={0}
                      onChange={(v) => edit((d) => (d.bc[key][i].ambient = v))}
                    />
                  )}
                </div>
              ))}
            </Group>
          );
        })}
        {physics.optical && (
          <Group name="Optical walls">
            {(["left", "bottom"] as const).map((k) => (
              <Choice
                key={k}
                label={title(k)}
                choices={{ pec: "Electric", magnetic: "Magnetic" }}
                value={p.bc[k] ?? "pec"}
                onChange={(v) => edit((d) => (d.bc[k] = v === "pec" ? null : "magnetic"))}
              />
            ))}
            <p>Right and top are perfect electric conductors.</p>
          </Group>
        )}
      </>
    );
  if (node === "mesh")
    return (
      <Group name="Mesh">
        <NumberBox
          label="Resolution"
          integer
          min={4}
          max={64}
          value={study.res}
          onChange={(v) => edit((d) => (d.study.res = v))}
        />
        <Choice
          label="Feature spacing"
          value={String(p.featureResolution ?? 1)}
          choices={{ 1: "Standard", 2: "Fine", 3: "Extra fine" }}
          onChange={(v) => edit((d) => (d.featureResolution = +v))}
        />
        <p>
          Minimum {p.featureResolution ?? 1} interval(s) between projected edges and curve anchors. Red cells have
          quality below 0.1.
        </p>
        <button className="outline" onClick={mesh}>
          Generate mesh <CornerDownLeft />
        </button>
        {result && (
          <p>
            {result.points.length.toLocaleString()} nodes · {result.cells.length.toLocaleString()} triangles
          </p>
        )}
      </Group>
    );
  if (node === "study")
    return (
      <Group name="Study settings">
        {physics.optical ? (
          <>
            <NumberBox
              label="Wavelength"
              unit="nm"
              min={1}
              value={study.wavelength}
              onChange={(v) => edit((d) => (d.study.wavelength = v))}
            />
            <Check
              label="Bent guide with PML"
              value={!!p.bend}
              onChange={(v) =>
                edit((d) => {
                  if (v) d.bend = { radius: 5, absorber: Math.min(p.w, p.h) * 0.15 };
                  else delete d.bend;
                })
              }
            />
            {p.bend && (
              <>
                <NumberBox
                  label="Bend radius"
                  unit="mm"
                  min={0.001}
                  value={p.bend.radius}
                  onChange={(v) => edit((d) => (d.bend!.radius = v))}
                />
                <NumberBox
                  label="PML thickness"
                  unit="µm"
                  min={0.0001}
                  value={p.bend.absorber}
                  onChange={(v) => edit((d) => (d.bend!.absorber = v))}
                />
                <p>Outer bend along +x. Vary PML, domain and resolution before interpreting mode attenuation.</p>
              </>
            )}
            <NumberBox
              label="Modes"
              min={1}
              max={6}
              integer
              value={study.count}
              onChange={(v) => edit((d) => (d.study.count = v))}
            />
            <NumberBox
              label="Target index"
              min={0}
              max={100}
              value={study.target}
              onChange={(v) => edit((d) => (d.study.target = v))}
            />
            <Choice
              label="Field order"
              choices={{ 1: "Linear", 2: "Quadratic" }}
              value={String(study.order)}
              onChange={(v) => edit((d) => (d.study.order = Number(v)))}
            />
            <p>Target 0 uses 97% of the largest active index.</p>
          </>
        ) : (
          <p>Steady-state calculation.</p>
        )}
      </Group>
    );
  return null;
}

export function FieldSummary({ field, min, max }: { field: { name: string; unit: string }; min: number; max: number }) {
  return (
    <div className="v-field">
      <b>{field.name}</b> <span>{field.unit}</span>
      <div>
        {[min, max].map((value, index) => (
          <span className="extreme" key={index}>
            {index ? "Domain max" : "Domain min"}
            <strong title={String(value)}>
              {Math.abs(value) >= 1e6 || (value !== 0 && Math.abs(value) < 1e-3)
                ? value.toExponential(4)
                : numeric(value)}
            </strong>
          </span>
        ))}
      </div>
    </div>
  );
}
