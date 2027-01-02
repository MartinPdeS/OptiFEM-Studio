import type { Project } from "./model";
import { physics, type Volume } from "./solid";
import { analysisSteps } from "./physicsRegistry";

type EquationKind = keyof typeof import("./modes").physicsMarks;

export function equationRows(model: Project | Volume) {
  const rows: [EquationKind, string, string, step?:string][] = [];
  if (model.format === 3 && model.thermalLoad) {
    rows.push(["heat","Steady conduction · FEM","−∇·(k∇T) = Q"]);
    rows.push(["equations","Thermal strain","εₜₕ = α(T − T₀)I"]);
  }
  if (model.analysis) {
    for (const [icon, title, method, equation] of analysisSteps(model.analysis))
      rows.push([icon as EquationKind, title + " · " + method, equation, title]);
    return rows;
  }
  if (model.format === 2 && model.flow) {
    const flow = model.flow;
    if (flow.wake) rows.push(["fluid", "Unsteady wake · Smagorinsky", "νₜ = (Cₛ Δ)² |S|"]);
    else if (flow.turbulent)
      rows.push(["fluid", "Turbulent mean flow · " + (flow.turbulence === "sst" ? "k–ω SST" : "Cess"), "∂ᵧ[(μ + μₜ) ∂ᵧU] = ∂ₓp"]);
    else {
      const viscous = flow.closure && flow.closure !== "newtonian" ? "∇ · (2μₑ S)" : "μ∇²u";
      rows.push(["fluid", flow.depth ? "3D flow · Midplane" : "Fluid flow",
        "∇ · u = 0, " + (flow.steps ? "ρ ∂u/∂t + " : "") + "ρ(u · ∇)u = −∇p + " + viscous]);
    }
    if (flow.turbulent && flow.wallHeating) rows.push(["heat", "Wall heating", "ρ cₚ U ∂ₓT = ∂ᵧ(kₑ ∂ᵧT)"]);
    return rows;
  }
  if (model.equations) {
    for (const [i, field] of model.equations.entries()) {
      const values = [field, ...Object.values(field.regions)];
      const variable = model.equations.length === 1 ? "u" : "u" + "₁₂₃₄₅₆₇₈"[i];
      let lhs = (model.equations[0].evolution ? "c ∂"+variable+"/∂t " : "") + "−∇·(D∇" + variable + ")";
      for(const name of Object.keys(field.gradients??{}))lhs+=" − ∇·(G_"+name+" ∇"+name+")";
      if (field.drift.some(Boolean)) lhs += " + b·∇" + variable;
      if (values.some((r) => r.reaction)) lhs += " + a" + variable;
      field.coupling.forEach((c, j) => {
        if (j !== i && c) lhs += (c < 0 ? " − " : " + ") + Math.abs(c) + "u" + "₁₂₃₄₅₆₇₈"[j];
      });
      rows.push(["equations", field.name + " · " + variable, lhs + (values.some((r) => r.source) ? " = f" : " = 0") + (field.expression ? " + ("+field.expression+")" : "")]);
    }
  } else {
    const current =
      model.format === 2
        ? model.physics.electric === "current"
        : model.physics === "current" || model.physics === "joule";
    const electrostatic = model.format === 2 ? model.physics.electric === "static" : model.physics === "static";
    const composition = model.format === 2 ? model.composition : undefined;
    const absorption = model.format === 3 && model.physics === "scattering" && model.irradiance !== undefined;
    const feedback = model.format === 3 && absorption ? model.opticalFeedback : undefined;
    const heat =
      model.format === 2 ? model.physics.heat : model.physics === "heat" || model.physics === "joule" || absorption;
    const optical =
      model.format === 2 ? model.physics.optical : model.physics === "wave" || model.physics === "scattering";
    const joule = heat && current && (model.format === 3 || model.coupling?.joule !== false);
    const ac = model.format === 3 && model.ac;
    if (model.format===3 && (model.physics==="fluid" || model.physics==="solid")) {
      if (model.physics==="fluid") rows.push(["fluid",physics.fluid,"∇·u = 0, ρ Du/Dt = −∇p + ∇·(2μₑ S) − αu"]);
      else if (model.solid?.freestanding) {
        if (model.solid.airspeed !== undefined)
          rows.push(["fluid","Steady airflow","∇·u = 0, ρ(u·∇)u = −∇p + μΔu"]);
        rows.push(["solid",model.hardware ? "Small-strain elasticity" : "Freestanding elasticity","∇·σ + f = 0, ε = sym ∇u"]);
      }
      else rows.push(["solid",physics.solid,"Div P = 0, F = I + ∇u"]);
    }
    if (current) rows.push(ac ? ["current", "AC conduction", "∇·[(σ + ωε tan δ + iωε)∇V] = 0"] : ["current", "DC conduction", "∇·(σ∇V) = 0"]);
    if (electrostatic) rows.push(["static", "Electrostatics", "∇·(ε∇V) = 0"]);
    if (optical) {
      const response =
        model.format === 2
          ? [
              ...composition?.laws.map((law,i)=>law.indexGain && "u"+(i+1)) ?? [],
              heat && model.coupling?.thermal !== false && "T",
              !composition && (electrostatic || current) && model.coupling?.pockels !== false && "Eₛ",
            ].filter(Boolean)
          : feedback ? (feedback.expansion === undefined ? ["T"] : ["T", "∇·u"]) : [];
      const permittivity = response.length ? "εᵣ(" + response.join(", ") + ")" : "εᵣ";
      rows.push([
        "wave",
        model.format === 2 ? "Optical modes" : physics[model.physics],
        "∇×∇×E = k₀² " + permittivity + " E",
      ]);
    }
    if (model.format===3 && model.turbofan) {
      rows.push(["heat", "Steady conduction", "−∇·(k∇T) = 0"]);
      rows.push(["equations", "Heat into the metal", "qᵢₙ = h(Tfluid − T)"]);
    } else if (heat)
      rows.push(["heat", "Heat transfer", ((model.transient || composition?.duration) && !absorption ? "ρc ∂T/∂t " : "") + "−∇·(k∇T) = Q" + (joule ? ac ? " + ½(σ + ωε tan δ)|∇V|²" : " + σ|∇V|²" : absorption ? "abs" : "") +
        (composition ? " + Qabs" + composition.laws.map((law,i)=>law.returnGain ? " + b"+(i+1)+"u"+(i+1) : "").join("") : "")]);
    if (composition) {
      if (composition.mechanics) rows.push(["equations", "Plane strain", "∇·σ = 0, εzz = 0, εₜₕ = α(T − T₀)I"]);
      if (composition.motion !== "fixed") rows.push(["equations", "Optical geometry", "x = X + d"]);
      composition.laws.forEach((_,i)=>rows.push(["equations", "Auxiliary field u"+(i+1),
        (composition.duration ? "C ∂u/∂t " : "") + "−∇·(k∇u) + r u = S + g ΔT"]));
    }
    if (model.format===3 && heat && (absorption ? feedback?.expansion !== undefined : model.structural))
      rows.push(["equations", "Thermal expansion", "∇·σ = 0, εₜₕ = α(T − T₀)I"]);
    if (feedback) rows.push(["equations", "Index shift", feedback.expansion === undefined ? "Δn = (dn/dT) ΔT" : "Δn = (dn/dT) ΔT + p ∇·u"]);
    if (joule && model.feedback !== undefined) rows.push(["joule", "Resistivity feedback", "ρ(T) = ρ₀[1 + α(T − T₀)]"]);
  }

  if (model.format === 2 && !model.equations) {
    const sequence = ["static", "current", "heat", "joule", "wave"];
    rows.sort((a, b) => sequence.indexOf(a[0]) - sequence.indexOf(b[0]));
  }
  return rows;
}
