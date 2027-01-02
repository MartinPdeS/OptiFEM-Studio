import { fieldOrder } from "./fieldSystem";
import { faces, type Project } from "./model";
import { fittedDomain, planes, physics, type Volume } from "./solid";
import { analyses, analysisInputs, gasOptions, thermalControls, controls, isRotating } from "./physicsRegistry";
import { contactNames, contacts, contactSummary } from "./project3";
import { formatQuantity } from "./quantities";
import { physicsLinks } from "./physicsLinks";
import { equationRows } from "./physicsEquations";
import { studyMetrics } from "./studyMetrics";

// This projection contains only descriptive values. No edit closures, meshes,
// solver results or live references to the project's option dictionaries.
export function physicsPlan(model: Project | Volume, meshId?: string) {
  const analysis = model.analysis;
  const spec = analysis && analyses[analysis.kind];
  const sources: Record<string, string> = { ...spec?.sources };
  if (analysis?.options.prescribeSpeed && "Rotor speed (rpm)" in sources)
    sources["Rotor speed (rpm)"] = "Prescribed";
  const channel = model.format === 2 && model.flow;
  const equations = equationRows(model);
  const conditions: { label: string; target: string; value: string; field?: string }[] = [];
  const extraLinks: {from:string;to:string;quantity:string;active:boolean;required:boolean}[]=[];
  if(model.fieldSystem){
    const stages=model.fieldSystem.stages;
    const loop=model.fieldSystem.feedback;
    if(loop)extraLinks.push({from:loop.field,to:loop.target,quantity:"Feedback · "+loop.gain+" × (mean − "+loop.reference+" "+loop.unit+")",active:true,required:true});
    for(const i of fieldOrder(model.fieldSystem)){
      for(const row of stages[i]){
        const inputs=row.inputs??[];
        const source=inputs.filter(p=>!p.effect||p.effect==="source").map(p=>p.gain+" ("+p.field+" − "+p.reference+")");
        const terms=row.coupling.flatMap((c,j)=>c?[c+" "+stages[i][j].name]:[]);
        for(const name of Object.keys(row.gradients??{}))terms.push("−∇·(G_"+name+" ∇"+name+")");
        const lhs=[...(model.fieldSystem.time?["c ∂"+row.name+"/∂t"]:[]),"−∇·(D∇"+row.name+")",...(row.drift.some(Boolean)||inputs.some(p=>p.effect==="velocity")?["b·∇"+row.name]:[]),"a "+row.name,...terms];
        equations.push(["equations",row.name+" · Stage "+(i+1),lhs.join(" + ")+" = "+
          ["f",...source,...(row.expression?[row.expression]:[])].join(" + ")]);
        row.faces.forEach((face,j)=>{
          if(face.kind==="flux" && face.value===0)return;
          const condition=face.kind==="fixed"?"Fixed":face.kind==="exchange"?"Exchange":"Flux";
          const value=face.kind==="exchange"?face.value+" "+row.unit+" · h = "+face.transfer:
            face.value+(face.kind==="fixed"?" "+row.unit:"");
          conditions.push({label:row.name+" · "+condition,target:["−X","+X","−Y","+Y","−Z","+Z"][j],value});
        });
        for(const port of inputs)extraLinks.push({from:port.field,to:row.name,quantity:
          (port.effect??"source")+" · gain "+port.gain+" · "+(port.effect==="velocity"?"vector in m/s":"reference "+port.reference+" "+port.unit),active:true,required:true});
      }
    }
  }
  const title = spec?.title ?? (model.equations ? "Custom equations" :
    model.format === 3 ? physics[model.physics] :
    channel ? "Fluid flow" : "Planar fields");
  if (model.format === 2 && !analysis && !model.equations && !model.flow) {
    for (const field of ["electric", "heat"] as const) {
      const heat = field === "heat";
      if (heat ? !model.physics.heat : model.physics.electric === "off") continue;
      model.bc[field].forEach(({type, value, ambient}, i) => {
        if (type === "free") return;
        const fixed = type === "fixed";
        const unit = fixed ? (heat ? "K" : "V") : heat ? "W/m²" : model.physics.electric === "static" ? "C/m²" : "A/m²";
        conditions.push({
          label: type === "film" ? "Convection" : fixed ? (heat ? "Temperature" : "Potential") : "Flux",
          target: faces[i],
          value: type === "film" ? value + " W/m²/K at " + ambient + " K" : formatQuantity(value, unit, 6),
        });
      });
    }
  }
  if (model.format === 3 && !model.equations) {
    const domain = fittedDomain(model);
    for (const key of contacts(model)) {
      conditions.push({
        label: key === "terminal" && model.ac ? "Peak voltage" : contactNames[key],
        target: contactSummary(model, key, meshId),
        value: key === "sink" ? model.temperature + " K" : key === "ground" ? "0 V" : model.voltage + " V",
      });
    }
    if (!model.turbofan && contacts(model).includes("sink")) {
      for (const region of [{ name: domain?.title ?? "Background", mat: model.bg }, ...model.items.filter(item => item.op === "layer")]) {
        if (region.mat.q) conditions.push({ label: "Heat generation", target: region.name, value: formatQuantity(region.mat.q, "W/m³", 6) });
      }
    }
    if (model.structural && contacts(model).includes("sink")) {
      const face = model.structural.clamp;
      conditions.push({label:"Fixed face",target:domain?.faces[face] ?? planes[face as keyof typeof planes],value:"0 m"});
    }
    if (model.physics === "solid" && model.solid) {
      const solid = model.solid;
      if (model.thermalLoad) {
        conditions.push({label:"Thermal anchor",field:"Reference temperature",target:domain?.faces[solid.clamp] ?? planes[solid.clamp as keyof typeof planes],value:model.thermalLoad.reference+" K"});
        conditions.push({label:"Heat generation",target:"Whole solid",value:formatQuantity(model.thermalLoad.power,"W/m³",6)});
      }
      const names: Record<string, string | undefined> = domain?.faces ?? planes;
      conditions.push({label: "Clamp", target: names[solid.clamp] ?? solid.clamp, value: "Fixed"});
      if (analysis && isRotating(analysis)) {
        const prescribed=analysis.kind==="rotation" || analysis.options.prescribeSpeed;
        conditions.push({label:"Centrifugal load", target:"Rotor", field:prescribed?"Shaft speed":"Rotor density",
          value:prescribed ? (analysis.options.rpm??controls.rpm[2])+" rpm" : "Gas-driven speed"});
      }
      if (spec && "surfaceLoad" in spec) {
        const target = domain && gasOptions(analysis) ? "Blade surfaces" : names[solid.face] ?? solid.face;
        conditions.push({label: spec.surfaceLoad, field: domain ? "surface-load" : "Loaded face", target, value: "From drive"});
      } else if (!analysis && !solid.drive && solid.acceleration === undefined) {
        conditions.push({label: "Traction", target: names[solid.face] ?? solid.face, value: solid.traction + " MPa"});
      }
    }
  }
  return {
    conditions,
    title,
    description: spec?.description,
    dimension: model.format,
    equations: equations.map(([, field, formula]) => ({ field, formula })),
    links: physicsLinks(model).map(({ from, to, quantity, active, change }) => ({
      from, to, quantity, active, required: active && !change,
    })).concat(extraLinks),
    inputs: analysis ? analysisInputs(analysis).map(({ id, label, unit, value, min, max, choices, flag }) => ({
      id, label, unit, value, min, max,
      display: choices?.[value] ?? (flag ? (value ? "On" : "Off") : [value, unit].filter(v => v !== "").join(" ")),
      numeric: !choices && !flag,
    })).concat(model.format===3 && model.thermalLoad ? thermalControls.map(([id,label,unit,min,max])=>({
      id,label,unit,min,max,value:model.thermalLoad![id],display:model.thermalLoad![id]+" "+unit,numeric:true,
    })) : []) : [],
    measurements: [...new Set(studyMetrics(model))].map(label => ({ label, source: sources[label] })),
  };
}
