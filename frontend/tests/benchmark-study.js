async ({ side, samples, repeats }) => {
  const { checkpoint, savedView, matchingSamples } = repository;
  // Seed the previous database before the first call to the current repository.
  await new Promise((resolve, reject) => {
    const req = indexedDB.open("ofem-study-runs", 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore("runs", { keyPath: "id" }).add({id:"old", count:1, revision:1});
      db.createObjectStore("samples", { keyPath: ["id","index"] }).add({
        id:"old", index:0, sample:{ point:{index:0}, metrics:{peak:271} }
      });
      db.createObjectStore("views", { keyPath: ["id","index"] }).add({
        id:"old", index:0, data:{ fields:[{ values:[271] }] }
      });
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => { req.result.close(); resolve(); };
  });
  const pointKey = JSON.stringify({index:0});
  const priority = new Map([["old",1],["sweep",0]]);
  const old = await matchingSamples(pointKey, priority);
  if (old.length !== 1 || old[0].sample.metrics.peak !== 271 ||
      (await savedView("old",0)).fields[0].values[0] !== 271)
    throw Error("Version 2 checkpoint did not survive the index migration");
  const id = "sweep",
    geometry = "grid";
  const points = Array.from({ length: side ** 2 }, (_, i) => [i % side, Math.floor(i / side)]);
  const cells = [];
  for (let y = 0; y < side - 1; y++) {
    for (let x = 0; x < side - 1; x++) {
      const i = y * side + x;
      cells.push([i, i + 1, i + side], [i + 1, i + side + 1, i + side]);
    }
  }
  const run = { id, count: 0 };
  const started = performance.now();
  for (let index = 0; index < samples; index++) {
    run.count++;
    const values = points.map(([x, y]) => x + y + index);
    const data = { points, cells, profile: { geometry }, fields: [{ name: "Temperature", values }] };
    await checkpoint(run, [
      { id, index, sample: { point: { index }, metrics: { peak: values.at(-1) } }, data },
    ]);
  }
  const writeMs = performance.now() - started;
  const original = IDBObjectStore.prototype.get;
  let reads = 0;
  IDBObjectStore.prototype.get = function (key) {
    if (this.name === "views" && key[1] === geometry) reads++;
    return original.call(this, key);
  };
  const matches = await matchingSamples(pointKey, priority);
  if (matches.length !== 2 || matches[0].id !== id || matches[1].id !== "old")
    throw Error("Wrong sample priority");
  await checkpoint({id:"old",count:1,revision:1}, [], true);
  if ((await matchingSamples(pointKey, priority)).length !== 1 || await savedView("old",0))
    throw Error("Deleted readings or views survived");
  const timings = { uncached: [], cached: [] };
  const meshReads = { uncached: 0, cached: 0 };
  let firstMs;
  for (let trial = 0; trial < repeats; trial++) {
    for (const mode of trial % 2 ? ["cached", "uncached"] : ["uncached", "cached"]) {
      repository.clearMeshCache();
      reads = 0;
      let elapsed = 0;
      for (let i = 0; i < samples; i++) {
        if (mode === "uncached") repository.clearMeshCache();
        const t = performance.now();
        const data = await savedView(id, i);
        const ms = performance.now() - t;
        firstMs ??= ms;
        elapsed += ms;
        const values = data.fields[0].values;
        if (
          data.points.length !== points.length ||
          data.cells.length !== cells.length ||
          values.length !== points.length ||
          values.some((v, j) => v !== points[j][0] + points[j][1] + i) ||
          data.points.some((p, j) => p[0] !== points[j][0] || p[1] !== points[j][1]) ||
          data.cells.some((c, j) => c.some((v, k) => v !== cells[j][k]))
        )
          throw Error("Playback changed data");
      }
      timings[mode].push(elapsed);
      meshReads[mode] += reads;
    }
  }
  const result = { writeMs, firstMs, nodes: points.length, triangles: cells.length };
  for (const [mode, times] of Object.entries(timings)) {
    times.sort((a, b) => a - b);
    const mid = Math.floor(times.length / 2);
    result[mode] = {
      meshReads: meshReads[mode],
      medianMs: (times[mid] + times[times.length - 1 - mid]) / 2,
      minMs: times[0],
      maxMs: times.at(-1),
    };
  }
  return result;
};
