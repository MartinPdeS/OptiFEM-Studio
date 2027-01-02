import {selectEngineeringModel} from "./engineeringModel";
import {analysisSteps, isRotating} from "./physicsRegistry";
import {transfers} from "../../optifem_studio/physics.json";
import { compositionDefaults, type Project } from "./model";
import { selectPhysics, fittedDomain, type Volume } from "./solid";

function toggleLink(d: Project, key: "joule"|"thermal"|"pockels", enabled: boolean) {
  (d.coupling ??= {joule:true, thermal:true, pockels:true})[key]=enabled;
  if (!enabled && key==="joule") delete d.feedback;
}

function opticalTransfer(d:Volume, mode:"off"|"heat"|"index"|"strain") {
  if (mode==="off") delete d.irradiance;
  else d.irradiance ??= fittedDomain(d)?.embeddedBody ? 1e9 * 1.2 / d.size[0] : 1e9;
  const slope=d.opticalFeedback?.slope ?? 100;
  if (mode==="strain") d.opticalFeedback={slope,expansion:12,strain:-0.5,young:70,poisson:0.2};
  else if (mode==="index") d.opticalFeedback={slope};
  else delete d.opticalFeedback;
}

export function expansion(d: Volume, enabled: boolean) {
  const solid = fittedDomain(d)?.studies && d.solid;
  if (enabled) d.structural={young:solid?.young ?? 70,poisson:solid?.poisson ?? 0.33,expansion:23,clamp:solid?.clamp ?? "z_min"};
  else delete d.structural;
}

type Transfer<T> = {
  from: string;
  to: string;
  quantity: string;
  active: boolean;
  help?: string;
  change?: (draft: T) => void;
};

