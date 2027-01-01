import {analysisSteps} from "./physicsRegistry";
import {transfers} from "../../optifem_studio/physics.json";
import { useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { InspectorCard } from "./InspectorCard";
import { ResistivitySlope } from "./controls";
import { compositionDefaults, type Project } from "./model";
import { fittedDomain, type Volume } from "./solid";

function toggleLink(d: Project, key: "joule"|"thermal"|"pockels", enabled: boolean) {
  (d.coupling ??= {joule:true, thermal:true, pockels:true})[key]=enabled;
  if (!enabled && key==="joule") delete d.feedback;
}

function opticalTransfer(d:Volume, mode:"off"|"heat"|"index"|"strain") {
  if (mode==="off") delete d.irradiance;
  else d.irradiance ??= 1e9;
  const slope=d.opticalFeedback?.slope ?? 100;
  if (mode==="strain") d.opticalFeedback={slope,expansion:12,strain:-0.5,young:70,poisson:0.2};
  else if (mode==="index") d.opticalFeedback={slope};
  else delete d.opticalFeedback;
}

export function expansion(d: Volume, enabled: boolean) {
  if (enabled) d.structural={young:70,poisson:0.33,expansion:23,clamp:"z_min"};
  else delete d.structural;
}

type Edge = {from:string; to:string; quantity:string; active:boolean; toggle?:()=>void};
type Props<T> = {model:T; edit:(change:(draft:T)=>void)=>void};

export function CouplingGraph(props: Props<Project> | Props<Volume>) {
  const [expanded,expand]=useState(false);
  const [node,focus]=useState("");
  const edges: Edge[]=[];
  const m=props.model;
  if (m.equations) return null;
  if (m.format===2) {
    if (m.flow) return null;
    const {heat,optical,electric}=m.physics;
    const edit=(props as Props<Project>).edit;
    if (electric==="current" && heat) {
      const active=m.coupling?.joule!==false;
      edges.push({from:"Current",to:"Heat",quantity:"Joule heating · W/m³",active,
        toggle:()=>edit(d=>toggleLink(d,"joule",!active))});
      if (active && !m.transient) edges.push({from:"Heat",to:"Current",quantity:"Resistivity feedback · K⁻¹",
        active:m.feedback!==undefined,toggle:()=>edit(d=>{
          if (d.feedback===undefined) d.feedback=0.0039;
          else delete d.feedback;
        })});
    }
    if (optical && heat) edges.push({from:"Heat",to:"Modes",quantity:"Thermo-optic effect · dn/dT",
      active:m.coupling?.thermal!==false,toggle:()=>edit(d=>toggleLink(d,"thermal",m.coupling?.thermal===false))});
    if (optical && heat && electric!=="static" && !m.bend && !m.bc.left && !m.bc.bottom && m.workbench?.kind!=="ports") {
      const c=m.composition;
      edges.push({from:"Modes",to:"Heat",quantity:"Absorption · W/m³",active:!!c,toggle:()=>edit(d=>{
        if(c) delete d.composition;
        else d.composition=structuredClone(compositionDefaults);
      })});
      if(c) {
        edges.push({from:"Heat",to:"Mechanics",quantity:"Thermal expansion · 1/K",active:c.mechanics,toggle:()=>edit(d=>{
          d.composition!.mechanics=!c.mechanics;
          if(c.mechanics) d.composition!.motion="fixed";
        })});
        if(c.mechanics)edges.push({from:"Mechanics",to:"Modes",quantity:"Deformed geometry · m",active:c.motion!=="fixed",
          toggle:()=>edit(d=>{d.composition!.motion=c.motion==="fixed"?"move":"fixed"})});
      }
    }
    if (optical && electric!=="off") edges.push({from:"Electric",to:"Modes",quantity:"Pockels · V/m",
      active:m.coupling?.pockels!==false,toggle:()=>edit(d=>toggleLink(d,"pockels",m.coupling?.pockels===false))});
  } else {
    const edit=(props as Props<Volume>).edit;
    for(const [,title] of analysisSteps(m.analysis)){
      const transfer=transfers[title as keyof typeof transfers];
      if(transfer){
        const [from,to,quantity]=transfer;
        edges.push({from,to,quantity,active:true});
      }
    }
    if (m.physics==="joule") {
      edges.push({from:m.ac?"AC":"Current",to:"Heat",quantity:"Joule heating · W/m³",active:true});
      if (!m.transient && !m.ac) edges.push({from:"Heat",to:"Current",quantity:"Resistivity feedback · K⁻¹",
        active:m.feedback!==undefined,toggle:()=>edit(d=>{
          if (d.feedback===undefined) d.feedback=0.0039;
          else delete d.feedback;
        })});
    }
    if (["heat","joule"].includes(m.physics) && !m.transient && !m.topology)
      edges.push({from:"Heat",to:"Elasticity",quantity:"Thermal expansion",active:!!m.structural,
        toggle:fittedDomain(m) ? undefined : ()=>edit(d=>expansion(d,!m.structural))});
    if (m.physics==="scattering") {
      const heated=m.irradiance!==undefined;
      edges.push({from:"Optics",to:"Heat",quantity:"Absorption · W/m³",active:heated,
        toggle:()=>edit(d=>opticalTransfer(d,heated?"off":"heat"))});
      if (heated) edges.push({from:"Heat",to:"Optics",quantity:"Thermo-optic effect · dn/dT",active:!!m.opticalFeedback,
        toggle:()=>edit(d=>opticalTransfer(d,m.opticalFeedback?"heat":"index"))});
      if (heated && m.opticalFeedback) edges.push({from:"Heat",to:"Elasticity",quantity:"Strain → index",
        active:m.opticalFeedback.expansion!==undefined,
        toggle:()=>edit(d=>opticalTransfer(d,m.opticalFeedback?.expansion===undefined?"strain":"index"))});
    }
  }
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
      aria-pressed={edge.active} disabled={!edge.toggle} onClick={edge.toggle}
      data-help={!edge.toggle ? "This transfer is required by the selected physics."
        : edge.active ? "Disconnect this transfer and remove any dependent feedback settings."
        : "Connect this transfer and update the governing equations."}>
      <span className="transfer-route">{edge.from}<ArrowRight aria-hidden="true"/>{edge.to}</span>
      <span className="transfer-effect">{edge.quantity}</span>
      <span className="transfer-state">
        {edge.toggle ? <span className="transfer-switch"/> : <><LockKeyhole aria-hidden="true"/>Required</>}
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
