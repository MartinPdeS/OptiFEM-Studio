import { evaluate, parseQuantity } from "../vendor/scientific-studio";
import type { Axis, Plan, Readings, StudyView } from "./studyPlan";
import { budget, strategies, propose as proposePoint, designFront as rankFront,
  type Strategy, type Sample as StudySample } from "../vendor/scientific-studies";
export { budget, strategies, sequential, samples, passes, objectiveScores, type Strategy } from "../vendor/scientific-studies";

export type Sample = StudySample & { evidence?: import("./delivery").SampleEvidence };
export const plots = [
  "Line",
  "Scatter",
  "Histogram",
  "Box",
  "Pareto",
  "Convergence",
  "Parallel",
  "Heatmap",
  "Contour",
  "Surface",
] as const;
export const layouts = { Grid: 4, Single: 1, Horizontal: 2, Vertical: 2, Focus: 3 } as const;
export type Plot = {
  panelId?: string;
  widget?: "Objective" | "Model" | "Readings" | "Table" | "Best" | "Empty";
  view?: StudyView;
  title?: string;
  expression?: string;
  unit?: string;
  kind: (typeof plots)[number];
  x: string;
  y: string;
  log?: boolean;
  reference?: number;
  band?: number;
  second?: string;
  curve?: string;
  maxX?: boolean;
  maxY?: boolean;
  wide?: boolean;
  tall?: boolean;
  linkCamera?: boolean;
};
export type Settings = {
  strategy?: Strategy;
  workers?: number;
  reuse?: boolean;
  objective?: { key: string; goal: "Minimize" | "Maximize"; weight: number };
  links?: { key: string; expression: string }[];
  formulas?: { name: string; expression: string; inputs: string[] }[];
  checks?: { key: string; bound: number; direction: "≤" | "≥" | "±"; tolerance: number }[];
  verify?: { tolerance: number; levels: number; consecutive?: boolean };
  plots?: Plot[];
  layout?: keyof typeof layouts;
  columns?: 1 | 2 | 3;
  dashboardModel?: boolean;
  dashboardTable?: boolean;
  dashboardReadings?: boolean;
};
export function checkSettings(p: Plan) {
  const method = p.method;
  if (
    p.strategy !== undefined &&
    (!strategies.includes(p.strategy) ||
      (p.strategy === "Adaptive sweep" && method !== "Sweep") ||
      (["Latin hypercube", "Sobol"].includes(p.strategy) && method !== "Monte Carlo") ||
      (["Gradient", "Evolutionary", "Bayesian"].includes(p.strategy) && method !== "Optimize"))
  )
    throw Error("Choose a sampling strategy for this study type.");
  if (p.reuse !== undefined && typeof p.reuse !== "boolean") throw Error("Check reuse settings.");
  if (
    p.objective !== undefined &&
    (!p.objective ||
      typeof p.objective.key !== "string" ||
      !p.objective.key ||
      p.objective.key === p.metric ||
      !["Minimize", "Maximize"].includes(p.objective.goal) ||
      !Number.isFinite(p.objective.weight) ||
      p.objective.weight <= 0 ||
      p.method !== "Optimize")
  )
    throw Error("Choose a distinct second objective and a positive weight.");
  if (p.workers !== undefined && ![1, 2].includes(p.workers)) throw Error("Select one or two workers.");
  if (
    p.verify !== undefined &&
    (!p.verify ||
      p.source.format === "preset" ||
      method === "Mesh convergence" ||
      (p.verify.consecutive !== undefined && typeof p.verify.consecutive !== "boolean") ||
      (p.verify.consecutive && p.verify.levels < 2) ||
      ![1, 2, 3].includes(p.verify.levels) ||
      !Number.isFinite(p.verify.tolerance) ||
      p.verify.tolerance < 0)
  )
    throw Error("Check refinement settings.");
  for (const list of [p.links, p.formulas, p.checks, p.plots])
    if (list !== undefined && (!Array.isArray(list) || list.length > 16))
      throw Error("Use up to 16 entries per group.");
  const text = (s: string) => typeof s === "string" && s.length <= 255;
  if (
    [p.dashboardModel, p.dashboardReadings, p.dashboardTable].some(
      (v) => v !== undefined && typeof v !== "boolean",
    )
  )
    throw Error("Check dashboard panels.");
  if (p.columns !== undefined && ![1, 2, 3].includes(p.columns)) throw Error("Check dashboard layout.");
  if (p.layout !== undefined && (typeof p.layout !== "string" || !Object.hasOwn(layouts, p.layout)))
    throw Error("Invalid dashboard layout.");
  for (const plot of p.plots ?? [])
    if (
      !plot ||
      (plot.panelId !== undefined && !text(plot.panelId)) ||
      (plot.widget !== undefined &&
        !["Objective", "Model", "Readings", "Table", "Best", "Empty"].includes(plot.widget)) ||
      (plot.view !== undefined && plot.widget !== "Model") ||
      (plot.title !== undefined && !text(plot.title)) ||
      (plot.expression !== undefined && (!text(plot.expression) || plot.expression.length > 180)) ||
      (plot.unit !== undefined && (!text(plot.unit) || plot.unit.length > 32)) ||
      (plot.curve !== undefined && !text(plot.curve)) ||
      (plot.second !== undefined && !text(plot.second)) ||
      [plot.maxX, plot.maxY, plot.wide, plot.tall, plot.linkCamera].some((v) => v !== undefined && typeof v !== "boolean") ||
      (plot.band !== undefined && plot.band < 0) ||
      !plots.includes(plot.kind) ||
      !text(plot.x) ||
      !text(plot.y) ||
      (plot.log !== undefined && typeof plot.log !== "boolean") ||
      [plot.reference, plot.band].some((v) => v !== undefined && !Number.isFinite(v))
    )
      throw Error("Check dashboard axes.");
  for (const c of p.checks ?? [])
    if (
      !text(c.key) ||
      !c.key ||
      !["≤", "≥", "±"].includes(c.direction) ||
      ![c.bound, c.tolerance].every(Number.isFinite) ||
      c.tolerance < 0
    )
      throw Error("Check measurement limits.");
  const names = new Set<string>();
  for (const f of p.formulas ?? []) {
    if (
      [
        "Elements",
        "Mesh change (%)",
        "Refined elements",
        "Refined reading",
        "Mesh check",
        "Limits passed",
        "Numerical checks",
        "Field monitor",
      ].includes(f.name) ||
      !text(f.name) ||
      !f.name.trim() ||
      !text(f.expression) ||
      !f.expression.trim() ||
      !Array.isArray(f.inputs) ||
      !f.inputs.length ||
      f.inputs.length > 16 ||
      !f.inputs.every(text) ||
      names.has(f.name) ||
      Object.hasOwn(Object.prototype, f.name)
    )
      throw Error("Choose unique measurement names and valid inputs.");
    names.add(f.name);
  }
  for (const l of p.links ?? []) if (!text(l.key) || !text(l.expression)) throw Error("Check linked inputs.");
}

