import { numeric, type Result } from "./model";

export function ConvergenceHistory({study}: {study: NonNullable<Result["refinement"]>}) {
  const scale = Math.max(study.tolerance,...study.history.map(row=>row.change ?? 0));
  return <section className="convergence-history">
    <div className="spread"><strong>{study.quantity}</strong><span>{study.reason} · target {study.tolerance}%</span></div>
    {study.history.map((row,index)=><div className="refinement-row" key={index}>
      <span>{row.step}</span><span>{row.elements.toLocaleString("en-US")} elements</span>
      <b>{numeric(row.value,7)}</b>
      <div className="change-scale">
        <span style={{width:100*(row.change ?? 0)/scale+"%"}}/>
        <i style={{left:100*study.tolerance/scale+"%"}}/>
      </div>
      <span>{row.change == null ? "—" : numeric(row.change,3)+"%"}</span>
    </div>)}
    <small>{study.criterion} · vertical line marks the target</small>
    {study.temporal?.map(row=><div key={row.steps}>Time check · {row.steps} steps · {numeric(row.change,3)}%</div>)}
  </section>;
}
