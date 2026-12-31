import {
  Changed,
  checkpoint,
  matchingSamples,
  runs,
  savedView,
  writeRecoveredView,
  type Entry,
} from "./studyRepository";
export { readings, runs, savedView } from "./studyRepository";
import { StudyReuse } from "./studyReuse";
import { requestedViews, projectView, type StudyData } from "./studyStorage";
import { derive } from "./derived";
import { passes, propose, sequential, type Sample } from "./studyAlgorithms";
import { studyAdapter, type Plan, type StudyAdapter, type Readings } from "./studyPlan";
import type { Result } from "./model";
import type { VolumeResult } from "./solid";

import type { Run } from "./studyRunTypes";
export type { Run, RunSamples } from "./studyRunTypes";

type Job = { run: Run; controller: AbortController };
export type RunSnapshot = {
  run: Run;
  rows: Sample[];
  stage: string;
  warning: string;
  data?: Result | VolumeResult;
};
export const jobs = new Map<string, Job>();
const subscribers = new Set<() => void>();
let snapshot: Job[] = [];
let live: RunSnapshot[] = [];
export const queueSnapshot = () => snapshot;
export const runSnapshot = () => live;
export function subscribeQueue(listener: () => void) {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}
export const subscribeRuns = subscribeQueue;
function refreshQueue() {
  // The queue only renders membership, state and completed counts. A new
  // solver-stage message should update the active run without redrawing it.
  if (
    jobs.size !== snapshot.length ||
    snapshot.some(({ run, controller }) => {
      const job = jobs.get(run.id);
      return job?.controller !== controller || job.run.state !== run.state || job.run.count !== run.count;
    })
  ) {
    snapshot = Array.from(jobs.values(), ({ run, controller }) => ({ run: { ...run }, controller }));
  }
  subscribers.forEach((listener) => listener());
}
let queue: Promise<void> = Promise.resolve();
export async function saveRecoveredView(run: Run, index: number, data: StudyData) {
  await writeRecoveredView(run, index, data);
  // A stale live snapshot must not override this recovery on the next visit.
  if (index === run.count - 1) {
    live = live.map((item) => (item.run.id === run.id && item.data ? { ...item, data } : item));
    refreshQueue();
  }
}

// The lock covers waiting in the queue, writes and deletion. The revision check
// below also protects older clients and browsers without Web Locks.
async function exclusive<T>(id: string, action: () => Promise<T>) {
  if (!navigator.locks) return action();
  return navigator.locks.request("ofem-study-" + id, { ifAvailable: true }, (lock) => {
    if (!lock) throw Error("This study is already running in another tab.");
    return action();
  });
}

export async function forget(id: string, expected?: Run) {
  if (jobs.has(id)) throw Error("Pause the run before deleting it.");
  await exclusive(id, async () => {
    const run = expected ?? (await runs()).find((r) => r.id === id);
    if (!run || run.id !== id) throw new Changed();
    if (!run.memoryOnly) await checkpoint({ ...run, revision: run.revision ?? 0 }, [], true);
    live = live.filter((item) => item.run.id !== id);
    refreshQueue();
  });
}
export function measured(data: Readings, plan: Plan) {
  const metrics = Object.fromEntries(Object.entries(data).filter(([, v]) => Number.isFinite(v)));
  for (const f of plan.formulas ?? []) {
    if (Object.hasOwn(metrics, f.name)) throw Error("Duplicate measurement " + f.name);
    const fields = f.inputs.map((key) => {
      if (!Number.isFinite(metrics[key])) throw Error("Unavailable input " + key);
      return { name: key, unit: "", values: [metrics[key]] };
    });
    metrics[f.name] = derive(fields, f.expression, f.name, "").values[0];
  }
  return metrics;
}

export async function verifySample(
  adapter: StudyAdapter,
  plan: Plan,
  point: Readings,
  metrics: Readings,
  primary: string,
  signal: AbortSignal,
  status: (s: string) => void,
  importedLevels?: Readings[]
) {
  if (plan.verify) {
    const model = adapter.model(point);
    if (model.format === "preset") throw Error("Refinement requires an editor model.");
    const finer = studyAdapter(model);
    let streak = 0;
    let last = metrics,
      pass = -1;
    for (let level = 1; level <= plan.verify.levels; level++) {
      signal.throwIfAborted();
      const current = measured(
        importedLevels
          ? importedLevels[level - 1]
          : await finer.solve(
              { $mesh: 1.5 ** level },
              signal,
              (s) => status("Refining · " + s),
              plan.field,
              () => {},
              undefined,
              []
            ),
        plan
      );
      if (
        !(current.Elements > last.Elements) ||
        !Number.isFinite(current[primary]) ||
        !Number.isFinite(last[primary]) ||
        last[primary] === 0
      ) {
        pass = -1;
        break;
      }
      const delta = Math.abs((100 * (current[primary] - last[primary])) / last[primary]);
      metrics["Mesh change (%)"] = delta;
      metrics["Refined elements"] = current.Elements;
      metrics["Refined reading"] = current[primary];
      streak = delta <= plan.verify.tolerance ? streak + 1 : 0;
      metrics["Mesh change " + level + " (%)"] = delta;
      pass = Number(streak >= (plan.verify.consecutive ? 2 : 1));
      if (pass) break;
      last = current;
    }
    metrics["Mesh check"] = pass;
  }
  if (plan.checks?.length) metrics["Limits passed"] = Number(passes(plan, metrics));
}

