import type { WebGLRenderer, Object3D, Mesh, ShaderMaterial } from "three";

/** Poll completed frames without stalling the GPU. Times cover all render passes. */
export function frameMeter(renderer: WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const pending: WebGLQuery[] = [];
  const stats = {
    cpuMs: 0,
    gpuMs: null as number | null,
    calls: 0,
    triangles: 0,
    geometryBytes: 0,
    textureBytes: 0,
    frames: 0,
  };
  let active: WebGLQuery | null = null,
    previous = true,
    start = 0;
  function discard() {
    for (const query of pending) gl.deleteQuery(query);
    pending.length = 0;
    stats.gpuMs = null;
  }
  return {
    stats,
    dispose: discard,
    begin() {
      previous = renderer.info.autoReset;
      renderer.info.autoReset = false;
      renderer.info.reset();
      start = performance.now();
      if (!ext) return;
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) discard();
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = pending.shift()!;
        stats.gpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(q);
      }
      if (pending.length < 6 && !gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
        active = gl.createQuery();
        if (active) gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
      }
    },
    end(scene: Object3D) {
      if (active) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        pending.push(active);
        active = null;
      }
      renderer.info.autoReset = previous;
      stats.cpuMs = performance.now() - start;
      stats.calls = renderer.info.render.calls;
      stats.triangles = renderer.info.render.triangles;
      stats.frames++;
      const seen = new Set<object>();
      stats.geometryBytes = stats.textureBytes = 0;
      scene.traverseVisible((obj) => {
        const mesh = obj as Mesh;
        if (!mesh.geometry) return;
        for (const a of [mesh.geometry.index, ...Object.values(mesh.geometry.attributes)]) {
          if (a && !seen.has(a.array)) {
            seen.add(a.array);
            stats.geometryBytes += a.array.byteLength;
          }
        }
        for (const u of Object.values((mesh.material as ShaderMaterial)?.uniforms ?? {})) {
          const data = u.value?.image?.data;
          if (data && !seen.has(data)) {
            seen.add(data);
            stats.textureBytes += data.byteLength;
          }
        }
      });
    },
  };
}
