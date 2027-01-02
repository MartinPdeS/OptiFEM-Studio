import { motorBikeLevels } from "./solid";
import { exampleData } from "./exampleData";
// Reference runs of the supplied models, independent of the current draft. See tools/check_flagships.py.
type Benchmark = { quantity: string; settings: string; values: string; interpretation: string };
export const flagships = new Map<string, Benchmark>([
  ["Plasmonic nanorod dimer", {
    quantity: "Scattering area (µm²)",
    settings: "Local spacing (nm) · 70 / 45 / 30 / 20",
    values: "0.1522 / 0.2203 / 0.2696 / 0.2627",
    interpretation: "Longitudinal drive concentrates the field in the gap. Transverse drive gives 0.00357 µm² at 30 nm. The last refinement changes scattering by 2.6%. Check the gap separately."
  }],
  ["Microchip cooling", {
    quantity: "Peak rise (K)",
    settings: "Tetrahedra · 9,216 / 37,050 / 64,800",
    values: "8.193 / 8.291 / 8.304",
    interpretation: "Replacing the spreader with the host raises the preset peak rise to 18.01 K. The plate spreads heat laterally before it reaches the sink."
  }],
  ["Photonic crystal cavity", {
    quantity: "Transmission at 1 µm",
    settings: "Z intervals · 24 / 36 / 48",
    values: "99.94% / 99.74% / 99.62%",
    interpretation: "The half-wave defect gives unity transmission in the ideal 1D stack. The error grows slightly here. Detuning to 1.1 µm reduces transmission to 38.5%."
  }],
  ["Graded-index fiber", {
    quantity: "Fundamental effective index",
    settings: "Resolution · 24 / 36 / 48",
    values: "1.45796973 / 1.45797022 / 1.45797024",
    interpretation: "The high-index center confines the mode. Refinement leaves the same six index shells, so test the radial profile separately."
  }],
  ["Transient microheater", {
    quantity: "Peak rise at 100 ns (K)",
    settings: "Time steps · 24 / 48 / 96",
    values: "2.1638 / 2.1717 / 2.1756",
    interpretation: "The film dissipates about 90 µW. The peak warms more slowly as heat spreads. Spatial refinement at 24 steps raises the result to 2.257 K."
  }],
  ["Comb capacitor", {
    quantity: "Capacitance (fF)",
    settings: "Tetrahedra · 10,800 / 50,400 / 67,500",
    values: "0.7351 / 0.6478 / 0.6374",
    interpretation: "Fringing contributes to stored energy. The preset overestimates the finest result by 15%. Compare 2U/V² across meshes instead of the field at a sharp tip."
  }],
  ["Ring-heated guide", {
    quantity: "Hot minus cold effective index",
    settings: "Resolution · 18 / 24 / 36",
    values: "0.0022876 / 0.0022912 / 0.0022948",
    interpretation: "Positive thermo-optic coefficients increase the index. Set the ring source to zero on the same mesh for each cold reference."
  }],
  ["Mie sphere", {
    quantity: "Scattering area (µm²)",
    settings: "Intervals per axis · 5 / 6 / 8",
    values: "0.0084391 / 0.0088381 / 0.0088572",
    interpretation: "The Mie series gives 0.0088216 µm². The finest result differs by 0.4%. Check the absorbing shell independently."
  }],
]);

// These values come from the original fitted meshes at the preset inlet speed.
export const windTunnels = new Map(
  exampleData.flatMap(({name, mesh_reference}) => mesh_reference ? [[name, mesh_reference] as const] : [])
);
for (const [name, levels] of windTunnels) {
  const change = 100 * Math.abs(levels[1].drag / levels[2].drag - 1);
  flagships.set(name, {
    quantity: "Drag per span (µN/m)",
    settings: "Fluid triangles · " + levels.map(row => row.triangles.toLocaleString()).join(" / "),
    values: levels.map(row => row.drag.toPrecision(4)).join(" / "),
    interpretation: "The preset uses the middle mesh. Drag differs from the finer mesh by " +
      change.toPrecision(2) + "%. Compare lift separately. Fixed tunnel walls influence both loads."
  });
}

export const engineering = new Map(
  exampleData.flatMap(({name, refinement}) => refinement ? [[name, refinement] as const] : [])
);
engineering.set("Motorcycle wind tunnel", {quantity: "Pressure span (Pa)", levels: motorBikeLevels});
for (const [name, {quantity, levels}] of engineering) {
  const [, preset, fine] = levels;
  const difference = Math.abs(fine.value - preset.value);
  const change = fine.value ? (100 * difference / Math.abs(fine.value)).toPrecision(3) + "%" : difference.toPrecision(4) + " (absolute)";
  flagships.set(name, {
    quantity,
    settings: (preset.grid.length === 1 ? "Triangles" : "Tetrahedra") + " · " +
      levels.map(row => row.cells.toLocaleString()).join(" / "),
    values: levels.map(row => row.value.toPrecision(6)).join(" / "),
    interpretation: "The middle mesh is the preset. The difference from the finer mesh is " + change + ". " +
      (difference > 0.05 * Math.abs(fine.value) ? "Large mesh sensitivity. Refine further before interpreting this result." :
        "Check the trend on all three grids before drawing conclusions.")
  });
}
