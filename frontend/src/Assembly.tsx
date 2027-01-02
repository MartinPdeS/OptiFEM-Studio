import { embeddedName } from "./fittedObject";
import {CadFeatures} from "./CadFeatures";
import {downloadBlob} from "./archive";
import { formatQuantity } from "./quantities";
import type { Preflight } from "./StepPreflight";
import { useState, useEffect, useRef } from "react";
import limits from "../../optifem_studio/limits.json";
import { Check, Choice, Modal, NumberBox } from "./controls";
import { numeric } from "./model";
import type { Body, Volume, VolumeResult } from "./solid";
import { sameStepSolids, checkBoxMesh, importBoxes, stepMaterials, type StepSolid } from "./stepBoxes";
import { volumeSolver } from "./solver";
import { openStudy, type StepSettings } from "./stepStudy";
import { catalog } from "./materials/library";
import { StepMesh } from "./StepMesh";

type ImportProps = {project: Volume; append: (model: Volume, preview: VolumeResult) => void};

type Report = {names:string[];volumes:number[];overlaps:[number,number,number][];contacts?:[number,number,number][]};

export function Assembly({project,append,close,history,restore}:ImportProps & {close:()=>void;history:Volume[];restore:(model:Volume)=>void}) {
  const items = project.items;
  const [report,show]=useState<Report>();
  const [error,fail]=useState("");
  const [writing,save]=useState(false);
  useEffect(()=>{
    if (!items.length) return;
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
      {!!items.length && !report && !error && <p role="status">Checking solid intersections…</p>}
      {report && <>
        <strong>{report.names.length} {report.names.length===1?"part":"parts"} · {report.overlaps.length?report.overlaps.length+" overlaps":"No volume overlaps"}</strong>
        {report.overlaps.map(([i,j,value])=><div key={i+"-"+j} className="assembly-hit">
          <span>{report.names[i]} × {report.names[j]}</span><b>{formatQuantity(value,"µm³",5)}</b>
        </div>)}
        {report.contacts?.map(([i,j,area])=><div key={"contact-"+i+"-"+j} data-help="Shared face area. Edge and point contacts have no area.">
          <span>{report.names[i]} ↔ {report.names[j]}</span><b>{formatQuantity(area,"µm²",5)}</b>
        </div>)}
        {!!report.contacts?.length && !report.overlaps.length && <ContactStudy items={items} report={report}/>}
        {report.names.map((name,i)=><div key={i}><span>{name}</span><b>{formatQuantity(report.volumes[i],"µm³",5)}</b></div>)}
        <small>STEP exports solid geometry only. Studio names, background, materials and boundary assignments stay in this project.</small>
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
      <StepInspection project={project} append={append}/>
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

function ContactStudy({items,report}:{items:Body[];report:Report}) {
  const [physics,choose]=useState("thermal");
  const [axis,direction]=useState(()=>{
    const layers=items.filter(item=>item.op==="layer");
    const scores=[0,0,0];
    for(const [a,b,area] of report.contacts!){
      const offset=layers[a].center.map((x,k)=>Math.abs(x-layers[b].center[k])/(layers[a].size[k]+layers[b].size[k]));
      scores[offset.indexOf(Math.max(...offset))]+=area;
    }
    return "XYZ"[scores.indexOf(Math.max(...scores))];
  });
  const [refine,refinement]=useState(true);
  const [load,change]=useState(1);
  const [slide,shift]=useState(0);
  const [laws,assign]=useState<Record<number,string|number>>({});
  const [components,update]=useState(items.filter(item=>item.op==="layer").map(item=>({
    thermal:item.mat.k,electrical:item.mat.sigma,young:70,poisson:.3
  })));
  const [answer,set]=useState<{reaction:number;cells:number;flux:(number|null)[]}>();
  const [busy,working]=useState(false);
  const [error,fail]=useState("");
  const solid=physics==="mechanical", heat=physics==="thermal";
  const pairs=report.contacts!;
  const study={physics, axis:"XYZ".indexOf(axis), refine, load:solid?load*1e-9:load, slide:slide*1e-9,
    laws:pairs.map((_,i)=>laws[i]??(solid?"bonded":0)),
    properties:components.map(c=>solid?[c.young*1e9,c.poisson]:heat?c.thermal:c.electrical)};
  return <details>
    <summary>Simulate interfaces</summary>
    <fieldset disabled={busy} className="interface-study" onChangeCapture={()=>{set(undefined);fail("")}} onClickCapture={e=>{if((e.target as Element).closest("button"))set(undefined)}}>
      <Choice label="Test" value={physics} choices={{thermal:"Heat",electrical:"Current",mechanical:"Mechanics"}} onChange={v=>{choose(v);assign({});change(1);shift(0)}}/>
      <Choice label="End planes" value={axis} choices={{X:"X",Y:"Y",Z:"Z"}} onChange={direction}/>
      <small>{solid?"Low end fixed. Positive compression closes the joint. Small sliding only.":"Apply a difference between planar ends. All other faces are insulated."}</small>
      <NumberBox label={solid?"Compression":heat?"Temperature difference":"Voltage"} value={load} unit={solid?"nm":heat?"K":"V"} onChange={change}/>
      {solid&&<NumberBox label={"Slide along "+({X:"Y",Y:"Z",Z:"X"}[axis])} value={slide} unit="nm" onChange={shift}/>}
      {components.map((c,i)=>{
        const field=solid?"young":heat?"thermal":"electrical";
        const edit=(key:string,value:number)=>update(components.map((part,j)=>j===i?{...part,[key]:value}:part));
        return <section key={i}><b>{report.names[i]}</b>
          <NumberBox label={solid?"Young’s modulus":"Conductivity"} min={0} value={c[field]} unit={solid?"GPa":heat?"W/m K":"S/m"} onChange={v=>edit(field,v)}/>
          {solid&&<NumberBox label="Poisson ratio" min={-.999} max={.499} value={c.poisson} onChange={v=>edit("poisson",v)}/>}
        </section>
      })}
      {pairs.map(([a,b],i)=><section key={i}>
        <b>{report.names[a]} ↔ {report.names[b]}</b>
        {solid?<Choice label="Joint" choices={{bonded:"Bonded",frictionless:"Frictionless"}} value={String(study.laws[i])} onChange={v=>assign({...laws,[i]:v})}/>:
        <NumberBox label="Resistance × area" value={Number(study.laws[i])} min={0} unit={heat?"m² K/W":"Ω m²"} onChange={v=>assign({...laws,[i]:v})}/>}
      </section>)}
      <Check label="Refine contacting parts" value={refine} onChange={refinement}/>
      <button className="primary" onClick={async()=>{
        working(true);fail("");set(undefined);
        try {
          const response=await fetch("/api/section/assembly",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items,study})});
          const data=await response.json();
          if(!response.ok||!data.solution)throw Error(data.error||"Update the Studio server for interface studies.");
          set(data.solution);
        }catch(e){fail((e as Error).message)}finally{working(false)}
      }}>{busy?"Solving…":"Run interface test"}</button>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    {answer&&<section role="status"><b>{formatQuantity(answer.reaction,solid?"N":heat?"W":"A",5)}</b> · {answer.cells} tetrahedra
      {answer.flux.map((value,i)=>value!==null&&<p key={i}>{pairs[i].slice(0,2).map(j=>report.names[j]).join(" → ")} · {solid?"Mean pressure ":""}{formatQuantity(value,solid?"Pa":heat?"W/m²":"A/m²",5)}</p>)}
    </section>}
  </details>
}

function StepInspection({project, append}:ImportProps) {
  const file = useRef<HTMLInputElement>(null);
  const [tolerance,changeTolerance]=useState(1);
  const [preflight, setPreflight] = useState<Preflight>();
  const [solids, setSolids] = useState<StepSolid[]>([]);
  const [materials, choose] = useState<string[]>([]);
  const [fit, resize] = useState(false);
  const [meshing, setMeshing] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), [project]);
  const choices = stepMaterials(project);
  const unsupported = solids.flatMap((s,i) => s.box ? [] : [i+1]);
  const [settings, restore] = useState<StepSettings>();
  const [source, setSource] = useState<File>();
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  async function inspect(selected: File) {
    setSolids([]);
    choose([]);
    resize(false);
    setSource(selected);
    fail("");
    restore(undefined);
    setBusy(true);
    try {
      const study=/\.ofstep$/i.test(selected.name) ? await openStudy(selected,choices) : undefined;
      if(study){selected=study.file;setSource(selected);}
      if (!/\.(step|stp)$/i.test(selected.name) || !selected.size || selected.size > limits.stepBytes) {
        throw Error("Choose a nonempty .step or .stp file up to 8 MiB.");
      }
      const response = await fetch("/api/cad/inspect-step", {
        method:"POST", headers:{"Content-Type":"model/step"}, body:selected,
      });
      if (response.status === 404) throw Error("Update Studio to inspect STEP files.");
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Update Studio to inspect STEP files.");
      if(study) {
        if(!sameStepSolids(data.solids,study.solids))throw Error("STEP study solid identities changed. Reinspect the original STEP file.");
        choose(study.materials);
        restore(study.settings);
      }
      setPreflight(data.preflight);
      setSolids(data.solids);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    fail("");
    setMeshing(true);
    const controller = job.current = new AbortController();
    try {
      const next = importBoxes(project, solids, materials, fit);
      const walls = next.wallObjects && next.physics==="fluid";
      // Check the imported volumes before removing their interiors from the air mesh.
      const preview = await volumeSolver.run(walls ? {...next,wallObjects:false} : next, "mesh", controller.signal, () => {});
      if (controller.signal.aborted) return;
      checkBoxMesh(project, solids, preview);
      const mesh = walls ? await volumeSolver.run(next, "mesh", controller.signal, () => {}) : preview;
      if (!controller.signal.aborted) append(next, mesh);
    } catch (e) {
      if (!controller.signal.aborted) fail((e as Error).message);
    } finally {
      setMeshing(false);
    }
  }
  return <section className="assembly-report step-inspection" aria-label="STEP inspection">
    <CadFeatures disabled={busy||meshing} lock={setBusy} inspect={inspect} clear={()=>{
      if(source?.name==="Design.step"){setSolids([]);setSource(undefined);fail("");restore(undefined)}
    }}/>
    <strong>Inspect a STEP file</strong>
    <small>Choose a trusted, self-contained file up to 8 MiB. Reopen a saved .ofstep study here too. Inspection leaves your project unchanged.</small>
    <input hidden ref={file} type="file" accept=".step,.stp,.ofstep" aria-label="STEP file" disabled={busy || meshing}
      onChange={event => {
        const input = event.currentTarget;
        const selected = input.files?.[0];
        input.value = "";
        if (selected) void inspect(selected);
      }}/>
    <button disabled={busy || meshing} onClick={() => file.current?.click()}>{busy ? "Inspecting…" : "Choose STEP file"}</button>
    {source && <small>{source.name}</small>}
    {source&&!!solids.length&&<details>
      <summary>Sew a STEP copy</summary>
      <fieldset className="step-import" disabled={busy||meshing}>
        <small>Join coincident faces on a copy. Studio checks the existing solids and refuses ambiguous topology. Reopen the copy to inspect it before use.</small>
        <NumberBox label="Sewing tolerance" unit="nm" fixedUnit min={0.1} max={10000} value={tolerance} onChange={changeTolerance}/>
        <button onClick={async()=>{
          setBusy(true);fail("");
          try {
            const response=await fetch("/api/cad/sew-step",{method:"POST",headers:{"Content-Type":"model/step","X-Tolerance-Nm":String(tolerance)},body:source});
            if(!response.ok)throw Error((await response.json()).error);
            downloadBlob(await response.blob(),"sewn.step");
          } catch(e){fail((e as Error).message)}
          finally{setBusy(false)}
        }}>Download sewn copy</button>
      </fieldset>
    </details>}
    {source?.name==="Design.step"&&!!solids.length&&<button onClick={()=>downloadBlob(source,source.name)}>Download STEP</button>}
    {error && <p role="alert">{error}</p>}
    {!!solids.length && <>
      <strong role="status">{solids.length} {solids.length === 1 ? "solid" : "solids"} · No repairs</strong>
      {solids.map((solid, i) => <div key={i}>
        <span>Solid {i+1} · {solid.faces} faces<br/>
          <small title={solid.name}>{solid.name.split("/").at(-1) || "Unnamed solid"}</small>
        </span>
        <b>{formatQuantity(solid.volume,"µm³",6)}</b>
      </div>)}
      {!!unsupported.length && <p className="warn">Editable import is unavailable for solids {unsupported.join(", ")}. Use the original surfaces to generate a mesh below.</p>}
      {solids.length > 24 ? <p>Inspect up to 24 solids at a time for meshing or editable import.</p> : <>
        <fieldset className="step-import" disabled={meshing}>
          <strong>Materials</strong>
          <small>Choose a project or library material for each solid. Box sizes and centers use µm in X, Y, Z order.</small>
          {solids.map((solid,i) => <section key={i}>
            <Choice label={"Solid "+(i+1)+" material"} placeholder="Choose material" value={materials[i] ?? ""}
              choices={choices} onChange={value => {restore(undefined); choose(previous => {
                const next = [...previous]; next[i] = value; return next;
              });}}/>
            {solid.box && <small>Size {solid.box.size.map(v => numeric(v,6)).join(" × ")} · Center ({solid.box.center.map(v => numeric(v,6)).join(", ")})</small>}
          </section>)}
          {!unsupported.length && <>
          <strong>Import editable boxes</strong>
          {embeddedName(project) && <small>Importing replaces the fitted {embeddedName(project)?.toLowerCase()}. Cancel to keep it.</small>}
          {!project.items.length && !project.bindings?.some(Boolean) && !project.deposition &&
            <Check label="Fit empty domain to boxes" value={fit} onChange={resize}
              help="Keep STEP coordinates. Resize the domain around the origin with up to 10% extra span."/>}
          <small>Studio checks the mesh volume of every box before adding them together. Undo removes the import.</small>
          <button className="primary" disabled={!solids.every((_,i) => materials[i])} onClick={apply}>
            {meshing ? "Checking mesh…" : "Import boxes"}
          </button>
          </>}
        </fieldset>
        {source && <StepMesh preflight={preflight} settings={settings} conductivity={solids.map((_,i)=>{
          const key=materials[i]??"";
          return key.startsWith("library:") ? catalog[Number(key.slice(8))]?.k : project.media?.find(m=>m.id===key.slice(8))?.mat.k;
        })} file={source} solids={solids} materials={solids.map((_,i)=>choices[materials[i]] || "")}/>}
      </>}
    </>}
  </section>;
}
