import type { Sample } from "./studyAlgorithms";
import type { Plan, Readings, StudyView } from "./studyPlan";
import type { Run } from "./studyRunTypes";
import { projectView, resolveStudyView, type StudyData } from "./studyStorage";

type Match = Pick<Sample, "metrics" | "evidence"> & { id: string; index: number };
type History = {
  runs(): Promise<Run[]>;
  matchingSamples(key: string, priority: Map<string, number>): Promise<{id:string; index:number; sample:Sample}[]>;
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
  private compatible?: Promise<Map<string, number>>;
  private pending = new Map<string, Promise<Match[]>>();

  constructor(
    private readonly run: Run,
    private readonly views: StudyView[],
    private readonly history: History,
    private readonly signal: AbortSignal
  ) {
    const plan = run.plan;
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

  private async lookup(key: string) {
    const { plan, runtime, id } = this.run;
    this.compatible ??= this.history.runs().then(runs => {
      const spec = identity(plan);
      const environment = JSON.stringify(runtime);
      const priority = new Map<string, number>();
      for (const candidate of runs) {
        if (candidate.state === "Completed" && candidate.id !== id && !candidate.imported &&
            !candidate.memoryOnly && JSON.stringify(candidate.runtime) === environment &&
            identity(candidate.plan) === spec) priority.set(candidate.id, priority.size);
      }
      return priority;
    });
    const priority = await this.compatible;
    this.signal.throwIfAborted();
    if (!priority.size) return [];
    const rows = await this.history.matchingSamples(key, priority);
    return rows.flatMap(({ id, index, sample }) =>
      priority.has(id) && JSON.stringify(sample.point) === key
        ? [{ id, index, metrics: sample.metrics, evidence: sample.evidence }] : []);
  }

  async find(point: Readings): Promise<(Match & { data?: StudyData }) | undefined> {
    this.signal.throwIfAborted();
    const key = JSON.stringify(point);
    const { plan, runtime } = this.run;
    const external = !this.run.memoryOnly && plan.reuse && runtime.fingerprint && runtime.engine && runtime.studio;
    for (const local of [true, false]) {
      if (!local && !external) break;
      let list = this.matches.get(key) ?? [];
      if (!local) {
        const task = this.pending.get(key) ?? this.lookup(key).finally(() => this.pending.delete(key));
        this.pending.set(key, task);
        list = await task;
        this.signal.throwIfAborted();
      }
      for (const match of list) {
        if (this.required.some(k => !Number.isFinite(match.metrics[k]))) continue;
        if (!this.views.length) return match;
        const data = await this.history.savedView(match.id, match.index).catch(() => undefined);
        this.signal.throwIfAborted();
        if (data && this.views.every(view => resolveStudyView(data, view).ready))
          return { ...match, data: projectView(data, this.views) };
      }
    }
  }
}
