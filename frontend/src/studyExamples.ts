import { applyPreviewResources, exampleData, type CatalogStudy } from "./exampleData";
import { readPlan, type Source } from "./studyPlan";
import standalone from "./generated-studies.json";

const items = [
  ...exampleData.flatMap((entry) =>
    entry.studies.map((study) => ({ ...study, model: entry.name, source: entry.model as Source })),
  ),
  ...(standalone as unknown as (CatalogStudy & { model: string; source: Source })[]),
].sort((a, b) => a.order - b.order);

export const studyExamples = items.map(({ id, model, hint, plan, image }) => ({
  id,
  model,
  hint,
  image,
  name: plan.title,
  method: plan.method,
  metric: plan.metric,
  monitors: plan.monitors,
  axes: plan.axes,
  draws: plan.draws,
  strategy: plan.strategy,
}));

export function starterFromURL() {
  const id = new URLSearchParams(location.search).get("study");
  const study = items.find((item) => item.id === id);
  if (!study) return;
  const initial = readPlan(JSON.stringify({ ...study.plan, source: study.source }));
  if (initial.source.format!=="preset") applyPreviewResources(initial.source);
  return { source: initial.source, initial };
}
