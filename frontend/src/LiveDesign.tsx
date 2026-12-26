import { useEffect, useRef, useState, type RefObject } from "react";
import { geometry, type Model } from "./geometry";
import { numeric, type Result } from "./model";
import type { VolumeResult } from "./solid";
import { resolve } from "./parameters";
import { prepare } from "./project3";
import { runJob } from "./solver";

export type DraftListener = ((draft?:Model)=>void) | null;
type Reading = {name:string; value:number};
type Response = {original:Reading; current:Reading; reused:boolean};
type Sensitivity = {label:string; change:number};

export function LiveDesign({model,selected,listener,busy}:{
  model:Model; selected:number; listener:RefObject<DraftListener>; busy:boolean;
}) {
  const [base,setBase]=useState<Model>();
  const [draft,show]=useState<Model>();
  const [reading,display]=useState<Response>();
  const [rank,ranked]=useState<Sensitivity[]>([]);
  const [note,status]=useState("");
  const cache=useRef(new Map<string,Reading>());
  const current=draft ?? model;
  const samePart=base && current.items[selected] && base.items[selected]?.name===current.items[selected].name &&
    base.items[selected].kind===current.items[selected].kind;
  const initial=samePart ? geometry(base,selected).fields : [];
  const changes=samePart ? geometry(current,selected).fields.flatMap(({value,label},i)=>
    value===initial[i].value ? [] : [label+" "+numeric(initial[i].value,4)+" → "+numeric(value,4)+" µm"]) : [];
  const supported=!model.transient && !model.equations && model.items.length>0 &&
    (model.format===2 ? !model.flow?.wake && !model.flow?.steps && !model.flow?.depth :
      !["wave","scattering"].includes(model.physics) && !model.deposition && !model.structural &&
      !Object.values(model.contacts??{}).some(c=>typeof c==="object" && "faces" in c));

  useEffect(()=>{
    if(!base || !supported || busy) return;
    let frame=0;
    listener.current=candidate=>{
      cancelAnimationFrame(frame);
      if(!candidate)show(undefined);
      else frame=requestAnimationFrame(()=>show(structuredClone(candidate)));
    };
    return ()=>{listener.current=null;cancelAnimationFrame(frame);};
  },[listener,base,supported,busy]);

  useEffect(()=>{
    show(undefined);
    if(!supported)setBase(undefined);
  },[model,supported,busy]);

  useEffect(()=>{
    if(!draft)display(undefined);
    ranked([]);
    status(draft?"Last estimate · updating…":"");
    if(!base || busy || !supported) return;
    const job=new AbortController();
    const signal=job.signal;
    let timer:number;
    async function measure(input:Model) {
      const copy=structuredClone(input);
      const project=copy.format===2 ? resolve(copy) : prepare(copy);
      if(project.format===2){
        project.adaptiveMesh=false;
        delete project.adaptiveStrips;
        project.study.res=Math.min(project.study.res,24);
        if(project.flow)project.flow.particles=0;
      }else{
        delete project.adaptiveTarget;
        delete project.bisections;
        project.grid=project.grid.map(n=>Math.min(n,6)) as typeof project.grid;
      }
      const key=JSON.stringify(project);
      const saved=cache.current.get(key);
      if(saved)return {...saved,reused:true};
      const data=await runJob<Result|VolumeResult>(project,"solve",signal,()=>{});
      signal.throwIfAborted();
      const metrics="observables" in data ? data.observables : data.metrics;
      const preferred=["Peak temperature (K)","Pressure drop (Pa)","Joule power (W/m)","Joule power (W)","Stored energy (J/m)","Stored energy (J)","Peak electric field (V/m)"];
      const metric=preferred.map(label=>metrics.find(([name])=>name===label)).find(Boolean) ??
        metrics.find(([name])=>name.endsWith("Re(neff)"));
      if(!metric || !Number.isFinite(metric[1]))throw Error("No comparable preview quantity for these settings.");
      const reading={name:metric[0],value:metric[1]};
      if(cache.current.size>=24)cache.current.delete(cache.current.keys().next().value!);
      cache.current.set(key,reading);
      return {...reading,reused:false};
    }
    const start=window.setTimeout(async ()=>{
      if(!draft)status("Estimating…");
      try {
        const original=await measure(base);
        signal.throwIfAborted();
        const value=JSON.stringify(current)===JSON.stringify(base) ? original : await measure(current);
        signal.throwIfAborted();
        if(original.name!==value.name)throw Error("Quantity changed. Restart the preview to set a new baseline.");
        display({original,current:value,reused:value.reused});
        status("");
        if(draft || !current.items[selected] || current.items[selected].kind==="polygon" || current.items[selected].kind==="extrusion")return;
        // Only perturb independent dimensions after editing settles.
        timer=window.setTimeout(async ()=>{
          const scores:Sensitivity[]=[];
          const part=geometry(current,selected);
          const contacts:string[]=[];
          const fields=geometry(current,selected).fields.filter(f=>f.property==="size" && !f.source);
          if(!fields.length)return;
          status("Checking dimensions…");
          for(const {axis,label} of fields){
            if(signal.aborted)return;
            // Shrinking a flush part opens a gap, which is a different design.
            const changedAxes=label==="Diameter" ? (current.items[selected].kind==="sphere"?[0,1,2]:[0,1]) : [axis];
            const flush=current.items.some((_,i)=>{
              if(i===selected)return false;
              const other=geometry(current,i);
              const gaps=part.center.map((v,k)=>Math.abs(v-other.center[k])-(part.size[k]+other.size[k])/2);
              return gaps.every(gap=>gap<=1e-9) && changedAxes.some(k=>Math.abs(gaps[k])<1e-9);
            });
            if(flush){contacts.push(label);continue;}
            const trial=structuredClone(current);
            if(trial.format===2){
              const part=trial.items[selected];
              part[axis===0?"w":"h"]*=.95;
              if(part.kind==="circle")part.h=part.w;
            }else{
              const part=trial.items[selected];
              part.size[axis]*=.95;
              if(axis===0 && (part.kind==="sphere" || part.kind==="cylinder"))part.size[1]=part.size[0];
              if(part.kind==="sphere")part.size[2]=part.size[0];
            }
            try{
              const sample=await measure(trial);
              if(sample.name===value.name)scores.push({label,change:sample.value-value.value});
            }catch{if(signal.aborted)return;}
          }
          if(signal.aborted)return;
          ranked(scores.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)));
          status([contacts.length ? "Possible contact loss · "+contacts.join(", ") : "",
            scores.length+contacts.length<fields.length?"Some smaller dimensions could not be solved.":""].filter(Boolean).join(" "));
        },800);
      }catch(error){if(!signal.aborted){display(undefined);status((error as Error).message);}}
    },draft?180:60);
    return ()=>{clearTimeout(start);clearTimeout(timer);job.abort();};
  },[base,current,draft,selected,busy,supported]);

  if(!supported)return null;
  const delta=reading && reading.current.value-reading.original.value;
  const scale=reading && Math.max(Math.abs(reading.original.value),Math.abs(reading.current.value),1e-30);
  return <section className="live-design">
    <button aria-pressed={!!base} disabled={busy && !base} onClick={()=>{show(undefined);setBase(base?undefined:structuredClone(model));}}
      data-help="Compare coarse solves with the current design as baseline. Pause while dragging to update. Solve and refine before making decisions.">
      {base ? "Stop design check" : "Check design sensitivity"}
    </button>
    {base && <div>
      {changes.map(line=><small key={line}>{line}</small>)}
      {reading && <><strong>{reading.current.name}</strong>
        {[reading.original,reading.current].map((r,i)=><div className="design-row" key={i}>
          <span>{i?"Current":"Original"}</span>
          <span className="design-track"><b style={{width:100*Math.abs(r.value)/scale!+"%"}}/></span>{numeric(r.value,6)}
        </div>)}
        <small>Δ {delta!>0?"+":""}{numeric(delta!,4)} · coarse {reading.reused?"· cached":""}</small>
      </>}
      {!!rank.length && <div className="design-rank" data-help="Change in the displayed quantity after reducing each free dimension separately by 5%. Differences may include mesh effects.">
        <small>Selected part · −5% per dimension</small>
        {rank.map(({label,change})=><div key={label}><span>{label}</span>{change>0?"+":""}{numeric(change,4)}</div>)}
      </div>}
      {(busy || note) && <small>{busy?"Paused during solve":note}</small>}
    </div>}
  </section>;
}
