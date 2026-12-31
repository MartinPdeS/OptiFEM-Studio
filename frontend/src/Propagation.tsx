import { formatQuantity } from "./quantities";
import { useState } from "react";
import { Choice, NumberBox } from "./controls";
import { InspectorCard } from "./InspectorCard";
import { download, numeric } from "./model";

const defaults = {power:1,length:1,width:0.3,beta2:-20,beta3:0.1,beta4:0,gamma:1000,coupling:1,mismatch:0,tolerance:1e-6};
const inputs: Record<keyof typeof defaults,[string,string,number,number]> = {
  power:["Input power","W",1e-8,1e6],length:["Length","m",1e-6,1e5],
  width:["1/e half-width","ps",.001,1e4],beta2:["β₂","ps²/km",-1e6,1e6],
  beta3:["β₃","ps³/km",-1e6,1e6],beta4:["β₄","ps⁴/km",-1e6,1e6],
  gamma:["Kerr γ","1/(W km)",-1e6,1e6],coupling:["Coupling","1/(m √W)",0,1e6],
  mismatch:["Phase mismatch","rad/m",-1e8,1e8],tolerance:["Local tolerance","",1e-10,1e-3],
};
type Response = {samples:number[][];spectrum?:number[][];drift:number;edge?:number};

export function Propagation() {
  const [kind,choose] = useState("pulse");
  const [settings,edit] = useState(defaults);
  const [result,show] = useState<Response>();
  const [busy,run] = useState(false);
  const [error,fail] = useState("");
  const [spectral,toggle] = useState(false);
  const pulse = kind==="pulse";
  const spectrum = pulse && spectral;
  const rows = spectrum ? result?.spectrum : result?.samples;
  const peak = rows && Math.max(...rows.flatMap(row=>row.slice(1)));
  const axis = spectrum?"Detuning (THz)":pulse?"Time (ps)":"Distance (m)";
  const unit = spectrum?"J/Hz":"W";
  const names = pulse?["Input","Output"]:["Pump","Harmonic"];
  return <InspectorCard title="Nonlinear propagation" expanded={false}>
    <small>Independent single-mode calculation. Supply the coefficients for your guide. These settings last while this panel is open.</small>
    <fieldset disabled={busy} className="propagation-inputs">
      <Choice label="Propagation" choices={{pulse:"Gaussian pulse",harmonic:"Continuous wave · SHG"}} value={kind}
        onChange={v=>{choose(v);show(undefined);fail("")}}/>
      {(Object.keys(settings) as (keyof typeof defaults)[]).filter(key=>pulse?!["coupling","mismatch"].includes(key):!["width","beta2","beta3","beta4","gamma"].includes(key)).map(key=>{
        const [label,unit,min,max]=inputs[key];
        return <NumberBox key={key} label={label} unit={unit} min={min} max={max} fixedUnit value={settings[key]}
          onChange={v=>{edit(prev=>({...prev,[key]:v}));show(undefined);fail("")}}/>;
      })}
      <button type="button" className="fields-export" onClick={async()=>{
        run(true);fail("");show(undefined);
        try {
          const response=await fetch("/api/section/propagation",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,...settings})});
          const data=await response.json();
          if(!response.ok) throw Error(data.error || "Propagation failed");
          show(data);
        } catch(e) {fail(String(e))} finally {run(false)}
      }}>{busy?"Computing…":"Run propagation"}</button>
    </fieldset>
    {error && <small role="alert">{error}</small>}
    {result && rows && peak && <div className="solver-trace">
      {pulse && <label><input type="checkbox" checked={spectral} onChange={e=>toggle(e.target.checked)}/> Spectrum</label>}
      <svg viewBox="0 0 260 135" role="img" aria-label={names.join(" and ")+" versus "+axis}>
        <path d="M8 21V105H252" stroke="currentColor" opacity=".4" fill="none"/>
        {names.map((name,i)=><polyline key={name} fill="none" stroke={i?"var(--accent)":"currentColor"} strokeDasharray={i?undefined:"4 3"} strokeWidth="1.6"
          points={rows.map((r,j)=>[8+244*j/(rows.length-1),105-84*r[i+1]/peak].join(",")).join(" ")}/>)}
        <text x="8" y="13">{formatQuantity(peak,unit,3)}</text>
        <text x="8" y="120">{numeric(rows[0][0],3)}</text><text x="130" y="131" textAnchor="middle">{axis}</text>
        <text x="252" y="120" textAnchor="end">{numeric(rows.at(-1)![0],3)}</text>
      </svg>
      <small>Dashed · {names[0]}　Solid · {names[1]}</small>
      <div className="metric">{pulse?"Energy":"Power"} drift<b>{numeric(result.drift*100,3)}%</b></div>
      {!pulse && <div className="metric">Conversion<b>{numeric(100*rows.at(-1)![2]/settings.power,4)}%</b></div>}
      {(result.edge??0)>1e-5 && <small role="alert">Pulse reaches the periodic boundary. Shorten the propagation distance.</small>}
      <button type="button" className="fields-export" onClick={()=>download(JSON.stringify({kind,settings,...result,units:{samples:pulse?"ps, W, W":"m, W, W",spectrum:"THz, J/Hz, J/Hz",inputs}},null,2),"propagation.json")}>Export propagation</button>
    </div>}
  </InspectorCard>;
}
