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
