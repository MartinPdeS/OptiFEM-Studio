import type { Plan } from "./studyPlan";
import type { Sample } from "./studyAlgorithms";

export type Run = {
  id: string;
  plan: Plan;
  runtime: Record<string, string>;
  started: number;
  elapsed: number;
  total: number;
  count: number;
  state: "Queued" | "Running" | "Paused" | "Failed" | "Completed";
  error?: string;
  reused?: number;
  timing?: { queueMs: number; lookupMs: number; requestMs: number; checkpointMs: number };
  performance?: {
    profiled: number;
    executionMs: number;
    reductionMs: number;
    packingMs: number;
    decodeMs: number;
    bytes: number;
    sharedMeshes: number;
    reusedSystems: number;
  };
  revision?: number;
  memoryOnly?: boolean;
  imported?: boolean;
  viewsIncomplete?: boolean;
};
export type RunSamples = { run: Run; rows: Sample[] };
