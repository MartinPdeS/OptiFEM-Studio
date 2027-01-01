import {
  BoxGeometry, LatheGeometry,
  BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Plane,
  Shape,
  ShapeUtils,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import type { Body } from "./solid";

// Split design faces, never the solver's tetrahedra. Each polygon remains
// convex, with the original vertex normals carried through every cut.
type Vertex = { at: Vector3; normal: Vector3 };
type Face = { source: Body; plane: Plane; vertices: Vertex[] };
type Coplanar = "front" | "back" | "aligned" | "opposed";

const cylinderSides = 80;

// Coplanar material inserts own the covered part of each display cap. Keep
// the original cylinder side wall and its normals, and triangulate only the
// exposed cap. Work in the parent frame so ray hits and pixels agree.
function cylinderWithInserts(base: Body, later: Body[]) {
  const radius = base.size[0] / 2, height = base.size[2];
  const geometry = new CylinderGeometry(radius, radius, height, cylinderSides).rotateX(Math.PI / 2);
  if (!later.length) return geometry;
  const tolerance = 1e-9 * Math.max(radius, height);
  const candidates = later.filter(s => s.kind === "cylinder" &&
    Math.hypot(s.center[0]-base.center[0], s.center[1]-base.center[1]) + s.size[0]/2
      < radius * Math.cos(Math.PI/cylinderSides) - tolerance)
    .sort((a,b) => b.size[0]-a.size[0]);
  if (!candidates.length) return geometry;
  const positions = Array.from(geometry.getAttribute("position").array);
  const normals = Array.from(geometry.getAttribute("normal").array);
  const original = geometry.index!.array;
  const indices = Array.from(original.slice(0,geometry.groups[0].count));
  const rotation = -(base.angle ?? 0)*Math.PI/180;
  const origin = new Vector2();
  for (const sign of [1,-1]) {
    const z=sign*height/2;
    const inserts: Body[]=[];
    for(const child of candidates) {
      if(Math.abs(child.center[2]+sign*child.size[2]/2-base.center[2]-z)>tolerance) continue;
      // Only disjoint holes are valid. A contained grandchild is handled
      // by the child's cap. Partial overlaps use material depth priority.
      if(inserts.every(other=>Math.hypot(other.center[0]-child.center[0],other.center[1]-child.center[1])
          > (other.size[0]+child.size[0])/2+tolerance)) inserts.push(child);
    }
    const group=geometry.groups[sign>0 ? 1 : 2];
    if(!inserts.length){
      indices.push(...original.slice(group.start,group.start+group.count));
      continue;
    }
    const rings=[base,...inserts].map(s=>{
      const center=new Vector2(s.center[0]-base.center[0],s.center[1]-base.center[1]).rotateAround(origin,rotation);
      return Array.from({length:cylinderSides},(_,i)=>{
        const angle=i*2*Math.PI/cylinderSides;
        return new Vector2(Math.sin(angle),-Math.cos(angle)).multiplyScalar(s.size[0]/2)
          .rotateAround(origin,rotation+(s.angle??0)*Math.PI/180).add(center);
      });
    });
    const first=positions.length/3;
    const faces=ShapeUtils.triangulateShape(rings[0],rings.slice(1));
    for(const ring of rings)for(const v of ring){
      positions.push(v.x,v.y,z);
      normals.push(0,0,sign);
    }
    for(const [a,b,c] of faces) indices.push(first+a,first+(sign>0?b:c),first+(sign>0?c:b));
  }
  geometry.clearGroups();
  geometry.deleteAttribute("uv");
  geometry.setIndex(indices);
  geometry.setAttribute("position",new Float32BufferAttribute(positions,3));
  geometry.setAttribute("normal",new Float32BufferAttribute(normals,3));
  return geometry;
}

function primitive(body: Body, compound = false) {
  const [x, y, z] = body.size;
  if (body.kind === "sphere") return new SphereGeometry(x / 2, compound ? 40 : 80, compound ? 24 : 48);
  if (body.kind === "cylinder") return new CylinderGeometry(x / 2, x / 2, z, cylinderSides).rotateX(Math.PI / 2);
  if(body.revolved){
    const points=body.points.map(([u,v])=>new Vector2((u+.5)*x/2,v*z));
    const winding=points.reduce((sum,p,i)=>sum+p.cross(points[(i+1)%points.length]),0);
    if(winding<0) points.reverse();
    return new LatheGeometry([...points,points[0]],compound?36:96).rotateX(Math.PI/2);
  }
  if (body.kind === "extrusion")
    return new ExtrudeGeometry(new Shape(body.points.map(([u, v]) => new Vector2(u * x, v * y))), {
      depth: z,
      bevelEnabled: false,
    }).translate(0, 0, -z / 2);
  return new BoxGeometry(x, y, z);
}

function faces(body: Body, origin: Body): Face[] {
  const geometry = primitive(body, true)
    .rotateZ(((body.angle ?? 0) * Math.PI) / 180)
    .translate(body.center[0] - origin.center[0], body.center[1] - origin.center[1], body.center[2] - origin.center[2])
    .rotateZ(-((origin.angle ?? 0) * Math.PI) / 180);
  const position = geometry.getAttribute("position"),
    normal = geometry.getAttribute("normal");
  const result: Face[] = [];
  for (let i = 0; i < (geometry.index?.count ?? position.count); i += 3) {
    const vertices = [i, i + 1, i + 2].map((j) => {
      const index = geometry.index?.getX(j) ?? j;
      return {
        at: new Vector3().fromBufferAttribute(position, index),
        normal: new Vector3().fromBufferAttribute(normal, index),
      };
    });
    const plane = new Plane().setFromCoplanarPoints(vertices[0].at, vertices[1].at, vertices[2].at);
    if (plane.normal.lengthSq()) result.push({ source: body, plane, vertices });
  }
  geometry.dispose();
  return result;
}

function partition(faces: Face[], plane: Plane, tolerance: number, coplanar?: Coplanar) {
  const front: Face[] = [],
    back: Face[] = [];
  for (const face of faces) {
    const points = face.vertices;
    const distances = points.map((v) => plane.distanceToPoint(v.at));
    const positive = distances.some((d) => d > tolerance),
      negative = distances.some((d) => d < -tolerance);
    if (!positive && !negative) {
      if (!coplanar) continue;
      const aligned = plane.normal.dot(face.plane.normal) > 0;
      const outside =
        coplanar === "front" || (coplanar === "aligned" && aligned) || (coplanar === "opposed" && !aligned);
      (outside ? front : back).push(face);
    } else if (!positive) back.push(face);
    else if (!negative) front.push(face);
    else {
      const a: Vertex[] = [],
        b: Vertex[] = [];
      points.forEach((v, i) => {
        const j = (i + 1) % points.length,
          d = distances[i],
          next = distances[j];
        if (d >= -tolerance) a.push(v);
        if (d <= tolerance) b.push(v);
        if ((d > tolerance && next < -tolerance) || (d < -tolerance && next > tolerance)) {
          const t = d / (d - next);
          const cut = {
            at: v.at.clone().lerp(points[j].at, t),
            normal: v.normal.clone().lerp(points[j].normal, t).normalize(),
          };
          a.push(cut);
          b.push(cut);
        }
      });
      front.push({ ...face, vertices: a });
      back.push({ ...face, vertices: b });
    }
  }
  return { front, back };
}

// At a leaf the positive half-space faces out of the solid. Build only
// branches that contain candidate faces, including for nonconvex tools.
function clip(input: Face[], boundary: Face[], inside: boolean, coplanar: Coplanar, epsilon: number, convex: boolean) {
  const output: Face[] = [];
  // A convex primitive is the intersection of its inward half-spaces.
  // Avoid repeatedly splitting thousands of sphere faces against each other.
  if (convex) {
    let remaining = input;
    for (const { plane } of boundary) {
      if (!remaining.length) break;
      const { front, back } = partition(remaining, plane, epsilon, coplanar);
      if (!inside) for (const face of front) output.push(face);
      remaining = back;
    }
    return inside ? remaining : output;
  }
  const stack = [{ input, boundary }];
  while (stack.length) {
    const task = stack.pop()!;
    if (!task.input.length) continue;
    if (!task.boundary.length) {
      if (!inside) for (const face of task.input) output.push(face);
      continue;
    }
    const plane = task.boundary[0].plane;
    const candidates = partition(task.input, plane, epsilon, coplanar);
    if (!candidates.front.length && !candidates.back.length) continue;
    const rest = partition(task.boundary.slice(1), plane, epsilon);
    for (const side of ["front", "back"] as const) {
      if (!candidates[side].length) continue;
      if (rest[side].length) stack.push({ input: candidates[side], boundary: rest[side] });
      else if (inside === (side === "back")) for (const face of candidates[side]) output.push(face);
    }
  }
  return output;
}

export function designSolid(base: Body, tools: Body[], later: Body[] = []) {
  if (base.kind === "cylinder" && !tools.length && later.length) return cylinderWithInserts(base, later);
  if (!tools.length) return primitive(base);
  const epsilon = Math.max(...base.size) * 2e-7;
  let shell = faces(base, base);
  let convex = base.kind !== "extrusion";
  for (const tool of tools) {
    const cutter = faces(tool, base);
    const subtract = tool.op === "subtract",
      intersect = tool.op === "intersect";
    // A shared plane belongs to at most one side. Opposing faces at a
    // touching union disappear, while a tangential subtraction leaves them.
    const retained = clip(
      shell,
      cutter,
      intersect,
      intersect || subtract ? "opposed" : "aligned",
      epsilon,
      tool.kind !== "extrusion",
    );
    const inserted = clip(
      cutter,
      shell,
      intersect || subtract,
      intersect || subtract ? "front" : "back",
      epsilon,
      convex,
    );
    convex = convex && intersect && tool.kind !== "extrusion";
    if (subtract)
      for (const face of inserted) {
        face.plane = face.plane.clone().negate();
        face.vertices = face.vertices
          .slice()
          .reverse()
          .map((v) => ({ at: v.at, normal: v.normal.clone().negate() }));
      }
    shell = retained.concat(inserted);
  }
  // Raycaster faceIndex follows the output triangle order, including split faces.
  const sources: Body[] = [];
  const positions: number[] = [],
    normals: number[] = [];
  for (const face of shell) {
    const vertices = face.vertices;
    for (let i = 2; i < vertices.length; i++) {
      sources.push(face.source);
      for (const vertex of [vertices[0], vertices[i - 1], vertices[i]]) {
        positions.push(...vertex.at.toArray());
        normals.push(...vertex.normal.toArray());
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.userData.faceSources = sources;
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return geometry;
}
