import { TemplateButton, type CreateProject } from "./TemplateButton";
import {formatQuantity} from "./quantities";
import {SheathView,FocusDesign,type FocusReport} from "./SheathView";
import { useEffect, useMemo, useRef, useState } from "react";
import { NumberBox } from "./controls";
import { download } from "./model";

type Inputs = Record<string,number>;
export type Study = {
  title:string; experiment:string; preset:Inputs;
  controls:Record<string,[string,string,number,number,number,number]>;
};
type Scattering = {real:number[][]; imaginary:number[][]; beta:number[]; left:number};
type Report = {
  sensitivity?:{initial:number[];checks:{direction:number;step:number;adjoint:number;finite:number;passed:boolean}[]};
  channel?:FocusReport;
  movie?:{frames:number[][][];times:number[]};
  scattering?:Scattering;
  polarization?:{wavelengths:number[];mueller:number[][][];optimum:number};
  warning?:string;
  front?:{phase:number;bar:number;cross:number}[];
  spectrum?:{wavelength_nm:number[];through_percent:number[];drop_percent:number[]};
  trajectory?:{x:number[];time_ms:number[]};
  axes:[string,number,number][]; maps:Record<string,number[][]>; metrics:Inputs;
  levels:number[]; values:number[]; refinement:string; reference:string; interpretation:string;
};
const format = (v:number) => Number(v.toPrecision(5)).toString();

function FilterSpectrum({data,circuit}:{circuit:boolean;data:NonNullable<Report["spectrum"]>}) {
  const {wavelength_nm:waves,through_percent:through,drop_percent:drop}=data;
  const [sample,select]=useState(0);
  const x=sample/(waves.length-1);
  const traces=useMemo(()=>[through,drop].map(trace=>trace.map((power,i)=>(500*i/(waves.length-1)).toFixed(2)+","+(105-power).toFixed(2)).join(" ")),[through,drop,waves]);
  const csv=()=>download([circuit?"wavelength_nm,bar_percent,cross_percent":"wavelength_nm,through_percent,drop_percent",...waves.map((wave,i)=>[wave,through[i],drop[i]].join(","))].join("\n"),circuit?"circuit.csv":"ring-filter.csv");
  return <section className="lab-spectrum">
    <div className="lab-toolbar">
      <strong>Port power (%)</strong>
      <button onClick={csv}>Export spectrum</button>
    </div>
    <output>{waves[sample].toFixed(4)} nm · <span style={{color:"var(--blue)"}}>{circuit?"Bar":"Through"} {format(through[sample])}%</span> · <span style={{color:"var(--filter-drop)"}}>{circuit?"Cross":"Drop"} {format(drop[sample])}%</span></output>
    <svg viewBox="0 0 500 110" role="img" aria-label="Through and drop powers by wavelength"
      onPointerMove={event=>{
        const box=event.currentTarget.getBoundingClientRect();
        select(Math.max(0,Math.min(waves.length-1,Math.round((event.clientX-box.left)/box.width*(waves.length-1)))));
      }}>
      {[0,50,100].map(y=><path key={y} d={"M0 "+(5+y)+"h500"} stroke="var(--line)"/>)}
      {traces.map((points,j)=><polyline key={j} stroke={j?"var(--filter-drop)":"var(--blue)"} fill="none" strokeWidth="1.5"
        points={points}/>)}
      <path d={"M"+500*x+" 0v110"} stroke="currentColor" strokeDasharray="3 3"/>
    </svg>
    <input type="range" min={0} max={waves.length-1} aria-label="Spectrum sample" value={sample} onChange={event=>select(+event.target.value)}/>

  </section>;
}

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

