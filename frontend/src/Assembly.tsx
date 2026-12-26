import { useState, useEffect } from "react";
import { Modal } from "./controls";
import { numeric } from "./model";
import type { Body, Volume } from "./solid";

type Report = {names:string[];volumes:number[];overlaps:[number,number,number][];contacts?:[number,number,number][]};

export function Assembly({items,close,history,restore}:{items:Body[];close:()=>void;history:Volume[];restore:(model:Volume)=>void}) {
  const [report,show]=useState<Report>();
  const [error,fail]=useState("");
  const [writing,save]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/section/assembly", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(items),signal:controller.signal})
      .then(async response=>{
        const data=await response.json();
        if(!response.ok)throw Error(data.error);
        show(data);
      }).catch(e=>{if(!controller.signal.aborted)fail(e.message)});
    return ()=>controller.abort();
  },[items]);
  let previous=JSON.stringify(items);
  const versions=history.map((model,i)=>({model,i})).reverse().filter(({model})=>{
    const snapshot=JSON.stringify(model.items);
    const changed=snapshot!==previous;
    previous=snapshot;
    return changed;
  });
  return <Modal heading="Assembly" close={close}>
    <section className="assembly-report">
      {error && <p role="alert">{error}</p>}
      {!report && !error && <p role="status">Checking solid intersections…</p>}
      {report && <>
        <strong>{report.names.length} {report.names.length===1?"part":"parts"} · {report.overlaps.length?report.overlaps.length+" overlaps":"No volume overlaps"}</strong>
        {report.overlaps.map(([i,j,value])=><div key={i+"-"+j} className="assembly-hit">
          <span>{report.names[i]} × {report.names[j]}</span><b>{numeric(value,5)} µm³</b>
        </div>)}
        {report.contacts?.map(([i,j,area])=><div key={"contact-"+i+"-"+j} data-help="Shared face area. Edge and point contacts have no area.">
          <span>{report.names[i]} ↔ {report.names[j]}</span><b>{numeric(area,5)} µm²</b>
        </div>)}
        {report.names.map((name,i)=><div key={i}><span>{name}</span><b>{numeric(report.volumes[i],5)} µm³</b></div>)}
        <small>STEP keeps each Boolean group as a separate part. The background and physics stay in Studio.</small>
        <button className="primary" disabled={writing} onClick={async()=>{
          save(true); fail("");
          try {
            const response=await fetch("/api/section/step",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(items)});
            if(!response.ok) throw Error((await response.json()).error);
            const link=document.createElement("a");
            link.href=URL.createObjectURL(await response.blob());
            link.download="assembly.step";
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),1000);
          } catch(e){fail((e as Error).message)} finally{save(false)}
        }}>{writing?"Exporting…":"Export STEP"}</button>
      </>}
      {versions.length>0 && <details>
        <summary>Model history · {versions.length}</summary>
        <p>Restore the entire model at a previous geometry edit. Undo returns to the current model.</p>
        {versions.map(({model,i})=><button key={i} onClick={()=>restore(structuredClone(model))}>
          <span>Restore edit {i} · {model.items.length} solids</span>
          <small>{model.items.at(-1)?.name ?? "Empty domain"}</small>
        </button>)}
      </details>}
    </section>
  </Modal>;
}
