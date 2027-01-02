import { fittedDomain, type Volume } from "./solid";

// An embedded object owns its fitted topology. Keep the surrounding study
// and its units when switching back to Studio's editable domain mesher.
export function embeddedName(p: Volume) {
  if (p.windTunnel) return "Motorcycle";
  if (fittedDomain(p)?.embeddedBody) return "Aircraft";
}

export function detachObject(p: Volume, exclude = false) {
  if (!embeddedName(p)) return;
  if (exclude) {
    p.excludedObject = {
      bodyInstances:p.bodyInstances, hardware:p.hardware, windTunnel:p.windTunnel, fittedRegions:p.fittedRegions,
      size:p.size, grid:p.grid, physics:p.physics, solid:p.solid,
      analysis:p.analysis, savedDrive:p.savedDrive, airframeHeating:p.airframeHeating,
    };
  }
  if (p.physics === "fluid") p.wallObjects = true;
  delete p.bodyInstances;
  delete p.hardware;
  delete p.windTunnel;
  delete p.fittedRegions;
  delete p.airframeHeating;
  delete p.analysis;
  delete p.savedDrive;
  delete p.bisections;
  if (p.solid) {
    p.solid = {...p.solid};
    delete p.solid.airspeed;
  }
}

export function fittedCopies(mesh: import("three").Mesh, instances?: Volume["bodyInstances"]) {
  if (!instances) return [mesh];
  return instances.map(instance=>{
    const copy=mesh.clone();
    copy.position.set(...instance.offset);
    copy.rotation.z=instance.angle*Math.PI/180;
    copy.scale.multiplyScalar(instance.scale);
    return copy;
  });
}
