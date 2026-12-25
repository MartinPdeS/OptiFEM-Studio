import { numeric, type Point, type Result } from "../model";

// Reference runs may have different recording lengths and sample counts.
// Never extrapolate past the last state computed by the solver.
export function frameAtTime(time: number, duration: number, last: number) {
  return Math.min(1, Math.max(0, time / duration)) * last;
}

export function sampleSeries(samples: number[][], frame: number) {
  const left = Math.floor(frame);
  const fraction = frame - left;
  if (!fraction) return samples[left];
  const next = samples[left + 1];
  return samples[left].map((value, i) => value + fraction * (next[i] - value));
}

export function sectionFrame(solution: Result, index: number): Result {
  const { timeline, channel } = solution;
  if (timeline) {
    const fields = solution.fields.map((field, i) => timeline.samples[i]
      ? { ...field, values: sampleSeries(timeline.samples[i], index) }
      : field);
    return { ...solution, fields };
  }
  if (!channel) return solution;
  const time = channel.duration * index / channel.last;
  const exits = channel.exits?.filter((t): t is number => t !== null && t <= time) ?? [];
  const metrics = solution.metrics.map(([name, value]): [string, string] => {
    if (name === "Detector count") return [name, String(channel.events?.filter(row => row[1] <= time).length ?? 0)];
    if (name === "Exited particles") return [name, String(exits.length)];
    if (name === "Mean exit time (ms)") return [name, exits.length ? numeric(exits.reduce((a,b) => a+b, 0) / exits.length) : "—"];
    return [name, value];
  });
  const position = index / channel.last * Math.max(0, channel.frames.length - 1);
  const left = Math.floor(position);
  const ratio = position - left;
  const fields = solution.fields.map((original, i) => {
    const field = channel.frames[left]?.[i];
    if (!field) return original;
    if (!ratio) return field;
    const right = channel.frames[left+1][i];
    const planar = field.planar?.map(([x,y],j): Point => [
      x + ratio * (right.planar![j][0] - x),
      y + ratio * (right.planar![j][1] - y),
    ]);
    const values = planar && !channel.z ? planar.map(([x,y]) => Math.hypot(x,y))
      : field.values.map((v,j) => v + ratio * (right.values[j] - v));
    return { ...field, planar, values };
  });
  return { ...solution, fields, metrics };
}
