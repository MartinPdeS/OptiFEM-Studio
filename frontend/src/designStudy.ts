// Fixed seed and independent uniform draws make tolerance studies replayable.
export function tolerancePairs(bounds: number[][], count: number, seed: number) {
  let state = seed >>> 0;
  return Array.from({ length: count }, () =>
    bounds.map((axis) => {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return axis[0] + (axis.at(-1)! - axis[0]) * (state / 2 ** 32);
    }),
  );
}

export function rankDesigns(values: number[], maximize: boolean, constraint: number[], upper: boolean, limit: number) {
  const objective = values.map((v) => (maximize ? -v : v));
  const penalty = constraint.map((v) => (upper ? v : -v));
  const available = values
    .map((_, i) => i)
    .filter((i) => Number.isFinite(values[i]) && (!constraint.length || penalty[i] <= (upper ? limit : -limit)));
  available.sort((a, b) => objective[a] - objective[b] || (penalty[a] ?? 0) - (penalty[b] ?? 0));
  const frontier = new Set<number>();
  let lowest = Infinity;
  for (const index of available) {
    if (penalty[index] < lowest) {
      lowest = penalty[index];
      frontier.add(index);
    }
  }
  return { available, frontier };
}

// Derivatives use the interior of a uniform wavelength sweep. Mode identity
// must be checked separately at crossings.
export function dispersionRows(rows: number[][], index: number) {
  return rows.slice(1, -1).map((row, i) => {
    const wavelength = row[0],
      left = rows[i],
      right = rows[i + 2];
    const step = (right[0] - left[0]) / 2;
    const derivative = (right[index] - left[index]) / (2 * step);
    const curvature = (right[index] - 2 * row[index] + left[index]) / (step * step);
    return [wavelength, row[index] - wavelength * derivative, (-wavelength * curvature * 1e15) / 299792458];
  });
}

// Poll both coordinate directions around the best feasible observation.
// When none are feasible, start with the smallest constraint violation.
export function nextDesign(bounds: number[][], samples: {x:number;y:number}[], best: number) {
  const centre = samples[best];
  const axes = bounds.map(axis => [axis[0],axis.at(-1)!]);
  if (!centre) return axes.map(([a,b]) => (a+b)/2);
  for (let level=1; level<=20; level++) {
    for (let axis=0; axis<2; axis++) {
      const [low,high] = axes[axis];
      for (const sign of [-1,1]) {
        const point = [centre.x,centre.y];
        point[axis] = Math.min(high,Math.max(low,point[axis]+sign*(high-low)/2**level));
        if (!samples.some(s => Math.abs(s.x-point[0])<=1e-10*(axes[0][1]-axes[0][0]) &&
                               Math.abs(s.y-point[1])<=1e-10*(axes[1][1]-axes[1][0]))) return point;
      }
    }
  }
  return [];
}

export function designCases(x:number,y:number,offsets:number[]) {
  const cases=[[x,y]];
  if (offsets.some(Boolean)) {
    for(const dx of offsets[0]?[-offsets[0],offsets[0]]:[0])
      for(const dy of offsets[1]?[-offsets[1],offsets[1]]:[0]) cases.push([x+dx,y+dy]);
  }
  return cases;
}

export function scoreDesign(cases:Record<string,number>[],key:string,goal:string,target:number) {
  const values=cases.map(row=>row[key]);
  if(goal==="Target")return Math.max(...values.map(v=>Math.abs(v-target)));
  return goal==="Maximize"?Math.min(...values):Math.max(...values);
}


export function sampledOptimum(values:number[],maximize:boolean,robust:boolean) {
  if(values.length<(robust?4:2) || !values.every(Number.isFinite)) throw Error("Choose enough samples and a finite objective at every setting.");
  const scores = values.map((v,i)=>!robust?v:i===0 || i===values.length-1 ? null :
    (maximize?Math.min:Math.max)(values[i-1],v,values[i+1]));
  const {available}=rankDesigns(scores.map(v=>v??NaN),maximize,[],false,0);
  return {scores,best:available[0]};
}
