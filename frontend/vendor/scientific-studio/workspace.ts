/** Bounded undo history for immutable model snapshots. */
export class EditHistory<T> {
  past: T[] = [];
  future: T[] = [];

  constructor(private limit: number) {}

  record(model: T) {
    this.past.push(model);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  step(current: T, redo: boolean) {
    const next = (redo ? this.future : this.past).pop();
    if (next !== undefined) (redo ? this.past : this.future).push(current);
    return next;
  }

  seek(states: T[], index: number) {
    this.past = states.slice(0, index);
    this.future = states.slice(index + 1).reverse();
    return states[index];
  }
}

/** A stale completion must never clear the replacement job. */
export class JobSlot {
  private job: AbortController | null = null;
  get current() { return this.job; }
  start() {
    this.job?.abort();
    return this.job = new AbortController();
  }
  cancel() {
    this.job?.abort();
    this.job = null;
  }
  finish(job: AbortController) {
    if (this.job !== job) return false;
    this.job = null;
    return true;
  }
}

type HistoryState<T> = {runs: T[]; keptId: number};

export function publishRuns<T>(state: HistoryState<T>, entries: T[], id: (entry: T) => number, append = false) {
  return {...state, runs: [...entries, ...state.runs.filter(entry => append || id(entry) === state.keptId)]};
}

export function pinRun<T>(state: HistoryState<T>, keptId: number, current: number, id: (entry: T) => number) {
  return {keptId, runs: state.runs.filter(entry => id(entry) !== state.keptId || id(entry) === current || id(entry) === keptId)};
}

export function panelWidth(x: number, viewport: number, left: boolean, min: number, max: number) {
  return Math.max(min, Math.min(max, left ? x : viewport - x));
}

/** The range stays anchored to the value at focus until the drag ends. */
export function sliderBounds(origin: number) {
  const radius = Math.abs(origin) * 0.5 || 1;
  return {min: origin - radius, max: origin + radius, step: radius / 100};
}
