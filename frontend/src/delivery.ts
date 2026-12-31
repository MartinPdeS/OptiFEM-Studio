export type Delivery = { delivery: "full" | "metrics" | "preview"; previousMesh?: string; fields?: string[] };
export type Evidence = {
  passed: boolean;
  checks: Record<string, { value: number; limit: number; status: string }>;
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

// Buffers are aligned to 8 bytes and may end in the middle of any row.
// Materialize rows as they arrive, without retaining a second full frame.
type Descriptor = [(string | number)[], string | number, number[], "u32"?];
export class ResultStream {
  readonly size: number;
  readonly profile: Profile;
  received = 0;
  private metadata?: Uint8Array;
  private metaBytes = 0;
  private result: any;
  private arrays: Descriptor[] = [];
  private index = 0;
  private written = 0;
  private target: any[] = [];
  constructor(header: { binary: number; profile: Profile }) {
    if (!Number.isSafeInteger(header.binary) || header.binary < 8 || header.binary % 8)
      throw Error("Invalid solver frame size.");
    this.size = header.binary;
    this.profile = header.profile;
  }
  receive(buffer: ArrayBuffer) {
    if (
      !(buffer instanceof ArrayBuffer) ||
      !buffer.byteLength ||
      buffer.byteLength % 8 ||
      this.received + buffer.byteLength > this.size
    )
      throw Error("Invalid solver frame block.");
    let offset = 0;
    this.received += buffer.byteLength;
    if (!this.metadata && !this.result) {
      const size = Number(new DataView(buffer).getBigUint64(0, true));
      if (!size || size % 8 || size > this.size - 8) throw Error("Invalid solver frame header.");
      this.metadata = new Uint8Array(size);
      offset = 8;
    }
    if (this.metadata) {
      const count = Math.min(this.metadata.length - this.metaBytes, buffer.byteLength - offset);
      this.metadata.set(new Uint8Array(buffer, offset, count), this.metaBytes);
      this.metaBytes += count;
      offset += count;
      if (this.metaBytes === this.metadata.length) {
        const header = JSON.parse(new TextDecoder().decode(this.metadata));
        this.result = header.result;
        this.arrays = header.arrays;
        this.metadata = undefined;
      }
    }
    while (offset < buffer.byteLength) {
      const descriptor = this.arrays[this.index];
      if (!descriptor) throw Error("Unexpected solver data.");
      const [path, key, shape, type] = descriptor;
      const [rows, width = 1] = shape;
      const bytes = type === "u32" ? 4 : 8;
      if (!this.written) {
        let source = this.result.view ?? this.result;
        for (const segment of path) {
          if (!Object.hasOwn(source, segment)) throw Error("Unknown result array.");
          source = source[segment];
        }
        if (
          !Object.hasOwn(source, key) ||
          source[key] !== null ||
          !Number.isSafeInteger(rows) ||
          !Number.isSafeInteger(width) ||
          rows < 1 ||
          width < 1 ||
          shape.length > 2 ||
          rows * width * bytes > this.size - this.received + buffer.byteLength - offset
        )
          throw Error("Invalid result array shape.");
        this.target = source[key] = [];
      }
      const count = Math.min((buffer.byteLength - offset) / bytes, rows * width - this.written);
      const values =
        type === "u32" ? new Uint32Array(buffer, offset, count) : new Float64Array(buffer, offset, count);
      if (shape.length === 1) {
        for (const value of values) this.target.push(value);
      } else {
        for (let i = 0; i < values.length; i++) {
          if ((this.written + i) % width === 0) this.target.push([]);
          this.target[this.target.length - 1].push(values[i]);
        }
      }
      offset += Math.ceil(values.byteLength / 8) * 8;
      this.written += count;
      if (this.written === rows * width) {
        this.index++;
        this.written = 0;
      }
    }
    if (this.received < this.size) return;
    if (!this.result || this.index !== this.arrays.length) throw Error("Incomplete solver result.");
    return this.result;
  }
}

export type SampleEvidence = {
  verification: Evidence;
  profile: Profile;
  quality?: { minimum: number; histogram: number[] };
};
