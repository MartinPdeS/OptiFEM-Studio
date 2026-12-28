import { useLayoutEffect, useRef } from "react";
import { Matrix4, Vector3 } from "three";
import type { Pose, StudioCamera } from "../vendor/scientific-renderer";
// Follow the renderer directly so orbiting never rerenders the editor.
export function OrientationAxes({ rig }: { rig: StudioCamera }) {
  const axes = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const groups = axes.current!.querySelectorAll("g");
    const matrix = new Matrix4();
    const eye = new Vector3(), center = new Vector3(), up = new Vector3();
    function draw(pose: Pose) {
      const basis = matrix.lookAt(eye.copy(pose.eye), center.copy(pose.center), up.copy(pose.up)).elements;
      groups.forEach((group, i) => {
        const x = basis[i], y = -basis[4 + i];
        group.setAttribute("visibility", Math.hypot(x, y) < 0.25 ? "hidden" : "visible");
        group.children[0].setAttribute("x2", String(27 * x));
        group.children[0].setAttribute("y2", String(27 * y));
        group.children[1].setAttribute("transform", `translate(${38 * x} ${38 * y})`);
      });
    }
    draw(rig.pose);
    return rig.subscribe(draw);
  }, [rig]);
  return <svg ref={axes} className="orientation-axes" viewBox="-45 -45 90 90" aria-hidden="true">
    {["X", "Y", "Z"].map((axis, i) => <g key={axis} color={["#f0747e","#35c79c","#629fff"][i]} fill="currentColor">
      <line stroke="currentColor" strokeWidth="1.6"/>
      <text textAnchor="middle" dominantBaseline="central">{axis}</text>
    </g>)}
    <circle r="3" fill="var(--mute)"/>
  </svg>;
}
