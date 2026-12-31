import { Activity, ChartScatter, Columns2, Gauge, ListFilter, PanelTopOpen } from "lucide-react";
import { useMemo } from "react";
import type { Investigation } from "./DesignSpace";
import type { Run } from "./studyRuns";
import { numeric } from "./model";
import { assessment } from "./studySelection";
import { readingLabel } from "./studyPresentation";

export type LabView = "Dashboard" | "Samples" | "Design space" | "Compare";
export function StudyNavigator({
  rows,
  plan,
  marked,
  mark,
  reference,
  pin,
  index,
  pick,
  run,
  total,
  view,
  navigate,
  popout,
  activity,
  busy,
}: Investigation & {
  run?: Run;
  total: number;
  view: LabView;
  navigate: (view: LabView) => void;
  popout: () => void;
  activity: (tab: string) => void;
  busy: boolean;
}) {
  const summary = useMemo(() => {
    const checks = rows.map((r) => assessment(plan, r));
    const feasible: number[] = [],
      review: number[] = [],
      verified: number[] = [];
    checks.forEach((c, i) => {
      if (c.feasible) feasible.push(i);
      if (c.review) review.push(i);
      if (c.verified) verified.push(i);
    });
    return { feasible, review, verified };
  }, [rows, plan]);
  return (
    <div className="lab-nav">
      <strong className="lab-caption">Analysis</strong>

      {(
        [
          ["Design space", ChartScatter],
          ["Compare", Columns2],
        ] as const
      ).map(([v, Icon]) => (
        <button
          key={v}
          disabled={busy || !rows.length}
          aria-label={v}
          aria-pressed={view === v}
          onClick={() => navigate(v)}
        >
          <Icon />
          {v}
        </button>
      ))}
      <button disabled={busy || !rows.length} onClick={popout}>
        <PanelTopOpen />
        Detach readings
      </button>
      <div className="lab-block">
        <strong className="lab-caption">{plan.method}</strong>
        <button onClick={() => activity("Queue")}>
          <Activity />
          {run?.state ?? "Execution"}
          <b>
            {rows.length}/{total}
          </b>
        </button>
        <progress value={rows.length} max={total || 1} />
        <small>
          {plan.workers ?? 1} worker{plan.workers === 2 ? "s" : ""}
          {run ? " · " + numeric(run.elapsed / 1000, 4) + " s elapsed" : ""}
        </small>
        {run?.state === "Running" && run.count > 0 && (
          <small>About {Math.ceil((run.elapsed * (total - run.count)) / run.count / 1000)} s left</small>
        )}
        <button onClick={() => activity("Diagnostics")}>
          <Gauge />
          Diagnostics
        </button>
        {!!run?.reused && <small>{run.reused} cached samples</small>}
      </div>
      {!!rows.length && (
        <>
          <div className="lab-block">
            <strong className="lab-caption">Select samples</strong>
            {(
              [
                ["Feasible", summary.feasible],
                ["Verified", summary.verified],
                ["Review", summary.review],
              ] as const
            ).map(([k, ids]) => (
              <button
                key={k}
                disabled={!ids.length || busy}
                onClick={() => {
                  mark(ids);
                  pick(ids[0]);
                }}
              >
                <ListFilter />
                {k}
                <b>{k === "Feasible" && !plan.checks?.length && !plan.constraint ? "—" : ids.length}</b>
              </button>
            ))}
            <small>Verified requires numerical and mesh checks. Feasible uses design limits.</small>
          </div>
          <div className="lab-block">
            <strong className="lab-caption">Selection · {marked.length}</strong>
            <button disabled={busy} onClick={() => pin(index)}>
              Pin sample #{index + 1}
            </button>
            <button disabled={busy} onClick={() => pick(reference)}>
              Go to reference #{reference + 1}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                mark(marked.includes(index) ? marked.filter((i) => i !== index) : [...marked, index])
              }
            >
              {marked.includes(index) ? "Remove" : "Add"} sample #{index + 1}
            </button>
            {!!marked.length && (
              <>
                <small>{readingLabel(plan, plan.metric)}</small>
                {marked.slice(0, 20).map((i) => (
                  <button key={i} aria-pressed={i === index} disabled={busy} onClick={() => pick(i)}>
                    #{i + 1}
                    <b>
                      {Number.isFinite(rows[i].metrics[plan.metric])
                        ? numeric(rows[i].metrics[plan.metric], 5)
                        : "—"}
                    </b>
                  </button>
                ))}
                {marked.length > 20 && <small>First 20 shown. Open Samples to see all.</small>}
                <button onClick={() => mark([])}>Clear selection</button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
