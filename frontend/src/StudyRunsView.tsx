import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Pause, Play, RotateCw, Trash2 } from "lucide-react";
import { download, numeric } from "./model";
import type { Catalog } from "./devices";
import type { Sample } from "./studyAlgorithms";
import { studyAdapter, studyPoints, type Plan, type Axis, type Source } from "./studyPlan";
import { enqueue, forget, jobs, readings, runs, runSnapshot, subscribeRuns, type Run, type RunSamples } from "./studyRuns";
import { studyScale } from "./studyScale";
import "./studyRuns.css";

type Action = (run: Run, rows: Sample[]) => void;
type Props = {
  source: Source;
  restrict: boolean;
  plan: Plan;
  axes: Axis[];
  hasRows: boolean;
  catalog?: Catalog;
  inspect: Action;
  analyze: Action;
  reproduce: (plan: Plan) => void;
  compare: Action;
  selected?: string;
  deleted?: (id: string) => void;
};

export function StudyRunsView({
  source,
  restrict,
  plan,
  axes,
  hasRows,
  catalog,
  inspect,
  analyze,
  reproduce,
  compare,
  selected,
  deleted,
}: Props) {
  const local = useSyncExternalStore(subscribeRuns, runSnapshot);
  const [history, setHistory] = useState<Run[]>([]);
  const [owners, setOwners] = useState(new Set<string>());
  const [page, turn] = useState(0);
  const [search, filter] = useState("");
  const [error, fail] = useState("");
  const [storage, warn] = useState("");
  const [saved, show] = useState<RunSamples>();
  const [refresh, reload] = useState(0);
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const [list, locks] = await Promise.all([runs(), navigator.locks?.query()]);
        if (closed) return;
        setHistory(list);
        setOwners(new Set(locks?.held?.map((l) => l.name ?? "")));
        warn("");
      } catch {
        if (!closed) warn("Browser storage unavailable. Only runs in this tab are visible.");
      } finally {
        if (!closed) timer = setTimeout(poll, 1800);
      }
    };
    void poll();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [refresh]);

  const all = new Map(history.map((r) => [r.id, r]));
  for (const { run } of local) {
    const persisted = all.get(run.id);
    if (!persisted || jobs.has(run.id) || run.memoryOnly || (run.revision ?? 0) >= (persisted.revision ?? 0))
      all.set(run.id, run);
  }
  const query = search.trim().toLowerCase();
  const list = [...all.values()]
    .filter((r) =>
      [r.plan.title, r.plan.source.name, r.state, r.id].some((value) => value.toLowerCase().includes(query)),
    )
    .sort((a, b) => Number(jobs.has(b.id)) - Number(jobs.has(a.id)) || b.started - a.started);
  const lastPage = Math.max(0, Math.ceil(list.length / 30) - 1);
  const visible = Math.min(page, lastPage);
  const current = selected ? all.get(selected) : undefined;
  const details =
    local.find((item) => item.run === current) ?? (saved?.run.id === current?.id ? saved : undefined);
  const last = details?.rows.at(-1);
  const sameSource = JSON.stringify(source);
  const values = details?.rows.map((row) => row.metrics[details.run.plan.metric]) ?? [];
  const scale = studyScale(values);
  useEffect(() => {
    if (!current?.count || details) return;
    let cancelled = false;
    void readings(current.id)
      .then((rows) => {
        if (!cancelled && rows.length === current.count) show({ run: current, rows });
      })
      .catch((error) => {
        if (!cancelled) fail(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [current?.id, current?.count, !!details]);

  async function open(run: Run, action: Action) {
    setPending(true);
    fail("");
    try {
      const current = runSnapshot().find(
        (item) =>
          item.run.id === run.id && (item.run.memoryOnly || (item.run.revision ?? 0) >= (run.revision ?? 0)),
      );
      const rows = current?.rows ?? (await readings(run.id));
      if (!mounted.current) return;
      const snapshot = current?.run ?? run;
      if (rows.length !== snapshot.count) throw Error("The checkpoint changed. Try selecting it again.");
      const restored =
        !jobs.has(run.id) && (snapshot.state === "Running" || snapshot.state === "Queued")
          ? { ...snapshot, state: "Paused" as const }
          : snapshot;
      if (action === inspect) show({ run: restored, rows });
      action(restored, rows);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="study-runs-view" aria-label="Run history">
      <div className="study-runs-main">
        <header>
          <div>
            <h2>Runs</h2>
            <small>
              {local.filter((item) => item.run.state === "Running").length} running ·{" "}
              {local.filter((item) => item.run.state === "Queued").length} queued in this tab
            </small>
          </div>
          <input
            aria-label="Filter runs"
            placeholder="Find a run…"
            type="search"
            value={search}
            onChange={(e) => { filter(e.target.value); turn(0); }}
          />
        </header>
        <p>Keep this tab open while solving. Runs keep their setup, readings and requested views in this browser.</p>
        {storage && <p role="alert">{storage}</p>}
        {error && <p role="alert">{error}</p>}
        {!list.length && (
          <div className="runs-empty">
            {query ? "No runs match this filter." : "Choose Start run in Define to solve the first study."}
          </div>
        )}
        {lastPage > 0 && <nav className="run-line" aria-label="Run pages">
          <button disabled={!visible} onClick={() => turn(visible - 1)}>Newer</button>
          <span>{visible * 30 + 1}–{Math.min(list.length, (visible + 1) * 30)} of {list.length}</span>
          <button disabled={visible === lastPage} onClick={() => turn(visible + 1)}>Older</button>
        </nav>}
        {list.slice(visible * 30, (visible + 1) * 30).map((r) => {
          const job = jobs.get(r.id);
          const item = local.find((entry) => entry.run === r);
          const remote =
            !job && (r.state === "Running" || r.state === "Queued") && owners.has("ofem-study-" + r.id);
          const state =
            !job && !remote && (r.state === "Running" || r.state === "Queued") ? "Interrupted" : r.state;
          const compatible =
            (!restrict && r.plan.source.format !== "preset") || sameSource === JSON.stringify(r.plan.source);
          const same = selected === r.id;
          const comparable =
            hasRows && !same && r.count > 0 && (current?.plan ?? plan).source.format === r.plan.source.format;
          const remaining = r.total - r.count;
          return (
            <article key={r.id} data-selected={same} aria-label={r.plan.title + " · " + r.id.slice(0, 8)}>
              <div className="run-line">
                <strong>{r.plan.title}{r.imported && " · Python import"}</strong>
                <span data-state={state}>
                  {state} · {r.count}/{r.total}
                </span>
              </div>
              <small>
                {r.plan.source.name} · {r.plan.method} · {new Date(r.started).toLocaleString()} · #
                {r.id.slice(0, 8)}
                {same && " · Selected"}
              </small>
              <progress aria-label={r.plan.title + " progress"} value={r.count} max={r.total} />
              <div className="run-line">
                <small>
                  {remote
                    ? "Active in another tab"
                    : item?.stage || r.plan.metric || "Waiting for measurements"}
                </small>
                <small>
                  {(r.elapsed / 1000).toFixed(1)} s
                  {state === "Running" && r.count > 0 && remaining > 0
                    ? " · about " + Math.ceil((r.elapsed * remaining) / r.count / 1000) + " s left"
                    : ""}
                </small>
              </div>
              {!compatible && <small>Open the original model to inspect this run.</small>}
              {r.viewsIncomplete && !item?.warning && <small>Some sample views could not be saved.</small>}
              {r.error && <p role="alert">{r.error}</p>}
              {item?.warning && <p role="alert">{item.warning}</p>}
              <div className="run-actions">
                <button
                  disabled={pending || !compatible || remote}
                  aria-pressed={same}
                  onClick={() => open(r, inspect)}
                >
                  Inspect
                </button>
                <button disabled={pending || !compatible || remote} onClick={() => open(r, analyze)}>
                  Analyze
                </button>
                <button
                  disabled={!compatible}
                  title="Open a copy of the original setup in the editor"
                  onClick={() => reproduce(structuredClone(r.plan))}
                >
                  Reproduce
                </button>
                {job ? (
                  <button disabled={job.controller.signal.aborted} onClick={() => job.controller.abort()}>
                    <Pause />
                    Pause
                  </button>
                ) : (
                  !remote &&
                  remaining > 0 && (
                    <button
                      className="primary"
                      disabled={!compatible || pending}
                      onClick={() =>
                        open(r, (restored, rows) => {
                          const adapter = studyAdapter(restored.plan.source, catalog,restored.plan);
                          const points = studyPoints(restored.plan, adapter);
                          void enqueue(
                            restored.plan,
                            adapter,
                            points,
                            (queued) => inspect(queued, rows),
                            restored,
                            rows,
                          ).catch((e) => fail((e as Error).message));
                        })
                      }
                    >
                      {state === "Failed" ? (
                        <>
                          <RotateCw />
                          Retry
                        </>
                      ) : (
                        <>
                          <Play />
                          Resume
                        </>
                      )}
                    </button>
                  )
                )}
                {!same && hasRows && r.count > 0 && (
                  <button
                    aria-label="Compare with selected run"
                    title={
                      comparable
                        ? "Compare against " + (current?.plan ?? plan).title
                        : "Choose matching model dimensions."
                    }
                    disabled={!comparable || pending || remote}
                    onClick={() => open(r, compare)}
                  >
                    Compare
                  </button>
                )}
                <details>
                  <summary>Files</summary>
                  <div>
                    <button onClick={() => download(JSON.stringify(r.plan), r.plan.title + ".ofstudy")}>
                      Export setup
                    </button>
                    <button
                      disabled={pending || !r.count || remote}
                      onClick={() =>
                        open(r, (run, rows) =>
                          download(
                            JSON.stringify({ run, rows }),
                            run.plan.title + "-" + r.id.slice(0, 8) + ".json",
                          ),
                        )
                      }
                    >
                      Export readings
                    </button>
                  </div>
                </details>
                {!job && !remote && (
                  <button
                    aria-label="Delete"
                    title="Delete run"
                    disabled={pending}
                    onClick={async () => {
                      if (!confirm("Delete " + r.plan.title + " #" + r.id.slice(0, 8) + " and its readings?"))
                        return;
                      try {
                        await forget(r.id, r);
                        deleted?.(r.id);
                        setHistory((previous) => previous.filter((entry) => entry.id !== r.id));
                        reload((i) => i + 1);
                      } catch (e) {
                        fail((e as Error).message);
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <div className="run-inspection">
        <h3>Selected run</h3>
        {!current ? (
          <p>
            Choose Inspect to review a run here. Analyze opens its results. Reproduce copies its setup to the
            editor.
          </p>
        ) : (
          <>
            <strong>{current.plan.title}</strong>
            <small>
              #{current.id.slice(0, 8)} · {current.plan.source.name}
            </small>
            {current.state === "Completed" && <small>Completed {current.count} samples</small>}
            <h4>Setup</h4>
            {current.plan.axes.map((axis) => (
              <div key={axis.key}>
                {axis.key} · {axis.low} – {axis.high} {axes.find((a) => a.key === axis.key)?.unit}{" "}
                {axis.spacing === "Custom" ? "· custom" : ""}
              </div>
            ))}
            <small>
              {current.plan.strategy ?? current.plan.method} · {current.total} samples
            </small>
            {values.length > 1 && values.every(Number.isFinite) && (
              <>
                <h4>{current.plan.metric}</h4>
                <svg role="img" aria-label="Primary reading in sample order" viewBox="0 0 240 72">
                  <path d="M2 4H238M2 36H238M2 68H238" stroke="var(--line)" />
                  <polyline
                    stroke="var(--blue)"
                    fill="none"
                    strokeWidth="1.8"
                    points={values
                      .map(
                        (v, i) => 2 + (236 * i) / (values.length - 1) + "," + (68 - 64 * scale.fraction(v)),
                      )
                      .join(" ")}
                  />
                </svg>
                <small>Sample 1 to {values.length} · in run order</small>
              </>
            )}
            <h4>Latest sample</h4>
            {!last ? (
              <small>
                {current.count ? "Choose Inspect to load readings." : "Waiting for the first sample."}
              </small>
            ) : (
              <dl aria-label="Latest readings">
                {[
                  ...new Set([
                    ...Object.keys(last.point),
                    current.plan.metric,
                    ...current.plan.monitors,
                    "Mesh check",
                    "Limits passed",
                  ]),
                ].map((name) => {
                  const value = last.point[name] ?? last.metrics[name];
                  if (!Number.isFinite(value)) return null;
                  return (
                    <div key={name}>
                      <dt>{name}</dt>
                      <dd>
                        {["Mesh check", "Limits passed"].includes(name)
                          ? value === 1
                            ? "Passed"
                            : value === 0
                              ? "Failed"
                              : "Unchecked"
                          : numeric(value, 7)}{" "}
                        {axes.find((a) => a.key === name)?.unit}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
            {current.reused ? <small>Reused {current.reused} readings</small> : null}
            <h4>Runtime</h4>
            <dl>
              {Object.entries(current.runtime).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </div>
    </div>
  );
}
