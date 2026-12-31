import type { Point } from "./model";
import type { Vec } from "./solid";

export type SeedOptions = {
  source?: "domain" | "plane" | "boundary" | "probes";
  weighted?: boolean;
  density?: number;
  minimum?: number;
  face?: number;
  axis?: number;
  position?: number;
  animate?: boolean;
  depthFade?: boolean;
};

export function validSeeds(s: SeedOptions, dimensions: number) {
  return !!s && typeof s === "object" && !Array.isArray(s) &&
    (s.source === undefined || ["domain","plane","boundary","probes"].includes(s.source)) &&
    (s.weighted===undefined || typeof s.weighted==="boolean") &&
    (s.density === undefined || [4,6,9].includes(s.density)) &&
    (s.face === undefined || Number.isInteger(s.face) && s.face >= 0 && s.face < dimensions * 2) &&
    (s.axis === undefined || Number.isInteger(s.axis) && s.axis >= 0 && s.axis < dimensions) &&
    [s.minimum,s.position].every(v => v === undefined || Number.isFinite(v) && v >= 0 && v <= 1) &&
    [s.animate,s.depthFade].every(v => v === undefined || typeof v === "boolean");
}

// Domain seeds progressively fill gaps. Measure separation in fractions of
// each box dimension so thin films and long channels still get several rows.
export class StreamSeeds<T extends Point | Vec> {
  private bins: number;
  private coverage: Uint8Array;
  private density: number;
  constructor(private size: T, private options: SeedOptions, private probes: T[]) {
    this.density = [4,6,9].includes(options.density ?? 0) ? options.density! : 6;
    this.bins = this.density * (size.length === 2 ? 9 : 3);
    this.coverage = new Uint8Array(this.bins ** size.length);
  }

  private bin(point: T, axis: number) {
    return Math.max(0, Math.min(this.bins-1, Math.floor((point[axis]/this.size[axis]+.5)*this.bins)));
  }

  cover(points: T[]) {
    if (this.options.source && this.options.source !== "domain") return;
    const n = this.bins;
    let previous = -1;
    for (const point of points) {
      const x = this.bin(point,0), y = this.bin(point,1), z = point.length === 3 ? this.bin(point,2) : 0;
      const key = x + n*(y+n*z);
      if (key === previous) continue;
      previous = key;
      for (let k = Math.max(0,z-2); k <= (point.length === 3 ? Math.min(n-1,z+2) : 0); k++)
        for (let j = Math.max(0,y-2); j <= Math.min(n-1,y+2); j++)
          for (let i = Math.max(0,x-2); i <= Math.min(n-1,x+2); i++)
            if ((i-x)**2+(j-y)**2+(k-z)**2 <= 6) this.coverage[i+n*(j+n*k)] = 1;
    }
  }

  *origins(): Generator<T> {
    const {source="domain",face=0} = this.options;
    if (source === "probes") {
      yield* this.probes;
      return;
    }
    const dim = this.size.length;
    if (source !== "domain") {
      const axis = source === "boundary" ? Math.floor(face/2) : this.options.axis ?? 0;
      const position = source === "boundary" ? face%2 : this.options.position ?? .5;
      const count = this.density * (dim === 2 ? 3 : 1);
      for (let i=0; i<count**(dim-1); i++) {
        const seed = this.size.map((extent,d) => {
          const index = d === (axis+1)%dim ? i%count : Math.floor(i/count);
          return extent * ((d === axis ? position : (index+1)/(count+1))-.5);
        }) as T;
        yield seed;
      }
      return;
    }
    // A deterministic Halton sequence visits all parts of the box before
    // trying smaller gaps. Only successful traces mark the coverage grid.
    const n = this.bins;
    for (let i=0; i<Math.min(n**dim,6000); i++) {
      const seed = this.size.map((extent,d) => {
        if (!i) return 0;
        const base = [2,3,5][d];
        let value = 0, factor = 1;
        for (let index = i; index; index = Math.floor(index/base)) {
          factor /= base;
          value += factor*(index%base);
        }
        return (value-.5)*extent;
      }) as T;
      const z = dim === 3 ? this.bin(seed,2) : 0;
      if (!this.coverage[this.bin(seed,0)+n*(this.bin(seed,1)+n*z)]) yield seed;
    }
  }
}

export const streamlineColors = ["#548fff","#19c5ee","#47e6c1","#b2ed78","#ffe056","#ff9045","#ff5046"];
