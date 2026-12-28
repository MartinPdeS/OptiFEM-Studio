import { InspectorCard } from "./InspectorCard";
import type { Project } from "./model";
import { Fragment, useState } from "react";
import { Plus, ArrowLeftRight, X, SquareFunction } from "lucide-react";
import { PhysicsMark, physicsMarks } from "./modes";
import { physics, activePhysics, physicsChoices, type PhysicsChoice, type Volume } from "./solid";

type Field = Exclude<Volume["physics"], "joule" | "scattering" | "fluid" | "solid">;
type EquationKind = Field | "fluid" | "solid" | "joule" | "equations" | "scattering";
type Editor = { custom: () => void } & (
  | { dimension: 2; link: (key: "joule" | "thermal" | "pockels") => React.ReactNode; toggle: (kind: Field | "flow") => void }
  | { dimension: 3; select: (kind: PhysicsChoice) => void }
);
const quantities = {
  fluid:"Velocity u and pressure p", solid:"Displacement u",
  static: "Potential V",
  current: "Potential V",
  heat: "Temperature T",
  wave: "Electric field E",
  joule: "Resistivity ρ",
  scattering: "Electric field E",
  equations: "",
};

export function PhysicsSections({
  boundaries,
  select,
}: {
  boundaries: boolean;
  select: (boundaries: boolean) => void;
}) {
  return (
    <div className="physics-sections" role="group" aria-label="Physics settings">
      <button
        data-help="Review the equations and configure the active fields."
        aria-pressed={!boundaries}
        onClick={() => select(false)}
      >
        Model
      </button>
      <button
        data-help="Assign conditions to edges or faces while keeping the equations in view."
        aria-pressed={boundaries}
        onClick={() => select(true)}
      >
        Boundaries
      </button>
    </div>
  );
}

export function equationRows(model: Project | Volume) {
  const rows: [EquationKind, string, string][] = [];
  if (model.equations) {
    for (const [i, field] of model.equations.entries()) {
      const values = [field, ...Object.values(field.regions)];
      const variable = model.equations.length === 1 ? "u" : "u" + "₁₂₃₄"[i];
      let lhs = (model.equations[0].evolution ? "c ∂"+variable+"/∂t " : "") + "−∇·(D∇" + variable + ")";
      if (field.drift.some(Boolean)) lhs += " + b·∇" + variable;
      if (values.some((r) => r.reaction)) lhs += " + a" + variable;
      field.coupling.forEach((c, j) => {
        if (j !== i && c) lhs += (c < 0 ? " − " : " + ") + Math.abs(c) + "u" + "₁₂₃₄"[j];
      });
      rows.push(["equations", field.name + " · " + variable, lhs + (values.some((r) => r.source) ? " = f" : " = 0") + (field.expression ? " + ("+field.expression+")" : "")]);
    }
  } else {
    const current =
      model.format === 2
        ? model.physics.electric === "current"
        : model.physics === "current" || model.physics === "joule";
    const electrostatic = model.format === 2 ? model.physics.electric === "static" : model.physics === "static";
    const absorption = model.format === 3 && model.physics === "scattering" && model.irradiance !== undefined;
    const feedback = model.format === 3 && absorption ? model.opticalFeedback : undefined;
    const heat =
      model.format === 2 ? model.physics.heat : model.physics === "heat" || model.physics === "joule" || absorption;
    const optical =
      model.format === 2 ? model.physics.optical : model.physics === "wave" || model.physics === "scattering";
    const joule = heat && current && (model.format === 3 || model.coupling?.joule !== false);
    const ac = model.format === 3 && model.ac;
    if (model.format===3 && model.physics==="fluid") rows.push(["fluid",physics.fluid,"∇·u = 0, ρ Du/Dt = −∇p + ∇·(2μₑ S) − αu"]);
    if (model.format===3 && model.physics==="solid") rows.push(["solid",physics.solid,"Div P = 0, F = I + ∇u"]);
    if (current) rows.push(ac ? ["current", "AC conduction", "∇·[(σ + ωε tan δ + iωε)∇V] = 0"] : ["current", "DC conduction", "∇·(σ∇V) = 0"]);
    if (electrostatic) rows.push(["static", "Electrostatics", "∇·(ε∇V) = 0"]);
    if (optical) {
      const response =
        model.format === 2
          ? [
              heat && model.coupling?.thermal !== false && "T",
              (electrostatic || current) && model.coupling?.pockels !== false && "Eₛ",
            ].filter(Boolean)
          : feedback ? (feedback.expansion === undefined ? ["T"] : ["T", "∇·u"]) : [];
      const permittivity = response.length ? "εᵣ(" + response.join(", ") + ")" : "εᵣ";
      rows.push([
        "wave",
        model.format === 2 ? "Optical modes" : physics[model.physics],
        "∇×∇×E = k₀² " + permittivity + " E",
      ]);
    }
    if (heat)
      rows.push(["heat", "Heat transfer", (model.transient && !absorption ? "ρc ∂T/∂t " : "") + "−∇·(k∇T) = Q" + (joule ? ac ? " + ½(σ + ωε tan δ)|∇V|²" : " + σ|∇V|²" : absorption ? "abs" : "")]);
    if (model.format===3 && heat && (absorption ? feedback?.expansion !== undefined : model.structural))
      rows.push(["equations", "Thermal expansion", "∇·σ = 0, εₜₕ = α(T − T₀)I"]);
    if (feedback) rows.push(["equations", "Index shift", feedback.expansion === undefined ? "Δn = (dn/dT) ΔT" : "Δn = (dn/dT) ΔT + p ∇·u"]);
    if (joule && model.feedback !== undefined) rows.push(["joule", "Resistivity feedback", "ρ(T) = ρ₀[1 + α(T − T₀)]"]);
  }

  if (model.format === 2 && !model.equations) {
    const sequence = ["static", "current", "heat", "joule", "wave"];
    rows.sort((a, b) => sequence.indexOf(a[0]) - sequence.indexOf(b[0]));
  }
  return rows;
}

