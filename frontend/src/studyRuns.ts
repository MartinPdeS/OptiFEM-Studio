import { requestedViews, projectView, type StudyData } from "./studyStorage";
import { derive } from "./derived";
import { passes, propose, sequential, type Sample } from "./studyAlgorithms";
import { studyAdapter, type Plan, type StudyAdapter, type Readings } from "./studyPlan";
import type { Result } from "./model";
import type { VolumeResult } from "./solid";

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
  revision?: number;
  memoryOnly?: boolean;
  imported?: boolean;
  viewsIncomplete?: boolean;
};
type Entry = { id: string; index: number; sample: Sample; data?: StudyData };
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
  snapshot = Array.from(jobs.values(), ({ run, controller }) => ({ run: { ...run }, controller }));
  subscribers.forEach((listener) => listener());
}
let queue: Promise<void> = Promise.resolve();
let opening: Promise<IDBDatabase> | undefined;
async function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("ofem-study-runs", 2);
    req.onupgradeneeded = (event) => {
      req.result.createObjectStore("views", { keyPath: ["id", "index"] });
      if (event.oldVersion > 0) return;
      req.result.createObjectStore("runs", { keyPath: "id" });
      req.result.createObjectStore("samples", { keyPath: ["id", "index"] });
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        opening = undefined;
      };
      resolve(req.result);
    };
  }));
}
export async function runs(): Promise<Run[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("runs").objectStore("runs").getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.started - a.started));
  });
}
const sampleRange = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
export async function readings(id: string): Promise<Sample[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("samples").objectStore("samples").getAll(sampleRange(id));
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result.map((r: Entry) => r.sample));
  });
}

export async function savedView(id: string, index: number): Promise<StudyData | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const views = db.transaction("views").objectStore("views");
    const req = views.get([id, index]);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const row = req.result;
      if (!row?.geometry) return resolve(row?.data);
      const mesh = views.get([id,row.geometry]);
      mesh.onerror = () => reject(mesh.error);
      mesh.onsuccess = () => resolve(mesh.result ? {...row.data,...mesh.result.mesh} : undefined);
    };
  });
}

// An explicit recovery solve replaces a missing view, never the numerical readings.
export async function saveRecoveredView(run: Run, index: number, data: StudyData) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["runs", "views"], "readwrite");
    const req = tx.objectStore("runs").get(run.id);
    req.onsuccess = () => {
      if (!req.result || req.result.revision !== run.revision || index >= req.result.count) {
        tx.abort();
        return;
      }
      tx.objectStore("views").put({id: run.id, index, data});
    };
    tx.oncomplete = () => {
      // A stale live snapshot must not override this recovery on the next visit.
      if (index === run.count - 1) {
        live = live.map(item => item.run.id === run.id && item.data ? {...item, data} : item);
        refreshQueue();
      }
      resolve();
    };
    tx.onabort = () => reject(tx.error ?? new Changed());
  });
}

