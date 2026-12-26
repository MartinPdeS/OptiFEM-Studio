import { parse, type Project } from "./model";
import type { LocalCopy } from "./home";
import { prepare } from "./project3";
import { parseVolume, type Volume } from "./solid";

const key = "ofem-volume";

export function recoverVolume() {
  for (const store of ["sessionStorage", "localStorage"] as const) {
    try {
      const source = window[store].getItem(key);
      if (source) return prepare(parseVolume(JSON.parse(source)));
    } catch {
      // A damaged or inaccessible tab copy must not hide a valid browser copy.
    }
  }
}

export function saveDraft(model: Volume, edited: boolean) {
  const snapshot = JSON.stringify(model);
  const stores = edited ? ["sessionStorage", "localStorage"] as const : ["sessionStorage"] as const;
  const failures: string[] = [];
  for (const store of stores) {
    try {
      window[store].setItem(key, snapshot);
    } catch {
      failures.push(store);
    }
  }
  return failures;
}

// Validate each record independently so a damaged entry cannot hide its siblings.
export function readDrawings(source: string | null, library: true): LocalCopy[];
export function readDrawings(source: string | null, library: false): Project[];
export function readDrawings(source: string | null, library: boolean) {
  const values = JSON.parse(source ?? "[]");
  if (!Array.isArray(values)) throw Error("Invalid drawing collection.");
  const valid = [];
  for (const entry of values) {
    try {
      if (library) {
        if (typeof entry.id !== "string" || !Number.isFinite(entry.date)) continue;
        valid.push({...entry, model: parse(entry.model)});
      } else valid.push(parse(entry));
    } catch {
      continue;
    }
  }
  return valid;
}

// Keep an exact, recoverable snapshot before replacing a partially readable collection.
// If even the backup fails, leave the original key untouched.
export function writeDrawings(store: Storage, key: "studio-copies" | "recovery", entries: LocalCopy[] | Project[]) {
  const previous = store.getItem(key);
  let damaged = false;
  if (previous !== null) {
    try {
      const loaded = key === "recovery" ? readDrawings(previous, false) : readDrawings(previous, true);
      damaged = loaded.length !== JSON.parse(previous).length;
    } catch {
      damaged = true;
    }
    if (damaged) store.setItem(key + "-unreadable-" + crypto.randomUUID(), previous);
  }
  store.setItem(key, JSON.stringify(entries));
  return damaged;
}
