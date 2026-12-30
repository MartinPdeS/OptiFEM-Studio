import type { VolumeResult } from "./solid";
import { numeric } from "./model";

export function NewtonHistory({attempts}: {attempts: NonNullable<VolumeResult["newtonHistory"]>}) {
  const path = attempts.filter(a=>a.accepted && a.peakMeters!==undefined);
  const maxDisplacement = Math.max(...path.map(a=>a.peakMeters!),1e-30);
  const minLoad = Math.min(0,...path.map(a=>a.load));
  const maxLoad = Math.max(1,...path.map(a=>a.load));
  const x = (u:number)=>35+210*u/maxDisplacement;
  const y = (load:number)=>112-98*(load-minLoad)/(maxLoad-minLoad);
  return <>
  {path.length>0 && <details>
    <summary>Load–displacement path</summary>
    <svg viewBox="0 0 260 148" role="img" aria-label="Applied load percentage versus peak displacement in micrometers">
      <path d="M35 14V112H245" stroke="currentColor" opacity=".45" fill="none"/>
      <polyline fill="none" stroke="currentColor" strokeWidth="1.5" points={[[35,y(0)],...path.map(a=>[x(a.peakMeters!),y(a.load)])].join(" ")}/>
      {path.map((a,i)=><circle key={i} cx={x(a.peakMeters!)} cy={y(a.load)} r="2.6"
        fill={a.lowestStiffness!==undefined && a.lowestStiffness<=0?"#fa7862":"currentColor"}>
        <title>{numeric(100*a.load,5)}% · {numeric(a.peakMeters!*1e6,5)} µm</title>
      </circle>)}
      <g fontSize="10" fill="currentColor">
        <text x="32" y="16" textAnchor="end">{Math.round(100*maxLoad)}%</text>
        <text x="32" y="112" textAnchor="end">{Math.round(100*minLoad)}%</text>
        <text x="35" y="125">0</text><text x="245" y="125" textAnchor="end">{numeric(maxDisplacement*1e6,4)}</text>
        <text x="140" y="143" textAnchor="middle">Peak displacement (µm)</text>
      </g>
    </svg>
    <small>Load is a percentage of the requested traction. Only converged increments are shown.</small>
    {path.some(a=>a.lowestStiffness!==undefined) && <small>Red points mark nonpositive stiffness. Compare eigenvalues on the same mesh.</small>}
  </details>}
  <details>
    <summary>Newton history ({attempts.length} attempts)</summary>
    <small>Residuals use the full free-node load as reference. Damping is the fraction of each Newton update applied.</small>
    <div style={{maxHeight:280,overflow:"auto"}}>
      {attempts.map((a,i)=><details key={i}>
        <summary>{i+1} · {a.method==="arc"?"Arc":"Load"} {numeric(100*a.load,5)}% · {a.accepted?"Converged":"Retry"}</summary>
        {a.lowestStiffness!==undefined && <div className="metric">Lowest stiffness<b>{a.lowestStiffness.toExponential(3)} N/m</b></div>}
        {a.linearIterations && <div className="metric">GMRES iterations<b>{a.linearIterations.reduce((x,y)=>x+y,0)}</b></div>}
        {a.residuals.length ? <table style={{width:"100%",fontVariantNumeric:"tabular-nums",textAlign:"right"}}>
          <thead><tr><th>Iteration</th><th>Residual</th><th>Damping</th></tr></thead>
          <tbody>{a.residuals.map((r,j)=><tr key={j}><td>{j}</td><td>{r.toExponential(2)}</td><td>{a.damping[j]??"—"}</td></tr>)}</tbody>
        </table> : <small>Invalid deformation at prediction.</small>}
      </details>)}
    </div>
  </details>
  </>;
}
