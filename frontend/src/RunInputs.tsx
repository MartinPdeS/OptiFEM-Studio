import { InspectorCard } from "./InspectorCard";
import { numeric, type Project } from "./model";
import type { Volume } from "./solid";
import { parameters } from "./panels3";
import { parameterList } from "./solver";

export function RunInputs({ project, run }: { project: Project | Volume; run: number }) {
  const values: [string, string][] = [];
  if (project.format === 2) {
    values.push(["Mesh resolution", String(project.study.res)]);
    for (const { key, value, unit } of parameterList(project))
      values.push([key, numeric(value, 8) + " " + unit]);
    if (project.physics.heat && !project.equations) {
      project.bc.heat.forEach((bc, i) => {
        if (bc.type === "fixed") values.push([["Left", "Right", "Bottom", "Top"][i] + " temperature", numeric(bc.value, 8) + " K"]);
      });
    }
  } else {
    values.push(["Domain", project.size.join(" × ") + " µm"], ["Base grid", project.grid.join(" × ")]);
    for (const [key, [value, unit]] of Object.entries(parameters(project))) {
      if (/^size\d+$/.test(key)) continue;
      const label = key === "temperature" ? "Sink temperature" : key === "voltage" ? "Terminal voltage" : key;
      values.push([label, numeric(value, 8) + " " + unit]);
    }
    for (const item of project.items)
      values.push([item.name + " · Size", item.size.map(v => numeric(v, 8)).join(" × ") + " µm"]);
  }
  return (
    <InspectorCard title="Simulation inputs" expanded={false} status="Read only" className="run-inputs">
      <small>Run {run} · {project.name}</small>
      <dl>
        {values.map(([label, value], i) => <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {project.parameters?.trim() && <pre>{project.parameters}</pre>}
    </InspectorCard>
  );
}
