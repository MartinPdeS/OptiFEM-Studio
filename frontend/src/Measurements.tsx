import { studyLabels } from "./studyScale";
import { locate } from "./tetra";
import { useMemo, useState } from "react";
import { numeric, download, type Result } from "./model";
import type { VolumeResult } from "./solid";
import { distribution, spectrum, polarization } from "./statistics";

function Bars({values,labels,selected,pick}:{values:number[];labels:string[];selected:number;pick:(index:number)=>void}) {
  const peak=Math.max(...values)||1;
  return <div className="measure-bars">{values.map((value,i)=>
    <button key={i} title={labels[i]} aria-label={labels[i]} aria-pressed={i===selected} onClick={()=>pick(i)}>
      <span style={{height:Math.max(1,100*value/peak)+"%"}}/>
    </button>)}</div>;
}

export function Distribution({data,field}:{data:Result|VolumeResult;field:{values:number[];cellValues?:number[];unit:string}}) {
  const [count,resize]=useState<16|32|64>(32);
  const stats=useMemo(()=>distribution(data,field,count),[data,field,count]);
  const [input,change]=useState("");
  if(!stats)return <p>No finite field samples.</p>;
  const {min,max,bins,rms,position,quantiles,values,weights,total}=stats;
  const threshold=(i:number)=>i===bins.length?max:min+(max-min)*i/bins.length;
  const unit=field.unit;
  const measure="volumes" in data?"volume":"area";
  const sizeUnit="volumes" in data?"µm³":"µm²";
  const limit=input.trim()?Number(input):quantiles[2];
  const above=weights.reduce((sum,w,i)=>sum+(values[i]>=limit?w:0),0);
  const edges=studyLabels(Array.from({length:bins.length+1},(_,i)=>threshold(i)),6);
  const labels=studyLabels(quantiles,7);
  const index=limit>max||limit<min?-1:Math.max(0,bins.findLastIndex((_,i)=>threshold(i)<=limit));
  return <section className="measure-grid">
    <div><strong>Cell distribution · {unit}</strong>
      <Bars values={bins} selected={index} pick={i=>change(String(threshold(i)))} labels={bins.map((v,i)=>edges[i]+" – "+edges[i+1]+" · "+numeric(100*v)+"%")}/>
      <div className="spread"><span>{edges[0]}</span><span>{edges.at(-1)}</span></div>
      <p>P05 {labels[0]} · Median {labels[1]} · P95 {labels[2]} {unit}</p>
      <select aria-label="Histogram bins" value={count} onChange={e=>resize(Number(e.target.value) as 16|32|64)}>
        {[16,32,64].map(n=><option key={n} value={n}>{n} bins</option>)}
      </select>
      <button onClick={()=>download(["lower,upper,"+measure+"_fraction,"+measure+"_"+sizeUnit,...bins.map((v,i)=>[threshold(i),threshold(i+1),v,v*total].join(","))].join("\n"),"distribution.csv")}>Export distribution</button>
    </div>
    <div>
      <label>At or above {unit} <input aria-label="Field threshold" type="number" step="any" value={input} placeholder={String(quantiles[2])}
        onChange={e=>change(e.target.value)}/></label>
      <p><strong>{numeric(100*above/total)}% of {measure} · {numeric(above)} {sizeUnit}</strong></p>
      <small>Blank uses P95. Whole elements count by {measure} using {"volumes" in data && !field.cellValues?"nodal averages":"cell values"}.</small>
      <p>RMS · {numeric(rms)} {unit}</p>
      <p>Peak cell center · ({position.map(v=>numeric(v,4)).join(", ")}) µm</p>
    </div>
  </section>;
}

export function Spectrum({samples,index,duration,unit}:{samples:number[][];index:number;duration:number;unit:string}) {
  const bins=useMemo(()=>spectrum(samples.map(row=>row[index]),duration),[samples,index,duration]);
  const [picked,pick]=useState<number>();
  if(!bins.length)return null;
  const amplitudes=bins.map(b=>b.amplitude);
  const maximum=Math.max(...amplitudes);
  const selected=picked!==undefined && picked<bins.length ? picked : amplitudes.indexOf(maximum);
  const format=(i:number)=>numeric(bins[i].frequency*1000,5)+" MHz · "+numeric(bins[i].amplitude,5)+" "+unit;
  return <section className="measure-grid">
    <div><strong>Probe spectrum · {unit}</strong>
      <Bars values={amplitudes} labels={bins.map((_,i)=>format(i))} selected={selected} pick={pick}/>
      <div className="spread"><span>{numeric(bins[0].frequency*1000)} MHz</span><span>{numeric(bins.at(-1)!.frequency*1000)} MHz</span></div>
    </div>
    <div><strong>{maximum?format(selected):"Constant signal"}</strong>
      <p>Mean removed · Hann window</p>
      <button onClick={()=>download(["frequency_Hz,amplitude",...bins.map(b=>[b.frequency*1e9,b.amplitude].join(","))].join("\n"),"probe-spectrum.csv")}>Export spectrum</button>
    </div>
  </section>;
}

export function Polarization({data,probe}:{data:VolumeResult;probe?:[number,number,number]}) {
  const hit=locate(data,probe ?? [0,0,0]);
  if(!hit)return <p>Place a probe inside the guide.</p>;
  const components=["Re Ex","Im Ex","Re Ey","Im Ey"].map(name=>data.fields.find(f=>f.name===name)?.cellValues?.[hit.cell]);
  if(components.some(v=>v===undefined))return <p>Recompute to obtain complex cell fields.</p>;
  const ellipse=polarization(components[0]!,components[1]!,components[2]!,components[3]!);
  if(!ellipse)return <p>Zero transverse electric field.</p>;
  const {orbit,azimuth,ellipticity,q,u,v,intensity}=ellipse;
  const scale=54/Math.sqrt(intensity);
  return <section className="measure-grid">
    <svg viewBox="-80 -72 160 144" height="140" style={{margin:"auto"}} aria-label="Polarization ellipse">
      <path d="M-65 0H65 M0 -60V60" stroke="var(--line)"/>
      <text x="65" y="-3" fill="var(--mute)">x</text><text x="4" y="-54" fill="var(--mute)">y</text>
      <polyline points={orbit.map(([x,y])=>[x*scale,-y*scale].join(",")).join(" ")} fill="none" stroke="var(--blue)" strokeWidth="2"/>
      <circle cx={orbit[0][0]*scale} cy={-orbit[0][1]*scale} r="3" fill="#e89839"><title>Phase zero</title></circle>
    </svg>
    <div><strong>{probe?"Latest probe":"Domain center"} · transverse E</strong>
      <p>Azimuth {azimuth===undefined?"undefined":numeric(azimuth,4)+"°"} · Ellipticity {numeric(ellipticity,4)}°</p>
      <p>Normalized Stokes · {[q,u,v].map(value=>numeric(value,4)).join(" / ")}</p>
      <button onClick={()=>download(["phase_deg,Ex_V_per_m,Ey_V_per_m",...orbit.map(([x,y],i)=>[i*3.75,x,y].join(","))].join("\n"),"polarization.csv")}>Export ellipse</button>
    </div>
  </section>;
}
