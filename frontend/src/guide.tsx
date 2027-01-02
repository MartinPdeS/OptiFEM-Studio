import {engineeringChoices} from "./engineeringModel";
import {physicsPlan} from "./physicsPlan";
import { analyses } from "./physicsRegistry";
import { equationRows } from "./physicsEquations";
import { transfers } from "../../optifem_studio/physics.json";
import { SegmentedControl } from "./StudioControls";
import { InspectorCard } from "./InspectorCard";
import type { Project } from "./model";
import { useState } from "react";
import { Plus, ArrowLeftRight, X, SquareFunction } from "lucide-react";
import { PhysicsMark, physicsMarks } from "./modes";
import { fittedDomain, physics, activePhysics, physicsChoices, type PhysicsChoice, type Volume } from "./solid";

type Field = Exclude<Volume["physics"], "joule" | "scattering" | "fluid" | "solid">;
type Editor = { replaceModel?:(value:string)=>void; coupled:()=>void; custom: () => void } & (
  | { dimension: 2; toggle: (kind: Field | "flow") => void }
  | { dimension: 3; select: (kind: PhysicsChoice) => void }
);
const quantities: Partial<Record<keyof typeof physicsMarks, string>> = {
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

export function ModelEquations({ model, editor, children }: {
  model: Project | Volume;
  editor?: Editor;
  children?: React.ReactNode;
}) {
  const [choosing, choose] = useState(false);
  const [query,search] = useState("");
  const rows = equationRows(model);
  const additional = model.fieldSystem ? physicsPlan(model).equations.slice(rows.length) : [];
  const flow = model.format === 2 && !!model.flow;
  const preset = model.format === 2 && !!model.analysis;
  const description = model.analysis && analyses[model.analysis.kind].description;
  if (!editor && !rows.length) return null;
  const singleField = !editor && rows.length === 1 && rows[0][1] === physicsMarks[rows[0][0]][1];
  const choices: PhysicsChoice[] = ["heat", "static", "current", "joule", "electrothermal", "wave", "scattering"];
  if(model.format===3) choices.push("fluid","solid");
  const domain = model.format === 3 ? fittedDomain(model) : undefined;
  const options = choices.filter((kind) =>
    model.format === 3
      ? (domain ? domain.studies?.includes(kind) && kind !== model.physics : kind !== activePhysics(model))
      : kind !== "joule" && kind !== "electrothermal" && kind !== "scattering" && !rows.some(([key]) => key === kind),
  );
  const electric = model.format === 2 ? model.physics.electric : "off";
  const replacement = electric === "current" ? "static" : electric === "static" ? "current" : null;
  const additions = options.filter((kind) => kind !== replacement);
  const composed=rows.some(row=>row[3]!==undefined);
  const equations = (
    <section className="governing" aria-label="Governing equations">
      {rows.map(([kind, name, formula], i) => (
        <div key={i}>
          <small>{singleField ? quantities[kind] || name : name}
            {editor && !composed && !singleField && quantities[kind] && " · " + quantities[kind]}
          </small>
          {formula}
        </div>
      ))}
      {additional.map(({field,formula})=><div key={field}><small>{field}</small>{formula}</div>)}
    </section>
  );
  if (!editor) return equations;

  // Only directly selected fields belong above the switches. Couplings can
  // add equations or change their length without moving the control in use.
  const selected = model.equations || preset ? rows : rows.filter(([kind]) =>
    (kind !== "equations" || (model.format===3 && !!model.analysis)) && kind !== "joule" &&
    !(model.format === 3 && model.physics === "scattering" && kind === "heat")
  );
  const fixed = preset || flow || (!!domain && !domain.studies);
  const library=editor.replaceModel ? engineeringChoices(model) : undefined;
  const showChoices = choosing || rows.length === 0;
  const changeOnly=editor.dimension===3 || preset;
  const term=query.trim().toLowerCase();
  const matches=library && [...library.groups].map(([family,items])=>({
    family,items:items.filter(item=>item.id!==model.analysis?.kind && (family+" "+item.title).toLowerCase().includes(term))
  })).filter(group=>group.items.length);
  const replace=(value:string)=>{
    editor.replaceModel?.(value);
    search("");
    choose(false);
  };
  const actions = (
    <section className="physics-actions">
      {!model.equations && rows.length > 0 && (
        <button type="button" className="choose-physics" aria-expanded={showChoices}
          data-help={domain?.engineeringScale ? "Scattering uses the optical replica. Flow, mechanics and heat use a 10,000× larger lab replica." : domain?.studies ? "Keep the mesh and switch the equations. Returning to solid mechanics restores the drive. Check the material properties for each new field." : undefined}
          aria-label={changeOnly ? "Change physics" : "Add or replace physics"}
          onClick={() => {search("");choose(!choosing)}}>
          {changeOnly ? <ArrowLeftRight/> : <Plus/>}
          {changeOnly ? "Change physics" : "Add or replace"}
        </button>
      )}
      {showChoices && !model.equations && (
        <div role="group" aria-label="Available physics">
          {library && <details className="engineering-library" open={!!model.analysis}>
            <summary data-help="Choose a compatible set of equations for this geometry. Selecting a model replaces the active physics.">Engineering models</summary>
            {model.analysis && <button type="button" data-model="standard"
              data-help="Remove this engineering model and return to standard physics on this geometry."
              onClick={()=>replace("standard")}>{library.standard}<ArrowLeftRight/></button>}
            {library.groups.size>1&&<input type="search" aria-label="Search engineering models" placeholder="Search models"
              value={query} onChange={event=>search(event.target.value)}/>}
            <div className="engineering-options">
              {matches?.map(({family,items})=><div key={family}>
                <h3>{family}</h3>
                {items.map(item=><button type="button" key={item.id} data-model={item.id}
                  data-help={item.description+" Select to replace the active physics."}
                  onClick={()=>replace(item.id)}>{item.title}<ArrowLeftRight/></button>)}
              </div>)}
              {term&&!matches?.length&&<small>No matching models</small>}
            </div>
          </details>}
          {!fixed && <>
          {domain?.engineeringScale && <small>Scattering uses the optical replica. Other studies use a 10,000× larger lab replica.</small>}
          {editor.dimension === 2 && additions.length > 0 && <h3>Add physics</h3>}
          {editor.dimension===2 && <button aria-label="Fluid flow" data-help="Switch to a fluid channel. Existing shapes become solid obstacles." onClick={()=>{choose(false);editor.toggle("flow")}}><PhysicsMark kind="flow"/><span>Fluid flow<small>Velocity and pressure · replaces current physics</small></span></button>}
          {additions.map((kind) => {
            const label = model.format === 2 && kind === "wave" ? "Optical modes" : physicsChoices[kind];
            return (
              <button
                key={kind}
                aria-label={label}
                onClick={(event) => {
                  if (editor.dimension === 3) {
                    // The replacement model starts at the top, even if its choice was below the fold.
                    const panel = event.currentTarget.closest(".inspector-scroll");
                    if (panel) panel.scrollTop = 0;
                    editor.select(kind);
                  } else if (kind !== "fluid" && kind !== "solid" && kind !== "joule" && kind !== "electrothermal" && kind !== "scattering")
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
                    kind !== "scattering" && <small>{kind === "solid" ? domain?.engineeringScale ? "Wing loads, airflow deformation and vibration modes" : "Displacement, rotating machinery and surface loads" :
                      kind === "fluid" ? domain?.engineeringScale ? "Airflow, pressure, drag and lift" : "Velocity, pressure and wall coupling" : quantities[kind]}</small>}
                  {model.format === 3 && kind === "joule" && (
                    <small>{domain?.studies ? "DC conduction and heat transfer" : "Fixed resistivity"}</small>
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
          </>}
        </div>
      )}
    </section>
  );
  return (
    <>
      <InspectorCard title="Active physics" help={rows.length ? description : "Choose a field to start the model."}
        status={String(selected.length)} tone="field">
        {model.analysis&&<div className="active-model" data-analysis={model.analysis.kind} data-help={description}>
          {analyses[model.analysis.kind].title}
        </div>}
        <section className="active-fields selected-fields" aria-label="Selected fields">
          {selected.map(([kind, name, formula, step]) => {
            const transfer=step && transfers[step as keyof typeof transfers];
            return (
              <div key={kind+name}>
                <details className="calculation">
                  <summary><PhysicsMark kind={flow && kind==="fluid" ? "flow" : kind}/><span>{name}
                    {transfer ? <small>{transfer[0]} → {transfer[1]} · {transfer[2]}</small>
                      : !composed && quantities[kind] && <small>{quantities[kind]}</small>}
                  </span></summary>
                  <div className="calculation-formula">{formula}</div>
                </details>
                {flow && kind === "fluid" && editor.dimension === 2 && (
                  <button aria-label="Remove fluid flow" onClick={() => editor.toggle("flow")}><X/></button>
                )}
                {!fixed && editor.dimension === 2 && (kind === "heat" || kind === "current" || kind === "static" || kind === "wave") && (
                  <button type="button" aria-label={"Remove " + name}
                    data-help={"Remove " + name + " and its connections from this model."}
                    onClick={() => editor.toggle(kind)}>
                    <X/>
                  </button>
                )}
              </div>
            );
          })}
        </section>
        {(!fixed || library) && !model.equations && actions}
      </InspectorCard>
      {children}
      {(rows.length>0 || model.fieldSystem) && <InspectorCard title="Coupled fields" expanded={!!model.fieldSystem} status={model.fieldSystem?String(model.fieldSystem.stages.flat().length):undefined}
        help="Keep the current physics and solve additional equations driven by its final fields. Choose an input before solving. Search by field, unit or vector availability.">
        {model.fieldSystem?.stages.flat().map(row=><div key={row.name} className="eq-title">
          <small>{row.inputs?.map(p=>p.field).join(" + ")||"Coupled system"} → {row.name} · {row.unit}</small>
        </div>)}
        <div className="physics-actions">
          <button type="button" className="choose-physics" onClick={editor.coupled}>
            <SquareFunction/>{model.fieldSystem?"Edit coupled fields":"Connect fields"}
          </button>
        </div>
      </InspectorCard>}
      {!model.equations && rows.length > 0 && (
        <InspectorCard title="Governing equations" expanded={false} className="model-equations">{equations}</InspectorCard>
      )}
      {!flow && !preset && (!domain || model.equations) && (
        <InspectorCard title="Custom equations" className="custom-equations" expanded={!!model.equations}
          help="Define up to eight coupled scalar fields, their coefficients and boundary conditions.">
          {model.equations && equations}
          <div className="physics-actions">
            <button type="button" className="choose-physics" onClick={editor.custom} disabled={fixed}>
              <SquareFunction/>{model.equations ? "Edit equations" : "Create equations"}
            </button>
          </div>
        </InspectorCard>
      )}
    </>
  );
}
