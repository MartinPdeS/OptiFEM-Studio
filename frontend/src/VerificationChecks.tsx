import { ArrowRight, CircleCheck, CirclePause, TriangleAlert } from "lucide-react";
import type { auditRun } from "./evaluation";

type Assessment = ReturnType<typeof auditRun>;

export function VerificationChecks({assessment,ports,navigate}:{
  assessment:Assessment; ports:boolean; navigate:(mode:"Study"|"Mesh")=>void;
}) {
  const {checks,refinement:study,missing}=assessment;
  const history=study?.history ?? [];
  const last=history.at(-1);
  const comparisons=history.filter(row=>row.change!=null).length;
  const passed=checks.some(c=>c.label.startsWith("Refinement ·") && c.pass);
  const incomplete=!study || comparisons<2;
  const limited=study?.reason==="Mesh limit reached";
  const mesh=checks.find(c=>c.label.startsWith("Elements below"));
  const flagged=assessment.poorElements;
  const groups=[
    {label:"Solver residual",match:/residual|solver warnings/i,missing:missing.includes("solver residual")},
    {label:"Conservation",match:/imbalance|power defect|excess outgoing|reciprocity/i,missing:missing.some(m=>m.includes("balance"))},
    {label:"Mesh quality",match:/^Elements below/},
    {label:"Time steps",match:/^Time step comparison/,missing:missing.includes("time step comparison")},
    {label:"Other checks",match:/.*/},
  ];
  const diagnostics=checks.filter(c=>!c.label.startsWith("Refinement ·") && c.label!=="Editor findings");
  return <div className="verification-checks">
    {groups.map(group=>{
      const rows=diagnostics.filter(c=>groups.find(entry=>entry.match.test(c.label))===group);
      const failed=rows.some(c=>!c.pass);
      if(!rows.length && !group.missing || group.label==="Other checks" && !failed && !ports)return null;
      const quality=mesh && rows.includes(mesh);
      const summary=quality && flagged ? flagged.toLocaleString()+" flagged" : failed?"Review":
        group.missing?"Unreported":quality || rows.length>1?"Passed":rows[0].value;
      return <details key={group.label}>
        <summary data-tone={failed?"warning":group.missing?"pending":"pass"}>
          {failed?<TriangleAlert/>:group.missing?<CirclePause/>:<CircleCheck/>}
          {group.label}<b>{summary}</b>
        </summary>
        <div className="check-body">
          {rows.map(c=><p key={c.label}>{c.label} · {c.value}{!c.pass && " · Review"}</p>)}
          {group.missing && <p>This run did not report all the required measurements.</p>}
          {quality && <>
            {!mesh.pass && <p>Thin or distorted elements can reduce accuracy, even when the solver succeeds.</p>}
            <button type="button" onClick={()=>navigate("Mesh")}>Inspect mesh <ArrowRight/></button>
          </>}
          {rows.some(c=>!c.pass && c.label.includes("against uniform field")) &&
            <p>Check electrode spacing, applied voltage and background material against the uniform-field reference.</p>}
        </div>
      </details>;
    })}
    {!ports && study && <details open>
      <summary data-tone={passed?"pass":"pending"}>
        {passed?<CircleCheck/>:<CirclePause/>}Convergence
        <b>{passed?"Target met":!study?"Unchecked":incomplete?"Unknown":"Target not met"}</b>
      </summary>
      <div className="check-body">
        {last ? <>
          <strong>{study.quantity} · {Number(last.value.toPrecision(6))}</strong>
          <div className="mesh-steps">
            {Array.from({length:Math.max(3,history.length+(limited?1:0))},(_,i)=>{
              const status=i<history.length?"Solved":limited && i===history.length?"Blocked":"Pending";
              return <span key={i} data-step={status}><b>{i+1}</b>{status}</span>;
            })}
          </div>
          <p>{comparisons===0?"No mesh comparisons yet.":comparisons===1?"One mesh comparison.":comparisons+" mesh comparisons."} Two consecutive changes must be at or below {study.tolerance}%.</p>
          {comparisons>0 && <p>Latest {comparisons===1?"change":"changes"} · {history.slice(-2).filter(row=>row.change!=null).map(row=>Number(row.change!.toPrecision(3))+"%").join(" → ")}</p>}
          {!passed && <p>{study.stopDetail || study.reason}</p>}
          {!passed && study.reason==="Level limit reached" && <p>Increase Maximum meshes in Mesh to continue refinement.</p>}
          {limited && <button type="button" onClick={()=>navigate("Study")}>Review solver settings <ArrowRight/></button>}
        </> : <p>{study.stopDetail || study.reason}</p>}
      </div>
    </details>}
  </div>;
}
