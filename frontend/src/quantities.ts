import { displayQuantity, formatQuantity } from "../vendor/scientific-studio";
export { displayQuantity, formatQuantity, parseQuantity } from "../vendor/scientific-studio";

// The geometry uses micrometres, while flux and source densities use SI.
export function formatIntegral(value: number, unit: string, dimension: 2 | 3) {
  const measure = dimension === 2 ? "m²" : "m³";
  const product = unit.endsWith("/" + measure) ? unit.slice(0, -3) : "(" + unit + ") " + measure;
  return formatQuantity(value * (dimension === 2 ? 1e-12 : 1e-18), product, 6);
}

// Both ticks share one suffix, even across zero or several orders of magnitude.
export function displayRange(low: number, high: number, unit: string) {
  const magnitude = Math.max(Math.abs(low), Math.abs(high));
  const minimum = displayQuantity(low, unit, magnitude);
  return { low: minimum.value, high: displayQuantity(high, unit, magnitude).value, unit: minimum.unit };
}