class Changed extends Error {
  constructor() {
    super("This checkpoint changed or was deleted. Select the latest run in Runs.");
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

async function checkpoint(run: Run, entries: Entry[], remove = false) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["runs", "samples", "views"], "readwrite");
    const records = tx.objectStore("runs"),
      samples = tx.objectStore("samples");
    const read = records.get(run.id);
    let stale = false;
    const revision = (run.revision ?? 0) + 1;
    read.onsuccess = () => {
      const current: Run | undefined = read.result;
      if (
        current
          ? (current.revision ?? 0) !== run.revision || current.count !== run.count - entries.length
          : run.revision !== undefined || remove || run.count !== entries.length
      ) {
        stale = true;
        tx.abort();
        return;
      }
      if (remove) {
        records.delete(run.id);
        samples.delete(sampleRange(run.id));
        // Numeric sample keys and string geometry keys share this run prefix.
        tx.objectStore("views").delete(IDBKeyRange.bound([run.id],[run.id,[]]));
      } else {
        records.put({ ...run, revision });
        for (const {id,index,sample,data} of entries) {
          samples.add({id,index,sample});
          if (!data) continue;
          const views = tx.objectStore("views");
          const geometry = data.profile?.geometry;
          if (geometry) {
            const {points,cells,...attributes} = data;
            const present = views.getKey([id,geometry]);
            present.onsuccess = () => {
              if (present.result === undefined) views.put({id,index:geometry,mesh:{points,cells}});
            };
            views.put({id,index,geometry,data:attributes});
          } else views.put({id,index,data});
        }
      }
    };
    tx.oncomplete = () => {
      if (!remove) run.revision = revision;
      resolve();
    };
    tx.onabort = () => reject(stale ? new Changed() : tx.error);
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
  importedLevels?: Readings[],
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
        importedLevels ? importedLevels[level-1] : await finer.solve(
          { $mesh: 1.5 ** level },
          signal,
          (s) => status("Refining · " + s),
          plan.field,
          () => {},
          undefined, [],
        ),
        plan,
      );
      if (!(current.Elements > last.Elements) || !Number.isFinite(current[primary]) || !Number.isFinite(last[primary]) || last[primary] === 0) {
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
  retained: Sample[] = [],
) {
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
    const item = { run: { ...run }, rows: visibleRows, stage, warning: alert, data: latest };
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
      try {
        await checkpoint(run, pending);
      } catch (e) {
        if (e instanceof Changed) throw e;
        if (pending.some(entry => entry.data)) {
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
    const cache = new Map(rows.map((row,index) => [JSON.stringify(row.point), {id:run.id, index, metrics:row.metrics,evidence:row.evidence}]));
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
      if (plan.reuse && runtime.fingerprint && runtime.engine && runtime.studio && !run.memoryOnly) {
        const spec = identity(plan);
        const candidate = (await runs()).find(
          (r) =>
            r.state === "Completed" && !r.imported &&
            r.id !== run.id &&
            JSON.stringify(r.runtime) === JSON.stringify(runtime) &&
            identity(r.plan) === spec,
        );
        if (candidate)
          for (const [index,row] of (await readings(candidate.id)).entries())
            cache.set(JSON.stringify(row.point), {id:candidate.id, index, metrics:row.metrics,evidence:row.evidence});
      }
      run.runtime = runtime;
      run.state = "Running";
      report("Starting");
      await save();
      const workers = sequential(plan) ? 1 : (plan.workers ?? 1);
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
            report(prefix + "Solving");
            const key = JSON.stringify(point);
            let data: Result | VolumeResult | undefined;
            const hit = cache.get(key);
            let metrics = hit?.metrics;
            let evidence = hit?.evidence;
            if (hit && views.length) {
              const stored = await savedView(hit.id,hit.index).catch(() => undefined);
              if (!stored || views.some(v => v.mode === "Field" &&
                  !stored.fields.some(f => f.name === (v.field || stored.primaryField || stored.fields[0]?.name)))) metrics = undefined;
              else data = projectView(stored,views);
            }
            if (
              metrics &&
              [...plan.monitors, plan.constraint, plan.objective?.key].some(
                (k) => k && !Number.isFinite(metrics![k]),
              )
            )
              metrics = undefined;
            const reused = !!metrics;
            if (!metrics) {
              metrics = measured(
                await adapter.solve(
                  { ...plan.fixed, ...point },
                  signal,
                  (s) => report(prefix + s),
                  plan.field,
                  () => {},
                  (d) => (data = projectView(d, views)),
                  views, latest, value => {evidence=value;},
                ),
                plan,
              );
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
            }
            return { point, metrics, data, reused, evidence };
          }),
        );
        signal.throwIfAborted();
        for (const result of results) {
          if (result.status === "rejected") {
            throw result.reason;
          }
          const { point, metrics, data, reused, evidence } = result.value;
          if (reused) run.reused = (run.reused ?? 0) + 1;
          if (!metric) {
            metric = Object.keys(metrics)[0];
            run.plan = { ...run.plan, metric };
          }
          const sample = { point, metrics, evidence };
          cache.set(JSON.stringify(point), {id:run.id, index:rows.length, metrics,evidence});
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
  const run: Run = { id, plan: structuredClone(plan), runtime, started: Date.now(), imported: true,
    count: rows.length, total: rows.length, state: "Completed", elapsed: seconds * 1000 };
  await checkpoint(run, rows.map((sample, index) => ({ id, index, sample })));
  return run;
}
