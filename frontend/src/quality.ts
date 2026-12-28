import type { Project, Result } from "./model";
import type { VolumeResult } from "./solid";

export function assessSolution(data:Result|VolumeResult,findings=0,plan?:Project["workbench"]){
  const checks:{label:string;value:string;pass:boolean}[]=[];
  if(plan?.kind==="ports" && "observables" in data){
    const values=new Map(data.observables);
    const missing:string[]=[];
    for(const [label,limit] of [
      ["Worst target miss (pp)",plan.accuracy],["Frozen mesh change (pp)",plan.meshLimit],["Refined target miss (pp)",plan.accuracy]
    ] as const){
      const error=values.get(label);
      if(error===undefined)missing.push(label);
      else checks.push({label,value:error.toPrecision(4)+" / "+limit,pass:error>=0&&error<=limit});
    }
    const balance=data.observables.filter(([name])=>name.endsWith(" power defect")).map(([,v])=>v);
    if(balance.length===plan.samples){
      const worst=Math.max(...balance);
      checks.push({label:"Worst power defect",value:(100*worst).toPrecision(3)+"%",pass:worst>=0&&worst<=1e-4});
    }else missing.push("port balance");
    const mesh=values.has("Frozen mesh change (pp)")?"One nominal refinement with fixed permittivity.":"Frozen layout unchecked. Reduce the initial node count.";
    const failed=checks.some(c=>!c.pass);
    return {checks,findings,missing,mesh,status:failed||findings?"Review":missing.length?"Partial":"One refinement",
      guidance:failed?["Inspect the nominal and refined powers. Resolve the leads and adjust the design layer or optimization budget."]:[]};
  }
  const relative=data.metrics.find(([name])=>name==="Relative residual");
  const residuals=Object.entries(data.scaledResidual??{});
  for(const [key,value] of data.metrics){
    const mode=/^(Mode \d+) · residual$/.exec(key);
    if(mode)residuals.push([mode[1],Number(value)]);
  }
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
  if(study)checks.push({label:"Refinement · "+study.quantity,value:study.reason,pass:!!study.passed && supported});
  const missing = [
    !residuals.length && "solver residual",
    !boundaries.length && "boundary values",
    !balances.some(([,v])=>v!==undefined) && "balance",
  ].filter((value): value is string => !!value);
  const guidance = new Set<string>();
  for (const check of checks) {
    if (check.pass) continue;
    if(check.label.startsWith("Refinement ·"))continue;
    if (check.label.endsWith("residual")) guidance.add("Check material contrasts and solver convergence before comparing meshes.");
    else if (check.label.endsWith("boundary error")) guidance.add("Inspect prescribed values on shared edges and verify the units of fixed conditions.");
    else if (check.label==="Flow imbalance") guidance.add("Check inlet and outlet clearance. Refine the smallest open gap and compare the fluxes again.");
    else if (check.label==="Heat imbalance") guidance.add("Compare integrated heating with the heat removed at sinks. Check the source units and refine near the heat source.");
    else if (check.label==="Current imbalance" || check.label==="Charge imbalance") guidance.add("Check the two electrodes for unintended contact and refine the gap between them.");
    else guidance.add("Check port or exterior spacing. Vary the mesh and the absorbing layer thickness separately.");
  }
  return {checks,status,findings,mesh,missing,guidance:[...guidance]};
}
