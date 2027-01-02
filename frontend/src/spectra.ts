export type Spectrum = { source: string; rows: [number, number, number][] };

export function opticalSample(table: Spectrum, nm: number) {
  const rows = table.rows;
  if (
    typeof table.source !== "string" ||
    table.source.length > 240 ||
    !Array.isArray(rows) ||
    rows.length < 2 ||
    rows.length > 256 ||
    rows.some(
      (row, i) =>
        !Array.isArray(row) ||
        row.length !== 3 ||
        !row.every(Number.isFinite) ||
        row[0] <= 0 ||
        (i > 0 && row[0] <= rows[i - 1][0]) ||
        row[1] < 0.0001 ||
        row[1] > 100 ||
        row[2] < 0 ||
        row[2] > 100,
    )
  )
    throw Error("Use 2–256 increasing positive wavelengths, positive n and nonnegative extinction.");
  const end = rows.at(-1)![0];
  if (!Number.isFinite(nm) || nm < rows[0][0] || nm > end)
    throw Error(table.source + " requires " + rows[0][0] + "–" + end + " nm. Change the wavelength (" + nm + " nm) or material.");
  const i = Math.max(
    1,
    rows.findIndex((row) => row[0] >= nm),
  );
  const a = rows[i - 1],
    b = rows[i],
    t = (nm - a[0]) / (b[0] - a[0]);
  return { n: a[1] + t * (b[1] - a[1]), loss: a[2] + t * (b[2] - a[2]) };
}

export function parseSpectrum(source: string, text: string): Spectrum {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  if (header.trim() !== "wavelength_nm,n,k") throw Error("Use the header wavelength_nm,n,k with k for extinction.");
  const rows = lines.map((line) => {
    const columns = line.split(",");
    if (columns.length !== 3 || columns.some((v) => !v.trim()))
      throw Error("Each row needs wavelength, index and extinction.");
    return columns.map(Number) as [number, number, number];
  });
  const result = { source, rows };
  opticalSample(result, rows[0]?.[0]);
  return result;
}
