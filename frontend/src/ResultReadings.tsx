import { usePrecision } from "./displayPrecision";
import { Pin, PinOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import { InspectorCard } from "./InspectorCard";
import { formatQuantity } from "./quantities";
import { numeric } from "./model";

export function FieldReadout({field, series, frame, history, probe}: {
  field: {name:string; unit:string};
  series?:number[];
  frame?:number;
  history?:()=>void;
  probe?:string;
}) {
  const digits=usePrecision();
  const values = series && series.length>1 && series.every(Number.isFinite) ? series : undefined;
  const low = values ? Math.min(...values) : 0;
  const high = values ? Math.max(...values) : 0;
  const y = (v:number) => high===low ? 12 : 21-18*(v-low)/(high-low);
  if(!values || frame===undefined || values[frame]===undefined || !history)return null;
  return <section className="field-readout">
      <button className="probe-history" onClick={history} title="Open time history">
        <span>{probe ?? "Center"} · {formatQuantity(values[frame],field.unit,digits)}</span>
        <svg viewBox="0 0 100 24" aria-hidden="true">
          <polyline fill="none" stroke="currentColor" strokeWidth="1.5"
            points={values.map((v,i)=>3+94*i/(values.length-1)+","+y(v)).join(" ")}/>
          <circle cx={3+94*frame/(values.length-1)} cy={y(values[frame])} r="3" fill="currentColor"/>
        </svg>
      </button>
  </section>;
}

type Reading = {key:string; help?:string; source?:string; label:string; display:string; change?:number; baseline?:number; difference?:string};

export function Measurements({rows,children,className=""}: {
  rows:Reading[]; children:ReactNode; className?:string;
}) {
  const [pins,setPins] = useState<string[]>([]);
  const pinned=rows.filter(row=>pins.includes(row.key));
  function reading({key,help,label,display,change,baseline,difference,source}:Reading) {
    const active=pins.includes(key);
    const Icon=active?PinOff:Pin;
    const percent=change!==undefined && baseline ? 100*change/Math.abs(baseline) : undefined;
    return <div key={key} className="metric pinnable" data-help={help}>
      <button type="button" aria-label={(active?"Unpin ":"Pin ")+label}
        onClick={()=>setPins(active?pins.filter(id=>id!==key):[...pins,key])}><Icon size={13}/></button>
      <span>{label}{source && <small className="measurement-source">{source}</small>}</span>
      <b>{display}
        {difference && <small className="metric-delta" title="Change from reference">
          Δ {difference}{percent!==undefined && Number.isFinite(percent) && " ("+numeric(percent,3)+"%)"}
        </small>}
      </b>
    </div>;
  }
  return <>
    {!!pinned.length && <section className="fixed-readings result-readout" aria-label="Pinned measurements"><strong>Pinned</strong>{pinned.map(reading)}</section>}
    <InspectorCard title="Measurements" tone="measurement" className={className}>
      {children}
      <div className="result-readout measurement-values">
        {rows.filter(row=>!pins.includes(row.key)).map(reading)}
      </div>
    </InspectorCard>
  </>;
}


export function ComparisonSummary({run,field,reference,more,saved}: {
  run:number;field?:string;reference?:number;more:boolean;saved?:number;
}) {
  return <section className="compare-summary">
    <strong>{field ?? "Current solution"}</strong>
    <div className="compare-pair">
      <span>Current<b>Run {run}</b></span>
      <span>{saved?"Saved reference":"Reference"}<b>{saved||reference ? "Run "+(saved||reference) : "None"}</b></span>
    </div>
    {!reference && (!saved || saved!==run) && <p>{more?"Choose another run below to compare results.":"Keep this run, change an input and solve again to compare results."}</p>}
    {(saved||reference)===run && <p>{more?"Select another solution to compare with this run.":"Change an input and solve again to compare."}</p>}
  </section>;
}

export function MetricChanges({readings,reference}:{
  readings:[string,number][];reference:[string,number][];
}) {
  const prior=new Map(reference);
  const changes=readings.filter(([key])=>prior.has(key));
  if(!changes.length)return null;
  return <section className="metric-changes">
    <strong>Change from reference</strong>
    {changes.map(([key,value])=>{
      const before=prior.get(key)!;
      const delta=value-before;
      const unit=key.match(/ \(([^)]+)\)$/)?.[1];
      return <div key={key} title={numeric(value,6)+" − "+numeric(before,6)}>
        <span>{unit?key.slice(0,-unit.length-3):key}</span>
        <b>{delta>0?"+":""}{unit?formatQuantity(delta,unit,5):numeric(delta,6)}</b>
      </div>;
    })}
  </section>;
}


export function ComparisonViews({value,onChange}:{value:string;onChange:(view:string)=>void}) {
  const layouts=[
    ["pair","Side by side","M2 4H24V32H2Z M30 4H52V32H30Z M2 24Q7 7 15 16T24 12 M30 19Q35 8 43 23T52 14"],
    ["swipe","Swipe","M3 4H51V32H3Z M27 1V35 M3 25Q12 6 26 15 M28 23Q44 32 51 10 M22 15l-4 3 4 3 M32 15l4 3-4 3"],
    ["diff","Difference","M3 4H51V32H3Z M9 18H20 M34 18H45 M39.5 12V24 M29 4C17 12 37 25 25 32"]
  ];
  return <div className="compare-views" role="group" aria-label="Comparison view">
    {layouts.map(([key,label,path])=><button type="button" key={key} aria-pressed={key===value} onClick={()=>onChange(key)}>
      <svg aria-hidden="true" viewBox="0 0 54 36" stroke="currentColor" fill="none" strokeWidth="1.4"
        strokeLinejoin="round" strokeLinecap="round"><path d={path}/></svg>{label}
    </button>)}
  </div>;
}
