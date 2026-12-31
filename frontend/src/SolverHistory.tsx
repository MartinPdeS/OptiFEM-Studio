import { useState } from "react";
import { numeric } from "./model";
import type { VolumeResult } from "./solid";

type Props = {
  attempts?: VolumeResult["newtonHistory"];
  residuals?: number[];
};

export function SolverHistory({ attempts, residuals }: Props) {
  const [selected, select] = useState<number>();
  const [logarithmic, setLogarithmic] = useState(true);
  const index = Math.min(selected ?? Infinity, (attempts?.length ?? 0)-1);
  const attempt = attempts?.[index];
  const values = attempt?.residuals ?? residuals ?? [];
  if (!values.length || values.some(v=>!Number.isFinite(v) || v<0)) return null;
  const logs = values.map(v=>Math.log10(Math.max(v,1e-16)));
  const series = logarithmic ? logs : values;
  const low = logarithmic ? Math.floor(Math.min(...series)) : 0;
  const high = Math.max(...series);
  const top = high===low ? low+1 : logarithmic ? Math.ceil(high) : high;
  const ticks = [top,(top+low)/2,low];
  const x = (i:number)=>50+202*i/Math.max(1,series.length-1);
  const y = (v:number)=>10+77*(top-v)/(top-low);
  return <section className="solver-trace" aria-label="Convergence history">
    <div className="metric">{attempt ? "Newton residual" : "Residual"}<b>{numeric(values.at(-1)!,4)}</b></div>
    {attempt && attempts && <>
      <label>Load attempt
        <select value={index} onChange={event=>select(Number(event.target.value))}>
          {attempts.map((a,i)=><option key={i} value={i}>{i+1} · {numeric(a.load*100,4)}% · {a.accepted?"Accepted":"Rejected"}</option>)}
        </select>
      </label>
      <small>{attempts.filter(a=>a.accepted).length} accepted · {attempts.filter(a=>!a.accepted).length} rejected</small>
    </>}
    {series.length>1 && <>
      <svg viewBox="0 0 262 108" role="img" aria-label={values.length+" residual samples from "+values[0]+" to "+values.at(-1)}>
        {ticks.map((tick,i)=><g key={i}>
          <path d={"M50 "+y(tick)+"h202"} stroke="currentColor" opacity=".19"/>
          <text x="45" y={y(tick)+3} textAnchor="end">{numeric(logarithmic?10**tick:tick,2)}</text>
        </g>)}
        <polyline fill="none" stroke="var(--accent)" strokeWidth="1.7" points={series.map((v,i)=>[x(i),y(v)].join(",")).join(" ")}/>
        {series.map((v,i)=><circle key={i} r={series.length<50?2.3:1} cx={x(i)} cy={y(v)} fill="var(--accent)">
          <title>{i+1} · {values[i].toExponential(5)}</title>
        </circle>)}
        <text x="50" y="103">1</text><text x="151" y="103" textAnchor="middle">Residual sample</text>
        <text x="252" y="103" textAnchor="end">{series.length}</text>
      </svg>
      <label><input type="checkbox" checked={logarithmic} onChange={e=>setLogarithmic(e.target.checked)}/> Log scale</label>
      {logarithmic && Math.min(...values)<1e-16 && <small>Plot floor 10⁻¹⁶</small>}
    </>}
  </section>;
}
