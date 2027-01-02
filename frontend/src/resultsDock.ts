import {createContext, useContext} from "react";

export type Slot = "reset" | "studio" | "motion" | "field" | "overlays" | "overview" | "verdict" | "display" | "playback" | "plane" | "appearance" | "layers" | "measureTools" | "measure" | "compare" | "export";
export type Targets = Partial<Record<Slot, HTMLElement | null>>;
export const Dock = createContext<{targets:Targets; register:(key:Slot,node:HTMLElement|null)=>void}|null>(null);

export function useResultsDock() { return !!useContext(Dock); }
