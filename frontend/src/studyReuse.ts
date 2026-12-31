import type { Sample } from "./studyAlgorithms";
import type { Plan, Readings, StudyView } from "./studyPlan";
import type { Run } from "./studyRunTypes";
import { projectView, resolveStudyView, type StudyData } from "./studyStorage";

type Match = Pick<Sample, "metrics" | "evidence"> & { id: string; index: number };
type History = {
  runs(): Promise<Run[]>;
  readings(id: string): Promise<Sample[]>;
  savedView(id: string, index: number): Promise<StudyData | undefined>;
};

// Sampling ranges and presentation may change without changing an individual solve.
function identity(plan: Plan) {
  return JSON.stringify([
    plan.source,
    plan.topology,
    plan.fixed,
    plan.field,
    plan.formulas,
    plan.checks,
    plan.verify,
    plan.metric,
  ]);
}

export class StudyReuse {
  private readonly matches = new Map<string, Match[]>();
  private readonly required: string[];
  private readonly candidates: Run[] = [];
  private readonly planned?: Set<string>;
  private loading?: Promise<void>;
  private initialized = false;

  constructor(
    private readonly run: Run,
    private readonly views: StudyView[],
    private readonly history: History,
    private readonly signal: AbortSignal,
    points?: Readings[]
  ) {
    const plan = run.plan;
    if (points && plan.reuse) this.planned = new Set(points.map((point) => JSON.stringify(point)));
    this.required = [
      plan.metric,
      ...plan.monitors,
      plan.constraint,
      plan.objective?.key,
      ...(plan.checks ?? []).map((check) => check.key),
    ].filter((k): k is string => !!k);
  }

  remember(row: Sample, index: number) {
    this.matches.set(JSON.stringify(row.point), [
      {
        id: this.run.id,
        index,
        metrics: row.metrics,
        evidence: row.evidence,
      },
    ]);
  }

  // Parallel samples share the same history scan. Never preload field arrays.
  private async loadNext() {
    const { plan, runtime, id } = this.run;
    if (!this.initialized) {
      this.initialized = true;
      const spec = identity(plan);
      const environment = JSON.stringify(runtime);
      for (const candidate of await this.history.runs()) {
        if (
          candidate.state !== "Completed" ||
          candidate.id === id ||
          candidate.imported ||
          candidate.memoryOnly ||
          JSON.stringify(candidate.runtime) !== environment ||
          identity(candidate.plan) !== spec
        )
          continue;
        this.candidates.push(candidate);
        if (this.candidates.length === 4) break;
      }
    }
    const candidate = this.candidates.shift();
    if (!candidate) return;
    this.signal.throwIfAborted();
    const rows = await this.history.readings(candidate.id);
    this.signal.throwIfAborted();
    for (const [index, row] of rows.entries()) {
      if (this.required.some((k) => !Number.isFinite(row.metrics[k]))) continue;
      const key = JSON.stringify(row.point);
      if (this.planned && !this.planned.has(key)) continue;
      const list = this.matches.get(key) ?? [];
      if (list.at(-1)?.id === candidate.id) continue;
      list.push({ id: candidate.id, index, metrics: row.metrics, evidence: row.evidence });
      this.matches.set(key, list);
    }
  }

  async find(point: Readings): Promise<(Match & { data?: StudyData }) | undefined> {
    const key = JSON.stringify(point);
    const { plan, runtime } = this.run;
    const external = plan.reuse && runtime.fingerprint && runtime.engine && runtime.studio;
    let checked = 0;
    while (true) {
      this.signal.throwIfAborted();
      const list = this.matches.get(key);
      while (list && checked < list.length) {
        const match = list[checked++];
        if (this.required.some((k) => !Number.isFinite(match.metrics[k]))) continue;
        if (!this.views.length) return match;
        const data = await this.history.savedView(match.id, match.index).catch(() => undefined);
        this.signal.throwIfAborted();
        if (data && this.views.every((view) => resolveStudyView(data, view).ready))
          return { ...match, data: projectView(data, this.views) };
      }
      if (!external || this.run.memoryOnly) return;
      if (!this.loading) {
        if (this.initialized && !this.candidates.length) return;
        this.loading = this.loadNext().finally(() => {
          this.loading = undefined;
        });
      }
      await this.loading;
    }
  }
}
