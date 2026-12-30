import type { Point, Project, Shape } from "./model";

export type PolygonTarget = {
  point: Point;
  kind: "free" | "grid" | "point" | "edge" | "guide" | "close";
  lines?: [Point, Point][];
  rim?: Shape;
};

// Resolve in model units with a constant screen-space pick radius at any zoom.
export function polygonTarget(p: Project, vertices: Point[], cursor: Point, scale: number, grid: number): PolygonTarget {
  const [x,y] = cursor;
  const distance = ([a,b]: Point) => Math.hypot(x-a,y-b)*scale;
  if (vertices.length >= 3 && distance(vertices[0]) < 12) return {kind:"close", point:vertices[0]};
  if (!grid) return {kind:"free", point:cursor};

  const points: Point[] = [[0,0], ...(p.guides ?? [])];
  const segments: [Point, Point][] = [];
  const rims: Shape[] = [];
  const outline = (corners: Point[]) => {
    corners.forEach((a,i) => {
      const b = corners[(i+1)%corners.length];
      points.push(a, [(a[0]+b[0])/2,(a[1]+b[1])/2]);
      segments.push([a,b]);
    });
  };
  const w = p.w/2, h = p.h/2;
  outline([[-w,-h],[w,-h],[w,h],[-w,h]]);
  let hidden = false;
  for (const shape of p.items) {
    if (shape.op === "layer") hidden = !!shape.hidden;
    if (hidden || shape.hidden) continue;
    const {x:a,y:b} = shape;
    const rx = shape.w/2, ry = shape.h/2;
    points.push([a,b]);
    if (shape.kind === "rectangle") outline([[a-rx,b-ry],[a+rx,b-ry],[a+rx,b+ry],[a-rx,b+ry]]);
    else if (shape.kind === "polygon") outline(shape.points.map(([u,v]) => [a+u*shape.w,b+v*shape.h]));
    else {
      points.push([a-rx,b],[a+rx,b],[a,b-ry],[a,b+ry]);
      rims.push(shape);
    }
  }

  // Only test segments near the pointer, even on densely drawn layouts.
  const nearby=segments.filter(([a,b])=>[x,y].every((v,k)=>
    v>=Math.min(a[k],b[k])-9/scale && v<=Math.max(a[k],b[k])+9/scale));
  const special:PolygonTarget[]=[];
  nearby.forEach(([a,b],i)=>{
    const dx=b[0]-a[0],dy=b[1]-a[1];
    for(const [c,d] of nearby.slice(i+1)){
      const u=d[0]-c[0],v=d[1]-c[1], determinant=dx*v-dy*u;
      if(!determinant)continue;
      const t=((c[0]-a[0])*v-(c[1]-a[1])*u)/determinant;
      const s=((c[0]-a[0])*dy-(c[1]-a[1])*dx)/determinant;
      if(t>0&&t<1&&s>0&&s<1)special.push({kind:"point",point:[a[0]+t*dx,a[1]+t*dy],lines:[[a,b],[c,d]]});
    }
    for(const rim of rims){
      const u=2*(a[0]-rim.x)/rim.w,v=2*(a[1]-rim.y)/rim.h;
      const h=2*dx/rim.w,k=2*dy/rim.h;
      const A=h*h+k*k,B=u*h+v*k,D=B*B-A*(u*u+v*v-1);
      if(D<0||!A)continue;
      for(const t of [(-B-Math.sqrt(D))/A,(-B+Math.sqrt(D))/A])
        if(t>=0&&t<=1)special.push({kind:"point",point:[a[0]+t*dx,a[1]+t*dy],lines:[[a,b]],rim});
    }
  });
  const circles=rims.filter(shape=>shape.w===shape.h);
  for(const [index,first] of circles.entries())for(const other of circles.slice(index+1)){
    const dx=other.x-first.x,dy=other.y-first.y,d=Math.hypot(dx,dy);
    const r=first.w/2,s=other.w/2;
    if(!d||d>r+s||d<Math.abs(r-s))continue;
    const a=(r*r-s*s+d*d)/(2*d),h=Math.sqrt(Math.max(0,r*r-a*a));
    for(const sign of [-1,1])special.push({kind:"point",rim:first,point:[
      first.x+(a*dx-sign*h*dy)/d, first.y+(a*dy+sign*h*dx)/d
    ]});
  }
  const start=vertices.at(-1);
  if(start)for(const rim of rims){
    const u=2*(start[0]-rim.x)/rim.w,v=2*(start[1]-rim.y)/rim.h,r2=u*u+v*v;
    if(r2<=1)continue;
    for(const sign of [-1,1]){
      const t=sign*Math.sqrt(r2-1);
      const point:Point=[rim.x+rim.w*(u-t*v)/(2*r2),rim.y+rim.h*(v+t*u)/(2*r2)];
      special.push({kind:"point",point,rim,lines:[[start,point]]});
    }
  }
  let best: PolygonTarget | undefined;
  let radius = 9;
  for(const candidate of special){
    const d=distance(candidate.point);
    if(d<radius){best=candidate;radius=d}
  }
  for (const point of points) {
    const d = distance(point);
    if (d < radius) {
      best = {kind:"point", point};
      radius = d;
    }
  }
  if (best) return best;
  radius = 7;
  for (const [a,b] of segments) {
    const dx = b[0]-a[0], dy = b[1]-a[1];
    const t = ((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy);
    if (!(t > 0 && t < 1)) continue;
    const point: Point = [a[0]+dx*t,a[1]+dy*t];
    const d = distance(point);
    if (d < radius) {
      radius = d;
      best = {kind:"edge", point, lines:[[a,b]]};
    }
  }
  for (const rim of rims) {
    const dx = x-rim.x, dy = y-rim.y;
    const length = Math.hypot(2*dx/rim.w,2*dy/rim.h);
    if (!length) continue;
    const point: Point = [rim.x+dx/length,rim.y+dy/length];
    const d = distance(point);
    if (d < radius) {
      radius = d;
      best = {kind:"edge", point, rim};
    }
  }
  if (best) return best;

  const point: Point = [Math.round(x/grid)*grid,Math.round(y/grid)*grid];
  const lines: [Point,Point][] = [];
  const anchors: Point[] = [[0,0], ...(p.guides ?? []), ...vertices];
  for (const axis of [0,1] as const) {
    let gap = 6;
    for (const anchor of anchors) {
      const d = Math.abs(anchor[axis]-cursor[axis])*scale;
      if (d < gap) {
        gap = d;
        point[axis] = anchor[axis];
      }
    }
    if (gap < 6) lines.push(axis ? [[-w,point[1]],[w,point[1]]] : [[point[0],-h],[point[0],h]]);
  }
  return {kind:lines.length ? "guide" : "grid", point, lines};
}
