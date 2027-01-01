import {useState} from "react";
import {LibraryRows} from "./LibraryRows";
import {members,type Rule} from "./workspaceLibrary";
import {assign} from "./project3";
import type {Project} from "./model";
import type {Volume} from "./solid";

type Model = Project | Volume;
export function RuleSelections({model,rules,store,commit,group,busy}:{
  model:Model;rules:Rule[];store:(rules:Rule[])=>void;commit:(model:Model)=>void;group:(indices:number[])=>void;busy:boolean;
}) {
  const [property,setProperty]=useState<Rule["property"]>("name");
  const [match,change]=useState("");
  const [size,resize]=useState("");
  const rule={property,match:match.trim(),name:""};
  const indices=rule.match ? members(model,rule) : [];
  const values=Array.from(new Set(model.items.map(item=>item[property]).filter(Boolean)));
  const material=indices.length && indices.every(i=>model.items[i].op==="layer");
  return <details className="selection-rules">
    <summary>Selection rules <small>{rules.length}</small></summary>
    <div>
      <select aria-label="Match parts by" value={property} onChange={e=>{setProperty(e.target.value as Rule["property"]);change("")}}>
        <option value="name">Name contains</option><option value="kind">Shape</option>
        <option value="folder">Group</option><option value="op">Operation</option>
      </select>
      {property==="name" ? <input placeholder="Part name…" value={match} aria-label="Name contains" onChange={e=>change(e.target.value)}/> :
        <select value={match} aria-label="Selection value" onChange={e=>change(e.target.value)}>
          <option value="">Choose…</option>{values.map(v=><option key={v}>{v}</option>)}
        </select>}
      {rule.match && <button disabled={!indices.length} onClick={()=>group(indices)}>
        {model.format===3 ? "Isolate" : "Select"} {indices.length} matches
      </button>}
      {model.format===2 && !!indices.length && <select aria-label="Refine matched regions"
        value="" disabled={busy} onChange={event=>{
          const next=structuredClone(model);
          for(const i of indices)next.items[i].refinement=Number(event.target.value);
          commit(next);
        }}>
        <option value="" disabled>Local refinement…</option>
        {[1,2,3,4].map(factor=><option key={factor} value={factor}>{factor}×</option>)}
      </select>}
      {model.format===3 && !!indices.length && <>
        <button onClick={()=>group([])}>Show all parts</button>
        {!!material && !["solid","fluid"].includes(model.physics) && <select aria-label="Apply material to matches"
          disabled={busy} value="" onChange={e=>{
            const next=structuredClone(model);
            indices.forEach(i=>assign(next,i,e.target.value));
            commit(next);
          }}>
          <option value="" disabled>Apply material…</option>
          {model.media?.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
        </select>}
        <input aria-label="Matched mesh size" type="number" placeholder="Mesh size (µm)" min={0} max={10000} value={size} onChange={e=>resize(e.target.value)}/>
        <button disabled={busy || !(Number(size)>0 && Number(size)<=10000)} onClick={()=>{
          const next=structuredClone(model);
          for(const i of indices)next.items[i].meshSize=Number(size);
          commit(next);
        }}>Size {indices.length} parts</button>
      </>}
      <LibraryRows rows={rules} label="selection rule" store={store} busy={busy}
        capture={indices.length ? name=>({...rule,name}) : undefined}
        help="Evaluate this rule on the current parts whenever you select it."
        apply={row=>{
          change(row.match);setProperty(row.property);
          const found=members(model,row);
          if(!found.length)throw Error("No matching parts remain.");
          group(found);
        }}/>
    </div>
  </details>;
}
