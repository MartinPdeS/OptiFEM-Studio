import type { Body, Vec, Volume } from "./solid";
import { section, type DisplayField } from "./tetra";
import type { VolumeResult } from "./solid";
import { Vector3 } from "three";

export function dimensions(body: Body): Vec {
  const a = ((body.angle ?? 0) * Math.PI) / 180,
    c = Math.abs(Math.cos(a)),
    s = Math.abs(Math.sin(a));
  const [x, y, z] = body.size;
  return [c * x + s * y, s * x + c * y, z];
}

export function pattern(
  model: Volume,
  index: number,
  columns: number,
  rows: number,
  dx: number,
  dy: number,
  circular: boolean,
  origin: [number, number],
  mirror?: {axis:number;offset:number},
) {
  const source = model.items[index];
  const total = mirror ? 2 : columns * (circular ? 1 : rows);
  const copies: Body[] = [];
  if (!Number.isInteger(total) || total < 2 || model.items.length + total - 1 > 24)
    return { copies, error: "Choose 2 to " + (25 - model.items.length) + " instances including the original." };
  const names = new Set(model.items.map((item) => item.name));
  const [x, y, z] = source.center;
  for (let i = 1; i < total; i++) {
    const copy = structuredClone(source);
    delete copy.selectionId;
    let suffix = i + 1;
    const prefix = source.name.slice(0, 46);
    while (names.has(prefix + " " + suffix)) suffix++;
    copy.name = prefix + " " + suffix;
    names.add(copy.name);
    if (mirror) {
      const {axis,offset}=mirror;
      copy.center[axis]=2*offset-source.center[axis];
      if(axis!==2) {
        if(copy.angle)copy.angle=-copy.angle;
        if(copy.kind==="extrusion") {
          copy.points.reverse();
          for(const point of copy.points) point[axis]*=-1;
        }
      }
    } else if (circular) {
      const angle = (i * 2 * Math.PI) / columns,
        c = Math.cos(angle),
        s = Math.sin(angle);
      const [a, b] = origin;
      copy.center = [a + c * (x - a) - s * (y - b), b + s * (x - a) + c * (y - b), z];
      if (copy.kind === "box" || copy.kind === "extrusion")
        copy.angle = ((source.angle ?? 0) + (360 * i) / columns) % 360;
    } else copy.center = [x + dx * (i % columns), y + dy * Math.floor(i / columns), z];
    delete copy.centerBindings;
    copy.center = copy.center.map((t) => +t.toPrecision(12)) as Vec;
    copies.push(copy);
  }
  let error = "";
  const seen = [source.center];
  for (const copy of copies) {
    const extent = dimensions(copy);
    if (copy.center.some((v, k) => 2 * Math.abs(v) + extent[k] > model.size[k] + 1e-10))
      error = "Pattern extends beyond the domain.";
    if (seen.some((center) => Math.hypot(...center.map((v, k) => v - copy.center[k])) < 1e-10))
      error = "Instances share a centre. Adjust the spacing or axis.";
    if (
      model.items.some(
        (item) =>
          item.kind === copy.kind &&
          item.op === "layer" &&
          item.center.every((v, k) => Math.abs(v - copy.center[k]) < 1e-10) &&
          dimensions(item).every((v, k) => Math.abs(v - extent[k]) < 1e-10) &&
          (item.kind === "sphere" ||
            item.kind === "cylinder" ||
            (((item.angle ?? 0) - (copy.angle ?? 0)) % 180 === 0 && item.kind === "box")),
      )
    )
      error = "An instance duplicates an existing solid.";
    seen.push(copy.center);
  }
  return { copies, error };
}

export function alignment(center: number, width: number, targets: number[], tolerance: number) {
  let best = tolerance,
    match: { position: number; guide: number } | undefined;
  for (const target of targets)
    for (const offset of [-width / 2, 0, width / 2]) {
      const gap = Math.abs(center + offset - target);
      if (gap < best) {
        best = gap;
        match = { position: target - offset, guide: target };
      }
    }
  return match;
}

// Clip each triangle in the slice basis, carrying the linear scalar along every edge.
export function regionStats(cut: ReturnType<typeof section>, a: Vec, b: Vec, u: Vec, v: Vec) {
  const dot = (p: Vec, d: Vec) => p.reduce((sum, value, k) => sum + value * d[k], 0);
  const limits = [u, v].map((d) => [dot(a, d), dot(b, d)].sort((x, y) => x - y));
  const projected = cut.vertices.map((p, i) => [dot(p, u), dot(p, v), cut.intensity[i]]);
  let area = 0,
    integral = 0;
  for (const tri of cut.triangles) {
    let polygon = tri.map((i) => projected[i]);
    for (let axis = 0; axis < 2; axis++)
      for (let side = 0; side < 2; side++) {
        const boundary = limits[axis][side],
          sign = side ? -1 : 1;
        const clipped: number[][] = [];
        for (let i = 0; i < polygon.length; i++) {
          const start = polygon[i],
            end = polygon[(i + 1) % polygon.length];
          const inside = sign * (start[axis] - boundary) >= 0;
          if (inside) clipped.push(start);
          if (inside !== sign * (end[axis] - boundary) >= 0) {
            const t = (boundary - start[axis]) / (end[axis] - start[axis]);
            clipped.push(start.map((value, k) => value + t * (end[k] - value)));
          }
        }
        polygon = clipped;
      }
    for (let i = 2; i < polygon.length; i++) {
      const [p, q, r] = [polygon[0], polygon[i - 1], polygon[i]];
      const weight = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
      area += weight;
      integral += (weight * (p[2] + q[2] + r[2])) / 3;
    }
  }
  return { area, integral, average: area ? integral / area : NaN };
}

