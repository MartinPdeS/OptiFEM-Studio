export type Spectrum = {
  frequency: number[];
  matrices: number[][][][];
  velocity?: number[][];
  beta2?: number[][];
  resistance?: number;
};

// Touchstone v1 uses +iωt, and only the two-port form is column-major.
export function readNetwork(name: string, text: string): Spectrum {
  const size = Number(name.match(/\.s(\d+)p$/i)?.[1]);
  if (!(size >= 1 && size <= 24)) throw Error("Choose a Touchstone .s1p–.s24p file.");
  const lines = text
    .replace(/!.*/g, "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const header = lines.shift()?.match(/^#\s*(hz|khz|mhz|ghz)\s+s\s+(ri|ma|db)\s+r\s+(\S+)$/i);
  if (!header || !(+header[3] > 0) || !Number.isFinite(+header[3]))
    throw Error("Use Touchstone 1.0 S data with an explicit reference impedance.");
  const factor = 10 ** (3 * ["hz", "khz", "mhz", "ghz"].indexOf(header[1].toLowerCase()));
  const format = header[2].toLowerCase();
  const values = lines.join(" ").split(/\s+/).map(Number);
  const stride = 1 + 2 * size * size;
  if (!lines.length || values.length % stride || !values.every(Number.isFinite))
    throw Error("Incomplete network data.");
  const result: Spectrum = { frequency: [], matrices: [], resistance: +header[3] };
  for (let offset = 0; offset < values.length; offset += stride) {
    const freq = values[offset] * factor;
    if (!Number.isFinite(freq) || freq <= (result.frequency.at(-1) ?? 0))
      throw Error("Use increasing positive frequencies.");
    result.frequency.push(freq);
    result.matrices.push(
      Array.from({ length: size }, (_, i) =>
        Array.from({ length: size }, (_, j) => {
          const k = offset + 1 + 2 * (size === 2 ? j * size + i : i * size + j);
          const a = values[k],
            b = values[k + 1];
          if (format === "ri") return [a, -b];
          const magnitude = format === "db" ? 10 ** (a / 20) : a;
          if (!Number.isFinite(magnitude) || magnitude < 0) throw Error("Invalid network magnitude.");
          return [magnitude * Math.cos((b * Math.PI) / 180), -magnitude * Math.sin((b * Math.PI) / 180)];
        }),
      ),
    );
  }
  return result;
}

export function writeNetwork(data: Spectrum) {
  const lines = ["! Unit power waves, +i omega t", "# Hz S RI R " + (data.resistance ?? 50)];
  for (const i of data.frequency.map((_, i) => i).sort((a, b) => data.frequency[a] - data.frequency[b])) {
    const matrix = data.matrices[i];
    const rows = matrix.length === 2 ? [matrix.flatMap((_, j) => matrix.map((row) => row[j]))] : matrix;
    rows.forEach((row, j) => {
      for (let k = 0; k < row.length; k += 4)
        lines.push(
          (j || k ? "" : data.frequency[i] + " ") +
            row
              .slice(k, k + 4)
              .flatMap(([a, b]) => [a, -b])
              .join(" "),
        );
    });
  }
  return lines.join("\n") + "\n";
}