function Field({report, layer, id, inputs, step, range, study}:{report:Report;layer:string;id:string;inputs:Inputs;step:number;range:number[];study:Study}) {
  const [frame,scrub]=useState(0);
  const ref = useRef<HTMLCanvasElement>(null);
  const [probe, setProbe] = useState("");
  const data = report.movie?.frames[step]??report.maps[layer];
  const rows=data.length, cols=data[0].length;
  const [x,y]=report.axes;
  const [minimum,maximum]=range;
  const magnitude=Math.max(Math.abs(minimum),Math.abs(maximum));
  // Keep zero at the neutral color for signed fields, ignoring numerical noise.
  const signed=minimum < -32*Number.EPSILON*magnitude && maximum > 32*Number.EPSILON*magnitude;
  const low=signed ? -magnitude : minimum < 0 && minimum >= -32*Number.EPSILON*magnitude ? 0 : minimum;
  const high=signed ? magnitude : maximum;
  const colors=signed ? ["#41cfff","#112038","#ffaf49"] : ["#101530","#42318d","#186baa","#18bbaa","#ffda65","#fff6d5"];
  const scale=colors.join(",");
  const aspect=["ring","trap","mirror","nanothermal"].includes(id)?1:id==="wake"?2:1.75;
  const [saving,save]=useState(false);
  const [failure,warn]=useState("");
  const job=useRef<AbortController|null>(null);
  useEffect(()=>()=>job.current?.abort(),[]);
  function raster(canvas:HTMLCanvasElement,data:number[][]){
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
      const index=4*Math.min(255,Math.max(0,Math.round(255*(value-low)/(high-low||1))));
      image.data.set(pixels.subarray(index,index+4),4*((rows-1-j)*cols+i));
    }));
    ctx.putImageData(image,0,0);
  }
  useEffect(()=>{
    raster(ref.current!,data);
    setProbe("");
  },[data,rows,cols,scale,low,high]);
  async function publish(movie:boolean){
    const controller=new AbortController();
    job.current=controller;
    save(true);
    warn("");
    let recorder:MediaRecorder|undefined;
    let stream:MediaStream|undefined;
    try{
      const paper=document.createElement("canvas");
      paper.width=movie?1920:3200;
      paper.height=movie?1080:1800;
      const pen=paper.getContext("2d")!;
      pen.scale(paper.width/1920,paper.height/1080);
      const source=document.createElement("canvas");
      source.width=cols;source.height=rows;
      const chunks:Blob[]=[];
      let finished:Promise<void>|undefined;
      if(movie){
        stream=paper.captureStream(12);
        recorder=new MediaRecorder(stream,{videoBitsPerSecond:12000000});
        recorder.ondataavailable=e=>chunks.push(e.data);
        finished=new Promise(resolve=>recorder!.onstop=()=>resolve());
        recorder.start();
      }
      const frames=movie?report.movie!.frames:[data];
      for(const [index,sample] of frames.entries()){
        if(controller.signal.aborted)return;
        raster(source,sample);
        pen.setLineDash([]);pen.fillStyle="#ffffff";pen.fillRect(0,0,1920,1080);
        pen.fillStyle="#142139";pen.font="bold 38px system-ui";pen.textAlign="left";
        pen.fillText(study.title,130,62,1040);
        const t=report.movie?.times[movie?index:step];
        pen.textAlign="right";pen.font="32px system-ui";
        pen.fillText(layer+(t===undefined?"":"   t = "+format(t)+" s"),1790,62,620);
        const width=724*aspect,left=960-width/2;
        pen.drawImage(source,left,100,width,724);
        if(id==="wake"){
          pen.beginPath();pen.arc(left+width/4,462,724/12,0,Math.PI*2);
          pen.fillStyle="#778396";pen.fill();pen.fillStyle="#142139";
        }
        if(id==="biosensor"){
          const yScan=824-724*(inputs.index-1.33)/.05;
          pen.strokeStyle="#152543";pen.lineWidth=2;pen.setLineDash([12,8]);
          pen.beginPath();pen.moveTo(left,yScan);pen.lineTo(left+width,yScan);pen.stroke();
        }
        pen.font="28px system-ui";
        pen.fillText(format(y[2]),left-14,123,98);pen.fillText(format(y[1]),left-14,824,98);
        pen.fillText(format(x[2]),left+width,866);
        pen.textAlign="left";pen.fillText(format(x[1]),left,866);
        pen.textAlign="center";pen.fillText(x[0],960,866);
        pen.save();pen.translate(left-78,462);pen.rotate(-Math.PI/2);pen.fillText(y[0],0,0);pen.restore();
        const gradient=pen.createLinearGradient(380,0,1540,0);
        colors.forEach((c,i)=>gradient.addColorStop(i/(colors.length-1),c));
        pen.fillStyle=gradient;pen.fillRect(380,912,1160,34);
        pen.fillStyle="#142139";pen.fillText(format(low),250,940);pen.fillText(format(high),1670,940);
        pen.fillText(Object.entries(inputs).map(([key,v])=>study.controls[key][0]+" = "+format(v)+" "+study.controls[key][1]).join("     "),960,1020,1630);
        if(movie)await new Promise(resolve=>setTimeout(resolve,100));
      }
      if(recorder){recorder.stop();await finished;}
      if(controller.signal.aborted)return;
      const blob=recorder?new Blob(chunks,{type:recorder.mimeType}):await new Promise<Blob|null>(resolve=>paper.toBlob(resolve));
      if(!blob?.size)throw Error("Empty recording");
      const link=document.createElement("a");
      link.href=URL.createObjectURL(blob);
      link.download=id+(movie?(blob.type.includes("mp4")?".mp4":".webm"):".png");
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    }catch{warn("Could not export this figure in your browser.")}
    finally{
      if(recorder?.state==="recording")recorder.stop();
      stream?.getTracks().forEach(track=>track.stop());
      save(false);
    }
  }
  return <div className="lab-field">
    <div className="lab-vertical">{format(y[1])} — {y[0]} — {format(y[2])}</div>
    <div>
      <div style={{position:"relative"}}>
        <canvas aria-label={layer} ref={ref} width={cols} height={rows}
          style={{aspectRatio:aspect}}
          onPointerLeave={()=>setProbe("")}
          onPointerMove={event=>{
            const box=event.currentTarget.getBoundingClientRect();
            const i=Math.min(cols-1,Math.max(0,Math.floor((event.clientX-box.left)*cols/box.width)));
            const j=rows-1-Math.min(rows-1,Math.max(0,Math.floor((event.clientY-box.top)*rows/box.height)));
            setProbe(Number((x[1]+(x[2]-x[1])*i/(cols-1)).toPrecision(id==="add_drop"||id==="circuit"?8:5)).toString()+" , "+format(y[1]+(y[2]-y[1])*j/(rows-1))+"  →  "+format(data[j][i]));
          }} />
        {id==="wake" && <span style={{position:"absolute",left:"25%",top:"50%",width:"8.33333%",aspectRatio:"1",borderRadius:"50%",background:"#778396",transform:"translate(-50%,-50%)",pointerEvents:"none"}}/>}
        {id==="biosensor" && <span className="lab-scan" style={{bottom:(inputs.index-1.33)*2000+"%"}}/>}
        {id==="ring" && <svg viewBox="0 0 400 400" className="lab-outline" aria-label="Ring and bus boundaries">
          <circle cx="200" cy="175" r="76"/><circle cx="200" cy="175" r="112"/>
          <path d="M0 305H400 M0 341H400"/>
        </svg>}
        {report.trajectory && <span className="lab-point" style={{left:(0.5+report.trajectory.x[frame]/3)*100+"%",bottom:"50%",width:inputs.radius/15+"%",height:inputs.radius/15+"%"}}/>}
        {id==="grating" && <span className="lab-point" style={{left:(inputs.angle+5)/35*100+"%",bottom:(inputs.offset+10)*5+"%"}}/>}
        {id==="circuit" && <span className="lab-scan" style={{bottom:inputs.phase/360*100+"%"}}/>}
        {id==="add_drop" && <span className="lab-scan" style={{bottom:inputs.rise/40*100+"%"}}/>}
        {id==="cavity" && <span className="lab-scan" style={{bottom:(inputs.wavelength-1450)/2+"%"}}/>}
      </div>
      <div className="lab-axis">{+x[1].toPrecision(8)} — {x[0]} — {+x[2].toPrecision(8)}</div>
      <div className="lab-scale">{format(low)} <i style={{background:"linear-gradient(90deg,"+scale+")"}}/> {format(high)}</div>
      <div className="lab-axis">{probe||layer}</div>
      <div className="lab-toolbar">
        <button disabled={saving} onClick={()=>publish(false)}>Figure PNG</button>
        {report.movie && typeof MediaRecorder!=="undefined" && <button disabled={saving} onClick={()=>publish(true)}>{saving?"Exporting…":"Video HD"}</button>}
        {failure && <span role="alert">{failure}</span>}
      </div>
      {report.trajectory && <label>Release · {format(report.trajectory.time_ms[frame])} ms · x = {format(report.trajectory.x[frame])} µm
        <input aria-label="Time after release" type="range" min={0} max={120} value={frame} onChange={event=>scrub(+event.target.value)}/>
      </label>}
    </div>
  </div>;
}

