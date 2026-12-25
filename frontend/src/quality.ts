import type { Result } from "./model";
import type { VolumeResult } from "./solid";

export function assessSolution(data:Result|VolumeResult,findings=0){
  const checks:{label:string;value:string;pass:boolean}[]=[];
  const relative=data.metrics.find(([name])=>name==="Relative residual");
  const residuals=Object.entries(data.scaledResidual??{});
  if(relative) residuals.push(["Relative",Number(relative[1])]);
  if ("volumes" in data && data.networkCheck) {
    const network = data.networkCheck;
    if (network.reverseResidual !== undefined) residuals.push(["Reverse", network.reverseResidual]);
    checks.push({label:"Port reciprocity",value:network.reciprocity.toExponential(2),pass:network.reciprocity<=1e-3});
    const defect = network.lossless ? network.defect : network.excess;
    checks.push({label:network.lossless?"Coherent power defect":"Excess outgoing power",value:(100*defect).toPrecision(3)+"%",pass:defect<=1e-3});
  }
  for(const [name,value] of residuals)
    checks.push({label:name+" residual",value:value.toExponential(2),pass:Number.isFinite(value)&&value>=0&&value<=1e-6});
  const flow="observables" in data?data.observables.find(([name])=>name==="Flux mismatch (%)")?.[1]:undefined;
  const energy="volumes" in data?data.metrics.find(([name])=>name==="Energy mismatch (%)")?.[1]:undefined;
  const balances=Object.entries({Energy:energy,Heat:data.heatImbalance,Current:data.currentImbalance,Charge:data.chargeImbalance,Flow:flow});
  for(const [name,value] of balances) if(value!==undefined)
    checks.push({label:name+" imbalance",value:Number(value.toPrecision(3))+"%",pass:value>=0&&value<=1});
  const boundaries=Object.entries(data.boundaryError??{});
  for(const [unit,value] of boundaries)
    checks.push({label:unit==="K"?"Temperature boundary error":"Potential boundary error",value:Number(value.toPrecision(3))+" "+unit,pass:value>=0&&value<=1e-8});
  const study=data.refinement, change=study?.history.at(-1)?.change;
  const last = study?.history.slice(-2) ?? [];
  const time = study?.temporal?.at(-1);
  const supported = !!study && study.history.length >= 3 && Number.isFinite(study.tolerance) && study.tolerance > 0
    && study.history.every(row => Number.isFinite(row.value) && Number.isSafeInteger(row.elements) && row.elements > 0)
    && last.every(row => row.change != null && row.change >= 0 && row.change <= study.tolerance)
    && (!time || (time.change >= 0 && time.change <= study.tolerance));
  const failed=findings>0||checks.some(c=>!c.pass);
  const complete=residuals.length>0&&boundaries.length>0&&balances.some(([,v])=>v!==undefined);
  const status=failed?"Review":study&&(!study.passed||!supported)?"Refine":!study?"Mesh unchecked":complete?"Passed":"Partial";
  const mesh = !study ? "No refinement study" : study.passed && !supported ? "Insufficient evidence for the saved mesh target"
    : study.quantity+" · "+(change==null?study.reason:Number(change.toPrecision(3))+"% change · "+study.reason);
  const missing = [
    !residuals.length && "solver residual",
    !boundaries.length && "boundary values",
    !balances.some(([,v])=>v!==undefined) && "balance",
  ].filter((value): value is string => !!value);
  return {checks,status,findings,mesh,missing};
}
