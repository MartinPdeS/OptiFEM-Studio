import { useEffect, useState, type DependencyList } from "react";
import { JobSlot, publishRuns, pinRun } from "../vendor/scientific-studio";

export function useSolverJob() {
  const [slot] = useState(() => new JobSlot());
  useEffect(() => () => slot.cancel(), [slot]);
  return slot;
}

/** Point placement is opt-in and expires when the visible result changes. */
export function useProbePlacement(context: DependencyList) {
  const placement = useState(false);
  const [, setPlacing] = placement;
  useEffect(() => setPlacing(false), context);
  return placement;
}

export function useRunList<T extends {run: number} | {id: number}>(initial: T[], pinned = 0) {
  const [{runs, keptId}, update] = useState({runs: initial, keptId: pinned});
  const id = (entry: T) => "run" in entry ? entry.run : entry.id;
  return {
    runs, keptId,
    set: (change: (previous: T[]) => T[]) => update(state => ({...state, runs: change(state.runs)})),
    reset: (runs: T[], keptId = 0) => update({runs, keptId}),
    // Keep only the explicit reference when replacing a solve or starting a new batch.
    publish: (entries: T[], append = false) => update(state => publishRuns(state, entries, id, append)),
    pin: (keptId: number, current: number) => update(state => pinRun(state, keptId, current, id)),
  };
}
