import { engineeringIssue } from "./engineeringModel";
import studyLimits from "../../optifem_studio/limits.json";
import type { Project, Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { validate, type Issue } from "./project3";
import { checkEquations } from "./equations";

export type Finding = Issue & { severity: "Error" | "Warning" | "Tip"; boundary?: boolean; canFitDomain?:boolean; fitDomain?:boolean; resolveGap?: boolean; meshQuality?: boolean; refinement?: boolean };
export function checks(model: Project | Volume, mesh: Result | VolumeResult | null) {
  const findings: Finding[] = [];
  if (model.format === 3) {
    for (const issue of validate(model, mesh && "volumes" in mesh ? mesh : null))
      findings.push({ ...issue, severity: "Error" });
    if (mesh && "volumes" in mesh && mesh.resources?.warning)
      findings.push({ mode: "Mesh", message: mesh.resources.warning, severity: "Error" });
  } else {
    const issue = engineeringIssue(model);
    if (issue) findings.push({ ...issue, severity: "Error" });
    const { heat, optical, electric } = model.physics;
    if (!model.equations) {
      if (!model.analysis && !model.flow && !heat && !optical && electric === "off")
        findings.push({ mode: "Physics", message: "Add at least one field.", severity: "Error" });
      if (heat && !model.transient && !model.composition?.duration && !model.bc.heat.some((c) => c.type === "fixed" || (c.type === "film" && c.value > 0)))
        findings.push({
          mode: "Physics",
          boundary: true,
          message: "Set a temperature or convection boundary.",
          severity: "Error",
        });
      if (electric !== "off" && !model.bc.electric.some((c) => c.type === "fixed"))
        findings.push({ mode: "Physics", boundary: true, message: "Set a voltage reference.", severity: "Error" });
      const media = [model.bg, ...model.items.filter((s) => s.op === "layer").map((s) => s.mat)];
      if (model.composition) {
        if (model.study.count!==1) findings.push({mode:"Study",severity:"Error",message:"Set Modes to 1 for guided feedback."});
        if (media.some(m=>m.tensor)) findings.push({mode:"Materials",severity:"Error",message:"Guided feedback needs scalar refractive indices."});
        if (!media.some(m=>m.loss && m.conversion!==0)) findings.push({mode:"Materials",severity:"Warning",message:"Optical heating is zero. Set extinction κ and heat conversion on an absorbing region."});
        if (electric==="current" && (model.coupling?.joule===false || model.coupling?.pockels!==false && media.some(m=>m.r)))
          findings.push({mode:"Physics",severity:"Error",message:"Connect current to heat and disconnect the Pockels link for guided feedback."});
      }
      if (optical && heat && model.coupling?.thermal !== false && !media.some((m) => m.dn))
        findings.push({ mode: "Materials", message: "Thermo-optic link has zero dn/dT throughout.", severity: "Tip" });
      if (optical && electric !== "off" && model.coupling?.pockels !== false && !media.some((m) => m.r))
        findings.push({ mode: "Materials", message: "Pockels link has zero response throughout.", severity: "Tip" });
    }
    model.items.forEach((s, item) => {
      if (Math.abs(s.x) + s.w / 2 > model.w / 2 + 1e-10 || Math.abs(s.y) + s.h / 2 > model.h / 2 + 1e-10)
        findings.push({ mode: "Geometry", item, canFitDomain:!model.domainBindings?.w && !model.domainBindings?.h, message: s.name + " extends beyond the domain.", severity: "Warning" });
      if (
        !model.equations &&
        s.op === "layer" &&
        ((heat && s.mat.k <= 0) ||
          (electric === "current" && s.mat.sigma <= 0) ||
          (electric === "static" && s.mat.eps <= 0))
      )
        findings.push({ mode: "Materials", item, message: "Check properties of " + s.name + ".", severity: "Error" });
    });
  }
  // Measure only opposing faces with overlap in every transverse axis.
  // A Boolean operand or a rotated solid invalidates the box calculation.
  const canSize = model.format === 2
    ? !model.layerGrading && !model.adaptiveMesh && (model.featureResolution ?? 1) === 1
    : !model.featureSizing && !model.bisections && !["wave","scattering"].includes(model.physics) &&
      !Object.values(model.contacts ?? {}).some(c => typeof c === "object" && "meshId" in c);
  if (canSize && model.items.every(item => item.op === "layer")) {
    const boxes = model.format === 2
      ? model.items.filter(s=>s.kind==="rectangle" && !s.refinement).map(s=>({name:s.name,center:[s.x,s.y],size:[s.w,s.h]}))
      : model.items.filter(s=>s.kind==="box" && !s.angle && !s.meshSize);
    let narrowest = Infinity;
    let message = "";
    boxes.forEach((a,i) => {
      for (const b of boxes.slice(i+1)) {
        const gaps = a.center.map((v,k) => Math.abs(v-b.center[k])-(a.size[k]+b.size[k])/2);
        const axis = gaps.findIndex(g=>g>0);
        if (axis<0 || gaps.some((gap,k)=>k!==axis && gap>=0)) continue;
        const spacing = model.format===2 ? Math.max(model.w,model.h)/model.study.res : model.size[axis]/model.grid[axis];
        const gap = gaps[axis];
        if (gap > 1e-10*spacing && gap < spacing && gap < narrowest) {
          narrowest = gap;
          message = a.name + " and " + b.name + " have a face separation of " +
            +(gap*1000).toPrecision(4) + " nm, below the base spacing along " + "XYZ"[axis] + " (" + +(spacing*1000).toPrecision(4) + " nm).";
        }
      }
    });
    if (message) findings.push({mode:"Mesh", severity:"Tip", message, resolveGap:true});
  }
  if (!model.equations) {
    const n = Math.max(model.bg.n, ...model.items.map((s) => s.mat.n));
    const samples =
      model.format === 2
        ? model.physics.optical
          ? ((model.study.wavelength / 1000 / n) * model.study.res) / Math.max(model.w, model.h)
          : Infinity
        : ["wave", "scattering"].includes(model.physics)
          ? model.wavelength / n / Math.max(...model.size.map((v, i) => v / model.grid[i]))
          : Infinity;
    const solvedSteps = mesh && "volumes" in mesh && (mesh.ports || mesh.modal)
      ? mesh.metrics.find(([name]) => name === "Min. steps / λ")?.[1] : undefined;
    if (solvedSteps !== undefined && solvedSteps < 8)
      findings.push({ mode: "Mesh", severity: "Warning",
        message: "Under eight steps per material wavelength. Refine before interpreting port powers." });
    else if (solvedSteps === undefined && samples < 6)
      findings.push({
        mode: "Mesh",
        message: "Under six intervals per shortest wavelength. Check refinement.",
        severity: "Warning",
      });
    if (
      model.format === 3 &&
      model.physics === "wave" &&
      model.pml &&
      (model.pml * model.size[2]) / model.grid[2] < model.wavelength / model.bg.n / 2
    )
      findings.push({ mode: "Mesh", message: "Thin PML. Check an absorber sweep.", severity: "Warning" });
  }
  if (model.equations)
    try {
      checkEquations(model.equations, model.format);
    } catch (e) {
      findings.push({ mode: "Physics", message: (e as Error).message, severity: "Error" });
    }
  if (mesh && (Array.isArray(mesh.quality) ? mesh.quality.some((q) => q < studyLimits.poorQuality) : mesh.quality.minimum < studyLimits.poorQuality))
    findings.push({ mode: "Mesh", meshQuality:true, message: `Element quality below ${studyLimits.poorQuality}. Inspect the grid.`, severity: "Warning" });
  if (mesh?.fields.length) {
    for (const [label, imbalance] of [["Current",mesh.currentImbalance],["Charge",mesh.chargeImbalance]] as const)
      if (imbalance !== undefined && imbalance > 1)
        findings.push({mode:"Study",severity:"Warning",message:label+" imbalance exceeds 1%. Check the contacts and solver residuals."});
    if (mesh.refinement && mesh.refinement.reason !== "Target met")
      findings.push({mode:"Mesh",severity:"Warning",refinement:true,message:mesh.refinement.reason+". Mesh sensitivity target was not demonstrated."});
    for (const [name,value] of mesh.metrics)
      if ((name === "Relative residual" || name.endsWith(" · residual")) && Number(value) > 1e-5)
        findings.push({mode:"Study",severity:"Warning",message:name+" exceeds 10⁻⁵. Check solver convergence."});
    if (mesh.heatImbalance !== undefined && mesh.heatImbalance > 1)
      findings.push({ mode: "Mesh", severity: "Warning",
        message: "Heat imbalance exceeds 1%. Check the heat sink and refine the mesh." });
    if ("volumes" in mesh) {
      for (const field of mesh.fields) {
        const samples = field.cellValues;
        if (!samples || samples.length!==mesh.volumes.length || !samples.length ||
            !["Electric field","Current density","Heat flux","Von Mises stress"].includes(field.name)) continue;
        let peak=0, energy=0, volume=0;
        for (let i=0;i<samples.length;i++) {
          peak=Math.max(peak,Math.abs(samples[i]));
          energy+=samples[i]**2*mesh.volumes[i];
          volume+=mesh.volumes[i];
        }
        if (energy>0 && peak**2*volume>100*energy)
          findings.push({mode:"Mesh",severity:"Tip",message:field.name+" peaks above 10× its volume RMS. Refine near the peak and compare it with a regional average."});
      }
      const mismatch = mesh.metrics.find(([name]) => name === "Energy mismatch (%)")?.[1];
      if (mismatch !== undefined && mismatch > 3)
        findings.push({ mode: "Study", severity: "Warning",
          message: "Scattering energy mismatch exceeds 3%. Check mesh convergence." });
      if (mesh.ports && Math.hypot(...mesh.ports.S11, ...mesh.ports.S21) ** 2 > 1.001)
        findings.push({ mode: "Study", severity: "Warning",
          message: "Reflected and transmitted power exceed input by over 0.1%. Check the grid and port termination." });
    }
  }
  return findings;
}
