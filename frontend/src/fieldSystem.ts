import type { Equation } from "./equations";
import limits from "../../optifem_studio/limits.json";

export type Source = {from:"model"|"stage";field:string;unit:string};
export type FieldInput = Source & {effect?:"source"|"diffusion"|"reaction"|"velocity";gain:number;reference:number};
export type Feedback={field:string;unit:string;target:string;gain:number;reference:number};
export type FieldSystem = {version:1;stages:Equation[][];feedback?:Feedback;refined?:number[];time?:{duration:number;steps:number}};

// Validate saved projects and editor drafts before scheduling work. The server
// binds model inputs again on each solve, including sweeps and mesh changes.
export function fieldOrder(system:FieldSystem) {
  if(system?.version!==1 || !Array.isArray(system.stages) || !system.stages.length ||
      system.stages.some(rows=>!Array.isArray(rows)||!rows.length) ||
      system.stages.flat().length>limits.equationMax)
    throw Error("Use 1–"+limits.equationMax+" additional fields across nonempty stages.");
  if(system.refined && (!Array.isArray(system.refined)||system.refined.some(i=>!Number.isInteger(i)||i<0||i>=system.stages.length)))
    throw Error("Choose existing stages for refinement.");
  const time=system.time;
  if(time && (!Number.isInteger(time.steps)||time.steps<1||time.steps>200||!Number.isFinite(time.duration)||time.duration<time.steps*1e-15||time.duration>1e12))
    throw Error("Enter 1–200 steps and at least 10⁻¹⁵ seconds per step.");
  const producers = new Map<string,{stage:number;unit:string}>();
  system.stages.forEach((rows,stage)=>rows.forEach(row=>{
    if(!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(row.name))throw Error("Use simple field identifiers.");
    if(producers.has(row.name))throw Error("Duplicate output "+row.name+". Give every field a unique name.");
    if(!row.unit.trim())throw Error("Enter a unit for "+row.name+". Use 1 for dimensionless fields.");
    if(row.evolution || row.iteration?.refined?.length || (time && row.iteration))throw Error("Use stage mesh and time controls. Transient stages require a direct or nonlinear solve.");
    if(time && (!Number.isFinite(row.initial??0)||!Number.isFinite(row.storage??1)||(row.storage??1)<=0))throw Error("Use positive storage and a finite initial value.");
    producers.set(row.name,{stage,unit:row.unit});
  }));
  const loop=system.feedback;
  if(loop && (time||!loop.target||!loop.gain||!Number.isFinite(loop.gain)||!Number.isFinite(loop.reference)||producers.get(loop.field)?.unit!==loop.unit))
    throw Error("Connect a steady field with matching units and a nonzero feedback gain.");
  const edges=system.stages.map(rows=>{
    const incoming=new Set<number>();
    if(!rows.some(row=>row.inputs?.length))throw Error("Connect at least one source to this stage.");
    for(const row of rows){
      if(row.inputs!==undefined && (!Array.isArray(row.inputs)||row.inputs.length>limits.equationMax))
        throw Error("Use up to "+limits.equationMax+" source inputs per equation.");
      for(const port of row.inputs??[]){
        if(!port.field.trim() || !port.unit.trim() || !["model","stage"].includes(port.from) ||
            !Number.isFinite(port.gain)||!port.gain||!Number.isFinite(port.reference))
          throw Error("Choose a field, finite reference and nonzero gain for "+row.name+".");
        if(!["source","diffusion","reaction","velocity"].includes(port.effect??"source"))
          throw Error("Unknown field effect.");
        if(port.effect==="velocity" && (port.from!=="model" || !["m/s","mm/s","µm/s"].includes(port.unit) || port.reference!==0))
          throw Error("Use a velocity vector with zero reference.");
        const producer=producers.get(port.field);
        if(port.from==="stage") {
          if(!producer || producer.unit!==port.unit)
            throw Error(row.name+" needs "+port.field+" ("+port.unit+"). Reconnect it first.");
          incoming.add(producer.stage);
        } else if(producer)throw Error("Output "+port.field+" shadows a model input.");
      }
    }
    return incoming;
  });
  const order:number[]=[];
  while(order.length<edges.length){
    const ready=edges.flatMap((deps,i)=>!order.includes(i)&&!deps.size?[i]:[]);
    if(!ready.length)throw Error("Circular dependency. Put feedback terms in one coupled stage.");
    order.push(...ready);
    for(const deps of edges)for(const i of ready)deps.delete(i);
  }
  return order;
}

export type ExecutedPlan = {
  version:1;
  feedback?:Feedback & {effective:number;iterations:number;error:number};
  time?:FieldSystem["time"];
  stages:{
    refined?:boolean;
    index:number;
    method:string;
    outputs:string[];
    inputs:(FieldInput & {target:string;location:"node"|"cell"})[];
    unknowns:number;
    estimatedMiB:number;
    residual:number;
  }[];
};
