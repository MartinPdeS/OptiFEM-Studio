import {useState} from "react";
import { Check, Choice, NumberBox } from "./controls";
import { InspectorCard } from "./InspectorCard";
import { auxiliaryDefaults, numeric, type Project, type Result } from "./model";
import { SolverHistory } from "./SolverHistory";

type Props={p:Project;edit:(change:(draft:Project)=>void)=>void;panel:"physics"|"mesh"|"study";result?:Result|null};
const sides={x_min:"Left",x_max:"Right",y_min:"Bottom",y_max:"Top"};

export function Composition({p,edit,panel,result}:Props) {
  const c=p.composition;
  const [selected,select]=useState("heat");
  const [frame,setFrame]=useState<number>();
  if(!c) return null;
  const set=(patch:Partial<typeof c>)=>edit(d=>Object.assign(d.composition!,patch));
  if(panel==="physics") return <InspectorCard title="Coupled fields">
    <NumberBox label="Launched power" unit="W" value={c.power} min={1e-12} max={1e6} onChange={power=>set({power})}/>
    <NumberBox label="Reference temperature" unit="K" value={c.bath} min={1} max={1e5} onChange={bath=>set({bath})}/>
    <small>One forward mode. Set extinction κ and heat conversion by region in Materials.</small>
    {c.mechanics && <>
      <Choice label="Clamped edge" choices={sides} value={c.clamp} onChange={clamp=>set({clamp})}/>
      <small>Plane strain throughout the cross-section. Expansion and elasticity use the selected materials.</small>
    </>}
    {c.laws.map((law,i)=>{
      const update=(patch:Partial<typeof law>)=>edit(d=>Object.assign(d.composition!.laws[i],patch));
      return <details key={i} className="advanced-settings" open>
        <summary>u{i+1} · Auxiliary equation</summary>
        <small>C ∂u/∂t − ∇·(k ∇u) + r u = S + g ΔT</small>
        <small>Insulated boundaries. The selected region restricts forcing and feedback. Diffusion spans the section.</small>
        <Choice label="Source and feedback" choices={{"": "All domains",...Object.fromEntries(p.items.filter(item=>item.op==="layer").map(item=>[item.name,item.name]))}} value={law.domain} onChange={domain=>update({domain})}/>
        <NumberBox label="Conductivity k" unit="W/m/K" min={1e-12} value={law.k} onChange={k=>update({k})}/>
        <NumberBox label="Reaction r" unit="W/m³/K" min={1e-12} value={law.reaction} onChange={reaction=>update({reaction})}/>
        <NumberBox label="Source S" unit="W/m³" value={law.source} onChange={source=>update({source})}/>
        <NumberBox label={"Heat → u"+(i+1)} unit="W/m³/K" value={law.drive} onChange={drive=>update({drive})}/>
        <NumberBox label={"u"+(i+1)+" → Heat"} unit="W/m³/K" value={law.returnGain} onChange={returnGain=>update({returnGain})}/>
        <NumberBox label={"u"+(i+1)+" → Index"} unit="1/K" value={law.indexGain} onChange={indexGain=>update({indexGain})}/>
        {!!c.duration && <NumberBox label="Capacity C" unit="J/m³/K" min={1} value={law.capacity} onChange={capacity=>update({capacity})}/>}
        <button type="button" onClick={()=>edit(d=>{d.composition!.laws.splice(i,1)})}>Remove u{i+1}</button>
      </details>;
    })}
    {c.laws.length<4 && <button className="fields-export" type="button" onClick={()=>edit(d=>{d.composition!.laws.push({...auxiliaryDefaults})})}>+ Add auxiliary equation</button>}
  </InspectorCard>;
  if(panel==="mesh") return <InspectorCard title="Physics meshes">
    <small>Independent grids use one conforming longest-edge bisection pass on the material grid.</small>
    <Check label="Refine heat mesh" value={c.heatRefine} onChange={heatRefine=>set({heatRefine})}/>
    {c.mechanics && <Check label="Refine solid mesh" value={c.solidRefine} onChange={solidRefine=>set({solidRefine})}/>}
    {c.laws.map((law,i)=><Check key={i} label={"Refine u"+(i+1)} value={law.refine} onChange={v=>edit(d=>{d.composition!.laws[i].refine=v})}/>)}
    <Choice label="Power transfer" value={c.transfer} choices={{conservative:"Conservative",interpolate:"Interpolation"}} onChange={transfer=>set({transfer})}/>
    <small>{c.transfer==="conservative"?"Preserve integrated watts per metre. Temperature and displacement use interpolation.":"Interpolated loads can change total power. Check transfer mismatch after solving."}</small>
    {c.mechanics && <Choice label="Optical geometry" choices={{fixed:"Reference",move:"Move nodes",remesh:"Move and remesh"}} value={c.motion} onChange={motion=>set({motion})}/>}
  </InspectorCard>;
  const report=result?.coupled;
  const step=Math.min(frame??Infinity,(report?.history.length??0)-1);
  const history=report?.history[step];
  const fields=Object.keys(history?.[0]??{});
  const field=fields.includes(selected)?selected:fields[0];
  return <>
    <InspectorCard title="Coupled iteration">
      <Choice label="Iteration method" value={c.method} choices={{anderson:"Anderson",segregated:"Segregated",newton_krylov:"Newton–Krylov"}} onChange={method=>set({method})}/>
      <NumberBox label="Relative tolerance" min={1e-10} max={.01} value={c.tolerance} onChange={tolerance=>set({tolerance})}/>
      <NumberBox label="Iteration limit" min={1} max={100} integer value={c.iterations} onChange={iterations=>set({iterations})}/>
      <NumberBox label="Relaxation" min={.01} max={1} value={c.relaxation} onChange={relaxation=>set({relaxation})}/>
      <Check label="Retry with damping" value={c.retry} onChange={retry=>set({retry})}/>
      <Check label="Coupled transient" value={!!c.duration} onChange={enabled=>set({duration:enabled?100:0})}/>
      {!!c.duration && <>
        <NumberBox label="Duration" unit="ns" min={1e-6} max={1e12} value={c.duration} onChange={duration=>set({duration})}/>
        <NumberBox label="Coupling intervals" integer min={1} max={100} value={c.steps} onChange={steps=>set({steps})}/>
        <NumberBox label="Heat substeps" integer min={1} max={32} value={c.heatSteps} onChange={heatSteps=>set({heatSteps})}/>
        {c.laws.map((law,i)=><NumberBox key={i} label={"u"+(i+1)+" substeps"} integer min={1} max={32} value={law.substeps} onChange={v=>edit(d=>{d.composition!.laws[i].substeps=v})}/>)}
        <small>Quasi-static optical and mechanical updates every {numeric(c.duration/c.steps,4)} ns. Thermal substeps use backward Euler with the iterated end-of-interval forcing.</small>
      </>}
    </InspectorCard>
    {report && history && <InspectorCard title="Coupled convergence">
      {report.steps.length>1 && <Choice label="Interval" value={String(step)} choices={Object.fromEntries(report.steps.map((v,i)=>[i,numeric(v.timeNs,5)+" ns"]))} onChange={v=>setFrame(Number(v))}/>}
      <Choice label="Field defect" value={field} choices={Object.fromEntries(fields.map(k=>[k,k]))} onChange={select}/>
      <SolverHistory residuals={history.map(h=>h[field])}/>
      <small>Normalized updates must reach 1 or less for every field. {report.retries} damped retries.</small>
      {Object.entries(report.counts).map(([name,n])=><div key={name} className="metric">{name} · triangles<b>{n.toLocaleString("en-US")}</b></div>)}
      <div className="metric">Final optical mesh<b>{report.opticalCells.toLocaleString("en-US")}</b></div>
    </InspectorCard>}
  </>;
}
