import type { Project } from "./model";
import type { Volume } from "./solid";
import type { Mode } from "./modes";
import { SolverError, type Diagnostic } from "./solver";
import { meshLimit } from "./project3";
import { budgetGuide } from "./meshPreview";

export type Guidance = Diagnostic & {
  target?: {mode:Mode; field?:string};
  // Unknown errors must remain visible alongside any general troubleshooting steps.
  showDetail?: boolean;
};

const wavelength = {mode:"Physics",field:"Vacuum wavelength"} as const;
const spacing = {mode:"Mesh",field:"Target spacing"} as const;

export function guidanceText(report:Guidance) {
  return [report.title,report.showDetail && report.advice && report.detail,report.advice || report.detail]
    .filter(Boolean).join(" · ");
}

// A setting may be inside a collapsed inspector card or a segmented control.
export function focusSetting(panelId:string, field:string) {
  const panel=document.getElementById(panelId);
  const control=panel?.querySelector<HTMLElement>(`[aria-label="${CSS.escape(field)}"]`) ??
    Array.from(panel?.querySelectorAll("label") ?? []).find(label=>label.textContent?.trim()===field)?.control;
  if (!control) return;
  for (let parent=control.parentElement;parent && !parent.classList.contains("studio-inspector");parent=parent.parentElement) {
    if (parent instanceof HTMLDetailsElement) parent.open=true;
  }
  const input=control.querySelector<HTMLElement>("button[aria-pressed=true]") ?? control;
  input.focus({preventScroll:true});
  input.scrollIntoView({block:"nearest"});
}

