import { budget } from "./sampling.js";
import type { Readings } from "./types.js";

export type Execution<T> = {
  points: Readings[];
  evaluate: (point: Readings, index: number, signal: AbortSignal) => T | Promise<T>;
  signal?: AbortSignal;
  workers?: number;
  start?: number;
  total?: number;
  next?: () => Readings;
};

/** Evaluate a bounded batch concurrently, then yield its successful prefix in input order.
 * A consumer can checkpoint at batchEnd. Proposals see all previously yielded samples.
 */
export async function* executeStudy<T>({
  points, evaluate, signal = new AbortController().signal, workers = 1,
  start = 0, total = points.length, next,
}: Execution<T>) {
  if (![workers, start, total].every(Number.isInteger) || workers < 1 || workers > budget ||
      start < 0 || start > total || total < points.length || total > budget ||
      (total > points.length && !next)) throw Error("Invalid execution limits or missing proposal.");
  let offset = start;
  while (offset < total) {
    signal.throwIfAborted();
    const batch = offset < points.length ? points.slice(offset, offset + workers) : [next!()];
    const results = await Promise.allSettled(batch.map(async (point, k) =>
      evaluate(point, offset + k, signal)));
    for (const [k, result] of results.entries()) {
      signal.throwIfAborted();
      if (result.status === "rejected") throw result.reason;
      yield { index: offset + k, point: batch[k], value: result.value, batchEnd: k === batch.length - 1 };
    }
    offset += batch.length;
  }
}
