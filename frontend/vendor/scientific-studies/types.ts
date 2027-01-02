export const strategies = [
  "Grid",
  "Adaptive sweep",
  "Latin hypercube",
  "Sobol",
  "Evolutionary",
  "Bayesian",
  "Gradient",
] as const;
export type Strategy = (typeof strategies)[number];
export type Readings = Record<string, number>;
export type Sample = { point: Readings; metrics: Readings };
export type Axis = { key: string; integer?: boolean };
export type Range = {
  key: string;
  low: number;
  high: number;
  count: number;
  spacing: "Linear" | "Log" | "Custom";
  values?: number[];
  distribution?: "Uniform" | "Triangular" | "Log uniform";
};
export type SamplingPlan = {
  axes: Pick<Range, "key" | "low" | "high" | "distribution">[];
  strategy?: Strategy;
  seed: number;
};
export type Objectives = {
  metric: string;
  goal: "Minimize" | "Maximize" | "Target";
  target: number;
  constraint?: string;
  direction: "≤" | "≥";
  limit: number;
  objective?: { key: string; goal: "Minimize" | "Maximize"; weight: number };
  checks?: { key: string; bound: number; direction: "≤" | "≥" | "±"; tolerance: number }[];
};
export type SearchPlan = SamplingPlan & Objectives;
