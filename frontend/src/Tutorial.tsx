import { useEffect, useRef, useState } from "react";
import { experiment, tutorials } from "./tutorials";
import type { VerifiedRun } from "./Verification";

export function Tutorial({name, open}: {name:string; open:(entry:VerifiedRun)=>void}) {
  const lessons=tutorials[name];
  const [lesson,choose]=useState(0);
  const [point,select]=useState(0);
  const [samples,record]=useState<Record<string,number>>({});
  const [result,save]=useState<VerifiedRun>();
  const [stage,progress]=useState("");
  const [error,fail]=useState("");
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>active.current?.abort(),[]);
  const {title,axis,quantity,expected,points,labels}=lessons[lesson];
  const [input,reference]=points[point];
  const measured=samples[lesson+"-"+point];
  const values=points.flatMap(([,ref],i)=>[ref,samples[lesson+"-"+i]??ref]);
  const low=Math.min(...values), high=Math.max(...values);
  const x=(value:number)=>104+336*(value-points[0][0])/(points.at(-1)![0]-points[0][0]);
  const y=(value:number)=>112-90*(value-low)/(high-low||1);
  function change(index:number, setting:number){
    choose(index);select(setting);save(undefined);fail("");
  }
  async function solve(){
    const job=new AbortController();
    active.current=job;
    progress("Preparing");fail("");
    try {
      const out=await experiment(name,lesson,input,job.signal,progress);
      if(job.signal.aborted)return;
      if(!Number.isFinite(out.value))throw Error("This run did not return the expected observable.");
      record(old=>({...old,[lesson+"-"+point]:out.value}));
      save(out.run);
    } catch (e) {
      if(!job.signal.aborted)fail((e as Error).message);
    } finally {active.current=null;progress("");}
  }
  return <section className="tutorial">
    <strong>{name}</strong>
    {lessons.length>1 ? <div className="lesson-options">{lessons.map((row,i)=>
      <button key={row.title} disabled={!!stage} aria-pressed={i===lesson} onClick={()=>change(i,0)}>{row.title}</button>)}</div> : <h3>{title}</h3>}
    <p>{expected}</p>
    <div className="lesson-chart">
      <strong>{quantity}</strong>
      <svg viewBox="0 0 460 150" role="img" aria-label={"Reference · "+points.map(([v,r],i)=>(labels?.[i]??v)+" → "+r).join(", ")}>
        {[low,(low+high)/2,high].map(value=><g key={value}>
          <text x="85" y={y(value)+4} textAnchor="end">{+value.toPrecision(10)}</text>
          <path d={"M96 "+y(value)+"H450"} stroke="var(--line)"/>
        </g>)}
        <path d={"M"+x(input)+" 12V120"} stroke="var(--mute)" strokeDasharray="3 4"/>
        {!labels && <polyline points={points.map(([v,r])=>x(v)+","+y(r)).join(" ")} fill="none" stroke="var(--blue)" strokeWidth="2"/>}
        {points.map(([v,r],i)=>{
          const actual=samples[lesson+"-"+i];
          return <g key={v}>
            <circle cx={x(v)} cy={y(r)} r={point===i?6:4} fill="var(--blue)"/>
            {actual!==undefined && <circle cx={x(v)} cy={y(actual)} r={9} stroke="#39c5a1" fill="none" strokeWidth="3"/>}
            <title>{(labels?.[i]??v)+" · "+r}</title>
            <text x={x(v)} y="137" textAnchor={labels && i===0?"start":i===points.length-1?"end":"middle"}>{labels?.[i]??v}</text>
          </g>;
        })}
      </svg>
      <small>● Reference {+reference.toPrecision(8)}　{measured!==undefined && <span>◯ Your solve {+measured.toPrecision(9)}</span>}</small>
    </div>
    <label>{axis}</label>
    <div className="lesson-options">{points.map(([v],i)=>
      <button disabled={!!stage} key={v} aria-pressed={point===i} onClick={()=>change(lesson,i)}>{labels?.[i]??v}</button>)}</div>
    {measured!==undefined && <output>Difference from reference {+((measured-reference)/Math.abs(reference)*100).toPrecision(3)}%</output>}
    {error && <p role="alert">{error}</p>}
    {stage ? <button onClick={()=>active.current?.abort()}>Cancel · {stage}</button>
      : result ? <button className="primary" onClick={()=>open(result)}>Open in Results</button>
      : <button className="primary" onClick={solve}>Run experiment</button>}
    <small>Runs use the original example. Opening a result loads its inputs into the editor.</small>
  </section>;
}
