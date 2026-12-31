import {exampleData} from "./exampleData";
import type {Project} from "./model";
import type {Volume} from "./solid";
import { runtime } from "./archive";
import { useState } from "react";
import { download, numeric, type Result } from "./model";
import type { VolumeResult } from "./solid";
import "./runEvidence.css";

export function RunEvidence({data,model}: {data: Result | VolumeResult; model:Project|Volume}) {
  const {verification, profile, refinement, runtime:saved} = data;
  const [current,compare]=useState<Record<string,string>|null>();
  const differences=current && saved ? Object.keys({...current,...saved}).filter(k=>k!=="fingerprint" && saved[k]!==current[k]) : [];
  const balance=data.physicalChecks?.["Transient heat balance"];
  const checks = Object.entries(verification?.checks ?? {});
  const readings = ("volumes" in data ? data.metrics : data.observables).filter(([,v])=>Number.isFinite(v));
  const catalog=exampleData.find(entry=>entry.name===model.name);
  const preset=catalog && JSON.stringify(catalog.model)===JSON.stringify(model) ? catalog : undefined;
  const [source,setSource]=useState("Measurement");
  const [citation,setCitation]=useState("");
  const [quantity, select] = useState("");
  const [reference, enter] = useState("");
  const [tolerance, target] = useState("");
  const selected = readings.find(([key])=>key===quantity) ?? readings[0];
  const difference = selected && reference.trim() && Number.isFinite(+reference)
    ? Math.abs(selected[1] - Number(reference)) : undefined;
  const comparison = difference !== undefined && tolerance.trim() && Number.isFinite(+tolerance) && +tolerance>=0
    ? {quantity:selected[0], measured:selected[1], reference:+reference, absoluteTolerance:+tolerance,
       difference, passed:difference<=+tolerance} : undefined;
  return <section className="run-evidence" aria-label="Numerical evidence">
    <h4>Reference and solver data</h4>
    {!checks.length && verification?.reason && <p>{verification.reason}</p>}
    {checks.length>0 && <details>
      <summary>Values and limits</summary>
      {checks.map(([name,v])=><div key={name} className="evidence-row">
        <span>{name} · {v.status}</span><b>{numeric(v.value,4)} / {numeric(v.limit,4)}</b>
      </div>)}
    </details>}
    {balance && <details>
      <summary>Heat balance · step {balance.step}</summary>
      {([["Sources",balance.source],["Fixed boundaries",balance.thermostat],["Storage rate",balance.stored],["Absolute error",balance.absoluteError]] as const)
        .map(([name,value])=>value!==undefined && <div className="evidence-row" key={name}>
          <span>{name}</span><b>{numeric(value,5)} {balance.powerUnit}</b>
        </div>)}
      <small>Positive power enters the domain. Sources plus boundary power should equal the storage rate.</small>
    </details>}
    {saved?.fingerprint && <details onToggle={event=>{
      if(event.currentTarget.open && !current)runtime().then(compare).catch(()=>compare(null));
    }}>
      <summary>Simulation environment · {saved.fingerprint.slice(0,12)}</summary>
      <p>Studio {saved.studio} · OptiFEM {saved.engine} · Python {saved.python} · {saved.system} {saved.machine}</p>
      {current===null && <p>Current environment unavailable.</p>}
      {current && <p role="status">{current.fingerprint===saved.fingerprint && !differences.length ?
        "Matches the current server." : "Environment changed since this solve."}</p>}
      {current && differences.map(k=><p key={k} style={{overflowWrap:"anywhere"}}>{k} · {saved[k]??"unknown"} → {current[k]??"unknown"}</p>)}
      <button onClick={()=>download(JSON.stringify(saved,null,2),"optifem-environment.json")}>Save environment</button>
    </details>}
    {preset?.validation.metrics?.length ? <details>
      <summary>Example regression checks</summary>
      <small>Expected values for the original preset. These are software checks, not independent measurements.</small>
      {preset.validation.metrics.map(check=>{
        const measured=readings.find(([key])=>key===check.name)?.[1];
        return <p key={check.name}>{check.name} · {check.expected} ± {check.tolerance} · {measured==null?"Missing":Math.abs(measured-check.expected)<=check.tolerance?"Passed":"Outside tolerance"}</p>;
      })}
    </details>:null}
    {preset?.refinement && <details><summary>Reference mesh history</summary>
      <small>Catalog study · {preset.refinement.quantity}</small>
      {preset.refinement.levels.map(row=><p key={row.cells}>{row.cells.toLocaleString()} elements · {numeric(row.value,6)}</p>)}
    </details>}
    {selected && <details>
      <summary>Compare with a reference</summary>
      <label>Source type<select value={source} onChange={e=>setSource(e.target.value)}>
        {["Measurement","Analytical solution","Published benchmark","Independent simulation"].map(s=><option key={s}>{s}</option>)}
      </select></label>
      <label>Source or experiment ID<input value={citation} onChange={e=>setCitation(e.target.value)}/></label>
      <label>Observable<select aria-label="Observable" value={selected[0]} onChange={e=>{select(e.target.value);enter("");target("")}}>
        {readings.map(([key])=><option key={key}>{key}</option>)}
      </select></label>
      <small>Use the observable’s displayed units. This comparison is independent of mesh refinement.</small>
      <label>Reference value<input type="number" step="any" value={reference} onChange={e=>enter(e.target.value)}/></label>
      <label>Absolute tolerance<input type="number" step="any" min="0" value={tolerance} onChange={e=>target(e.target.value)}/></label>
      {difference!==undefined && <p role="status">Absolute error {numeric(difference,6)} · {comparison ? comparison.passed?"Within tolerance":"Outside tolerance":"Enter a nonnegative tolerance"}</p>}
      {comparison && <button onClick={()=>download(JSON.stringify({comparison,source,citation,verification,refinement,runtime:saved},null,2),"reference-check.json")}>Save reference check</button>}
    </details>}
    {profile && <details>
      <summary>Performance · {numeric(profile.elapsedMs,4)} ms</summary>
      <p>{profile.mode} · {profile.elements.toLocaleString()} elements · {profile.bytes.toLocaleString()} bytes</p>
      {([
        ["Model execution",profile.executionMs],["Checks and reduction",profile.reductionMs],
        ["Binary packing",profile.packingMs],["Browser decoding",profile.decodeMs],
        ["Queue, transfer and other",Math.max(0,profile.elapsedMs-profile.executionMs-profile.reductionMs-profile.packingMs-profile.decodeMs)]
      ] as const).map(([name,value])=><div key={name}>
        <div className="evidence-row"><span>{name}</span><b>{numeric(value,4)} ms</b></div>
        <meter aria-label={name} value={value} max={profile.elapsedMs || 1}/>
      </div>)}
      <small>Request through decoding, excluding drawing. {profile.reused && "Solver system reused. "}
      {profile.workerPeak ? "Worker lifetime peak "+numeric(profile.workerPeak/1048576,4)+" MiB before packing." : ""}</small>
      <button onClick={()=>download(JSON.stringify(profile,null,2),"performance.json")}>Save timing data</button>
    </details>}
  </section>;
}
