import {useRef, useState} from "react";
import profiles from "../../optifem_studio/features.json";
import {downloadBlob} from "./archive";
import {Choice, NumberBox} from "./controls";

const labels = {plate:"Rounded plate", chamfer:"Chamfered plate", cylinder:"Cylinder", polygon:"Polygon extrusion", loft:"Circular loft", revolve:"Revolved rectangle", sweep:"Swept disk"};
const operations = {part:"New part", add:"Union", cut:"Subtract", intersect:"Intersect"};
const placement = {x:0, y:0, z:0, count:1, pitch:0, orbit:0};
type Profile = keyof typeof labels;
type Feature = typeof placement & {profile: Profile; operation:string} & Record<string, string|number>;
const initial: Feature[] = [
  {...placement, profile:"plate", operation:"part", ...profiles.plate},
  {...placement, profile:"cylinder", operation:"cut", ...profiles.cylinder, radius:2, z:-1, count:4, orbit:10},
];
const dimensions: Record<string,string> = {topRadius:"Top radius",bend:"Bend radius",count:"Instances",pitch:"X pitch",orbit:"Orbit radius"};

export function CadFeatures({disabled, lock, inspect, clear}:{
  disabled:boolean; lock:(v:boolean)=>void; inspect:(file:File)=>Promise<void>; clear:()=>void;
}) {
  const [features, set] = useState(initial);
  const [index, select] = useState(0);
  const [error, fail] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const active = features[index];
  const recipe = JSON.stringify({version:1,features},null,2);
  function edit(next:Feature[], at:number) {
    clear();
    fail("");
    set(next);
    select(at);
  }
  function update(feature:Feature) {
    edit(features.map((f,i)=>i===index?feature:f),index);
  }
  async function build(file?:File) {
    lock(true);
    fail("");
    try {
      if(file && file.size>128000) throw Error("Choose a design under 128 kB.");
      const body=file?await file.text():recipe;
      const response=await fetch("/api/section/design",{method:"POST",headers:{"Content-Type":"application/json"},body});
      if(!response.ok) throw Error((await response.json()).error || "Could not build this design.");
      if(file) edit(JSON.parse(body).features,0);
      await inspect(new File([await response.blob()],"Design.step",{type:"model/step"}));
    } catch(e) {fail((e as Error).message)}
    finally {lock(false)}
  }
  return <details className="cad-design">
    <summary>Parametric design · {features.length} features</summary>
    <fieldset disabled={disabled} className="step-import">
      <small>Build in millimetres. Profiles start at Z and extend upward. Save the design before closing Assembly.</small>
      <nav aria-label="Feature history">{features.map((f,i)=>
        <button key={i} aria-pressed={i===index} onClick={()=>select(i)}>{i+1} · {labels[f.profile]} <small>{operations[f.operation as keyof typeof operations]}</small></button>)}</nav>
      <div className="cad-actions">
        <button disabled={features.length>=24} onClick={()=>edit([...features,{...placement,profile:"cylinder",operation:"part",...profiles.cylinder}],features.length)}>Add feature</button>
        <button disabled={features.length>=24} onClick={()=>edit([...features,active],features.length)}>Duplicate</button>
        <button disabled={features.length===1} onClick={()=>edit(features.filter((_,i)=>i!==index).map((f,i)=>i?f:{...f,operation:"part"}),Math.max(0,index-1))}>Remove</button>
      </div>
      <Choice label="Profile" value={active.profile} choices={labels} onChange={v=>{
        const profile=v as Profile;
        const {operation,x,y,z,count,pitch,orbit}=active;
        update({profile,operation,x,y,z,count,pitch,orbit,...profiles[profile]});
      }}/>
      {index>0&&<Choice label="Operation" value={active.operation} choices={operations} onChange={operation=>update({...active,operation})}/>}
      {Object.keys({...profiles[active.profile],...placement}).map(key=>{
        const integer=["sides","count"].includes(key);
        if(["pitch","orbit"].includes(key)&&active.count===1)return null;
        return <NumberBox key={index+active.profile+key} label={dimensions[key]??key[0].toUpperCase()+key.slice(1)}
          value={Number(active[key])} integer={integer} unit={integer?"":key==="angle"?"°":"mm"}
          min={key==="count"?1:key==="sides"?3:["x","y","z","pitch"].includes(key)?-10000:key==="orbit"||key==="radius"&&active.profile==="plate"?0:0.001}
          max={integer?32:key==="angle"?360:10000}
          onChange={v=>update({...active,[key]:v,...(key==="count"&&v===1?{orbit:0,pitch:0}:{})})}/>;
      })}
      {active.count>1&&<small>Set one spacing only. X pitch repeats along X. Orbit distributes instances around the local Z axis.</small>}
      <div className="cad-actions">
        <button className="primary" onClick={()=>void build()}>Build & inspect</button>
        <button onClick={()=>downloadBlob(new Blob([recipe],{type:"application/json"}),"Design.json")}>Save design</button>
        <button onClick={()=>input.current?.click()}>Open design</button>
        <input ref={input} hidden type="file" accept=".json" aria-label="Design file" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";if(file)void build(file);
        }}/>
      </div>
      {error&&<p role="alert">{error}</p>}
    </fieldset>
  </details>
}