export function linkInputs(plan: Plan, available: Axis[], point: Readings) {
  if (!plan.links?.length) return point;
  if (plan.method === "Mesh convergence") throw Error("Remove links before a mesh study.");
  const result = { ...point };
  const known = plan.axes.map((a) => a.key);
  for (const { key, expression } of plan.links) {
    const target = available.find((a) => a.key === key);
    if (!target || key === "$mesh" || known.includes(key)) throw Error("Choose a distinct linked input.");
    const vars = new Map<string, [number, number]>();
    known.forEach((name, i) => {
      const unit = available.find((a) => a.key === name)!.unit;
      const ratio = unit === target.unit ? 1 : parseQuantity("1 " + unit, unit, target.unit);
      if (Number.isFinite(ratio) && !!unit === !!target.unit)
        vars.set("p" + (i + 1), [result[name] * ratio, unit ? 1 : 0]);
    });
    const [value, power] = evaluate(expression, vars, target.unit ? { [target.unit]: 1 } : {});
    if (
      power !== (target.unit ? 1 : 0) ||
      value < target.min ||
      value > target.max ||
      (target.integer && !Number.isInteger(value))
    )
      throw Error("Check linked input dimensions and bounds for " + key + ".");
    result[key] = value;
    known.push(key);
  }
  return result;
}

export function customList(text: string, axis: Axis) {
  const list = text.split(",").map((token) => parseQuantity(token.trim(), axis.unit, axis.unit));
  if (
    list.length < 2 ||
    list.length > budget ||
    list.some(
      (v, i) =>
        !Number.isFinite(v) ||
        (axis.integer && !Number.isInteger(v)) ||
        v < axis.min ||
        v > axis.max ||
        (i > 0 && v <= list[i - 1]),
    )
  )
    throw Error("Enter increasing, comma-separated values in compatible units.");
  return list;
}

const verifiedMesh = (metrics: Readings) => metrics["Mesh check"] === 1;

export function propose(plan: Plan, rows: Sample[], axes: Axis[]) {
  return linkInputs(plan, axes, proposePoint(plan, rows, plan.verify ? verifiedMesh : undefined));
}

export function designFront(plan: Plan, rows: Sample[], weight: number) {
  return rankFront(plan, rows, weight, plan.verify ? verifiedMesh : undefined);
}
