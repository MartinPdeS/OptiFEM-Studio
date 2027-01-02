import {ListOrdered, Network, Table2, Trash2, Pencil, Plus, ArrowRight, LayoutGrid, List, Search, MoveUpRight, CircleDot} from "lucide-react";
import {modelFields,checkPorts} from "./fieldRegistry";
import {activeControls,controls} from "./physicsRegistry";
import {SegmentedControl} from "./StudioControls";
import {useState} from "react";
import {Equations, equation, checkEquations} from "./equations";
import {fieldOrder, type FieldSystem, type Source} from "./fieldSystem";
import type {Project} from "./model";
import type {Volume} from "./solid";
import limits from "../../optifem_studio/limits.json";

export function CoupledFields({model,save}:{
  model:Project|Volume;
  save:(system?:FieldSystem)=>void;
}){
  const [stages,setStages]=useState(model.fieldSystem?.stages??[]);
  const [layout,view]=useState("Steps");
  const [seed,startWith]=useState("");
  const [preset,setPreset]=useState<"stress"|"heat">();
  const [refined,refine]=useState(model.fieldSystem?.refined??[]);
  const [feedback,connect]=useState(model.fieldSystem?.feedback);
  const targets=!model.transient && !model.equations?.[0]?.evolution && !(model.format===2&&model.composition) ?
    model.analysis?activeControls(model.analysis).filter(key=>controls[key].length===5).map(key=>({key,label:controls[key][0]+" · "+controls[key][1]})):
    model.equations?model.equations.map(row=>({key:row.name,label:row.name+" · source"})):
    model.format===2 && !model.flow && model.physics.heat?[{key:"q",label:"Background heat · W/m³"}]:[] : [];
  const [time,setTime]=useState(model.fieldSystem?.time);
  const [editing,edit]=useState<number>();
  const [error,fail]=useState("");
  const [display,setDisplay]=useState("Table");
  const [query,search]=useState("");
  const [browse,setBrowse]=useState(false);
  const available=modelFields(model);
  const visible=available.filter(f=>[f.name,f.unit,f.group,f.vector?"vector":"scalar",f.velocity?"velocity":""]
    .some(text=>text.toLowerCase().includes(query.trim().toLowerCase())));
  const sources:Source[]=available.map(({name,unit})=>({from:"model",field:name,unit}));
  stages.forEach((rows,i)=>{
    if(i!==editing)for(const row of rows)sources.push({from:"stage",field:row.name,unit:row.unit});
  });
  const used=stages.flat().length;
  if(editing!==undefined){
    const first=equation(model.format,1);
    // A unit-gain screened projection with a one-micrometre smoothing length.
    const base=preset==="stress"?"NonlocalStress":preset==="heat"?"TemperatureRise":"response";
    first.name=base;
    let n=1;
    while(sources.some(s=>s.field===first.name))first.name=base+(++n);
    first.diffusion=1e-12;
    first.reaction=1;
    first.faces.forEach(f=>{f.kind="flux";f.value=0});
    if(sources.length){
      const source=sources.find(s=>s.field===seed)??sources[0];first.unit=source.unit;
      first.inputs=[{...source,gain:1,reference:0}];
      if(preset==="stress")first.diffusion=4e-6;
      if(preset==="heat"){
        first.unit="K";
        first.diffusion=385;
        first.reaction=0;
        first.faces[4].kind="fixed";
      }
    }
    return <>
      <div className="eq-title"><strong>Stage {editing+1} · {time?"Transient":"Steady"}</strong>
        <button type="button" onClick={()=>edit(undefined)}>Back to stages</button></div>
      <Equations velocityFields={available.filter(f=>f.velocity).map(f=>f.name)} timed={!!time} dimension={model.format} initial={stages[editing]??[first]} sources={sources}
        regions={["Background",...model.items.filter(s=>s.op==="layer").map(s=>s.name)]}
        apply={rows=>{
          if(!rows)return;
          if(rows.some(row=>sources.some(s=>s.field===row.name)))throw Error("Choose an unused output name.");
          const next=[...stages];
          next[editing]=rows;
          fieldOrder({version:1,stages:next,feedback});
          setStages(next);setBrowse(false);edit(undefined);fail("");
        }}/>
    </>;
  }
  let order:number[]=[];
  if(stages.length)order=fieldOrder({version:1,stages});
  const native=sources.filter(s=>s.from==="model");
  const transientAllowed=!feedback && !model.transient && !model.equations?.[0]?.evolution && !stages.some(rows=>rows[0].iteration);
  return <section className="coupled-stages">
    {used>0&&<><SegmentedControl label="Coupling view" className="stage-tabs" value={layout} onChange={view}
      options={["Steps","Connections","Table"].map((key,j)=>{
        const Icon=[ListOrdered,Network,Table2][j];
        return {key,text:<><Icon size={15}/>{key}</>,help:["Edit equations in solve order.","Trace each input to its output.","Compare stage settings side by side."][j]};
      })}/>
    <div className="eq-title">
      <button type="button" aria-expanded={browse} disabled={used>=limits.equationMax}
        onClick={()=>setBrowse(!browse)}>{browse?"Hide fields":"Browse fields"} · {native.length}</button>
      <small>{used} / {limits.equationMax} added</small>
    </div></>}
    {(!used||browse)&&<section className="field-picker" aria-label="Model fields">
      <div className="picker-tools">
        <strong data-help="Choose a model output to drive a new equation. Values are computed during the solve.">Choose an input</strong>
        <div role="group" aria-label="Field layout">
          {["List","Cards","Table"].map((name,i)=>{
            const Icon=[List,LayoutGrid,Table2][i];
            return <button type="button" key={name} aria-label={name+" view"} aria-pressed={display===name}
              data-help={name+" view"} onClick={()=>setDisplay(name)}><Icon size={16}/></button>;
          })}
        </div>
      </div>
      {available.length>4&&<label className="picker-search"><Search size={16}/>
        <input type="search" aria-label="Search model fields" placeholder="Search fields or units" value={query} onChange={e=>search(e.target.value)}/>
      </label>}
      <div className="picker-options" data-layout={display}>
        {display==="Table"&&<div className="picker-head"><span>Field</span><span>Unit</span><span>Data</span></div>}
        {visible.map(f=>{
          const Icon=f.vector?MoveUpRight:CircleDot;
          const type=f.vector?"Scalar + vector":"Scalar";
          return <button key={f.name} type="button" aria-label={f.name+" · "+f.unit}
            data-help={f.group+" · "+type+". Use the scalar value for a source, diffusion or reaction."+(f.velocity?" The vector can also drive transport.":"")}
            onClick={()=>{setPreset(undefined);startWith(f.name);edit(stages.length)}}>
            {display!=="Table"&&<Icon className="picker-symbol" size={16}/>}
            <span>{f.name}</span><small>{f.unit}</small>
            {display==="List"?<ArrowRight size={14}/>:<small>{type}</small>}
          </button>;
        })}
      </div>
      {!visible.length&&<small>{available.length?"No matching fields":"No fields available for this setup."}</small>}
    </section>}
    {model.format===3 && used<limits.equationMax && native.map(port=>{
      const stress=port.field==="Von Mises stress" && port.unit==="MPa";
      const heat=port.field==="Joule heating" && port.unit==="W/m³";
      if((!stress&&!heat)||stages.flat().some(row=>row.name===(stress?"NonlocalStress":"TemperatureRise")))return null;
      return <button key={port.field} type="button" className="stage-suggestion"
        data-help={stress?"Average von Mises stress with a 2 mm smoothing length and zero normal flux. Edit diffusion to set the length squared in m². This is an illustrative length, not a failure criterion.":
          "Use Joule heating with uniform copper conductivity (385 W/m/K), zero rise on −Z and insulation elsewhere. Edit the conductivity and cooling face to match your part."}
        onClick={()=>{startWith(port.field);setPreset(stress?"stress":"heat");edit(stages.length)}}>
        <Plus size={14}/>{stress?"Stress average · 2 mm":"Temperature rise · copper"}
      </button>;
    })}
    {layout==="Table"&&used>0&&<div className="stage-grid stage-head"><span>#</span><span>Input</span><span>Output</span><span>Mesh</span><span/></div>}
    {order.map(i=>{
      const rows=stages[i];
      const fine=refined.includes(i);
      const mesh=<button className="stage-mesh" aria-pressed={fine} aria-label={"Refine stage "+(i+1)}
        data-help="Switch between the model mesh and one refinement level. Refine up to 30,000 base cells. Results are displayed on the model mesh."
        onClick={()=>refine(fine?refined.filter(n=>n!==i):[...refined,i])}>{fine?"Refined":layout==="Table"?"Model":"Model mesh"}</button>;
      const actions=<div className="stage-actions">
        <button aria-label={"Edit stage "+(i+1)} data-help="Edit inputs, equations and boundaries." onClick={()=>{edit(i);fail("")}}><Pencil size={14}/></button>
        <button aria-label={"Remove stage "+(i+1)} data-help="Disconnect dependent inputs first." onClick={()=>{
          const next=stages.filter((_,index)=>index!==i);
          try{
            if(next.length)fieldOrder({version:1,stages:next,feedback});
            setStages(next);refine(refined.filter(n=>n!==i).map(n=>n>i?n-1:n));fail("");
          }catch(e){fail((e as Error).message)}
        }}><Trash2 size={14}/></button>
      </div>;
      const links=rows.map(row=>{
        const input=<span>{row.inputs?.map(port=>port.field).join(" + ")||"Joint solve"}</span>;
        const output=<b>{row.name} <small>{row.unit}</small></b>;
        if(layout==="Table")return <div key={row.name} className="stage-grid">
          {row===rows[0]?<strong>{i+1}</strong>:<span/>}{input}{output}
          {row===rows[0]&&<>{mesh}{actions}</>}
        </div>;
        return <button key={row.name} className="stage-link" onClick={()=>edit(i)}>
          {layout==="Steps"?<>{output}<small>From {input}</small></>:
          <><span>{row.inputs?.map((port,j)=><span className="stage-port" key={j}>
            <small>{port.from==="model"?"Model":"Stage "+(stages.findIndex(group=>group.some(r=>r.name===port.field))+1)} · {port.effect??"source"}</small>
            {port.field} · {port.unit}</span>)||"Joint solve"}</span><ArrowRight size={18}/>{output}</>}
        </button>;
      });
      return layout==="Table"?<div key={i}>{links}</div>:<article key={i} className={"stage-card "+layout}>
        <header><strong>Stage {i+1}</strong>{mesh}{actions}</header>{links}
      </article>;
    })}
    {used>0&&<div className="eq-title stage-time">
      <strong data-help="Transient stages advance together by backward Euler. Model fields stay constant. Set storage and initial values in each equation.">Time model</strong>
      <select aria-label="Stage time model" value={time?"time":"steady"} onChange={e=>setTime(e.target.value==="time"?{duration:1,steps:20}:undefined)}>
        <option value="steady">Steady</option>
        <option value="time" disabled={!transientAllowed}>Transient</option>
      </select>
    </div>}
    {!!used&&time&&<div className="stage-clock">
      <label>Duration (s)<input type="number" step="any" value={time.duration} onChange={e=>setTime({...time,duration:+e.target.value})}/></label>
      <label>Steps<input type="number" min={1} max={200} value={time.steps} onChange={e=>setTime({...time,steps:+e.target.value})}/></label>
    </div>}
    {!!used && !time && (!!targets.length||feedback) && <details className="stage-loop" open={!!feedback||undefined}>
      <summary data-help="Add gain × (field mean − reference) to the original input. Re-solve with 50% relaxation until convergence, up to 40 solves.">Feedback{feedback?" · "+feedback.field+" → "+feedback.target:""}</summary>
      <label>Return mean of<select aria-label="Feedback field" value={feedback?.field??""} onChange={e=>{
        const row=stages.flat().find(r=>r.name===e.target.value);
        connect(row?{field:row.name,unit:row.unit,target:targets[0].key,gain:1,reference:0}:undefined);fail("");
      }}>
        <option value="">Off</option>
        {targets.length>0&&stages.flat().map(r=><option key={r.name} value={r.name}>{r.name} · {r.unit}</option>)}
      </select></label>
      {feedback&&<>
        <label>Adjust<select value={feedback.target} onChange={e=>connect({...feedback,target:e.target.value})}>
          {!targets.some(t=>t.key===feedback.target)&&<option value={feedback.target}>Reconnect input</option>}
          {targets.map(t=><option value={t.key} key={t.key}>{t.label}</option>)}
        </select></label>
        <label>Gain<input type="number" step="any" value={feedback.gain} onChange={e=>connect({...feedback,gain:+e.target.value})}/></label>
        <label>Reference · {feedback.unit}<input type="number" step="any" value={feedback.reference} onChange={e=>connect({...feedback,reference:+e.target.value})}/></label>
      </>}
    </details>}
    {error&&<p role="alert">{error}</p>}
    <div className="eq-title stage-footer">
      <button disabled={!sources.length||used>=limits.equationMax} onClick={()=>{setPreset(undefined);startWith("");edit(stages.length)}}
        data-help="Start with a one-micrometre smoothing length, unit gain and insulated boundaries."><Plus size={15}/>Add stage</button>
      {(used>0||model.fieldSystem)&&<button className="primary" onClick={()=>{
        try{
          stages.forEach(rows=>checkEquations(rows,model.format));
          const system:FieldSystem={version:1,stages,...(feedback?{feedback}:{}),...(time?{time}:{}),...(refined.length?{refined}:{})};
          if(feedback&&!targets.some(t=>t.key===feedback.target))throw Error("Choose a valid feedback input.");
          if(stages.length){fieldOrder(system);checkPorts(system,available)}
          save(stages.length?system:undefined);
        }catch(e){fail((e as Error).message)}
      }}>{stages.length||!model.fieldSystem?"Apply coupled fields":"Remove coupled fields"}</button>}
    </div>
  </section>;
}
