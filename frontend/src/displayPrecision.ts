import { useSyncExternalStore } from "react";

const key = "studio.significantDigits";
export const precisions = [3, 4, 5, 6, 8];
let digits = Number(localStorage.getItem(key));
if (!precisions.includes(digits)) digits = 5;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function usePrecision() {
  return useSyncExternalStore(subscribe, () => digits);
}

export function setPrecision(value: number) {
  if (!precisions.includes(value)) return;
  digits = value;
  localStorage.setItem(key, String(value));
  listeners.forEach(listener => listener());
}
