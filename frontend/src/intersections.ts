import { ShapeUtils, Vector2 } from "three";
import type { Project, Shape } from "./model";
import type { Body, Volume } from "./solid";

// A layer occupies a polygonal footprint or a disk over a Z interval.
// Split concave profiles only once per edit. Touching interfaces are valid.
function footprint(part: Shape | Body) {
  const [x,y,z] = "center" in part ? part.center : [part.x,part.y,0];
  const [w,h,d] = "size" in part ? part.size : [part.w,part.h,1];
  const center = new Vector2(x,y);
  const angle = "angle" in part ? (part.angle ?? 0)*Math.PI/180 : 0;
  const sphere = part.kind==="sphere";
  const round = sphere || part.kind==="cylinder" || part.kind==="circle";
  const profile = part.kind==="polygon" || part.kind==="extrusion";
  // Inscribed approximation avoids reporting spurious overlaps at tangencies.
  const outline = round ? [] : profile ? part.points : part.kind==="ellipse"
    ? Array.from({length:48},(_,i)=>[Math.cos(i*Math.PI/24)/2, Math.sin(i*Math.PI/24)/2])
    : [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  const points = outline.map(([u,v])=>new Vector2(x+u*w,y+v*h).rotateAround(center,angle));
  const pieces = profile ? ShapeUtils.triangulateShape(points,[]).map(face=>face.map(i=>points[i])) : [points];
  return {center,z,half:d/2,sphere,radius:round?w/2:0,pieces,extent:Math.hypot(w,h)/2,
    // A later inclusion entirely inside its host is common in layered models.
    box:part.kind==="rectangle" || part.kind==="box",angle,w,h,points};
}

type Part = ReturnType<typeof footprint>;
function intersects(a:Part,b:Part) {
  const dz=Math.abs(a.z-b.z);
  const distance=a.center.distanceTo(b.center);
  const tolerance=1e-10*Math.min(a.extent,b.extent);
  if(dz>=a.half+b.half-tolerance || distance>=a.extent+b.extent) return false;
  if(a.sphere && b.sphere) return Math.hypot(distance,dz)<a.radius+b.radius-tolerance;
  const ball=a.sphere?a:b.sphere?b:null;
  const radius=ball ? Math.sqrt(Math.max(0,ball.radius**2-Math.max(0,dz-(ball===a?b:a).half)**2)) :
    a.radius || b.radius;
  if(a.radius && b.radius) return distance<(ball ? radius+(a.sphere?b.radius:a.radius) : a.radius+b.radius)-tolerance;
  const disk=a.radius?a:b;
  return a.pieces.some(left=>b.pieces.some(right=>{
    // Separating axes are edge normals plus the closest vertex direction for a disk.
    const axes:Vector2[]=[];
    for(const vertices of [left,right]) {
      for(let i=0;i<vertices.length;i++){
        const edge=vertices[i].clone().sub(vertices[(i+1)%vertices.length]);
        if(edge.lengthSq()) axes.push(new Vector2(-edge.y,edge.x).normalize());
        if(radius && !vertices[i].equals(disk.center)) axes.push(vertices[i].clone().sub(disk.center).normalize());
      }
    }
    return axes.every(axis=>{
      const c=disk.center.dot(axis);
      const project=(points:Vector2[])=>points.length?points.map(v=>axis.dot(v)):[c-radius,c+radius];
      const u=project(left),v=project(right);
      return Math.max(...u)>Math.min(...v)+tolerance && Math.max(...v)>Math.min(...u)+tolerance;
    });
  }));
}

export function layerIntersections(model:Project|Volume) {
  const overlaps:{item:number;message:string;nested:boolean}[]=[];
  const shapes=model.items.map((part,i)=>{
    // A subsequent Boolean changes this layer. Its seed alone cannot establish overlap.
    const next=model.items[i+1];
    if(part.op!=="layer" || (next && next.op!=="layer") ||
       ("revolved" in part && part.revolved) || ("edgeFeature" in part && part.edgeFeature)) return;
    return footprint(part);
  });
  shapes.forEach((shape,item)=>{
    if(!shape) return;
    for(let i=0;i<item;i++){
      const other=shapes[i];
      if(other && intersects(other,shape)){
        const dz=Math.abs(other.z-shape.z);
        const insideZ=dz+shape.half<=other.half;
        const margin=shape.radius;
        const outline=margin ? [shape.center] : shape.points;
        const nested=insideZ && outline.every(point=>{
          const offset=point.clone().sub(other.center);
          if (other.box) {
            offset.rotateAround(new Vector2(),-other.angle);
            return Math.abs(offset.x)+margin<other.w/2 && Math.abs(offset.y)+margin<other.h/2;
          }
          if (other.sphere) return Math.hypot(offset.length(),dz+(shape.sphere?0:shape.half))+margin<other.radius;
          return other.radius>0 && offset.length()+margin<other.radius;
        });
        overlaps.push({item,nested,message:model.items[item].name+" overlaps "+model.items[i].name+
          ". Check the layer order or separate the regions if this is unintended."});
        if (!nested) break;
      }
    }
  });
  return overlaps;
}