// Integrate each linear trace once. Vector samples belong to the owning
// tetrahedron, including when a cut coincides with a material interface.
export function sliceIntegral(cut: ReturnType<typeof section>, normal: Vec, vectors?: Vec[]) {
  let area = 0, integral = 0, flux = 0;
  cut.triangles.forEach(([a,b,c], i) => {
    const start = cut.vertices[a];
    const u = cut.vertices[b].map((x,k) => x - start[k]);
    const v = cut.vertices[c].map((x,k) => x - start[k]);
    const weight = Math.hypot(u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0])/2;
    area += weight;
    integral += weight * (cut.intensity[a] + cut.intensity[b] + cut.intensity[c])/3;
    if (vectors) {
      const vector = vectors[cut.owners[i]];
      flux += weight * normal.reduce((sum,n,k) => sum + n * vector[k], 0);
    }
  });
  return { area, integral, flux: vectors ? flux : undefined };
}

// Intersect the actual tetrahedra, then clip each trace to the three
// oriented half-planes. Retain the owning cell for discontinuous flux.
export function probeTriangle(mesh:VolumeResult,field:DisplayField,points:Vec[]) {
  const [a,b,c]=points.map(point=>new Vector3(...point));
  const normal=b.clone().sub(a).cross(c.clone().sub(a));
  if(normal.length()<=1e-12*Math.max(a.distanceToSquared(b),a.distanceToSquared(c)))return;
  normal.normalize();
  const n=normal.toArray();
  const plane=normal.dot(a);
  const cut=section(mesh,field.values,0,plane,false,[],field.corner,n);
  if(!cut.triangles.length)Object.assign(cut,section(mesh,field.values,0,plane,true,[],field.corner,n));
  const polygon=[a,b,c];
  const sides=polygon.map((origin,i)=>normal.clone().cross(polygon[(i+1)%3].clone().sub(origin)));
  let area=0,integral=0,flux=0;
  cut.triangles.forEach((tri,index)=>{
    let ring=tri.map(i=>({at:new Vector3(...cut.vertices[i]),value:cut.intensity[i]}));
    for(let i=0;i<3 && ring.length;i++){
      const distances=ring.map(p=>sides[i].dot(p.at.clone().sub(polygon[i])));
      const next:typeof ring=[];
      ring.forEach((p,j)=>{
        const k=(j+1)%ring.length, q=ring[k];
        if(distances[j]>=0)next.push(p);
        if(distances[j]*distances[k]<0){
          const f=distances[j]/(distances[j]-distances[k]);
          next.push({at:p.at.clone().lerp(q.at,f),value:p.value+f*(q.value-p.value)});
        }
      });
      ring=next;
    }
    for(let i=2;i<ring.length;i++){
      const [p,q,r]=[ring[0],ring[i-1],ring[i]];
      const weight=q.at.clone().sub(p.at).cross(r.at.clone().sub(p.at)).length()/2;
      area+=weight;
      integral+=weight*(p.value+q.value+r.value)/3;
      if(field.vectors)flux+=weight*normal.dot(new Vector3(...field.vectors[cut.owners[index]]));
    }
  });
  return area ? {area,integral,flux:field.vectors?flux:undefined} : undefined;
}

// Volumes and lengths arrive in µm³ and µm. Label zero is the background.
// Each material layer advances the label, while Boolean operands do not.
export function sphereVolumes(model: Volume, mesh: Pick<VolumeResult, "labels" | "volumes" | "cells">) {
  const layers = model.items.filter(body => body.op === "layer");
  if (!layers.some(layer => layer.kind === "sphere")) return [];
  const sums = new Float64Array(layers.length + 1);
  let valid = mesh.labels.length === mesh.cells.length && mesh.volumes.length === mesh.cells.length;
  for (let i = 0; valid && i < mesh.cells.length; i++) {
    const label = mesh.labels[i], volume = mesh.volumes[i];
    valid = Number.isInteger(label) && label >= 0 && label <= layers.length && Number.isFinite(volume) && volume > 0;
    if (valid) sums[label] += volume;
  }

  return layers.flatMap((body, index) => {
    if (body.kind !== "sphere") return [];
    const radius = body.size[0] / 2;
    const label = index + 1;
    const next = model.items[model.items.indexOf(body) + 1];
    // Require a strictly positive clearance. For other solids the rotated
    // bounding box gives a conservative lower bound on distance to the body.
    const margin = 32 * Number.EPSILON * Math.max(...model.size);
    const contained = body.center.every((v, k) => Math.abs(v) + radius + margin < model.size[k] / 2);
    const isolated = model.items.every(other => {
      if (other === body) return true;
      const offset = body.center.map((v, k) => Math.abs(v - other.center[k]));
      if (other.kind === "sphere" && other.size.every(d => d === other.size[0]))
        return Math.hypot(...offset) > radius + other.size[0] / 2 + margin;
      const bounds = dimensions(other);
      return Math.hypot(...offset.map((v, k) => Math.max(0, v - bounds[k] / 2))) > radius + margin;
    });
    const measured = sums[label];
    const exact = 4 * Math.PI * radius ** 3 / 3;
    const reason = next && next.op !== "layer" ? "Boolean region"
      : !body.size.every(d => d === body.size[0]) || !(radius > 0) ? "Unequal or invalid diameters"
      : !contained ? "Touches or crosses the domain"
      : !isolated ? "Separation unconfirmed"
      : !valid || !Number.isFinite(measured) || !measured ? "Check mesh labels and volumes"
      : undefined;
    return [{
      name: body.name, label, reason,
      comparison: reason ? undefined : { measured, exact, percent: 100 * (measured - exact) / exact },
    }];
  });
}
