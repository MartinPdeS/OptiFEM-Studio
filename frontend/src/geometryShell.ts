import * as T from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import type { Vec } from "./solid";

export type Shell = { points: Vec[]; triangles: number[][]; light: boolean; opacity: number };

export class GeometryShell extends T.Group {
  readonly fill: T.ShaderMaterial;

  constructor({points, triangles, light, opacity}: Shell, emphasizeEdges=false) {
    super();
    // Finish drawing the scientific layers before writing any shell depth.
    this.renderOrder = 10;
    const geometry = new T.BufferGeometry();
    const positions = new Float32Array(triangles.length * 9);
    triangles.forEach((face, i) => {
      for (let j = 0; j < 3; j++) positions.set(points[face[j]], i * 9 + j * 3);
    });
    geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    // Only the nearest wall contributes tint, even through several solids.
    const wall = {transparent:true, polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1};
    const depth = new T.Mesh(geometry, new T.MeshBasicMaterial({...wall, colorWrite:false}));
    this.fill = new T.ShaderMaterial({
      ...wall, depthWrite:false, depthFunc:T.EqualDepth,
      uniforms:{ tint:{value:new T.Color(light ? 0x426585 : 0xb5d5ec)}, alpha:{value:opacity} },
      vertexShader:`
        varying float facing;
        void main(){
          facing = abs((normalMatrix * normal).z);
          gl_Position = projectionMatrix * (modelViewMatrix * vec4(position,1.0));
        }`,
      fragmentShader:`
        uniform vec3 tint;
        uniform float alpha;
        varying float facing;
        void main(){
          float rim = 1.0 - clamp(facing,0.0,1.0);
          gl_FragColor = vec4(tint, alpha * mix(0.25 + 0.6 * alpha, 1.0, rim * rim));
          #include <colorspace_fragment>
        }`
    });
    const surface = new T.Mesh(geometry, this.fill);
    surface.renderOrder = 1;
    this.add(depth, surface);
    const edges = new T.EdgesGeometry(geometry, 30);
    // Native WebGL lines stay one pixel wide and disappear after gallery downsampling.
    const wide = emphasizeEdges ? new LineSegmentsGeometry().fromEdgesGeometry(edges) : undefined;
    if (wide) edges.dispose();
    for (const hidden of [true,false]) {
      const style = {
        color: light ? 0x183a54 : 0xe0f3ff, transparent:true, depthWrite:false,
        opacity:hidden ? .18 : .86, depthFunc:hidden ? T.GreaterDepth : T.LessEqualDepth
      };
      const lines = wide
        ? new LineSegments2(wide, new LineMaterial({...style, linewidth:2.6, opacity:hidden ? .36 : .96}))
        : new T.LineSegments(edges, new T.LineBasicMaterial(style));
      lines.material.userData.featureEdge=lines.material.opacity;
      lines.renderOrder = hidden ? 2 : 3;
      this.add(lines);
    }
  }

  dispose() {
    this.removeFromParent();
    for (const object of this.children) {
      if (object instanceof T.Mesh || object instanceof T.LineSegments) {
        object.geometry.dispose();
        object.material.dispose();
      }
    }
  }
}