export function ModelEquations({ model, editor }: { model: Project | Volume; editor?: Editor }) {
  const [choosing, choose] = useState(false);
  if(model.format===2 && model.flow)return <section className="governing active-fields" aria-label="Governing equations"><div>
    <PhysicsMark kind="flow"/>{model.flow.wake ? <span><small>Unsteady wake · Smagorinsky</small>νₜ = (Cₛ Δ)² |S|</span> : model.flow.turbulent ? <span><small>Turbulent mean flow · {model.flow.turbulence==="sst"?"k–ω SST":"Cess"}</small>∂ᵧ[(μ + μₜ) ∂ᵧU] = ∂ₓp</span> : <span><small>{model.flow.depth?"3D flow · Midplane":"Fluid flow"}</small>∇ · u = 0<br/>{!!model.flow.steps && "ρ ∂u/∂t + "}ρ(u · ∇)u = −∇p + {model.flow.closure && model.flow.closure!=="newtonian"?"∇ · (2μₑ S)":"μ∇²u"}</span>}
    {model.flow.turbulent && model.flow.wallHeating && <span><small>Wall heating</small>ρ cₚ U ∂ₓT = ∂ᵧ(kₑ ∂ᵧT)</span>}
    {editor?.dimension===2 && <button aria-label="Remove fluid flow" onClick={()=>editor.toggle("flow")}><X/></button>}
  </div></section>;
  const rows = equationRows(model);
  if (!editor && !rows.length) return null;
  const singleField = rows.length === 1 && rows[0][1] === physicsMarks[rows[0][0]][1];
  const choices: PhysicsChoice[] = ["heat", "static", "current", "joule", "electrothermal", "wave", "scattering"];
  if(model.format===3) choices.push("fluid","solid");
  const options = choices.filter((kind) =>
    model.format === 3
      ? kind !== activePhysics(model)
      : kind !== "joule" && kind !== "electrothermal" && kind !== "scattering" && !rows.some(([key]) => key === kind),
  );
  const electric = model.format === 2 ? model.physics.electric : "off";
  const replacement = electric === "current" ? "static" : electric === "static" ? "current" : null;
  const additions = options.filter((kind) => kind !== replacement);
  const heading = model.equations ? "Custom equations"
    : model.format === 3 && model.physics === "joule" ? physicsChoices[activePhysics(model)]
    : model.format === 3 && model.physics === "scattering" && model.irradiance !== undefined
      ? model.opticalFeedback ? "Thermo-optic feedback" : "Optical heating"
      : "Active physics";
  const equations = (
      <section className={editor ? "governing active-fields" : "governing"} aria-label="Governing equations">
        {!rows.length && <p>Choose a field below to start the model.</p>}
        {rows.map(([kind, name, formula], i) => (
          <Fragment key={i}>
            {editor?.dimension === 2 &&
              model.format === 2 &&
              kind === "heat" &&
              model.physics.electric === "current" &&
              editor.link("joule")}
            {editor?.dimension === 2 && model.format === 2 && kind === "wave" && (
              <>
                {model.physics.heat && editor.link("thermal")}
                {model.physics.electric !== "off" && editor.link("pockels")}
              </>
            )}
            {editor?.dimension === 3 && model.format === 3 && kind === "heat" && i > 0 && (
              <section className="connection" data-connected="true">
                {model.physics !== "joule"
                  ? model.opticalFeedback ? "Absorption ↔ temperature" : "Absorption → temperature"
                  : model.feedback !== undefined
                    ? "DC conduction ↔ Heat transfer"
                    : "DC current → Joule heat"}
              </section>
            )}
            <div>
              {editor && <PhysicsMark kind={kind} />}
              <span>
                <small>{singleField ? quantities[kind] : name}</small>
                {formula}
                {editor && !singleField && quantities[kind] && <em>{quantities[kind]}</em>}
              </span>
              {editor?.dimension === 2 && kind !== "equations" && kind !== "fluid" && kind !== "solid" && kind !== "joule" && kind !== "scattering" && (
                <button
                  type="button"
                  aria-label={"Remove " + name}
                  data-help={"Remove " + name + " and its connections from this model."}
                  onClick={() => editor.toggle(kind)}
                >
                  <X />
                </button>
              )}
            </div>
          </Fragment>
        ))}
      </section>
  );
  return (
    <>
      {editor ? <InspectorCard title={heading} tone="field">{equations}</InspectorCard> : equations}

      {editor && (
        <section className="physics-actions">
          {!model.equations && editor.dimension === 3 && (
            <button
              data-help="Switch the 3D model to another physics configuration."
              className="choose-physics"
              aria-expanded={choosing}
              onClick={() => choose(!choosing)}
            >
              <ArrowLeftRight /> Change physics
            </button>
          )}
          {(choosing || editor.dimension === 2) && !model.equations && (
            <div role="group" aria-label="Available physics">
              {editor.dimension === 2 && additions.length > 0 && <h3>Add physics</h3>}
              {editor.dimension===2 && <button aria-label="Fluid flow" data-help="Switch to a fluid channel. Existing shapes become solid obstacles." onClick={()=>editor.toggle("flow")}><PhysicsMark kind="flow"/><span>Fluid flow<small>Velocity and pressure · replaces current physics</small></span></button>}
              {additions.map((kind) => {
                const label = model.format === 2 && kind === "wave" ? "Optical modes" : physicsChoices[kind];
                return (
                  <button
                    key={kind}
                    aria-label={label}
                    onClick={() => {
                      if (editor.dimension === 3) editor.select(kind);
                      else if (kind !== "fluid" && kind !== "solid" && kind !== "joule" && kind !== "electrothermal" && kind !== "scattering")
                        editor.toggle(kind);
                      choose(false);
                    }}
                  >
                    <PhysicsMark kind={kind} />
                    <span>
                      <span>{label}</span>
                      {model.format === 2 && kind === "wave" && <small>Mode profiles and effective indices</small>}
                      {kind !== "joule" &&
                        kind !== "electrothermal" &&
                        kind !== "wave" &&
                        kind !== "scattering" && <small>{quantities[kind]}</small>}
                      {model.format === 3 && kind === "joule" && (
                        <small>Fixed resistivity</small>
                      )}
                      {kind === "electrothermal" && <small>Temperature-dependent resistivity</small>}
                      {kind === "wave" && model.format === 3 && <small>TEM or full-vector guided ports</small>}
                      {kind === "scattering" && <small>Plane wave · optional heating</small>}
                    </span>
                    {editor.dimension === 2 && <Plus />}
                  </button>
                );
              })}
              {editor.dimension === 2 && replacement && electric !== "off" && (
                <>
                  <h3>Replace {physics[electric]}</h3>
                  <button
                    onClick={() => editor.toggle(replacement)}
                    aria-label={"Replace " + physics[electric] + " with " + physics[replacement]}
                  >
                    <PhysicsMark kind={replacement} />
                    {physics[replacement]}
                    <ArrowLeftRight />
                  </button>
                </>
              )}
            </div>
          )}
          <button
            data-help="Define up to four coupled scalar fields and their boundary conditions."
            onClick={editor.custom}
          >
            <SquareFunction />
            {model.equations ? "Edit equations" : "Custom equations…"}
          </button>
        </section>
      )}
    </>
  );
}