// Describe available transfers without editing the model. Only optional transfers
// carry a change that the editor can submit to its normal undo history.
export function physicsLinks<T extends Project | Volume>(model: T): Transfer<T>[];
export function physicsLinks(m: Project | Volume) {
  if (m.equations) return [];
  if (m.format === 2) {
    const edges: Transfer<Project>[] = [];
    if (m.flow) return edges;
    const {heat,optical,electric}=m.physics;
    if (electric==="current" && heat) {
      const active=m.coupling?.joule!==false;
      edges.push({from:"Current",to:"Heat",quantity:"Joule heating · W/m³",active,
        change:d=>toggleLink(d,"joule",!active)});
      if (active && !m.transient) edges.push({from:"Heat",to:"Current",quantity:"Resistivity feedback · K⁻¹",
        active:m.feedback!==undefined,change:d=>{
          if (d.feedback===undefined) d.feedback=0.0039;
          else delete d.feedback;
        }});
    }
    if (optical && heat) edges.push({from:"Heat",to:"Modes",quantity:"Thermo-optic effect · dn/dT",
      active:m.coupling?.thermal!==false,change:d=>toggleLink(d,"thermal",m.coupling?.thermal===false)});
    if (optical && heat && electric!=="static" && !m.bend && !m.bc.left && !m.bc.bottom && m.workbench?.kind!=="ports") {
      const c=m.composition;
      edges.push({from:"Modes",to:"Heat",quantity:"Absorption · W/m³",active:!!c,change:d=>{
        if(c) delete d.composition;
        else d.composition=structuredClone(compositionDefaults);
      }});
      if(c) {
        edges.push({from:"Heat",to:"Mechanics",quantity:"Thermal expansion · 1/K",active:c.mechanics,change:d=>{
          d.composition!.mechanics=!c.mechanics;
          if(c.mechanics) d.composition!.motion="fixed";
        }});
        if(c.mechanics)edges.push({from:"Mechanics",to:"Modes",quantity:"Deformed geometry · m",active:c.motion!=="fixed",
          change:d=>{d.composition!.motion=c.motion==="fixed"?"move":"fixed"}});
      }
    }
    if (optical && electric!=="off") edges.push({from:"Electric",to:"Modes",quantity:"Pockels · V/m",
      active:m.coupling?.pockels!==false,change:d=>toggleLink(d,"pockels",m.coupling?.pockels===false)});
    return edges;
  }
  const edges: Transfer<Volume>[] = [];
  const domain = fittedDomain(m);
  const studies = domain?.studies;
  if (m.physics === "solid" && !m.analysis && m.solid?.airspeed !== undefined)
    edges.push({from:"Airflow",to:"Elasticity",quantity:"Pressure and shear · Pa",active:true});
  if (isRotating(m.analysis)) edges.push({
    from:"Heat", to:"Elasticity", quantity:"Thermal expansion", active:!!m.thermalLoad,
    help:"Solve steady conduction with the support held at the reference temperature. Thermal strain and rotational forces enter one linear elasticity solve.",
    change:d=>{
      if (d.thermalLoad) delete d.thermalLoad;
      else d.thermalLoad={conductivity:d.bg.k, power:Math.max(0,d.bg.q), reference:d.temperature, expansion:12};
    }
  });
  const gas = m.analysis?.kind==="axialStage" || m.analysis?.kind==="swirlDrive";
  if (gas || (m.analysis?.kind==="rotation" && (!domain || domain.blades))) {
    const [from,to,quantity] = transfers["Gas torque"];
    edges.push({from,to,quantity,active:gas,
      help:gas ? "Remove gas torque, thrust and the stator. Use the specified shaft speed for centrifugal loading." :
        "Add inlet swirl, gas torque and axial thrust. Choose the stator transfer to solve guide vane flow.",
      change:d=>selectEngineeringModel(d,gas ? "rotation" : "swirlDrive")});
  }
  if (gas) {
    const [from,to,quantity] = transfers["Stator potential flow"];
    edges.push({from,to,quantity,active:m.analysis?.kind==="axialStage",
      help:m.analysis?.kind==="axialStage" ? "Replace the stator solve with a prescribed inlet swirl. The gas still drives the rotor." :
        "Solve the stator passage to calculate inlet swirl from the guide vane angle.",
      change:d=>selectEngineeringModel(d,d.analysis?.kind==="axialStage" ? "swirlDrive" : "axialStage")});
  }
  for(const [,title] of analysisSteps(m.analysis)){
    if (title==="Stator potential flow" || (gas && title==="Gas torque")) continue;
    const transfer=transfers[title as keyof typeof transfers];
    if(transfer){
      const [from,to,quantity]=transfer;
      edges.push({from,to,quantity,active:true});
    }
  }
  const switchHeating = (!domain || studies?.includes("joule")) && !m.ac && !m.topology && !m.complianceLoad && !m.deposition;
  if (switchHeating && (m.physics==="heat" || m.physics==="current" || m.physics==="joule")) {
    edges.push({from:"Current",to:"Heat",quantity:"Joule heating · W/m³",active:m.physics==="joule",
      help:m.physics==="joule" ? "Remove DC conduction and resistivity feedback. Keep heat transfer and any thermal expansion." :
        "Solve DC conduction and pass its electrical losses to heat transfer. Set the voltage and heat sink in Boundaries.",
      change:d=>{
        delete d.feedback;
        selectPhysics(d, d.physics==="joule" ? "heat" : "joule");
      }});

  }
  if (m.physics==="joule") {
    if (!switchHeating) edges.push({from:m.ac?"AC":"Current",to:"Heat",quantity:"Joule heating · W/m³",active:true});
    if (!m.transient && !m.ac) edges.push({from:"Heat",to:"Current",quantity:"Resistivity feedback · K⁻¹",
      active:m.feedback!==undefined,change:d=>{
        if (d.feedback===undefined) d.feedback=0.0039;
        else delete d.feedback;
      }});
  }
  if (["heat","joule"].includes(m.physics) && !m.transient && !m.topology)
    edges.push({from:"Heat",to:"Elasticity",quantity:"Thermal expansion",active:!!m.structural,
      change:fittedDomain(m) && !studies ? undefined : d=>expansion(d,!m.structural)});
  if (m.physics==="scattering") {
    const heated=m.irradiance!==undefined;
    edges.push({from:"Optics",to:"Heat",quantity:"Absorption · W/m³",active:heated,
      change:d=>opticalTransfer(d,heated?"off":"heat")});
    if (heated) edges.push({from:"Heat",to:"Optics",quantity:"Thermo-optic effect · dn/dT",active:!!m.opticalFeedback,
      change:d=>opticalTransfer(d,m.opticalFeedback?"heat":"index")});
    if (heated && m.opticalFeedback) edges.push({from:"Heat",to:"Elasticity",quantity:"Strain → index",
      active:m.opticalFeedback.expansion!==undefined,
      change:d=>opticalTransfer(d,m.opticalFeedback?.expansion===undefined?"strain":"index")});
  }
  return edges;
}
