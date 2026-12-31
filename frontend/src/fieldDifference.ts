type Scalar = { values: number[]; cellValues?: number[] };
export type Pair = { before: Scalar; after: Scalar };

export function subtract({ before, after }: Pair): Scalar | undefined {
  if (before.values.length !== after.values.length ||
      before.cellValues?.length !== after.cellValues?.length) return;
  const values = after.values.map((v, i) => v - before.values[i]);
  if (!values.every(Number.isFinite)) return;
  if (!after.cellValues) return { values };
  const cellValues = after.cellValues.map((v, i) => v - before.cellValues![i]);
  if (cellValues.every(Number.isFinite)) return { values, cellValues };
}
