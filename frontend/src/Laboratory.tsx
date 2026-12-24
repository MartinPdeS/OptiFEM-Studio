import { useEffect, useRef, useState } from "react";
import { NumberBox } from "./controls";
import { download } from "./model";

type Inputs = Record<string,number>;
export type Study = {
  title:string; experiment:string; preset:Inputs;
  controls:Record<string,[string,string,number,number,number,number]>;
};
type Scattering = {real:number[][]; imaginary:number[][]; beta:number[]; left:number};
type Report = {
  scattering?:Scattering;
  trajectory?:{x:number[];time_ms:number[]};
  axes:[string,number,number][]; maps:Record<string,number[][]>; metrics:Inputs;
  levels:number[]; values:number[]; refinement:string; reference:string; interpretation:string;
};
const format = (v:number) => Number(v.toPrecision(5)).toString();

function PortMatrix({matrix}:{matrix:Scattering}) {
  const [selected, select] = useState([0,0]);
  const [outgoing,incident] = selected;
  const label = (index:number) => index < matrix.left ? "L"+(index+1) : "R"+(index-matrix.left+1);
  const amplitude = matrix.real[outgoing][incident];
  const quadrature = matrix.imaginary[outgoing][incident];
  const phase = Math.atan2(quadrature,amplitude)*180/Math.PI;
  const csv = [
    "outgoing,incident,real,imaginary,power_fraction,beta_out_rad_per_m,beta_in_rad_per_m",
    ...matrix.real.flatMap((row,i)=>row.map((v,j)=>[label(i),label(j),v,matrix.imaginary[i][j],v*v+matrix.imaginary[i][j]**2,matrix.beta[i],matrix.beta[j]].join(","))),
  ].join("\n");
  return <section className="lab-ports" aria-label="Scattering matrix">
    <div className="lab-toolbar">
      <strong>Port power (%)</strong>
      <button onClick={()=>download(csv,"scattering.csv")}>Export S matrix</button>
    </div>
    <table aria-label="Outgoing rows and incident columns">
      <thead><tr><th>Out ↓ In →</th>{matrix.beta.map((_,j)=><th key={j} scope="col">{label(j)}</th>)}</tr></thead>
      <tbody>{matrix.real.map((row,i)=><tr key={i}>
        <th scope="row">{label(i)}</th>
        {row.map((v,j)=>{
          const power=v*v+matrix.imaginary[i][j]**2;
          return <td key={j}><button aria-label={label(j)+" to "+label(i)} aria-pressed={i===outgoing && j===incident}
            onClick={()=>select([i,j])} style={{backgroundColor:"color-mix(in srgb, var(--blue) "+Math.min(38,Math.sqrt(power)*38)+"%, transparent)"}}>
            {(100*power).toFixed(2)}
          </button></td>;
        })}
      </tr>)}</tbody>
    </table>
    <output>{label(incident)} → {label(outgoing)} · |S| {format(Math.hypot(amplitude,quadrature))} · {Math.hypot(amplitude,quadrature)<1e-10 ? "Phase undefined" : format(phase)+"°"}</output>
    <small>Each column excites one mode. The field above combines both left inputs.</small>
  </section>;
}

function Field({report, layer, id, inputs}:{report:Report;layer:string;id:string;inputs:Inputs}) {
  const [frame,scrub]=useState(0);
  const ref = useRef<HTMLCanvasElement>(null);
  const [probe, setProbe] = useState("");
  const data = report.maps[layer];
  const rows=data.length, cols=data[0].length;
  const [x,y]=report.axes;
  const low=Math.min(...data.map(row=>Math.min(...row)));
  const high=Math.max(...data.map(row=>Math.max(...row)));
  const signed=low<0;
  const colors=signed ? ["#41cfff","#112038","#ffaf49"] : ["#101530","#42318d","#186baa","#18bbaa","#ffda65","#fff6d5"];
  const scale=colors.join(",");
  useEffect(()=>{
    const canvas=ref.current!;
    const ctx=canvas.getContext("2d")!;
    const palette=document.createElement("canvas");
    palette.width=256; palette.height=1;
    const paint=palette.getContext("2d")!;
    const gradient=paint.createLinearGradient(0,0,256,0);
    const stops=scale.split(",");
    stops.forEach((color,i)=>gradient.addColorStop(i/(stops.length-1),color));
    paint.fillStyle=gradient;
    paint.fillRect(0,0,256,1);
    const pixels=paint.getImageData(0,0,256,1).data;
    const image=ctx.createImageData(cols,rows);
    data.forEach((line,j)=>line.forEach((value,i)=>{
      const index=4*Math.round(255*(value-low)/(high-low||1));
      image.data.set(pixels.subarray(index,index+4),4*((rows-1-j)*cols+i));
    }));
    ctx.putImageData(image,0,0);
    setProbe("");
  },[data,rows,cols,scale,low,high]);
  return <div className="lab-field">
    <div className="lab-vertical">{y[1]} — {y[0]} — {y[2]}</div>
    <div>
      <div style={{position:"relative"}}>
        <canvas aria-label={layer} ref={ref} width={cols} height={rows}
          style={{aspectRatio:["ring","trap","mirror"].includes(id)?"1":"1.75"}}
          onPointerLeave={()=>setProbe("")}
          onPointerMove={event=>{
            const box=event.currentTarget.getBoundingClientRect();
            const i=Math.min(cols-1,Math.max(0,Math.floor((event.clientX-box.left)*cols/box.width)));
            const j=rows-1-Math.min(rows-1,Math.max(0,Math.floor((event.clientY-box.top)*rows/box.height)));
            setProbe(format(x[1]+(x[2]-x[1])*i/(cols-1))+" , "+format(y[1]+(y[2]-y[1])*j/(rows-1))+"  →  "+format(data[j][i]));
          }} />
        {id==="ring" && <svg viewBox="0 0 400 400" className="lab-outline" aria-label="Ring and bus boundaries">
          <circle cx="200" cy="175" r="76"/><circle cx="200" cy="175" r="112"/>
          <path d="M0 305H400 M0 341H400"/>
        </svg>}
        {report.trajectory && <span className="lab-point" style={{left:(0.5+report.trajectory.x[frame]/3)*100+"%",bottom:"50%",width:inputs.radius/15+"%",height:inputs.radius/15+"%"}}/>}
        {id==="grating" && <span className="lab-point" style={{left:(inputs.angle+5)/35*100+"%",bottom:(inputs.offset+10)*5+"%"}}/>}
        {id==="cavity" && <span className="lab-scan" style={{bottom:(inputs.wavelength-1450)/2+"%"}}/>}
      </div>
      <div className="lab-axis">{x[1]} — {x[0]} — {x[2]}</div>
      <div className="lab-scale">{format(low)} <i style={{background:"linear-gradient(90deg,"+scale+")"}}/> {format(high)}</div>
      <div className="lab-axis">{probe||layer}</div>
      {report.trajectory && <label>Release · {format(report.trajectory.time_ms[frame])} ms · x = {format(report.trajectory.x[frame])} µm
        <input aria-label="Time after release" type="range" min={0} max={120} value={frame} onChange={event=>scrub(+event.target.value)}/>
      </label>}
    </div>
  </div>;
}