export function Laboratory({id,study,createProject}:{id:string;study:Study;createProject?:CreateProject}) {
  const controls=Object.entries(study.controls);
  const defaults=Object.fromEntries(controls.map(([key,spec])=>[key,spec[5]]));
  const [group,selectGroup]=useState(0);
  const groups=[["sample","lower","upper"],["diameter","index"],["wavelength","power","aperture"]];
  const instrument=id==="sheath" && !!study.controls.aperture;
  const [law,editLaw]=useState("k*u*(1-u)");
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
          body:JSON.stringify({study:id,parameters:id==="equation"?{...inputs,expression:law}:inputs}),signal:controller.signal});
        const report=await response.json();
        if(!response.ok) throw Error(report.error);
        if(!controller.signal.aborted) show({report,inputs});
      } catch(reason) { if(!controller.signal.aborted) fail(String(reason)); }
    },220);
    return ()=>{clearTimeout(timeout);controller.abort();};
  },[id,inputs,law]);
  const report=result?.report;
  const extent=(axis:"bar"|"cross")=>{
    const values=report?.front?.map(row=>row[axis])??[0,100];
    return [Math.floor(Math.min(...values))-1,Math.ceil(Math.max(...values))+1];
  };
  const [barMin,barMax]=extent("bar"),[crossMin,crossMax]=extent("cross");
  const busy=result?.inputs!==inputs;
  const layers=[...(report?.channel?["Particles"]:[]),...Object.keys(report?.maps??{})];
  const current=layers.includes(layer)?layer:layers[0];
  const [baseline,pin]=useState<typeof result>();
  const [step,seek]=useState(0);
  const [playing,play]=useState(false);
  const frames=report?.movie?.frames.length??1;
  useEffect(()=>{
    if(!playing || frames<2)return;
    const timer=setInterval(()=>seek(i=>(i+1)%frames),100);
    return ()=>clearInterval(timer);
  },[frames,playing]);
  const comparison=current!=="Particles" && baseline?.report.maps[current]?baseline:undefined;
  const range=useMemo(()=>{
    let min=Infinity,max=-Infinity;
    for(const run of [report,comparison?.report]){
      if(!run?.maps[current])continue;
      for(const frame of run.movie?.frames??[run.maps[current]]) for(const row of frame){
        min=Math.min(min,...row);max=Math.max(max,...row);
      }
    }
    return [min,max];
  },[report,comparison,current]);
  const values=report?.values??[];
  const last=values.length-1;
  const delta=Math.abs(values[last]-values[last-1]);
  return <section className="digital-lab">
    <div className="lab-toolbar">
      <button className="primary" onClick={()=>setInputs({...defaults,...study.preset})}>{study.experiment}</button>
      <button onClick={()=>{editLaw("k*u*(1-u)");setInputs(defaults)}}>Reset</button>
      <button disabled={busy} onClick={()=>download(JSON.stringify(report),id+".json")}>Export JSON</button>
      {createProject && <TemplateButton id={id} inputs={inputs} createProject={createProject} />}
    </div>
    {id==="equation" && <label data-help="Use u, time t in seconds and k in inverse seconds. Use ** for powers. Boundaries are insulated.">∂u/∂t = D ∇²u + <input aria-label="Reaction" maxLength={200} value={law} onChange={e=>{editLaw(e.target.value);setInputs({...inputs})}}/></label>}
    {instrument && <div className="lab-toolbar" role="group" aria-label="Instrument settings">
      {["Flow","Particles","Optics"].map((text,i)=><button key={i} aria-pressed={i===group} onClick={()=>selectGroup(i)}>{text}</button>)}
    </div>}
    <div className="lab-controls">
      {controls.filter(([key])=>!instrument||groups[group].includes(key)).map(([key,[label,unit,min,max,step]])=><div key={key}>
        <NumberBox label={label} unit={unit} fixedUnit initial={defaults[key]} min={min} max={max} integer={!unit && step===1} value={inputs[key]} onChange={v=>setInputs({...inputs,[key]:v})}/>
        <input aria-label={label+" slider"} type="range" min={min} max={max} step={step} value={inputs[key]} onChange={e=>setInputs({...inputs,[key]:Number(e.target.value)})}/>
      </div>)}
    </div>
    {error ? <p role="alert">{error}</p> : busy && <span role="status">Calculating…</span>}
    {report && result && !error && <div aria-busy={busy}>
      <div className="lab-metrics">{Object.entries(report.metrics).filter(([label])=>!instrument||label!=="Outlet (nL/s)").map(([label,value])=><div key={label}>{label==="Peak optical power (nW)"?"Peak optical power":label}<b>{label==="Peak optical power (nW)"?formatQuantity(value*1e-9,"W",5):label==="Photoelectrons"?value.toExponential(4):label==="Peak (nm)" ? value.toFixed(4) : format(value)}</b></div>)}</div>
      <div className="lab-body">
        <div>
          {layers.length>1 && <div className="lab-toolbar">{layers.map(name=><button key={name} aria-pressed={name===current} onClick={()=>select(name)}>{name}</button>)}</div>}
          {report.channel && current==="Particles" ? <SheathView key={JSON.stringify(result.inputs)} channel={report.channel}/> : <>
            <div className="lab-toolbar">
              <button disabled={busy} aria-pressed={!!baseline} onClick={()=>pin(baseline?undefined:result)}>{baseline?"Clear reference":"Pin reference"}</button>
              {report.movie && <>
                <button aria-pressed={playing} onClick={()=>play(!playing)}>{playing?"Pause":"Play wake"}</button>
                <input aria-label="Wake frame" type="range" min={0} max={frames-1} value={step} onChange={event=>{play(false);seek(+event.target.value)}}/>
                <output>{format(report.movie.times[step])} s</output>
              </>}
            </div>
            <div className={comparison?"lab-pair":""}>
              {(comparison?[comparison,result]:[result]).map((run,i)=><div key={i}>
                {comparison && <small>{i?"Current":"Reference"} · {Object.entries(run.inputs).filter(([key])=>comparison.inputs[key]!==result.inputs[key]).map(([key,v])=>format(v)+" "+study.controls[key][1]+" "+study.controls[key][0]).join(", ")}{run.report.movie?" · "+format(run.report.movie.times[step])+" s":""}</small>}
                <Field report={run.report} id={id} layer={current} inputs={run.inputs} step={step} range={range} study={study}/>
              </div>)}
            </div>
          </>}
          {report.spectrum && <FilterSpectrum circuit={!!report.front} data={report.spectrum}/>}
          {report.scattering && <PortMatrix matrix={report.scattering}/>}
        </div>
        <div>
          {report.sensitivity && <section className="splitter-powers" aria-label="Mode power comparison">
            <strong>Incident power by output mode</strong>
            <small>Gray shows the seed. Blue shows the design. The line marks the target.</small>
            {report.sensitivity.initial.map((seed,i)=>{
              const target=i===0?result.inputs.target:100-result.inputs.target;
              const power=report.metrics["Mode "+(i+1)+" (%)"];
              return <div key={i}>
                <span>Mode {i+1} · {seed.toFixed(2)}% → <b>{power.toFixed(2)}%</b> · target {target}%</span>
                <div className="splitter-track">
                  <div style={{width:seed+"%"}}/><div style={{width:power+"%"}}/>
                  <i style={{left:target+"%"}}/>
                </div>
              </div>;
            })}
            <small>Reflected · {(report.metrics["All ports (%)"]-report.metrics["Mode 1 (%)"]-report.metrics["Mode 2 (%)"]).toFixed(2)}% of input</small>
            <details>
              <summary>Seed gradient · {report.sensitivity.checks.every(row=>row.passed)?"6/6 checks passed":"Review differences"}</summary>
              <small>Three directions, two centered steps. Tests the objective before applying fill constraints to perturbations.</small>
              <table>
                <thead><tr><th>Dir.</th><th>Step</th><th>Adjoint</th><th>Centered</th></tr></thead>
                <tbody>{report.sensitivity.checks.map((row,i)=><tr key={i}>
                  <td>{row.direction+1}{row.passed?"":" !"}</td><td>{row.step}</td>
                  <td>{format(row.adjoint)}</td><td>{format(row.finite)}</td>
                </tr>)}</tbody>
              </table>
            </details>
          </section>}
          {report.channel && !busy && <FocusDesign key={inputs.sample} sample={inputs.sample} apply={(lower,upper)=>setInputs({...inputs,lower,upper})}/>}
          {report.polarization && <section className="lab-ports">
            <div className="lab-toolbar">
              <strong>Mueller · 1550 nm</strong>
              <button disabled={busy || inputs.thickness===report.polarization.optimum} onClick={()=>setInputs({...inputs,thickness:report.polarization!.optimum})}>Apply optimum</button>
            </div>
            <table aria-label="Mueller matrix at 1550 nm">
              <thead><tr><th/>{"IQUV".split("").map(key=><th key={key}>{key}</th>)}</tr></thead>
              <tbody>{report.polarization.mueller[75].map((row,i)=><tr key={i}><th>{"IQUV"[i]}</th>{row.map((v,j)=><td key={j} style={{textAlign:"center",fontVariantNumeric:"tabular-nums",color:v<0?"var(--filter-drop)":"var(--blue)"}}>{Math.abs(v)<0.0005?"0":v.toFixed(3)}</td>)}</tr>)}</tbody>
            </table>
            <button disabled={busy} onClick={()=>{
              const data=report.polarization!;
              const header=["wavelength_nm",...Array.from({length:16},(_,i)=>"M"+Math.floor(i/4)+i%4)];
              download([header.join(","),...data.wavelengths.map((w,i)=>[w,...data.mueller[i].flat()].join(","))].join("\n"),"mueller.csv");
            }}>Export Mueller spectrum</button>
          </section>}
          {report.front && <section className="circuit-front">
            <div className="lab-toolbar">
              <strong>Worst-case power</strong>
              <button disabled={busy || inputs.phase===report.metrics["Recommended (°)"]} onClick={()=>setInputs({...inputs,phase:report.metrics["Recommended (°)"]})}>Apply optimum</button>
            </div>
            <svg viewBox="0 0 280 140" aria-label="Pareto front of robust channel powers">
              <path d="M40 6V114H271" fill="none" stroke="var(--mute)"/>
              <g fill="currentColor" fontSize="10">
                <text x="40" y="126">{barMin}</text><text x="252" y="126">{barMax}</text>
                <text x="19" y="11">{crossMax}</text><text x="19" y="114">{crossMin}</text>
                <text x="125" y="131">Bar (%)</text><text transform="translate(12 90) rotate(-90)">Cross (%)</text>
              </g>
              {report.front.map(row=><circle key={row.phase} tabIndex={0} role="button"
                aria-label={"Use "+format(row.phase)+"° phase"}
                cx={40+231*(row.bar-barMin)/(barMax-barMin)} cy={114-108*(row.cross-crossMin)/(crossMax-crossMin)} r={row.phase===inputs.phase?5:2.8}
                fill={row.phase===inputs.phase?"#ec973b":"var(--blue)"}
                stroke={row.phase===report.metrics["Recommended (°)"]?"var(--ink)":"var(--panel)"}
                onClick={()=>!busy && setInputs({...inputs,phase:row.phase})}
                onKeyDown={event=>{if(!busy && ["Enter"," "].includes(event.key)){event.preventDefault();setInputs({...inputs,phase:row.phase})}}}>
                <title>{format(row.phase)}° · Bar {format(row.bar)}% · Cross {format(row.cross)}%</title>
              </circle>)}
            </svg>
          </section>}
          <strong>{id==="splitter" ? "Optimization" : "Convergence"}</strong>
          <small>{report.refinement}</small>
          <div className="lab-history">
            {report.levels.map((level,i)=><div key={level}><span>{level}</span><i style={{width:100*Math.abs(values[i])/(Math.max(...values.map(Math.abs))||1)+"%"}}/><span>{format(values[i])}</span></div>)}
          </div>
          {last>0 && <small>Change from previous · {values[last-1] ? format(100*delta/Math.abs(values[last-1]))+"%" : format(delta)+" absolute"}</small>}
          {report.warning && <p role="alert">{report.warning}</p>}
          <strong>Reference</strong>
          <p>{report.reference}</p>
          <strong>Interpretation</strong>
          <p>{report.interpretation}</p>
        </div>
      </div>
    </div>}
  </section>;
}
