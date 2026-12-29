import {ViewAxes, projectAxes} from "../vendor/scientific-studio/components";
import { useLayoutEffect, useRef } from "react";
import { Matrix4, Vector3 } from "three";
import type { Pose, StudioCamera } from "../vendor/scientific-renderer";
// Follow the renderer directly so orbiting never rerenders the editor.
export function OrientationAxes({ rig }: { rig: StudioCamera }) {
  const axes = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const matrix = new Matrix4();
    const eye = new Vector3(), center = new Vector3(), up = new Vector3();
    function draw(pose: Pose) {
      const basis = matrix.lookAt(eye.copy(pose.eye), center.copy(pose.center), up.copy(pose.up)).elements;
      projectAxes(axes.current!,[basis[0],basis[1],basis[2]],[-basis[4],-basis[5],-basis[6]]);
    }
    draw(rig.pose);
    return rig.subscribe(draw);
  }, [rig]);
  return <ViewAxes axes={axes} focus={axis=>rig.focus(axis.toLowerCase())}/>;
}