// Only completed prefixes are committed. A failed pair is retried in order on resume.
export function enqueue(
  plan: Plan,
  adapter: StudyAdapter,
  initial: Readings[],
  created: (run: Run) => void,
  previous?: Run,
  retained: Sample[] = []
) {
  const queued = performance.now();
  const controller = new AbortController();
  // Resumes always use the frozen definition. Later edits belong to a new run.
  plan = structuredClone(previous?.plan ?? plan);
  initial = structuredClone(initial);
  const total = sequential(plan) ? plan.draws : initial.length;
  if (
    previous &&
    (previous.total !== total || previous.count !== retained.length || previous.state === "Completed")
  )
    throw new Changed();
  const run: Run = previous
    ? { ...previous, plan, revision: previous.revision ?? 0, state: "Queued", error: undefined }
    : {
        id: crypto.randomUUID(),
        plan,
        total,
        started: Date.now(),
        elapsed: 0,
        count: 0,
        state: "Queued",
        runtime: {},
      };
  if (jobs.has(run.id)) throw Error("This run is already active.");
  if (run.memoryOnly && !live.some((item) => item.run.id === run.id && item.run.count === run.count))
    throw new Changed();
  const timing = run.timing = { ...(previous?.timing ?? { queueMs: 0, lookupMs: 0, requestMs: 0, checkpointMs: 0 }) };
  const rows = structuredClone(retained);
  const signal = controller.signal;
  const pending: Entry[] = [];
  const views = requestedViews(plan);
  let stage = "Queued";
  let alert = run.memoryOnly ? "Stored in this tab only. Export readings before closing." : "";
  let latest: Result | VolumeResult | undefined;
  let visibleRows = rows.slice();
  function update() {
    if (visibleRows.length !== rows.length) visibleRows = rows.slice();
    const item = { run: { ...run, timing: { ...timing } }, rows: visibleRows, stage, warning: alert, data: latest };
    live = [
      item,
      ...live
        .filter((entry) => entry.run.id !== run.id)
        .map((entry) => (latest && entry.data ? { ...entry, data: undefined } : entry)),
    ];
    refreshQueue();
  }
  function report(message: string) {
    stage = message;
    update();
  }
  const save = async () => {
    if (!run.memoryOnly) {
      const writing = performance.now();
      try {
        await checkpoint(run, pending);
      } catch (e) {
        if (e instanceof Changed) throw e;
        if (pending.some((entry) => entry.data)) {
          run.viewsIncomplete = true;
          alert = "Browser storage is full. Some sample views could not be saved.";
          for (const entry of pending) delete entry.data;
          try {
            await checkpoint(run, pending);
            pending.length = 0;
            return;
          } catch (retry) {
            if (retry instanceof Changed) throw retry;
          }
        }
        run.memoryOnly = true;
        alert = "Browser storage unavailable. Export readings before closing.";
      } finally {
        timing.checkpointMs += performance.now() - writing;
      }
    }
    pending.length = 0;
  };
  jobs.set(run.id, { run, controller });
  report(stage);
  created({ ...run });
  const preceding = queue;
  const execute = async () => {
    // Claim a revision before accepting cancellation or writing any fresh data.
    await save();
    const paused = new Promise<void>((resolve) => {
      if (signal.aborted) resolve();
      else signal.addEventListener("abort", () => resolve(), { once: true });
    });
    await Promise.race([preceding, paused]);
    const began = performance.now(),
      elapsed = run.elapsed;
    timing.queueMs += began - queued;
    try {
      signal.throwIfAborted();
      const runtime: Record<string, string> = await fetch("/api/runtime", { signal })
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}));
      signal.throwIfAborted();
      if (
        previous &&
        previous.count &&
        (!previous.runtime.fingerprint ||
          previous.runtime.fingerprint !== runtime.fingerprint ||
          !previous.runtime.engine ||
          !previous.runtime.studio ||
          Object.entries(previous.runtime).some(([key, value]) => runtime[key] !== value))
      )
        throw Error("Solver environment changed or could not be verified. Start a new run.");
      run.runtime = runtime;
      const cache = new StudyReuse(
        run,
        views,
        { runs, matchingSamples, savedView },
        signal
      );
      rows.forEach((row, i) => cache.remember(row, i));
      run.state = "Running";
      report("Starting");
      await save();
      const workers = sequential(plan) ? 1 : plan.workers ?? 1;
      let metric = plan.metric;
      while (rows.length < total) {
        signal.throwIfAborted();
        const offset = rows.length;
        const batch =
          offset < initial.length
            ? initial.slice(offset, offset + workers)
            : [propose(plan, rows, adapter.axes)];
        const results = await Promise.allSettled(
          batch.map(async (point, k) => {
            const prefix = offset + k + 1 + " / " + total + " · ";
            const checking = performance.now();
            const hit = await cache.find(point);
            timing.lookupMs += performance.now() - checking;
            if (hit) return { ...hit, point, reused: true };
            signal.throwIfAborted();
            report(prefix + "Solving");
            let data: StudyData | undefined;
            let evidence: Sample["evidence"];
            const sending = performance.now();
            const metrics = measured(
              await adapter.solve(
                { ...plan.fixed, ...point },
                signal,
                (s) => report(prefix + s),
                plan.field,
                () => {},
                (d) => (data = projectView(d, views)),
                views,
                latest,
                (value) => {
                  evidence = value;
                }
              ),
              plan
            );
            timing.requestMs += performance.now() - sending;
            const primary = metric || Object.keys(metrics)[0];
            if (!primary || !Number.isFinite(metrics[primary]))
              throw Error("Measurement unavailable. Select another monitor.");
            for (const name of [
              ...plan.monitors,
              plan.constraint,
              plan.objective?.key,
              ...(plan.checks ?? []).map((c) => c.key),
            ]) {
              if (name && !Number.isFinite(metrics[name])) throw Error("Measurement unavailable: " + name);
            }
            await verifySample(adapter, plan, point, metrics, primary, signal, (s) => report(prefix + s));
            return { point, metrics, data, reused: false, evidence };
          })
        );
        signal.throwIfAborted();
        for (const result of results) {
          if (result.status === "rejected") {
            throw result.reason;
          }
          const { point, metrics, data, reused, evidence } = result.value;
          if (reused) run.reused = (run.reused ?? 0) + 1;
          // Replayed evidence describes the original solve. Counting it here
          // would charge an old solve to the new run.
          if (!reused && evidence?.profile) {
            const p = evidence.profile;
            const prior = run.performance;
            run.performance = {
              profiled: (prior?.profiled ?? 0) + 1,
              executionMs: (prior?.executionMs ?? 0) + p.executionMs,
              reductionMs: (prior?.reductionMs ?? 0) + p.reductionMs,
              packingMs: (prior?.packingMs ?? 0) + p.packingMs,
              decodeMs: (prior?.decodeMs ?? 0) + p.decodeMs,
              bytes: (prior?.bytes ?? 0) + p.bytes,
              sharedMeshes: (prior?.sharedMeshes ?? 0) + Number(!!p.shared),
              reusedSystems: (prior?.reusedSystems ?? 0) + Number(!!p.reused),
            };
          }
          if (!metric) {
            metric = Object.keys(metrics)[0];
            run.plan = { ...run.plan, metric };
          }
          const sample = { point, metrics, evidence };
          cache.remember(sample, rows.length);
          pending.push({ id: run.id, index: rows.length, sample, data: views.length ? data : undefined });
          rows.push(sample);
          run.count = rows.length;
          latest = data;
        }
        run.elapsed = elapsed + performance.now() - began;
        if (views.length || total < 200 || pending.length >= 10 || run.count === total) await save();
        if (total < 200 || !pending.length || run.count === total) {
          update();
        }
      }
      run.state = "Completed";
    } catch (error) {
      if (error instanceof Changed) throw error;
      run.state = signal.aborted ? "Paused" : "Failed";
      if (!signal.aborted) run.error = "Sample " + (rows.length + 1) + " · " + (error as Error).message;
    }
    run.elapsed = elapsed + performance.now() - began;
    stage = "";
    await save();
    update();
    return run;
  };
  const task = exclusive(run.id, execute)
    .catch((error) => {
      live = live.filter((item) => item.run.id !== run.id);
      throw error;
    })
    .finally(() => {
      jobs.delete(run.id);
      refreshQueue();
    });
  // Cancelling a waiting job must not let later jobs jump past the running one.
  queue = Promise.allSettled([preceding, task]).then(() => {});
  return task;
}

export async function importTable(plan: Plan, rows: Sample[], runtime: Run["runtime"], seconds: number) {
  const id = crypto.randomUUID();
  const run: Run = {
    id,
    plan: structuredClone(plan),
    runtime,
    started: Date.now(),
    imported: true,
    count: rows.length,
    total: rows.length,
    state: "Completed",
    elapsed: seconds * 1000,
  };
  await checkpoint(
    run,
    rows.map((sample, index) => ({ id, index, sample }))
  );
  return run;
}
