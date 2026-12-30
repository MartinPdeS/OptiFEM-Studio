export type Delivery = { delivery: "full" | "metrics" | "preview"; previousMesh?: string; fields?: string[] };
export type Evidence = {
  passed: boolean;
  checks: Record<string, {value: number; limit: number; status: string}>;
  reason?: string;
  meshChecked?: boolean;
};
export type Profile = {
  mode: Delivery["delivery"];
  executionMs: number;
  reductionMs: number;
  packingMs: number;
  decodeMs: number;
  elapsedMs: number;
  bytes: number;
  elements: number;
  workerPeak?: number;
  reused: boolean;
  geometry?: string;
  shared?: boolean;
};

// Reconstruct ordinary arrays at the editor boundary for archive and renderer compatibility.
export function unpack(buffer: ArrayBuffer) {
  const size = Number(new DataView(buffer).getBigUint64(0, true));
  let offset = 8 + size;
  if (size % 8 || offset > buffer.byteLength) throw Error("Invalid solver frame header.");
  const {result, arrays} = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size)));
  for (const [path, key, shape] of arrays) {
    let source = result.view ?? result;
    for (const segment of path) {
      if (!Object.hasOwn(source, segment)) throw Error("Unknown result array.");
      source = source[segment];
    }
    const [rows, width = 1] = shape;
    if (!Object.hasOwn(source,key) || source[key] !== null || !Number.isSafeInteger(rows) ||
        !Number.isSafeInteger(width) || rows < 1 || width < 1 || rows * width > (buffer.byteLength-offset)/8)
      throw Error("Invalid result array shape.");
    const values = new Float64Array(buffer, offset, rows * width);
    source[key] = shape.length === 1 ? Array.from(values) :
      Array.from({length: rows}, (_,i) => Array.from(values.subarray(i*width, (i+1)*width)));
    offset += values.byteLength;
  }
  if (offset !== buffer.byteLength) throw Error("Unexpected solver frame length.");
  return result;
}

export type SampleEvidence = {
  verification: Evidence;
  profile: Profile;
  quality?: {minimum:number;histogram:number[]};
};
