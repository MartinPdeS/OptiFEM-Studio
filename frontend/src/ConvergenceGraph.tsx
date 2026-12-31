import { useLayoutEffect, useRef, useState } from "react";
import { ChartLine, ChevronDown } from "lucide-react";
import { SegmentedControl } from "./StudioControls";
import type { Refinement } from "./Verification";

type Props = {
  history: Refinement["history"];
  quantity: string;
  limit: number;
  running: boolean;
  partial: boolean;
  scattering: boolean;
};

export function ConvergenceGraph({history,quantity,limit,running,partial,scattering}:Props) {
  const [expanded,expand] = useState(running || history.length>1);
  const [view,setView] = useState("Change");
  const box = useRef<HTMLElement>(null);
  const [width,resize] = useState(600);
  useLayoutEffect(()=>{
    const observer = new ResizeObserver(([entry])=>resize(Math.max(260,entry.contentRect.width)));
    observer.observe(box.current!);
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    if (running) expand(true);
  },[running]);

  const change = view==="Change";
  const values = history.map(row=>change ? row.change : row.value);
  const valid = values.filter((value):value is number=>value!=null && Number.isFinite(value));
  const low = change || !valid.length ? 0 : Math.min(...valid);
  const high = change || !valid.length ? Math.max(limit,...valid) : Math.max(...valid);
  const span = high-low;
  const height = 166;
  const left = width>500 ? 82 : 45, right = width-(change ? 103 : 48);
  const x = (index:number)=>left+(right-left)*(history.length===1 ? .5 : index/(history.length-1));
  const y = (value:number)=>span ? 132-108*(value-low)/span : 78;
  const last = history.at(-1);
  const suffix = change ? "%" : "";
  const tick = (value:number)=>Number(value.toPrecision(change ? 3 : 6))+suffix;
  const spacing = (right-left)/Math.max(1,history.length-1);
  const showLabels = valid.every(value=>tick(value).length*8 < spacing);
  return <section className="convergence" ref={box} aria-label="Mesh convergence graph" data-expanded={expanded}>
    <div className="convergence-bar">
      <button type="button" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        <ChartLine size={16}/>Convergence<ChevronDown size={15}/>
      </button>
      {expanded && <SegmentedControl label="Convergence view" className="graph-switch"
        value={view} onChange={setView} options={["Change","Value","Table"].map(text=>({text,key:text}))}/>}
      {last?.change!=null && <span>Last change <b>{Number(last.change.toPrecision(3))}%</b></span>}
    </div>
    {expanded && <>
      <div className="graph-caption">
        <strong>{quantity}</strong>
        <span aria-live="polite">{partial?"Partial results · ":running?"Running · ":""}{history.length} {history.length===1?"mesh":"meshes"} · Target {limit}%</span>
      </div>
      {!history.length ? <p>{running?"Waiting for the first mesh reading…":"Start verification to plot the monitored quantity and its change between meshes."}</p>
        : view==="Table" ? <div className="verify-table">
          <table>
            <thead>
              <tr>
                <th>Step</th>
                <th>Elements</th>
                <th>Value</th>
                <th>Change</th>{scattering && <th>Balance error</th>}
              </tr>
            </thead>
            <tbody>
              {history.map((row, index) => (
                <tr key={index}>
                  <td>{row.step}
                    {row.meanSpeed !== undefined && <small> · mean {+row.meanSpeed.toPrecision(4)} mm/s</small>}
                    {row.overlap !== undefined && <small> · overlap {+(100 * row.overlap).toPrecision(3)}%</small>}
                    {row.pathChange !== undefined && <small> · paths {+row.pathChange.toPrecision(3)}%</small>}
                  </td>
                  <td>{row.elements.toLocaleString()}</td>
                  <td>{+row.value.toPrecision(6)}</td>
                  <td>{row.change === null ? "—" : +row.change.toPrecision(3) + "%"}
                    {row.changes && <details><summary>Breakdown</summary>
                      {Object.entries(row.changes).map(([name,value])=><div key={name}>{name} · {+value.toPrecision(3)}%</div>)}
                      {row.residual !== undefined && <div>Residual · {+(100*row.residual).toPrecision(3)}%</div>}
                    </details>}</td>
                  {scattering && <td>{row.mismatch===undefined?"—":+row.mismatch.toPrecision(3)+"%"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        : !valid.length ? <p>Mesh 1 · {Number(history[0].value.toPrecision(6))}. The first change appears after mesh 2.</p>
        : <svg className="verify-chart" viewBox={`0 0 ${width} ${height}`} role="img"
            aria-label={change?"Change in percent by mesh level":quantity+" by mesh level"}>
          {(span ? [0,.5,1] : [.5]).map(f=>{
            const value=low+span*f;
            return <g key={f}>
              <path d={`M${left} ${y(value)}H${right}`} stroke="var(--line)"/>
              {width>500 && <text x={left-12} y={y(value)+4} textAnchor="end">{tick(value)}</text>}
            </g>;
          })}
          {change && <>
            <rect x={left} width={right-left} y={y(limit)} height={132-y(limit)} fill="currentColor" opacity=".09"/>
            <path d={`M${left} ${y(limit)}H${right+8}`} stroke="currentColor" strokeDasharray="5 4"/>
            <text className="target-label" x={right+13} y={y(limit)+4}>Target {limit}%</text>
          </>}
          {values.map((value,i)=>{
            const previous=values[i-1];
            const label=value!=null && Number.isFinite(value) ? tick(value) : "";
            return <g key={i}>
              <text x={x(i)} y="155" textAnchor="middle">{spacing>54?"Mesh ":""}{i+1}</text>
              {value!=null && label && <>
                {previous!=null && Number.isFinite(previous) &&
                  <line x1={x(i-1)} y1={y(previous)} x2={x(i)} y2={y(value)} stroke="var(--accent)" strokeWidth="2"/>}
                <circle cx={x(i)} cy={y(value)} r="4.5" stroke="var(--panel)" strokeWidth="1.5"
                  fill={change && value<=limit?"currentColor":"var(--accent)"}>
                  <title>Mesh {i+1} · {history[i].elements.toLocaleString()} elements · {label}</title>
                </circle>
                {(showLabels || i===values.length-1) &&
                  <text x={x(i)} y={y(value)-10} textAnchor="middle">{label}</text>}
              </>}
            </g>;
          })}
        </svg>}
    </>}
  </section>;
}
