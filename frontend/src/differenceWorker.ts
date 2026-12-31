import { subtract, type Pair } from "./fieldDifference";

self.onmessage = ({ data }: MessageEvent<Pair>) => self.postMessage(subtract(data));
