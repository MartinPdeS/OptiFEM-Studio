import { usePrecision } from "./displayPrecision";
import { Crosshair, Pin, PinOff } from "lucide-react";
import { RevealPlot } from "./StudioInspector";
import { useContext, useState, type ReactNode } from "react";
import { InspectorCard } from "./InspectorCard";
import { formatQuantity } from "./quantities";
import { numeric } from "./model";

export function FieldReadout({field, min, max, locate, series, frame, history, probe}: {
  field: {name:string; unit:string};
  min:number;
  max:number;
  locate:(value:number)=>void;
  series?:number[];
  frame?:number;
  history?:()=>void;
  probe?:string;
}) {
  const digits=usePrecision();
  const revealPlot=useContext(RevealPlot);
  const values = series && series.length>1 && series.every(Number.isFinite) ? series : undefined;
  const low = values ? Math.min(...values) : 0;
  const high = values ? Math.max(...values) : 0;
  const y = (v:number) => high===low ? 12 : 21-18*(v-low)/(high-low);
  return <section className="field-readout" aria-label="Current field">
    <strong>{field.name}</strong>
    <div className="domain-range">
      {[min,max].map((value,i) => <button key={i} onClick={()=>{locate(value);revealPlot?.()}}
        aria-label={i?"Probe maximum":"Probe minimum"}
        title={"Probe the "+(i?"maximum":"minimum")+" · "+formatQuantity(value,field.unit,digits)}>
        <span>{i?"Maximum":"Minimum"} <Crosshair size={12}/></span>
        <strong>{formatQuantity(value,field.unit,digits)}</strong>
      </button>)}
    </div>
    {values && frame!==undefined && values[frame]!==undefined && history &&
      <button className="probe-history" onClick={()=>{history();revealPlot?.()}} title="Open time history">
        <span>{probe ?? "Center"} · {formatQuantity(values[frame],field.unit,digits)}</span>
        <svg viewBox="0 0 100 24" aria-hidden="true">
          <polyline fill="none" stroke="currentColor" strokeWidth="1.5"
            points={values.map((v,i)=>3+94*i/(values.length-1)+","+y(v)).join(" ")}/>
          <circle cx={3+94*frame/(values.length-1)} cy={y(values[frame])} r="3" fill="currentColor"/>
        </svg>
      </button>}
  </section>;
}

type Reading = {key:string; label:string; display:string; change?:number; baseline?:number; difference?:string};

export function Measurements({rows,children,className=""}: {
  rows:Reading[]; children:ReactNode; className?:string;
}) {
  const [pins,setPins] = useState<string[]>([]);
  const pinned=rows.filter(row=>pins.includes(row.key));
  function reading({key,label,display,change,baseline,difference}:Reading) {
    const active=pins.includes(key);
    const Icon=active?PinOff:Pin;
    const percent=change!==undefined && baseline ? 100*change/Math.abs(baseline) : undefined;
    return <div key={key} className="metric pinnable">
      <button type="button" aria-label={(active?"Unpin ":"Pin ")+label}
        onClick={()=>setPins(active?pins.filter(id=>id!==key):[...pins,key])}><Icon size={13}/></button>
      <span>{label}</span>
      <b>{display}
        {difference && <small className="metric-delta" title="Change from reference">
          Δ {difference}{percent!==undefined && Number.isFinite(percent) && " ("+numeric(percent,3)+"%)"}
        </small>}
      </b>
    </div>;
  }
  return <>
    {!!pinned.length && <section className="fixed-readings" aria-label="Pinned measurements">{pinned.map(reading)}</section>}
    <InspectorCard title="Measurements" tone="measurement" className={className}>
      {children}
      {rows.filter(row=>!pins.includes(row.key)).map(reading)}
    </InspectorCard>
  </>;
}
