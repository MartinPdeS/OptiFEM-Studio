import * as T from "three";
import { palettes, type Palette } from "./fieldScale";

// Interpolate physical values before applying the color transform. Scaling in
// double precision preserves small contrasts on top of a large DC offset.
export class FieldRaster {
  private renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  private geometry = new T.BufferGeometry();
  private camera = new T.Camera();
  private texture = new T.DataTexture();
  private material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ramp: { value: this.texture }, ratio: { value: 0 }, compression:{value:new T.Vector2()} },
    vertexShader: `
      varying float scalar;
      void main() {
        scalar = position.z;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      varying float scalar;
      uniform sampler2D ramp;
      uniform float ratio;
      uniform vec2 compression;
      void main() {
        float t = clamp(scalar,0.,1.);
        if (ratio>1.) t = log(1.+t*(ratio-1.))/log(ratio);
        if(compression.y>compression.x) {
          float base=asinh(compression.x);
          t=(asinh(mix(compression.x,compression.y,t))-base)/(asinh(compression.y)-base);
        }
        float n = float(textureSize(ramp,0).x);
        gl_FragColor = texture2D(ramp,vec2((t*(n-1.)+.5)/n,.5));
      }`,
  });
  private mesh = new T.Mesh(this.geometry, this.material);
  private palette?: Palette;
  draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    points: number[][],
    cells: number[][],
    samples: number[][],
    palette: Palette,
    low: number,
    high: number,
    log: boolean,
    factor?:number,
  ) {
    if(this.renderer.domElement.width!==ctx.canvas.width || this.renderer.domElement.height!==ctx.canvas.height)
      this.renderer.setSize(ctx.canvas.width, ctx.canvas.height, false);
    if (palette !== this.palette) {
      this.texture.dispose();
      const colors = palettes[palette];
      this.texture = new T.DataTexture(
        Uint8Array.from(colors.flatMap((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255))),
        colors.length,
        1,
      );
      this.texture.minFilter = this.texture.magFilter = T.LinearFilter;
      this.texture.needsUpdate = true;
      this.material.uniforms.ramp.value = this.texture;
      this.palette = palette;
    }
    this.material.uniforms.compression.value.set(factor?low/factor:0,factor?high/factor:0);
    const floor = log ? Math.max(low, high * 1e-6) : low;
    this.material.uniforms.ratio.value = log && floor > 0 ? high / floor : 0;
    let attr = this.geometry.getAttribute("position");
    if (!attr || attr.count !== cells.length * 3) {
      this.geometry.dispose();
      attr = new T.BufferAttribute(new Float32Array(cells.length * 9), 3);
      this.geometry.setAttribute("position", attr);
    }
    cells.forEach((tri, i) =>
      tri.forEach((node, j) => {
        const [x, y] = points[node];
        attr.setXYZ(
          3 * i + j,
          (2 * x) / width - 1,
          1 - (2 * y) / height,
          high > floor ? (samples[i][j] - floor) / (high - floor) : 0.5,
        );
      }),
    );
    attr.needsUpdate = true;
    this.mesh.frustumCulled = false;
    this.renderer.render(this.mesh, this.camera);
    ctx.drawImage(this.renderer.domElement, 0, 0, width, height);
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
