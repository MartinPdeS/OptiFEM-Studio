import { FieldGraph } from "./FieldGraph";
import studyLimits from "../../optifem_studio/limits.json";
import { decimalInput, decimalValue } from "./decimal";
import { Options } from "./options";
import { useState } from "react";
import type {Source, FieldInput} from "./fieldSystem";
type Coefficients = { diffusion: number; reaction: number; source: number };
export type Equation = Coefficients & {
  inputs?:FieldInput[];
  gradients?:Record<string,number[][]>;
  coefficientUnits?:Record<"source"|"diffusion"|"reaction"|"storage"|"drift",string>;
  iteration?: {refined?:string[];method:"anderson"|"segregated"|"newton_krylov";iterations:number;tolerance:number;relaxation:number};
  evolution?: { duration:number; steps:number };
  storage?:number;
  expression?:string;
  rate?:number;
  initial?:number;
  name: string;
  unit: string;
  regions: Record<string, Coefficients & {coupling?:number[]}>;
  drift: number[];
  coupling: number[];
  faces: { kind: "fixed" | "flux" | "exchange"; transfer?:number; value: number }[];
};
export function equation(d: number, n: number): Equation {
  return {
    name: ["u", "v", "w", "s"][n - 1] ?? "u" + n,
    unit: "1",
    diffusion: 1,
    reaction: 0,
    source: 0,
    drift: Array(d).fill(0),
    coupling: Array(n).fill(0),
    regions: {},
    faces: Array.from({ length: 2 * d }, (_, i) => ({ kind: i < 2 ? "fixed" : "flux", value: i === 1 ? 1 : 0 })),
  };
}
export function checkEquations(rows: Equation[], dimension: number) {
  if (!Array.isArray(rows) || !rows.length || rows.length > studyLimits.equationMax || new Set(rows.map((r) => r.name)).size !== rows.length)
    throw Error(`Use 1–${studyLimits.equationMax} unique variable names.`);
  const time=rows[0].evolution;
  const settings=rows[0].iteration;
  if(settings?.refined && (!Array.isArray(settings.refined)||settings.refined.some(name=>!rows.some(r=>r.name===name))))
    throw Error("Choose existing fields for refinement.");
  if(rows.slice(1).some(r=>r.iteration) || (settings && (rows.length<2 || rows.some(r=>r.expression) ||
    !["anderson","segregated","newton_krylov"].includes(settings.method) || !Number.isInteger(settings.iterations) ||
    !(settings.iterations>=1 && settings.iterations<=200 && settings.tolerance>=1e-12 && settings.tolerance<=1e-3 &&
      settings.relaxation>=.01 && settings.relaxation<=1))))
    throw Error("Use linear fields with 1–200 iterations, tolerance 1e-12 to 1e-3 and relaxation 0.01 to 1.");
  if(time && (!(time.duration>=1e-15 && time.duration<=1e12) || !Number.isInteger(time.steps) || time.steps<1 || time.steps>200))
    throw Error("Set a positive duration and 1–200 time steps.");
  for (const [index, row] of rows.entries()) {
    for(const [name,matrix] of Object.entries(row.gradients??{})){
      if(!rows.some(r=>r.name===name)||!Array.isArray(matrix)||matrix.length!==dimension||
        matrix.some(axis=>!Array.isArray(axis)||axis.length!==dimension||axis.some(v=>!Number.isFinite(v))))
        throw Error("Check the gradient matrix for "+name+".");
    }
    if((index>0 && row.evolution) || (time && (!(Number.isFinite(row.storage??1) && (row.storage??1)>0) || !Number.isFinite(row.initial??0)))) throw Error("Set positive storage and a finite initial value.");
    if(rows.some(r=>r.expression) && (row.unit!=="1" || !Number.isFinite(row.rate??1)|| !Number.isFinite(row.initial??0)||typeof (row.expression??"")!=="string"||(row.expression?.length??0)>200))
      throw Error("Use unit 1 for all nonlinear fields and enter finite rates.");
    if (typeof row.name !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(row.name) || typeof row.unit !== "string")
      throw Error("Use a letter first, then letters, numbers or underscores.");
    if (
      row.faces.length !== dimension * 2 ||
      row.drift.length !== dimension ||
      row.coupling.length !== rows.length ||
      row.coupling[index] !== 0 ||
      ![...row.drift, ...row.coupling].every(Number.isFinite)
    )
      throw Error("Check coefficient dimensions.");
    for (const region of Object.values(row.regions)) {
      const links=region.coupling;
      if(links!==undefined && (!Array.isArray(links) || links.length!==rows.length || links[index]!==0 || !links.every(Number.isFinite)))
        throw Error("Check regional coupling dimensions and diagonal.");
    }
    for (const c of [row, ...Object.values(row.regions)])
      if (![c.diffusion, c.reaction, c.source].every(Number.isFinite) || c.diffusion <= 0)
        throw Error("Use positive diffusion and finite SI coefficients.");
    for (const [i, f] of row.faces.entries()) {
      if (!["fixed", "flux", "exchange"].includes(f.kind) || !Number.isFinite(f.value)) throw Error("Enter finite boundary data.");
      if(f.kind==="exchange" && !(Number.isFinite(f.transfer) && (f.transfer??0)>0)) throw Error("Set a positive exchange coefficient.");
      if (
        f.kind === "fixed" &&
        row.faces.some((g, j) => g.kind === "fixed" && g.value !== f.value && Math.floor(i / 2) !== Math.floor(j / 2))
      )
        throw Error("Conflicting fixed values at a shared corner.");
    }
    if (
      !time && !row.faces.some((f) => f.kind !== "flux") &&
      !row.reaction &&
      !row.coupling.some(Boolean) && !Object.values(row.regions).some(r=>r.coupling?.some(Boolean)) &&
      !Object.values(row.regions).some((c) => c.reaction)
    )
      throw Error("Add a reference value or reaction to avoid a constant nullspace.");
  }
}
export function Equations({
  initial,
  sources,velocityFields,
  timed,
  dimension,
  regions,
  apply,
}: {
  initial?: Equation[];
  sources?: Source[];
  velocityFields?: string[];
  timed?: boolean;
  dimension: number;
  regions: string[];
  apply: (rows?: Equation[]) => void;
}) {
  const [rows, set] = useState<Equation[]>(initial ?? [equation(dimension, 1)]),
    [index, select] = useState(0),
    [area, choose] = useState(""),
    [error, fail] = useState("");
  const row = rows[index];
  const time=rows[0].evolution;
  const [revision,refresh]=useState(0);
  const [template,preset]=useState("diffusion");
  const [link,connect]=useState<number>();
  const [side,highlight]=useState(0);
  const change = (fn: (r: Equation) => void) => {
    const copy = structuredClone(rows);
    fn(copy[index]);
    const settings=copy[0].iteration;
    if(settings?.refined && copy[index].name!==row.name)
      settings.refined=settings.refined.map(name=>name===row.name?copy[index].name:name);
    if(copy[index].name!==row.name)for(const r of copy){
      if(r.gradients && Object.hasOwn(r.gradients,row.name)){
        const tensor=r.gradients[row.name];
        delete r.gradients[row.name];
        r.gradients[copy[index].name]=tensor;
      }
    }
    if(copy.some(r=>r.expression))delete copy[0].iteration;
    set(copy);
    fail("");
  };
  const c = row.regions[area] ?? row;
  const coefficients = row.regions[area]?.coupling ?? row.coupling;
  function setLink(other:number,value:number){
    change(r=>{
      if(!area){r.coupling[other]=value;return}
      const material=r.regions[area]??={diffusion:r.diffusion,reaction:r.reaction,source:r.source};
      (material.coupling??=[...r.coupling])[other]=value;
    });
  }
  const directions = ["−X", "+X", "−Y", "+Y", "−Z", "+Z"];
  const number = (label: string, value: number, edit: (v: number) => void) => (
    <label key={label}>
      {label}
      <input {...decimalInput} required defaultValue={value} onChange={(e) => edit(decimalValue(e.target.value))} />
    </label>
  );
  const formula=<div className="formula">
        {(time||timed) && "∫ t c ∂"+row.name+"/∂t + "}∫ D ∇t·∇{row.name} {Object.keys(row.gradients??{}).map(name=>" + ∫ ∇t·G_"+name+" ∇"+name)} + t (b·∇{row.name} + a {row.name}{" "}
        {rows.map((other, j) => (j !== index && coefficients[j] ? (coefficients[j]<0?" − ":" + ") + Math.abs(coefficients[j]) + " " + other.name : ""))}) =
        ∫ t f {row.inputs?.filter(p=>!p.effect||p.effect==="source").map(p=>" + ∫ t "+p.gain+" ("+p.field+" − "+p.reference+")")} {row.expression && " + ∫ t ("+row.expression+")"} + ∮ t g {row.faces.some(f=>f.kind==="exchange") && " + ∮ t h (ambient − "+row.name+")"}
      </div>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        try {
          checkEquations(rows, dimension);
          apply(rows);
        } catch (err) {
          fail((err as Error).message);
        }
      }}
    >
      {sources && <section className="physics-builder" aria-label="Source inputs">
        <div className="eq-title" data-help="Add gain × (field − reference) to the selected term. Use the field unit for the reference. Velocity uses the vector converted to m/s. Model inputs use final values. Earlier stages supply the current time step.">
          <strong>Sources → {row.name}</strong>
          <button type="button" disabled={!sources.length||(row.inputs?.length??0)>=studyLimits.equationMax}
            onClick={()=>change(r=>(r.inputs??=[]).push({...sources[0],gain:1,reference:0}))}>Add source</button>
        </div>
        {row.inputs?.map((port,j)=>{
          const current=sources.findIndex(s=>s.from===port.from&&s.field===port.field&&s.unit===port.unit);
          return <div key={index+"-"+j+"-"+port.from+"-"+port.field+"-"+port.unit+"-"+row.inputs!.length}>
            <div className="eq-start">
              <select aria-label={"Source field "+(j+1)} value={current} required onChange={event=>{
                const next=sources[Number(event.target.value)];
                change(r=>{
                  if(r.unit===port.unit && r.inputs?.length===1)r.unit=next.unit;
                  r.inputs![j]={...next,gain:1,reference:0};
                });
              }}>
                {current<0 && <option value={-1} disabled>{port.field} · missing</option>}
                {sources.map((s,k)=><option key={k} value={k}>{s.field} · {s.unit} · {s.from}</option>)}
              </select>
              <button type="button" onClick={()=>change(r=>r.inputs!.splice(j,1))}>Remove source</button>
            </div>
            <label>Apply to
              <select aria-label={"Input effect "+(j+1)} value={port.effect??"source"} onChange={event=>change(r=>{
                const input=r.inputs![j];
                input.effect=event.target.value as FieldInput["effect"];
                if(input.effect==="velocity")input.reference=0;
              })}>
                <option value="source">Volume source f</option>
                <option value="diffusion">Diffusion D</option>
                <option value="reaction">Reaction a</option>
                {port.from==="model"&&velocityFields?.includes(port.field)&&<option value="velocity">Velocity b · vector</option>}
              </select>
            </label>
            {number("Gain "+(j+1)+(port.effect==="velocity"?" · multiplier":" · "+(port.effect??"source")+" / "+port.unit),port.gain,v=>change(r=>r.inputs![j].gain=v))}
            {port.effect!=="velocity" && number("Reference "+(j+1)+" · "+port.unit,port.reference,v=>change(r=>r.inputs![j].reference=v))}
          </div>;
        })}
      </section>}
      {!sources && <section className="physics-builder" aria-label="Equation design">
        <div className="eq-title"><strong>{dimension}D · Scalar fields</strong><small>SI coefficients</small></div>
        {!sources && <><div className="eq-start">
          <select aria-label="Physics template" value={template} onChange={e=>preset(e.target.value)}>
            <option value="diffusion">Diffusion across a slab</option>
            <option value="thermal">Heat loss to ambient</option>
            <option value="transport">Drift and decay</option>
            <option value="coolant">Solid–coolant heat exchange</option>
            <option value="transfer">Two-field exchange</option>
          </select>
          <button type="button" onClick={()=>{
            const u=equation(dimension,1);
            const next=[u];
            if(template==="thermal"){
              u.name="T"; u.unit="K"; u.diffusion=1.4; u.faces[0].value=350;
              u.faces[1]={kind:"exchange",value:293.15,transfer:1e6};
            }else if(template==="transport"){
              u.diffusion=1e-9; u.reaction=1000; u.drift[0]=.001;
              u.faces[0].value=1; u.faces[1]={kind:"flux",value:0};
            }else if(template==="coolant"){
              u.name="Solid";u.unit="K";u.diffusion=150;u.reaction=1e12;u.source=2e13;u.coupling=[0,-1e12];
              u.faces.forEach(f=>{f.kind="flux";f.value=0});
              const fluid=structuredClone(u);
              fluid.name="Coolant";fluid.diffusion=.6;fluid.source=0;fluid.coupling=[-1e12,0];
              fluid.faces[0]={kind:"fixed",value:300};
              next.push(fluid);
            }else if(template==="transfer"){
              u.diffusion=1e-9; u.reaction=1000; u.coupling=[0,-1000];
              u.faces.forEach(f=>{f.kind="flux";f.value=0});
              next.push({...structuredClone(u),name:"v",coupling:[-1000,0],initial:0});
              u.initial=1; u.evolution={duration:.001,steps:40};
            }
            set(next); select(0);choose("");connect(undefined);refresh(revision+1);fail("");
          }}>Replace draft</button>
        </div>
        <Options label="Time model" value={time?"time":"steady"} onPick={v=>{
          const next=structuredClone(rows);
          if(v==="time"){next[0].evolution={duration:.001,steps:20};} else delete next[0].evolution;
          set(next);fail("");
        }}><option value="steady">Steady</option><option value="time">Transient</option></Options>
        </>}
        {time && <div key={revision}>
          {number("Duration (s)",time.duration,v=>{const next=structuredClone(rows);next[0].evolution!.duration=v;set(next)})}
          {number("Time steps",time.steps,v=>{const next=structuredClone(rows);next[0].evolution!.steps=v;set(next)})}
          <small>Backward Euler · Δt = {(time.duration/time.steps).toPrecision(4)} s · Results show the final fields</small>
        </div>}
      </section>}
      {(!sources||rows.length>1) && <section className="physics-builder" aria-label="Field connections">
        <div className="eq-title"><strong>Field connections</strong><small>Input → equation</small></div>
        {rows.length>1 && <FieldGraph shared={!!sources} key={rows.length+"-"+area+"-"+template} rows={rows} area={area} target={index} source={link}
          edit={(i,j)=>{select(i);connect(j)}} update={next=>{set(next);refresh(r=>r+1);fail("")}}/>}
        {rows.length>1 && <details>
          <summary>Linear coupling matrix</summary>
          <small>Rows are receiving equations. Columns are input fields. The diagonal is the reaction coefficient.</small>
          <table><thead><tr><th>Field</th>{rows.map((r,j)=><th key={j}>{r.name}</th>)}</tr></thead>
          <tbody>{rows.map((r,i)=><tr key={i}><th>{r.name}</th>{rows.map((source,j)=><td key={j}>
            {i===j ? (r.regions[area]??r).reaction :
              <button type="button" aria-label={"Edit "+source.name+" input to "+r.name}
                onClick={()=>{select(i);connect(j)}}>{(r.regions[area]?.coupling??r.coupling)[j]}</button>}
          </td>)}</tr>)}</tbody></table>
        </details>}
        <small>{area ? "Region · "+regions[+area] : "Default coefficients"} · {rows.length} fields</small>
        {link!==undefined && rows[link] && index!==link && <div key={index+"-"+link+"-"+area+"-"+revision}>
          {number("Linear coefficient · "+rows[link].name+" → "+row.name,coefficients[link],v=>setLink(link,v))}
          {coefficients[link]!==0 && <button type="button" onClick={()=>{setLink(link,0);connect(undefined)}}>Remove connection</button>}
          <small>Negative feeds this equation. Zero removes the linear connection.</small>
        </div>}
      </section>}
      {!sources && formula}
      <div className="tools">
        {rows.map((r, i) => (
          <button
            type="button"
            key={i}
            aria-pressed={i === index}
            onClick={() => {
              connect(undefined); select(i);
              choose("");
            }}
          >
            {r.name || "?"}
          </button>
        ))}
        <button
          type="button"
          disabled={rows.length >= studyLimits.equationMax}
          onClick={() => {
            const copy=structuredClone(rows);
            for(const r of copy){
              r.coupling.push(0);
              for(const region of Object.values(r.regions))region.coupling?.push(0);
            }
            set([...copy,equation(dimension, rows.length + 1)]);
            connect(undefined); select(rows.length);
            choose("");
          }}
        >
          + Field
        </button>
        <button
          type="button"
          disabled={rows.length === 1}
          onClick={() => {
            connect(undefined);
            const copy=structuredClone(rows);
            const settings=copy[0].iteration;
            if(settings?.refined)settings.refined=settings.refined.filter(name=>name!==row.name);
            for(const r of copy)if(r.gradients)delete r.gradients[row.name];
            if(copy.length===2)delete copy[0].iteration;
            else if(index===0 && copy[0].iteration)copy[1].iteration=copy[0].iteration;
            for(const r of copy)for(const region of Object.values(r.regions))region.coupling?.splice(index,1);
            set(
              copy
                .filter((_, i) => i !== index)
                .map((r,j) => ({ ...r, ...(j===0 && time ? {evolution:time}:{}), coupling: r.coupling.filter((_, i) => i !== index) })),
            );
            select(0);
            choose("");
          }}
        >
          Remove
        </button>
      </div>
      <div key={revision+"-"+index + "-" + rows.length+"-"+(link??"")}>
        {!sources&&<h4>Field definition</h4>}
        {(time||timed) && <>
          {number("Storage c",row.storage??1,v=>change(r=>r.storage=v))}
          {number("Initial value",row.initial??0,v=>change(r=>r.initial=v))}
        </>}
        <label>
          Variable
          <input required value={row.name} onChange={(e) => change((r) => (r.name = e.target.value))} />
        </label>
        <label>
          Unit
          <input value={row.unit} onChange={(e) => change((r) => (r.unit = e.target.value))} />
        </label>
        <details className="stage-options" open={!sources||undefined}>
          <summary>Coefficients &amp; materials</summary>
        <Options label="Material" caption="Material" value={area} onPick={(nextValue) => choose(nextValue)}>
          <option value="">All regions</option>
          {regions.map((name, i) => (
            <option key={i} value={i}>
              {name}
              {row.regions[i] ? " •" : ""}
            </option>
          ))}
        </Options>
        <div key={area + !!row.regions[area]}>
          {(["diffusion", "reaction", "source"] as const).map((key, i) =>
            number(["D · diffusion", "a · reaction", "f · source"][i], c[key], (v) =>
              change((r) => {
                const target = area
                  ? (r.regions[area] ??= { diffusion: r.diffusion, reaction: r.reaction, source: r.source })
                  : r;
                target[key] = v;
              }),
            ),
          )}
        </div>
        {Object.keys(row.regions).some((key) => +key >= regions.length) && (
          <button
            type="button"
            onClick={() =>
              change((r) => {
                for (const key of Object.keys(r.regions)) if (+key >= regions.length) delete r.regions[key];
              })
            }
          >
            Remove missing region overrides
          </button>
        )}
        {row.regions[area] && (
          <button type="button" onClick={() => {change((r) => delete r.regions[area]);refresh(revision+1)}}>
            Clear override
          </button>
        )}
        <h4>Transport and coupling</h4>
        {row.drift.map((v, i) => number("Drift b" + "xyz"[i], v, (x) => change((r) => (r.drift[i] = x))))}
        <div key={area+"-"+revision}>
        {rows.map(
          (other, i) =>
            i !== index && i !== link &&
            number("Coefficient of " + other.name, coefficients[i], (x) => setLink(i,x)),
        )}
        </div>
        {area && rows.length>1 && <small>Editing a regional coefficient copies the current input row for this material. Other regions keep their defaults.</small>}
        {row.regions[area]?.coupling && <button type="button" onClick={()=>{change(r=>delete r.regions[area].coupling);refresh(revision+1)}}>Inherit default connections</button>}
        </details>
        <details className="stage-options" open={!sources||undefined}>
        <summary>Boundary conditions{sources&&row.faces.every(f=>f.kind==="flux"&&!f.value)?" · Zero flux":""}</summary>
        <div className="eq-domain" aria-label="Boundary map">
          {row.faces.map((f,i)=><button type="button" key={i} aria-pressed={i===side}
            onClick={()=>{highlight(i);document.querySelector<HTMLSelectElement>("#eq-side-"+i+" select")?.focus()}}>
            {directions[i]} · {f.kind}</button>)}
          <strong>{row.name}</strong>
        </div>
        <p>Flux g = D ∇{row.name}·n with outward normal n.</p>
        {row.faces.map((f, i) => (
          <div key={i} id={"eq-side-"+i} className={side===i?"eq-active":""}>
          <div className="equation-face">
            <span>{directions[i]}</span>
            <Options
              label={"Boundary condition " + directions[i]}
              value={f.kind}
              onPick={kind=>{highlight(i);change(r=>{
                r.faces[i].kind=kind as typeof f.kind;
                if(kind==="exchange") r.faces[i].transfer??=1;
              })}}
            >
              <option value="fixed">Fixed</option>
              <option value="flux">Flux</option>
              <option value="exchange">Exchange</option>
            </Options>
            <input
              required
              {...decimalInput}
              aria-label={"Boundary value " + directions[i]}
              defaultValue={f.value}
              onChange={(e) => change((r) => (r.faces[i].value = decimalValue(e.target.value)))}
            />
          </div>
          {f.kind==="exchange" && <>
            <small>Boundary value = ambient. Flux g = h (ambient − {row.name}).</small>
            {number("Transfer h "+directions[i], f.transfer??1, v=>change(r=>r.faces[i].transfer=v))}
          </>}
          </div>
        ))}
        </details>
        <details>
          <summary data-help="Add a constant matrix to the diffusion operator for each component. Rows are test directions, columns are trial directions. Enter SI values.">Directional coupling</summary>
          {rows.map((other,j)=>{
            const matrix=row.gradients?.[other.name];
            return <div key={j}>
              <div className="eq-title">
                <strong>∇{other.name} → {row.name}</strong>
                <button type="button" onClick={()=>change(r=>{
                  if(matrix)delete r.gradients![other.name];
                  else (r.gradients??={})[other.name]=Array.from({length:dimension},()=>Array(dimension).fill(0));
                })}>{matrix?"Clear matrix":"Add matrix"}</button>
              </div>
              {matrix?.map((axis,a)=><div className="gradient-row" key={a}>
                {axis.map((value,b)=>number("XYZ"[a]+"XYZ"[b],value,v=>change(r=>r.gradients![other.name][a][b]=v)))}
              </div>)}
            </div>;
          })}
        </details>
        <details>
          <summary data-help="Optional checks at solve time. Use coherent SI units with * and / and integer powers. Scaled units are unavailable.">Coefficient units</summary>
          <label>Check dimensions<select value={row.coefficientUnits?"on":"off"} onChange={e=>change(r=>{
            if(e.target.value==="off")delete r.coefficientUnits;
            else r.coefficientUnits=r.unit==="K"?{source:"W/m³",diffusion:"W/m/K",reaction:"W/m³/K",storage:"J/m³/K",drift:"W/m²/K"}:
              {source:r.unit+"/s",diffusion:"m²/s",reaction:"1/s",storage:"1",drift:"m/s"};
          })}><option value="off">Off</option><option value="on">On solve</option></select></label>
          {row.coefficientUnits&&(["source","diffusion","reaction","storage","drift"] as const).map(key=>
            <label key={key}>{key}<input required maxLength={80} value={row.coefficientUnits![key]} onChange={e=>change(r=>r.coefficientUnits![key]=e.target.value)}/></label>)}
        </details>
        <details open={!!row.expression||undefined}>
          <summary>Nonlinear source</summary>
          <label data-help="Use dimensionless fields, the rates k1 through k8 and powers **1 to **8. The result must be in inverse seconds.">Source (1/s)
            <input maxLength={200} aria-label="Nonlinear source" placeholder={"-k"+(index+1)+"*"+row.name+"**2"} value={row.expression??""} onChange={e=>change(r=>r.expression=e.target.value)}/>
          </label>
          {number("k"+(index+1)+" (1/s)",row.rate??1,v=>change(r=>r.rate=v))}
          {!time && !timed && number("Initial guess",row.initial??0,v=>change(r=>r.initial=v))}
        </details>
        {sources&&<details><summary>Weak form</summary>{formula}</details>}
      </div>
      {!sources && <p>Applying replaces the active built-in study. Geometry and mesh remain editable.</p>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary">
        {sources?"Save stage":"Apply equations"}
      </button>{" "}
      {initial && !sources && (
        <button type="button" onClick={() => apply()}>
          Use built-in physics
        </button>
      )}
    </form>
  );
}
