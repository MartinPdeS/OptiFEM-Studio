import { physicsLinks } from "./physicsLinks";
import type { Project } from "./model";
import type { Volume } from "./solid";
import { useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { InspectorCard } from "./InspectorCard";
import { ResistivitySlope } from "./controls";
type Props<T> = {model:T; edit:(change:(draft:T)=>void)=>void};

export function CouplingGraph<T extends Project | Volume>(props: Props<T>) {
  const [expanded,expand]=useState(false);
  const [node,focus]=useState("");
  const m=props.model;
  const edges=physicsLinks(m);
  if (!edges.length) return null;
  const materials = m.format===2 ? [m.bg, ...m.items.map(item=>item.mat)] : [];
  const nodes=[...new Set(edges.flatMap(edge=>[edge.from,edge.to]))];
  const active=nodes.includes(node)?node:nodes[0];
  const regions=[{name:"Domain",mat:m.bg,item:-1},...m.items.flatMap((body,item)=>
    body.op==="layer"?[{name:body.name,mat:body.mat,item}]:[])];
  return <InspectorCard className="transfer-map" title="Coupling map" expanded={!m.analysis}
    status={edges.filter(edge=>edge.active).length+" active"}>
    {edges.map(edge=><button type="button" key={edge.quantity}
      aria-label={edge.from+" to "+edge.to+" via "+edge.quantity}
      aria-pressed={edge.active} disabled={!edge.change} onClick={() => { if (edge.change) props.edit(edge.change); }}
      data-help={edge.help ?? (!edge.change ? "This transfer is required by the selected physics."
        : edge.active ? "Disconnect this transfer and remove any dependent feedback settings."
        : "Connect this transfer and update the governing equations.")}>
      <span className="transfer-route">{edge.from}<ArrowRight aria-hidden="true"/>{edge.to}</span>
      <span className="transfer-effect">{edge.quantity}</span>
      <span className="transfer-state">
        {edge.change ? <span className="transfer-switch"/> : <><LockKeyhole aria-hidden="true"/>Required</>}
      </span>
    </button>)}
    {!m.analysis && <div className="transfer-regions">
      <button aria-expanded={expanded} onClick={()=>expand(!expanded)}>Inspect material inputs {expanded?"−":"+"}</button>
      {expanded && <>
      <div className="spread">{nodes.map(name=><button key={name} aria-pressed={name===active} onClick={()=>focus(name)}>{name}</button>)}</div>
      {regions.map(({name,mat,item})=>{
        const property=active==="Heat" ? "k · "+mat.k+" W/(m·K)" :
          active==="Current" || active==="AC" ? "σ · "+mat.sigma+" S/m" :
          active==="Electric" ? "εᵣ · "+mat.eps :
          active==="Mechanics" ? "E · "+(("young" in mat ? mat.young : undefined) ?? 70)+" GPa" :
          active==="Elasticity" ? "Elastic material" : "n · "+mat.n;
        return <div key={item} className="material-summary"
          onPointerEnter={event=>event.currentTarget.closest(".work2,.work3")?.dispatchEvent(new CustomEvent("material-preview",{detail:[item]}))}
          onPointerLeave={event=>event.currentTarget.closest(".work2,.work3")?.dispatchEvent(new CustomEvent("material-preview",{detail:[]}))}>
          <span>{name}</span><small>{property}</small>
        </div>
      })}
      </>}
    </div>}
    {m.feedback!==undefined && (m.format===2 ? m.physics.electric==="current" && m.physics.heat : m.physics==="joule") &&
      <ResistivitySlope value={m.feedback} set={value=>props.edit(d=>{d.feedback=value})}/>}
    {m.format===2 && m.physics.optical && <>
      {m.physics.heat && m.coupling?.thermal!==false && !materials.some(mat=>mat.dn) &&
        <p>Set dn/dT in Materials to enable the index change.</p>}
      {m.physics.electric!=="off" && m.coupling?.pockels!==false && !materials.some(mat=>mat.r) &&
        <p>Set r₁₁ in Materials to enable the Pockels effect.</p>}
    </>}
  </InspectorCard>;
}
