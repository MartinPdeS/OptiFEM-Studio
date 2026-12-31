import type { Run } from "./studyRunTypes";
import type { Sample } from "./studyAlgorithms";
import type { StudyData } from "./studyStorage";

export type Entry = { id: string; index: number; sample: Sample; data?: StudyData };

// Coordinates and connectivity are immutable across samples with the same
// delivery fingerprint. Fields, labels and solver evidence are always read anew.
type Mesh = Pick<StudyData, "points" | "cells">;
const meshes = new Map<string, { mesh: Mesh; bytes: number }>();
const maxBytes = 16 * 1024 * 1024;
let meshBytes = 0;

export function clearMeshCache() {
  meshes.clear();
  meshBytes = 0;
}

let opening: Promise<IDBDatabase> | undefined;
async function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("ofem-study-runs", 3);
    req.onupgradeneeded = (event) => {
      if (event.oldVersion < 2) req.result.createObjectStore("views", { keyPath: ["id", "index"] });
      if (!event.oldVersion) {
        req.result.createObjectStore("runs", { keyPath: "id" });
        req.result.createObjectStore("samples", { keyPath: ["id", "index"] });
      }
      const samples = req.transaction!.objectStore("samples");
      samples.createIndex("coordinates", "coordinates");
      // Backfill readings only. Field arrays live in a different store.
      const scan = samples.openCursor();
      scan.onsuccess = () => {
        const row = scan.result;
        if (!row) return;
        const entry = row.value;
        row.update({ ...entry, coordinates: JSON.stringify(entry.sample.point) });
        row.continue();
      };
    };
    req.onerror = () => {
      opening = undefined;
      reject(req.error);
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        opening = undefined;
        clearMeshCache();
      };
      resolve(req.result);
    };
  }));
}
export async function runs(): Promise<Run[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("runs").objectStore("runs").getAll();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result.sort((a, b) => b.started - a.started));
  });
}
const sampleRange = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
export async function readings(id: string): Promise<Sample[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = db.transaction("samples").objectStore("samples").getAll(sampleRange(id));
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result.map((r: Entry) => r.sample));
  });
}

// Inspect only keys for unrelated studies, even when many sweeps share a point.
export async function matchingSamples(coordinates: string, priority: Map<string, number>): Promise<Entry[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("samples");
    const samples = tx.objectStore("samples");
    const request = samples.index("coordinates").getAllKeys(coordinates);
    const hits: Entry[] = [];
    request.onsuccess = () => {
      for (const key of request.result as [string, number][]) {
        if (!priority.has(key[0])) continue;
        const match = samples.get(key);
        match.onsuccess = () => hits.push(match.result);
      }
    };
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(hits.sort((a,b) => priority.get(a.id)! - priority.get(b.id)!));
  });
}

export async function savedView(id: string, index: number): Promise<StudyData | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const views = db.transaction("views").objectStore("views");
    const req = views.get([id, index]);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const row = req.result;
      if (!row?.geometry) return resolve(row?.data);
      const key = JSON.stringify([id, row.geometry]);
      const cached = meshes.get(key);
      if (cached) {
        meshes.delete(key);
        meshes.set(key, cached);
        return resolve({ ...row.data, ...cached.mesh });
      }
      const request = views.get([id, row.geometry]);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const mesh: Mesh | undefined = request.result?.mesh;
        if (!mesh) return resolve(undefined);
        // Budget numeric payload only. The browser also owns array metadata.
        const { points, cells } = mesh;
        const bytes = 8 * (points.length * (points[0]?.length ?? 0) + cells.length * (cells[0]?.length ?? 0));
        if (bytes <= maxBytes && !meshes.has(key)) {
          for (const [old, entry] of meshes) {
            if (meshes.size < 4 && meshBytes + bytes <= maxBytes) break;
            meshes.delete(old);
            meshBytes -= entry.bytes;
          }
          meshes.set(key, { mesh, bytes });
          meshBytes += bytes;
        }
        resolve({ ...row.data, ...mesh });
      };
    };
  });
}

// An explicit recovery solve replaces a missing view, never the numerical readings.
export async function writeRecoveredView(run: Run, index: number, data: StudyData) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["runs", "views"], "readwrite");
    const req = tx.objectStore("runs").get(run.id);
    req.onsuccess = () => {
      if (!req.result || req.result.revision !== run.revision || index >= req.result.count) {
        tx.abort();
        return;
      }
      tx.objectStore("views").put({ id: run.id, index, data });
    };
    tx.oncomplete = () => {
      resolve();
    };
    tx.onabort = () => reject(tx.error ?? new Changed());
  });
}

export class Changed extends Error {
  constructor() {
    super("This checkpoint changed or was deleted. Select the latest run in Runs.");
  }
}
export async function checkpoint(run: Run, entries: Entry[], remove = false) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["runs", "samples", "views"], "readwrite");
    const records = tx.objectStore("runs"),
      samples = tx.objectStore("samples");
    const read = records.get(run.id);
    let stale = false;
    const revision = (run.revision ?? 0) + 1;
    read.onsuccess = () => {
      const current: Run | undefined = read.result;
      if (
        current
          ? (current.revision ?? 0) !== run.revision || current.count !== run.count - entries.length
          : run.revision !== undefined || remove || run.count !== entries.length
      ) {
        stale = true;
        tx.abort();
        return;
      }
      if (remove) {
        records.delete(run.id);
        samples.delete(sampleRange(run.id));
        // Numeric sample keys and string geometry keys share this run prefix.
        tx.objectStore("views").delete(IDBKeyRange.bound([run.id], [run.id, []]));
      } else {
        records.put({ ...run, revision });
        const pending = new Set<string>();
        for (const { id, index, sample, data } of entries) {
          samples.add({ id, index, sample, coordinates: JSON.stringify(sample.point) });
          if (!data) continue;
          const views = tx.objectStore("views");
          const geometry = data.profile?.geometry;
          if (geometry) {
            const { points, cells, ...attributes } = data;
            views.put({ id, index, geometry, data: attributes });
            if (pending.has(geometry)) continue;
            pending.add(geometry);
            const present = views.getKey([id, geometry]);
            present.onsuccess = () => {
              if (present.result === undefined) views.put({ id, index: geometry, mesh: { points, cells } });
            };
          } else views.put({ id, index, data });
        }
      }
    };
    tx.oncomplete = () => {
      if (remove) clearMeshCache();
      else run.revision = revision;
      resolve();
    };
    tx.onabort = () => reject(stale ? new Changed() : tx.error);
  });
}
