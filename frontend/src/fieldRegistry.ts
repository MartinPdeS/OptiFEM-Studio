import {outputs,models} from "../../optifem_studio/physics.json";
import limits from "../../optifem_studio/limits.json";
import type {Model} from "./geometry";
import type {FieldSystem} from "./fieldSystem";

export type FieldSpec = {
  name:string;
  unit:string;
  group:string;
  vector:boolean;
  velocity:boolean;
};
type Reading={name:string;unit:string;expression?:string;vectors?:unknown;planar?:unknown};

// Values are always scalar samples. Some fields additionally carry a vector
// per cell. A velocity component alone cannot drive a transport operator.
export function modelFields(m:Model):FieldSpec[]{
  const fields:FieldSpec[]=[];
  const add=(group:string,name:string,unit:string,vector=false)=>{
    fields.push({name,unit:unit||"1",group,vector,velocity:vector&&["m/s","mm/s","µm/s"].includes(unit)});
  };
  if(m.equations){
    for(const row of m.equations)add("Equations",row.name,row.unit);
    return fields;
  }
  if(m.analysis){
    const kind=m.analysis.kind;
    for(const [name,unit,vector] of (outputs[kind]??[]) as [string,string,boolean][])
      add(models[kind].title,name,unit,vector);
    if(m.format===3 && m.thermalLoad){
      add("Heat transfer","Temperature","K");
      add("Heat transfer","Heat flux","W/m²",true);
    }
    return fields;
  }
  if(m.format===2){
    if(m.composition){
      add("Heat transfer","Temperature","K");
      add("Optics","Mode 1 · |E|²","V²/m²");
      add("Optics","Optical heating","W/m³");
      add("Optics","Refractive index","1");
      if(m.composition.mechanics)add("Mechanics","Displacement","nm",true);
      if(m.physics.electric==="current"){
        add("Electrical","Potential","V");
        add("Electrical","Joule heating","W/m³");
      }
      m.composition.laws.forEach((_,i)=>add("Equations","u"+(i+1),"K"));
      return fields;
    }
    if(m.workbench?.kind==="ports"){
      add("Optics",m.workbench.steps?"Design fill":"|Ez|",m.workbench.steps?"%":"V/m");
      add("Optics","Relative permittivity","1");
      const {steps,samples,end}=m.workbench;
      const start=m.study.wavelength;
      if(steps&&samples<=7)for(let i=0;i<samples;i++){
        const wave=start+(end-start)*i/Math.max(1,samples-1);
        add("Optics","|Ez| · "+Number(wave.toPrecision(8))+" nm","V/m");
      }
      return fields;
    }
    if(m.flow){
      add("Flow","Speed","mm/s",true);
      add("Flow","Pressure","Pa");
      if(m.flow.wake)add("Flow","Vorticity","1/s");
      if(m.flow.turbulent){
        add("Flow","Eddy viscosity ratio","1");
        add("Flow","Wall distance y+","1");
        add("Flow","Reynolds shear magnitude","Pa");
        if(m.flow.turbulence==="sst"){
          add("Flow","Turbulent kinetic energy","m²/s²");
          add("Flow","Specific dissipation","1/s");
        }
        if(m.flow.wallHeating)add("Heat transfer","Inward heat flux","W/m²");
      }
      if(m.flow.transport==="heat" || (m.flow.turbulent&&m.flow.wallHeating))add("Heat transfer","Temperature","K");
      if(m.flow.transport==="dye")add("Transport","Dye fraction","1");
      return fields;
    }
    if(m.physics.optical){
      for(let i=1;i<=Math.min(m.study.count,limits.modeMax);i++){
        const mode="Mode "+i;
        add(mode,mode+" · |E|²","V²/m²");
        for(const axis of "xyz")add(mode,mode+" · |E"+axis+"|","V/m");
      }
    }
  }else{
    if(m.topology){
      add("Design","Material fraction","%");
      if(m.physics==="heat")add("Heat transfer","Temperature","K");
      else add("Mechanics","Displacement","nm",true);
      return fields;
    }
    if(m.physics==="wave"){
      for(const [symbol,unit] of [["E","V/m"],["H","A/m"]]){
        const group=symbol==="E"?"Electric field":"Magnetic field";
        add(group,"|"+symbol+"|",unit,true);
        for(const axis of "xyz")for(const part of ["Re","Im"])add(group,part+" "+symbol+axis,unit);
      }
      add("Energy","Power flow","W/m²",true);
      return fields;
    }
    if(m.physics==="scattering"){
      for(const kind of ["scattered","total","incident"]){
        add("Optics","|E "+kind+"|","V/m");
        add("Optics","Re E "+kind+" · pol","V/m",true);
      }
      if(m.irradiance!=null){
        add("Heat transfer","Absorbed power density","W/m³");
        add("Heat transfer","Temperature","K");
        if(m.opticalFeedback)add("Optics","Index shift","1");
        if(m.opticalFeedback?.expansion!=null)add("Mechanics","Displacement","nm",true);
      }
      return fields;
    }
    if(m.physics==="fluid"){
      add("Flow","Speed","m/s",true);
      add("Flow","Pressure","Pa");
      for(const axis of "xyz")add("Flow","Velocity "+axis,"m/s");
      add("Flow","Effective viscosity","Pa·s");
      add("Flow","Divergence","1/s");
      if(m.fluid?.buoyancy)add("Heat transfer","Temperature","K");
      return fields;
    }
    if(m.physics==="solid" || (m.structural&&!m.transient)){
      add("Mechanics","Displacement","nm",true);
      add("Mechanics","Von Mises stress","MPa");
      if(m.solid?.stop)add("Mechanics","Contact pressure","MPa");
      if(m.solid?.modalDensity)add("Mechanics","First mode amplitude","1",true);
    }
  }
  const heat=m.format===2?m.physics.heat:["heat","joule"].includes(m.physics);
  const dc=m.format===2?m.physics.electric==="current":["current","joule"].includes(m.physics);
  const electrostatic=m.format===2?m.physics.electric==="static":m.physics==="static";
  if(heat){
    add("Heat transfer","Temperature","K");
    add("Heat transfer","Heat flux","W/m²",!m.transient||m.format===3);
    if(m.format===3 && m.deposition)add("Heat transfer","Imported heating","W/m³");
    if(m.format===3 && m.transient && (m.bg.transition||m.items.some(item=>item.mat.transition))){
      add("Heat transfer","Conductivity","W/m K");
      add("Heat transfer","Liquid fraction","1");
    }
  }
  if(m.format===3 && m.ac){
    add("Electrical","Potential amplitude","V");
    add("Electrical","Potential phase","rad");
    add("Electrical","Electric field RMS","V/m");
    add("Electrical","Current density RMS","A/m²");
    add("Electrical","Cycle-averaged heating","W/m³");
  }else if(dc||electrostatic){
    add("Electrical","Potential","V");
    add("Electrical","Electric field","V/m",true);
    if(dc){
      add("Electrical","Current density","A/m²",true);
      add("Electrical","Joule heating","W/m³");
    }else add("Electrical","Electric displacement","C/m²",true);
  }
  return fields;
}

