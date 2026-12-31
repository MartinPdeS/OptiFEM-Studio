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
  const physical=data.physicalChecks;
  for(const [label,check] of Object.entries(physical??{})){
    const {value,limit,unit,step,locationUm}=check;
    const where=locationUm?" · ("+locationUm.map(x=>+x.toPrecision(4)).join(", ")+") µm":"";
    checks.push({label,value:value.toPrecision(3)+" / "+limit+(unit?" "+unit:"")+(value>limit?(step?" · step "+step:"")+where:""),
      pass:Number.isFinite(value)&&value>=0&&value<=limit});
  }
  const relative=data.metrics.find(([name])=>name==="Relative residual");
  const residuals=Object.entries(data.scaledResidual??{});
  for(const [key,value] of data.metrics){
    const mode=/^(Mode \d+) · residual$/.exec(key);
    if(mode)residuals.push([mode[1],Number(value)]);
  }
  if("volumes" in data && data.newtonHistory?.length) {
    const stiffness = data.newtonHistory.filter(a=>a.accepted && a.lowestStiffness!==undefined).map(a=>a.lowestStiffness!);
    if(stiffness.length) {
      const lowest=Math.min(...stiffness);
      checks.push({label:"Minimum tangent stiffness",value:lowest.toExponential(2)+" N/m",pass:lowest>0});
    }
    const final = data.newtonHistory.at(-1)!;
    const value = final.residuals.at(-1);
    if(value!==undefined) residuals.push(["Newton",value]);
  }
  if(relative) residuals.push(["Relative",Number(relative[1])]);
  else if(data.verification?.checks["relative residual"])
    residuals.push(["Relative",data.verification.checks["relative residual"].value]);
  if ("volumes" in data && data.networkCheck) {
    const network = data.networkCheck;
    if (network.reverseResidual !== undefined) residuals.push(["Reverse", network.reverseResidual]);
    checks.push({label:"Port reciprocity",value:network.reciprocity.toExponential(2),pass:network.reciprocity>=0 && network.reciprocity<=1e-3});
    const defect = network.lossless ? network.defect : network.excess;
    checks.push({label:network.lossless?"Coherent power defect":"Excess outgoing power",value:(100*defect).toPrecision(3)+"%",pass:defect>=0 && defect<=1e-3});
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
    && (!time || (study.temporal?.length===1 && time.change >= 0 && time.change <= study.tolerance));
  const failed=findings>0||checks.some(c=>!c.pass);
  // Eigenmodes have no injected power. A two-port test already checks the power budget.
  const network="volumes" in data && data.networkCheck;
  const eigenmode="phasors" in data && !!data.phasors?.length;
  const ports="volumes" in data && (data.ports || data.modal);
  const fixedValues=!!(data.scaledResidual && Object.keys(data.scaledResidual).length) ||
    data.heatImbalance!==undefined || data.currentImbalance!==undefined || data.chargeImbalance!==undefined;
  const acousticMode = physical?.["Acoustic mode residual"];
  const acousticDrive = physical?.["Acoustic pressure residual"];
  const timed=!!data.timeline && !("harmonic" in data.timeline && data.timeline.harmonic) || ("channel" in data && !!data.channel?.last);
  const missing = [
    !residuals.length && !acousticMode && !acousticDrive && "solver residual",
    fixedValues && !boundaries.length && "boundary values",
    !network && !acousticMode && !physical?.["Acoustic energy imbalance"] && (!eigenmode || fixedValues) && !physical?.["Transient heat balance"] && !balances.some(([,v])=>v!==undefined) && (ports?"port power balance":"balance"),
    timed && !time && "time step comparison",
  ].filter((value): value is string => !!value);
  const insufficient = !!study && !study.passed && study.history.length<3;
  const status=failed?"Review":insufficient?"Inconclusive":study&&(!study.passed||!supported)?"Refine":!study?"Mesh unchecked":missing.length?"Partial":"Passed";
  const mesh = !study ? "No refinement study" : study.passed && !supported ? "Insufficient evidence for the saved mesh target"
    : study.quantity+" · "+(change==null?study.reason:Number(change.toPrecision(3))+"% change · "+study.reason);
  if(study)checks.push({label:"Refinement · "+study.quantity,value:study.reason,pass:!!study.passed && supported});
  if(time)checks.push({label:"Time step comparison",value:time.change.toPrecision(3)+"% at "+time.steps+" steps",
    pass:time.change>=0 && time.change<=study!.tolerance && study!.temporal?.length===1});
  const guidance = new Set<string>();
  const rise=study?.quantity==="Peak above sink (K)" ? study.history.at(-1)?.value : undefined;
  // Only change the explanation for very small rises. Keep all acceptance criteria intact.
  if(rise!==undefined && Math.abs(rise)<1e-6 && (status==="Review" || status==="Refine")){
    const previous=study!.history.at(-2)?.value;
    const delta=previous===undefined ? "" : " The last two meshes differ by "+Math.abs(previous-rise).toExponential(2)+" K.";
    guidance.add("Peak temperature rise is "+rise.toExponential(2)+" K."+delta+
      " If you expected heating, check the source power, units and heated region before refining again.");
  }
  for (const check of checks) {
    if (check.pass) continue;
    if(check.label.startsWith("Refinement ·")){
      if (insufficient && study) {
        const reading = change == null ? "No mesh comparison was possible."
          : "The only change was "+Number(change.toPrecision(3))+"%.";
        guidance.add(reading+" Two consecutive changes at or below "+study.tolerance+"% are required.");
        continue;
      }
      guidance.add(study?.reason==="Increase time steps" || study?.reason==="Time check exceeds budget"
        ? "Increase the time step count in Solver and repeat the spatial check."
        : study?.reason?.startsWith("Finest supplied") ? "The last two changes were "+last.map(row=>row.change==null?"unavailable":Number(row.change.toPrecision(3))+"%").join(" and ")+". Both must be at or below "+study.tolerance+"%. No finer mesh is supplied."
        : study?.reason==="Level limit reached" ? "Increase Maximum meshes in Mesh and repeat the study. Two consecutive changes must meet the "+study.tolerance+"% target."
        : "Review the last changes. Refine the smallest features in Mesh and repeat the check for the same quantity.");
      continue;
    }
    if(check.label==="Time step comparison")continue;
    if (check.label==="Transient heat balance") guidance.add("Compare the change in stored heat with source and sink power. Check the time step and temperature feedback.");
    else if (check.label.startsWith("Acoustic ")) guidance.add("Check the drive frequency and damping, then refine gaps around the rigid walls.");
    else if (physical?.[check.label] && check.label.startsWith("Temperature ")) guidance.add("Inspect the indicated step and location. Compare lumped heat capacity and refine near the source and sink.");
    else if (physical?.[check.label]) guidance.add("Inspect electrode contacts and refine the mesh at material interfaces. Compare potential bounds and the terminal and volume integrals.");
    else if (check.label==="Minimum tangent stiffness") guidance.add("A nonpositive stiffness was sampled. Inspect the load path and supports before assuming stable equilibrium.");
    else if (check.label.endsWith("residual")) guidance.add("Check material contrasts and solver convergence before comparing meshes.");
    else if (check.label.endsWith("boundary error")) guidance.add("Inspect prescribed values on shared edges and verify the units of fixed conditions.");
    else if (check.label==="Flow imbalance") guidance.add("Check inlet and outlet clearance. Refine the smallest open gap and compare the fluxes again.");
    else if (check.label==="Heat imbalance") guidance.add("Compare integrated heating with the heat removed at sinks. Check the source units and refine near the heat source.");
    else if (check.label==="Current imbalance" || check.label==="Charge imbalance") guidance.add("Check the two electrodes for unintended contact and refine the gap between them.");
    else guidance.add("Check port or exterior spacing. Vary the mesh and the absorbing layer thickness separately.");
  }
  return {checks,status,findings,mesh,missing,guidance:[...guidance]};
}
