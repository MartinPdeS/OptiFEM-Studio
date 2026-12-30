import { derive } from "./derived";
import { cellAt } from "./planarIndex";
import { pathSample, triangleArea, type Project, type Result } from "./model";

// Integrate Studio's piecewise-constant display fields in drawing units.
export function studyReading(p: Project, data: Result): [string, number] {
  const plan = p.workbench!;
  if (plan.reduction === "observable") {
    const value = data.observables.find(([key]) => key === plan.observable);
    if (!value) throw Error("Select an available observable in Workbench.");
    return value;
  }
  const exact = plan.expression.match(/^f([1-9]\d*)$/);
  const unit = plan.unit || (exact ? data.fields[+exact[1] - 1]?.unit : "") || "";
  const field = derive(data.fields, plan.expression, "Study expression", unit);
  const { x, y, x2, y2, reduction } = plan;
  let value = 0;
  if (reduction === "probe") {
    const index = cellAt(data, [x, y]);
    if (index < 0) throw Error("Place the probe inside the drawing.");
    value = field.values[index];
  } else if (reduction === "line") {
    const line = pathSample({ ...data, fields: [field] }, 0, [
      [x, y],
      [x2, y2],
    ]);
    let length = 0;
    for (const [a, b, v] of line.segments) {
      length += b - a;
      value += (b - a) * v;
    }
    if (!line.length || Math.abs(length - line.length) > 1e-6 * line.length)
      throw Error("Choose two distinct endpoints inside the drawing.");
  } else {
    const labels = p.items.flatMap((s, i) => (s.name === plan.scope ? [i + 1] : []));
    if (plan.scope && labels.length !== 1) throw Error("Choose a uniquely named measurement region.");
    let area = 0;
    for (let i = 0; i < data.cells.length; i++) {
      if (plan.scope && data.labels[i] !== labels[0]) continue;
      const weight = triangleArea(data, i),
        v = field.values[i];
      if (reduction === "min") value = area ? Math.min(value, v) : v;
      else if (reduction === "max") value = area ? Math.max(value, v) : v;
      else value += v * weight;
      area += weight;
    }
    if (!area) throw Error("The measurement region is empty.");
    if (reduction === "mean") value /= area;
  }
  if (!Number.isFinite(value)) throw Error("The measurement is not finite.");
  const suffix = reduction === "line" ? " µm" : reduction === "integral" ? " µm²" : "";
  return [[reduction, plan.expression, unit + suffix].join(" ").trim(), value];
}

export function appendReading(project: Project, data: Result) {
  const plan = project.workbench;
  if (!plan || data.reading) return;
  if (plan.kind === "ports") {
    const design = plan.steps > 0 || ("designSample" in plan && plan.designSample);
    if (data.fields[0]?.name !== (design ? "Design fill" : "|Ez|") ||
        !data.observables.some(([name]) => name === (design ? "Final loss" : "Power defect")))
      throw Error("The solver returned a different study. Restart Studio with the current workbench and solve again.");
    return;
  }
  data.reading = studyReading(project, data);
  if (plan.reduction !== "observable") {
    data.observables.push(data.reading);
    data.metrics.push([data.reading[0], String(+data.reading[1].toPrecision(6))]);
  }
}