// Always retain the order of the stored arrays for selectors, formulas and exports.
export function resultFields(model:Model,fields:Reading[]):FieldSpec[]{
  const registry=new Map(modelFields(model).map(f=>[f.name,f]));
  const stages=new Map(model.fieldSystem?.stages.flatMap((rows,i)=>rows.map(r=>[r.name,i+1] as const)));
  return fields.map(f=>{
    const unit=f.unit||"1";
    const declared=registry.get(f.name);
    const vector=!!(f.planar||f.vectors);
    const group=f.expression?"Derived":stages.has(f.name)?"Stage "+stages.get(f.name):
      declared?.unit===unit?declared.group:"Result";
    return {name:f.name,unit,group,vector,velocity:vector&&["m/s","mm/s","µm/s"].includes(unit)};
  });
}

export function checkPorts(system:FieldSystem,available:FieldSpec[]){
  const byName=new Map(available.map(f=>[f.name,f]));
  for(const row of system.stages.flat()){
    if(byName.has(row.name))throw Error(row.name+" already exists in the model. Rename the added field.");
    for(const port of row.inputs??[]){
      if(port.from!=="model")continue;
      const field=byName.get(port.field);
      if(!field||field.unit!==port.unit)throw Error(row.name+" needs "+port.field+" ("+port.unit+"). Reconnect it in Coupled fields.");
      if(port.effect==="velocity"&&!field.velocity)throw Error("Choose a velocity vector for "+row.name+".");
    }
  }
}
