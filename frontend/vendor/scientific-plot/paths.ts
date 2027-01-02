// Keep the first, last and both extremes of each consecutive pixel column.
// Null samples split the path even inside one column. Picking uses the original samples.
export function plotPath(
  x: ArrayLike<number>,
  y: ArrayLike<number | null>,
  X: (n: number) => number,
  Y: (n: number) => number
) {
  let path = "",
    start = true;
  for (let i = 0; i < x.length; ) {
    const column = Math.floor(X(x[i]));
    const v = y[i];
    if (!Number.isFinite(column) || v == null || !Number.isFinite(Y(v))) {
      start = true;
      i++;
      continue;
    }
    let low = i,
      high = i,
      end = i + 1;
    while (end < x.length && Math.floor(X(x[end])) === column) {
      const value = y[end];
      if (value == null || !Number.isFinite(Y(value))) break;
      if (value < y[low]!) low = end;
      if (value > y[high]!) high = end;
      end++;
    }
    for (const index of new Set([i, Math.min(low, high), Math.max(low, high), end - 1])) {
      path += (start ? "M" : "L") + X(x[index]).toFixed(2) + "," + Y(y[index]!).toFixed(2);
      start = false;
    }
    i = end;
  }
  return path;
}
