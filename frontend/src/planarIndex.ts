import { StreamSeeds, type SeedOptions } from "./streamlines";
import type { Point, Result } from "./model";

export type Grid = Pick<Result, "cells" | "points">;
const indices = new WeakMap<Grid, (point: Point) => number>();

export function cellAt(data: Grid, point: Point) {
  const cached = indices.get(data);
  if (cached) return cached(point);
  const side = Math.max(1, Math.ceil(Math.sqrt(data.cells.length / 4)));
  const bins = Array.from({ length: side * side }, () => [] as number[]);
  let left = Infinity,
    bottom = Infinity,
    right = -Infinity,
    top = -Infinity;
  for (const [x, y] of data.points) {
    left = Math.min(x, left);
    right = Math.max(x, right);
    bottom = Math.min(y, bottom);
    top = Math.max(y, top);
  }
  const col = (x: number) => Math.max(0, Math.min(side - 1, Math.floor((side * (x - left)) / (right - left || 1))));
  const row = (y: number) => Math.max(0, Math.min(side - 1, Math.floor((side * (y - bottom)) / (top - bottom || 1))));
  data.cells.forEach(([i, j, k], index) => {
    const a = data.points[i],
      b = data.points[j],
      c = data.points[k];
    const x0 = col(Math.min(a[0], b[0], c[0])),
      x1 = col(Math.max(a[0], b[0], c[0]));
    const y0 = row(Math.min(a[1], b[1], c[1])),
      y1 = row(Math.max(a[1], b[1], c[1]));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) bins[y * side + x].push(index);
  });
  const locate = ([x, y]: Point) => {
    if (x < left || x > right || y < bottom || y > top) return -1;
    const cross = (a: Point, b: Point) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    for (const index of bins[row(y) * side + col(x)]) {
      const [i, j, k] = data.cells[index];
      const a = data.points[i],
        b = data.points[j],
        c = data.points[k];
      const u = cross(a, b),
        v = cross(b, c),
        w = cross(c, a);
      if (Math.min(u, v, w) >= -1e-14 || Math.max(u, v, w) <= 1e-14) return index;
    }
    return -1;
  };
  indices.set(data, locate);
  return locate(point);
}

export function traceFlow(mesh: Grid, vectors: Point[], w: number, h: number, settings: SeedOptions = {}, probe?: Point | null) {
  const lines: Point[][] = [];
  const step = Math.min(w,h)/120;
  const peak = vectors.reduce((m,v)=>Math.max(m,Math.hypot(...v)),0);
  if (!peak) return lines;
  const cutoff = peak * Math.max(1e-10,settings.minimum ?? 0);
  const sampling = new StreamSeeds<Point>([w,h], settings, probe ? [probe] : []);
  const direction = (point:Point) => {
    const vector = vectors[cellAt(mesh,point)];
    if (!vector) return;
    const length = Math.hypot(...vector);
    if (length >= cutoff && length > 0) return [vector[0]/length,vector[1]/length];
  };
  const maxSteps = Math.min(2400,Math.ceil(2*Math.hypot(w,h)/step));
  for (const seed of sampling.origins()) {
    const line: Point[] = [seed];
    let closed = false;
    for (const sign of [-1,1]) {
      let at = seed;
      for (let k=0; k<maxSteps; k++) {
        const d = direction(at);
        if (!d) break;
        const mid = direction([at[0]+sign*step*d[0]/2,at[1]+sign*step*d[1]/2]);
        if (!mid || d[0]*mid[0]+d[1]*mid[1] <= 0) break;
        const next:Point = [at[0]+sign*step*mid[0],at[1]+sign*step*mid[1]];
        const end = direction(next);
        if (!end || end[0]*mid[0]+end[1]*mid[1] <= 0) break;
        line.push(next);
        at = next;
        if (k>8 && Math.hypot(at[0]-seed[0],at[1]-seed[1]) < step*.8) {
          closed = true;
          break;
        }
      }
      if (sign<0) line.reverse();
      if (closed) break;
    }
    if (line.length>2) {
      lines.push(line);
      sampling.cover(line);
      if (lines.length >= (settings.density ?? 6)*12) break;
    }
  }
  return lines;
}


// Line integral convolution on a bounded raster. Normalize the projected
// velocity so magnitude remains encoded only by the underlying color map.
export function flowTexture(mesh:Grid, vectors:Point[], w:number,h:number,resolution=600) {
  const width=Math.max(1,Math.round(resolution*w/Math.max(w,h)));
  const height=Math.max(1,Math.round(resolution*h/Math.max(w,h)));
  const count=width*height, noise=new Float32Array(count);
  const u=new Float32Array(count),v=new Float32Array(count);
  const pixels=new Uint8ClampedArray(count*4);
  let seed=42;
  for(let i=0;i<count;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    noise[i]=seed/4294967296-0.5;
    const vector=vectors[cellAt(mesh,[((i%width+.5)/width-.5)*w,((Math.floor(i/width)+.5)/height-.5)*h])];
    if(!vector)continue;
    const dx=vector[0]*width/w,dy=vector[1]*height/h,length=Math.hypot(dx,dy);
    if(length){u[i]=dx/length;v[i]=dy/length;}
  }
  for(let i=0;i<count;i++){
    if(!u[i]&&!v[i])continue;
    let sum=noise[i],samples=1;
    for(const sign of [-1,1]){
      let at=i, x=i%width+.5, y=Math.floor(i/width)+.5;
      for(let k=0;k<12;k++){
        x+=sign*u[at];y+=sign*v[at];
        if(x<0||x>=width||y<0||y>=height)break;
        const next=Math.floor(y)*width+Math.floor(x);
        if(u[at]*u[next]+v[at]*v[next]<=0)break;
        at=next;
        sum+=noise[at];samples++;
      }
    }
    const tone=sum>0?255:0;
    pixels[4*i]=pixels[4*i+1]=pixels[4*i+2]=tone;
    pixels[4*i+3]=Math.min(105,Math.abs(sum)*220/Math.sqrt(samples));
  }
  return {width,height,pixels};
}