// Use the failed snapshot. A queued solve may no longer match the open editor.
export function describeFailure(model:Project | Volume, operation:"solve"|"mesh"|"edit", cause:unknown):Guidance {
  const detail=(cause instanceof Error ? cause.message : String(cause)).trim();
  const supplied=cause instanceof SolverError ? cause.diagnostic : undefined;
  if (supplied?.newtonHistory?.length)
    return {...supplied,showDetail:true,target:{mode:"Physics",field:"Continuation"}};
  if (supplied?.advice) {
    if (model.format===3 && supplied.parameter==="resolution")
      return {...supplied,target:spacing};
    return supplied;
  }
  if (/solver disconnected|failed to fetch|networkerror/i.test(detail))
    return {title:"Studio lost the solver connection",detail,
      advice:"Check that the OptiFEM Studio server is running at this address. Restart it if it stopped, reconnect, then retry the calculation."};

  if (model.format===2 && /insufficient memory|mesh resolution|memory budget/i.test(detail))
    return {title:"Check the mesh resolution",detail,showDetail:true,parameter:"resolution",
      advice:/resolution from/i.test(detail) ? "Set Resolution within this range and rebuild the mesh."
        : "Lower Resolution in Mesh and rebuild the mesh before solving again."};
  if (model.format===3) {
    if (model.physics==="wave" && model.guidedMode) {
      if (/guide is below cutoff|move away from cutoff/i.test(detail)) {
        const below=/below cutoff/i.test(detail);
        const title=below ? "The guide is below cutoff" : "A port mode is at cutoff";
        const range=model.portSweep;
        const why=range ? "The "+model.wavelength+"–"+range.stop+" µm sweep includes a wavelength at or beyond a port cutoff."
          : "At "+model.wavelength+" µm, "+(below ? "no wave can propagate through at least one port." : "a mode is at the transition between propagation and decay.");
        let advice=range
          ? "Try a shorter vacuum wavelength and lower the stop wavelength, keeping it above the start."
          : "Shorten the vacuum wavelength or widen the port cross-section in Geometry.";
        const modes=Math.max(model.guidedMode,model.modeMix?.mode ?? 1);
        // Only full, uniform rectangular PEC guides have these analytic limits.
        // The second mode is the earlier of TE20 and TE01 in frequency.
        if (!model.items.length && !model.portFaces && !range && modes<=2) {
          const [x,y]=model.size, a=Math.max(x,y), b=Math.min(x,y);
          const limit=model.bg.n*(modes===1 ? 2*a : Math.max(a,2*b));
          const trial=Number((.9*limit).toPrecision(4));
          if (trial>=.001 && trial<model.wavelength) {
            advice="Try setting Vacuum wavelength to "+trial+" µm. "+
              "The "+(modes===1 ? "first" : "second")+" mode needs a wavelength below approximately "+Number(limit.toPrecision(4))+" µm.";
          }
        }
        return {title,detail,advice:why+" "+advice,target:wavelength};
      }
      const available=detail.match(/Only (\d+) input modes propagate|Choose another input mode from 1 to (\d+)/i);
      if (available) {
        const count=Number(available[1] ?? available[2]);
        const second=!!available[2];
        if (model.modeMix && count===1) return {title:"Only one input mode propagates",detail,
          advice:"Set Input mode to 1 and turn off Mix a second mode, or shorten the vacuum wavelength to support more modes.",
          target:{mode:"Physics",field:"Mix a second mode"}};
        return {title:second?"The second mode is unavailable":"The input mode is unavailable",detail,
          advice:"Set "+(second?"Second mode":"Input mode")+" to "+(count===1?"1":"a number from 1 to "+count)+
            (model.modeMix?". Use different numbers for the two modes.":"."),
          target:{mode:"Physics",field:second?"Second mode":"Input mode"}};
      }
      if (/unresolved dispersion|end the sweep above/i.test(detail) && model.portSweep)
        return {title:"Check the wavelength sweep",detail,showDetail:true,
          advice:"Set Stop wavelength just above "+model.wavelength+" µm. Run a narrower sweep before extending the range.",
          target:{mode:"Physics",field:"Stop wavelength"}};
      if (/ill-conditioned (port|modal)/i.test(detail))
        return {title:"The port modes could not be separated reliably",detail,target:wavelength,
          advice:"Try a slightly different vacuum wavelength. If the error persists, refine the port cross-section in Mesh and check that each lead is uniform."};
      if (/interior edges/i.test(detail))
        return {title:"Check the port mesh",detail,showDetail:true,target:spacing,
          advice:"Increase Target spacing if the aperture has too many edges. If no interior edge crosses it, reduce the spacing to resolve the opening."};
    }
    if (/reselect .*faces|invalid boundary assignments|select exterior|select triangles|missing .* surface/i.test(detail))
      return {title:"Check the boundary selection",detail,showDetail:true,target:{mode:"Physics"},
        advice:"Open Physics and reselect the affected faces on the current mesh. Use a domain plane if the entire face should be included."};
    if (/lossless (background|material|dielectric)|positive lossless/i.test(detail))
      return {title:"Check material loss at the boundary",detail,showDetail:true,target:{mode:"Materials"},
        advice:model.physics==="scattering" ? "Set the background loss to zero in Materials. Assign absorption to the scatterers."
          : "Use lossless materials in both leads. Keep objects at least one full background cell away from TEM ports."};
    if (/no sampled cells|region vanished|mesh misses/i.test(detail))
      return {title:"The mesh missed part of the model",detail,target:spacing,
        advice:"Reduce Target spacing below the smallest feature and rebuild the mesh. If a region is still missing, check for overlapping solids in Geometry."};
    if (meshLimit(detail) || /no mesh fit the budget|exceeds the tetrahedra budget/i.test(detail)) {
      const guide=budgetGuide(model,detail);
      const field=guide?.setting;
      return {title:"The mesh exceeds the available budget",detail,showDetail:true,
        advice:"Increase Target spacing to reduce the element count. "+(guide?.advice ?? ""),
        target:field ? {mode:field==="Linear solver"||field==="Compute"?"Study":"Mesh",field} : spacing};
    }
  }
  if (/singular matrix|matrix is exactly singular|rank deficient/i.test(detail))
    return {title:"The equations do not have a unique solution",detail,target:{mode:"Physics"},
      advice:"Check boundary conditions in Physics. Each disconnected region needs enough constraints to fix its reference value or prevent free motion."};
  if (/did not converge|failed to converge|convergence fail|residual.*exceeds/i.test(detail))
    return {title:"The solver missed its tolerance",detail,showDetail:true,target:{mode:"Mesh"},
      advice:"Check boundary conditions and material units. Try a coarser mesh to isolate the problem, then refine and check convergence."};
  if (operation==="edit") return {title:"Check the last change",detail};
  if (operation==="mesh") return {title:"Mesh build failed",detail,showDetail:true,
    advice:"Check for gaps, overlaps and features smaller than the mesh spacing. Adjust the mesh density and rebuild the mesh.",target:{mode:"Mesh"}};
  return {title:supplied?.title ?? "Solve failed",detail:supplied?.detail ?? detail,showDetail:true,
    advice:"Open Console to see which step stopped. Undo the last change and solve again to isolate the cause."};
}
