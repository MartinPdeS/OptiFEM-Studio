import type { Plan } from "./studyPlan";

// Presentation choices may change while viewing a frozen run. Everything
// else is part of the definition and must match before reusing its samples.
export function splitStudyPlan(plan: Plan) {
  const { plots, layout, columns, dashboardModel, dashboardReadings, dashboardTable, view, ...inputs } = plan;
  return {
    inputs,
    presentation: { plots, layout, columns, dashboardModel, dashboardReadings, dashboardTable, view },
  };
}

export type StudyPresentation = ReturnType<typeof splitStudyPlan>["presentation"];

export function readingLabel(plan: Plan, key: string) {
  return key === "Field monitor" && plan.field?.unit ? key + " (" + plan.field.unit + ")" : key;
}
