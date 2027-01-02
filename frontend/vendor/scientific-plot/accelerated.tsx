import { useEffect, useState } from "react";

// Cache the raster per trace. Retain the SVG envelope for vector exports and fallback.
export function Accelerated({
  vertices,
  color,
  width,
  height,
  path,
  points,
  weight,
}: {
  vertices: Float32Array;
  color: string;
  width: number;
  height: number;
  path: string;
  points: boolean;
  weight: number;
}) {
  const [image, setImage] = useState("");
  useEffect(() => {
    setImage("");
    const canvas = document.createElement("canvas");
    canvas.width = width * 2;
    canvas.height = height * 2;
    const gl = canvas.getContext("webgl2", { antialias: true });
    if (!gl) return;
    const program = gl.createProgram();
    if (!program) return;
    try {
      for (const [type, body] of [
        [
          gl.VERTEX_SHADER,
          `layout(location=0) in vec2 a; void main(){gl_Position=vec4(a,0.,1.);gl_PointSize=${(
            weight * 2
          ).toFixed(1)};}`,
        ],
        [
          gl.FRAGMENT_SHADER,
          "precision mediump float; uniform vec3 ink; out vec4 c; void main(){c=vec4(ink,1.);}",
        ],
      ] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, "#version 300 es\n" + body);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return;
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const rgb = parseInt(color.slice(1), 16);
      gl.uniform3f(
        gl.getUniformLocation(program, "ink"),
        (rgb >> 16) / 255,
        ((rgb >> 8) & 255) / 255,
        (rgb & 255) / 255
      );
      let start = 0;
      for (let i = 0; i <= vertices.length; i += 2) {
        if (i < vertices.length && Number.isFinite(vertices[i]) && Number.isFinite(vertices[i + 1])) continue;
        if (i > start) gl.drawArrays(points ? gl.POINTS : gl.LINE_STRIP, start / 2, (i - start) / 2);
        start = i + 2;
      }
      if (!gl.isContextLost() && gl.getError() === gl.NO_ERROR) setImage(canvas.toDataURL());
    } finally {
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  }, [vertices, width, height, color, weight, points]);
  return (
    <>
      <path
        d={path}
        data-vector=""
        visibility={image ? "hidden" : "visible"}
        stroke={color}
        fill="none"
        strokeWidth={weight}
        strokeLinecap="round"
      />
      {image && (
        <image data-interactive="" data-renderer="webgl2" width={width} height={height} href={image} />
      )}
    </>
  );
}