export function Laboratory({id,study}:{id:string;study:Study}) {
  const controls=Object.entries(study.controls);
  const defaults=Object.fromEntries(controls.map(([key,spec])=>[key,spec[5]]));
  const [inputs,setInputs]=useState<Inputs>(defaults);
  const [result,show]=useState<{report:Report; inputs:Inputs}>();
  const [layer,select]=useState("");
  const [error,fail]=useState("");
  useEffect(()=>{
    const controller=new AbortController();
    fail("");
    const timeout=setTimeout(async()=>{
      try {
        const response=await fetch("/api/section/laboratory",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({study:id,parameters:inputs}),signal:controller.signal});
        const report=await response.json();
        if(!response.ok) throw Error(report.error);
        if(!controller.signal.aborted) show({report,inputs});
      } catch(reason) { if(!controller.signal.aborted) fail(String(reason)); }
    },220);
    return ()=>{clearTimeout(timeout);controller.abort();};
  },[id,inputs]);
  const report=result?.report;
  const busy=result?.inputs!==inputs;
  const layers=Object.keys(report?.maps??{});
  const current=layers.includes(layer)?layer:layers[0];
  const values=report?.values??[];
  const last=values.length-1;
  const delta=Math.abs(values[last]-values[last-1]);
  return <section className="digital-lab">
    <div className="lab-toolbar">
      <button className="primary" onClick={()=>setInputs({...defaults,...study.preset})}>{study.experiment}</button>
      <button onClick={()=>setInputs(defaults)}>Reset</button>
      <button disabled={busy} onClick={()=>download(JSON.stringify(report),id+".json")}>Export JSON</button>
    </div>
    <div className="lab-controls">
      {controls.map(([key,[label,unit,min,max,step]])=><div key={key}>
        <NumberBox label={label} unit={unit} fixedUnit min={min} max={max} integer={!unit && step===1} value={inputs[key]} onChange={v=>setInputs({...inputs,[key]:v})}/>
        <input aria-label={label+" slider"} type="range" min={min} max={max} step={step} value={inputs[key]} onChange={e=>setInputs({...inputs,[key]:Number(e.target.value)})}/>
      </div>)}
    </div>
    {error ? <p role="alert">{error}</p> : busy && <span role="status">Calculating…</span>}
    {report && result && !error && <div aria-busy={busy}>
      <div className="lab-metrics">{Object.entries(report.metrics).map(([label,value])=><div key={label}>{label}<b>{format(value)}</b></div>)}</div>
      <div className="lab-body">
        <div>
          {layers.length>1 && <div className="lab-toolbar">{layers.map(name=><button key={name} aria-pressed={name===current} onClick={()=>select(name)}>{name}</button>)}</div>}
          <Field report={report} id={id} layer={current} inputs={result.inputs}/>
          {report.scattering && <PortMatrix matrix={report.scattering}/>}
        </div>
        <div>
          <strong>{id==="splitter" ? "Optimization" : "Convergence"}</strong>
          <small>{report.refinement}</small>
          <div className="lab-history">
            {report.levels.map((level,i)=><div key={level}><span>{level}</span><i style={{width:100*values[i]/(Math.max(...values)||1)+"%"}}/><span>{format(values[i])}</span></div>)}
          </div>
          {last>0 && <small>Last change · {values[last] ? format(100*delta/Math.abs(values[last]))+"%" : format(delta)+" absolute"}</small>}
          <strong>Reference</strong>
          <p>{report.reference}</p>
          <strong>Interpretation</strong>
          <p>{report.interpretation}</p>
        </div>
      </div>
    </div>}
  </section>;
}
