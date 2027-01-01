import { gasOptions, isRotating } from "./physicsRegistry";
import { SegmentedControl } from "./StudioControls";
import { InspectorCard } from "./InspectorCard";
import type { Project } from "./model";
import { useState } from "react";
import { Plus, ArrowLeftRight, X, SquareFunction } from "lucide-react";
import { PhysicsMark, physicsMarks } from "./modes";
import { fittedDomain, physics, activePhysics, physicsChoices, type PhysicsChoice, type Volume } from "./solid";

type Field = Exclude<Volume["physics"], "joule" | "scattering" | "fluid" | "solid">;
type EquationKind = Field | "fluid" | "solid" | "joule" | "equations" | "scattering";
type Editor = { custom: () => void } & (
  | { dimension: 2; toggle: (kind: Field | "flow") => void }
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
  return <SegmentedControl label="Physics settings" className="physics-sections"
    value={boundaries ? "boundary" : "model"} onChange={value => select(value === "boundary")}
    options={[
      {key:"model", text:"Model", help:"Review the equations and configure the active fields."},
      {key:"boundary", text:"Boundaries", help:"Assign conditions to edges or faces while keeping the equations in view."},
    ]}/>;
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
    const composition = model.format === 2 ? model.composition : undefined;
    const absorption = model.format === 3 && model.physics === "scattering" && model.irradiance !== undefined;
    const feedback = model.format === 3 && absorption ? model.opticalFeedback : undefined;
    const heat =
      model.format === 2 ? model.physics.heat : model.physics === "heat" || model.physics === "joule" || absorption;
    const optical =
      model.format === 2 ? model.physics.optical : model.physics === "wave" || model.physics === "scattering";
    const joule = heat && current && (model.format === 3 || model.coupling?.joule !== false);
    const ac = model.format === 3 && model.ac;
    if (model.format===3 && model.physics==="fluid") rows.push(["fluid",physics.fluid,"∇·u = 0, ρ Du/Dt = −∇p + ∇·(2μₑ S) − αu"]);
    if (model.format===3 && model.physics==="solid") {
      if(model.analysis?.kind==="mirrorDrive"){
        rows.push(["static","Electrode pressure","p = ε₀V² / (2g²)"],["solid","Elastic mirror","∇·σ = 0"],["equations","Reflected beam","Δθ = 2θ"]);
      }else if(model.analysis?.kind==="windDrive"){
        rows.push(["fluid","Wind torque","τ = ½ρAV²R Cₚ cos³ β / λ₀"],["solid","Shaft dynamics","J dω/dt = τ − b(V)ω"],["solid","Wind power","P = τω"]);
      }else if(model.analysis?.kind==="pmDrive"){
        rows.push(["equations","Motor torque","τ = 3pψ Iq / 2"],["solid","Shaft dynamics","J dω/dt = max(τ − τₗ, 0) − bω"],["heat","Winding loss","Q = 3 I²ᵣₘₛ R"],["solid","Rotating frame","∇·σ + ρ ω² r eᵣ = 0"]);
      }else if (isRotating(model.analysis)) {
        const gas=gasOptions(model.analysis);
        if(gas?.vaneAngle!==undefined) rows.push(["fluid","Stator potential flow","∇²φ = 0, u = ∇φ"]);
        rows.push(["solid","Rotating frame","∇·σ + ρ ω² r eᵣ = 0"]);
        if (gas) rows.push(["solid","Gas torque","τ = ∫ r (Vθ − ωr) dṁ"]);
        if (gas && !gas.prescribeSpeed) rows.push(["solid","Shaft dynamics","I dω/dt = τ − bω"]);
      }
      else if (model.analysis?.kind === "modes") rows.push(["solid","Normal modes","Kφ = ω²Mφ, f = ω/(2π)"]);
      else if (model.solid?.freestanding) rows.push(["solid","Freestanding elasticity","∇·σ + f = 0, ε = sym ∇u"]);
      else rows.push(["solid",physics.solid,"Div P = 0, F = I + ∇u"]);
    }
    if (current) rows.push(ac ? ["current", "AC conduction", "∇·[(σ + ωε tan δ + iωε)∇V] = 0"] : ["current", "DC conduction", "∇·(σ∇V) = 0"]);
    if (electrostatic) rows.push(["static", "Electrostatics", "∇·(ε∇V) = 0"]);
    if (optical) {
      const response =
        model.format === 2
          ? [
              ...composition?.laws.map((law,i)=>law.indexGain && "u"+(i+1)) ?? [],
              heat && model.coupling?.thermal !== false && "T",
              !composition && (electrostatic || current) && model.coupling?.pockels !== false && "Eₛ",
            ].filter(Boolean)
          : feedback ? (feedback.expansion === undefined ? ["T"] : ["T", "∇·u"]) : [];
      const permittivity = response.length ? "εᵣ(" + response.join(", ") + ")" : "εᵣ";
      rows.push([
        "wave",
        model.format === 2 ? "Optical modes" : physics[model.physics],
        "∇×∇×E = k₀² " + permittivity + " E",
      ]);
    }
    if (model.format===3 && model.turbofan) {
      rows.push(["heat", "Steady conduction", "−∇·(k∇T) = 0"]);
      rows.push(["equations", "Heat into the metal", "qᵢₙ = h(Tfluid − T)"]);
    } else if (heat)
      rows.push(["heat", "Heat transfer", ((model.transient || composition?.duration) && !absorption ? "ρc ∂T/∂t " : "") + "−∇·(k∇T) = Q" + (joule ? ac ? " + ½(σ + ωε tan δ)|∇V|²" : " + σ|∇V|²" : absorption ? "abs" : "") +
        (composition ? " + Qabs" + composition.laws.map((law,i)=>law.returnGain ? " + b"+(i+1)+"u"+(i+1) : "").join("") : "")]);
    if (composition) {
      if (composition.mechanics) rows.push(["equations", "Plane strain", "∇·σ = 0, εzz = 0, εₜₕ = α(T − T₀)I"]);
      if (composition.motion !== "fixed") rows.push(["equations", "Optical geometry", "x = X + d"]);
      composition.laws.forEach((_,i)=>rows.push(["equations", "Auxiliary field u"+(i+1),
        (composition.duration ? "C ∂u/∂t " : "") + "−∇·(k∇u) + r u = S + g ΔT"]));
    }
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

export function ModelEquations({ model, editor, children }: { model: Project | Volume; editor?: Editor; children?: React.ReactNode }) {
  const [choosing, choose] = useState(false);
  if(model.format===2 && model.flow) {
    const flow = <section className="governing active-fields" aria-label="Governing equations"><div>
    <PhysicsMark kind="flow"/>{model.flow.wake ? <span><small>Unsteady wake · Smagorinsky</small>νₜ = (Cₛ Δ)² |S|</span> : model.flow.turbulent ? <span><small>Turbulent mean flow · {model.flow.turbulence==="sst"?"k–ω SST":"Cess"}</small>∂ᵧ[(μ + μₜ) ∂ᵧU] = ∂ₓp</span> : <span><small>{model.flow.depth?"3D flow · Midplane":"Fluid flow"}</small>∇ · u = 0<br/>{!!model.flow.steps && "ρ ∂u/∂t + "}ρ(u · ∇)u = −∇p + {model.flow.closure && model.flow.closure!=="newtonian"?"∇ · (2μₑ S)":"μ∇²u"}</span>}
    {model.flow.turbulent && model.flow.wallHeating && <span><small>Wall heating</small>ρ cₚ U ∂ₓT = ∂ᵧ(kₑ ∂ᵧT)</span>}
    {editor?.dimension===2 && <button aria-label="Remove fluid flow" onClick={()=>editor.toggle("flow")}><X/></button>}
  </div></section>;
    return editor ? <InspectorCard title="Active physics" tone="field">{flow}</InspectorCard> : flow;
  }
  const rows = equationRows(model);
  if (!editor && !rows.length) return null;
  const singleField = !editor && rows.length === 1 && rows[0][1] === physicsMarks[rows[0][0]][1];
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
  const equations = (
    <section className="governing" aria-label="Governing equations">
      {rows.map(([kind, name, formula], i) => (
        <div key={i}>
          <small>{singleField ? quantities[kind] : name}
            {editor && !singleField && quantities[kind] && " · " + quantities[kind]}
          </small>
          {formula}
        </div>
      ))}
    </section>
  );
  if (!editor) return equations;

  // Only directly selected fields belong above the switches. Couplings can
  // add equations or change their length without moving the control in use.
  const selected = rows.filter(([kind]) =>
    kind !== "equations" && kind !== "joule" &&
    !(model.format === 3 && model.physics === "scattering" && kind === "heat")
  );
  const fixed = model.format === 3 && !!fittedDomain(model);
  const showChoices = !fixed && (choosing || rows.length === 0);
  return (
    <>
      <InspectorCard title={model.equations ? "Custom equations" : "Active physics"} tone="field">
        {model.equations ? equations : (
          <section className="active-fields selected-fields" aria-label="Selected fields">
            {!rows.length && <p>Choose a field to start the model.</p>}
            {selected.map(([kind, name]) => (
              <div key={kind}>
                <PhysicsMark kind={kind}/>
                <span><small>{name}</small><em>{quantities[kind]}</em></span>
                {editor.dimension === 2 && (kind === "heat" || kind === "current" || kind === "static" || kind === "wave") && (
                  <button type="button" aria-label={"Remove " + name}
                    data-help={"Remove " + name + " and its connections from this model."}
                    onClick={() => editor.toggle(kind)}>
                    <X/>
                  </button>
                )}
              </div>
            ))}
          </section>
        )}
        <section className="physics-actions">
          {!model.equations && rows.length > 0 && (
            <button type="button" className="choose-physics" disabled={fixed} aria-expanded={showChoices}
              aria-label={editor.dimension === 3 ? "Change physics" : "Add or replace physics"}
              onClick={() => choose(!choosing)}>
              {editor.dimension === 3 ? <ArrowLeftRight/> : <Plus/>}
              {editor.dimension === 3 ? "Change physics" : "Add or replace"}
            </button>
          )}
          <button type="button" disabled={fixed} data-help="Define up to four coupled scalar fields and their boundary conditions."
            aria-label={model.equations ? "Edit equations" : "Custom equations…"} onClick={editor.custom}>
            {model.equations && <SquareFunction/>}
            {model.equations ? "Edit equations" : "Custom equations…"}
          </button>
          {showChoices && !model.equations && (
            <div role="group" aria-label="Available physics">
              {editor.dimension === 2 && additions.length > 0 && <h3>Add physics</h3>}
              {editor.dimension===2 && <button aria-label="Fluid flow" data-help="Switch to a fluid channel. Existing shapes become solid obstacles." onClick={()=>{choose(false);editor.toggle("flow")}}><PhysicsMark kind="flow"/><span>Fluid flow<small>Velocity and pressure · replaces current physics</small></span></button>}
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
                    onClick={() => { editor.toggle(replacement); choose(false); }}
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
        </section>
      </InspectorCard>
      {children}
      {!model.equations && rows.length > 0 && (
        <InspectorCard title="Governing equations" expanded={false} className="model-equations">{equations}</InspectorCard>
      )}
    </>
  );
}
