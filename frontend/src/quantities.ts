import { evaluate } from "./parameters";

// Prefix only the numerator. In particular, TW/m³ is still per cubic metre.
const prefixes = ["a", "f", "p", "n", "µ", "m", "", "k", "M", "G", "T", "P", "E"];
const units = new Map<string, { symbol: string; index: number }>();
for (const symbol of [
  "m", "s", "Hz", "V", "A", "C", "W", "J", "Pa", "V/m", "A/m²", "C/m²", "S/m",
  "W/m²", "W/m³", "W/m K", "W/m/K", "W/m²/K", "J/m³/K", "m/V",
]) {
  prefixes.forEach((prefix, index) => units.set(prefix + symbol, { symbol, index }));
}

// Shift the decimal exponent directly to avoid displaying 0.1 * 1e-6 rounding noise.
function shift(value: number, power: number) {
  if (!power || !value) return value;
  const [digits, exponent = "0"] = String(value).split("e");
  return Number(digits + "e" + (Number(exponent) + power));
}

export function displayQuantity(value: number, unit: string, scaleWith = 0) {
  const source = units.get(unit);
  const magnitude = Math.max(Math.abs(value), Math.abs(scaleWith));
  if (!source || !Number.isFinite(value) || !magnitude || (magnitude >= 0.1 && magnitude < 1000)) {
    return { value, unit };
  }
  const exponent = Number(magnitude.toExponential().split("e")[1]);
  const index = Math.max(0, Math.min(prefixes.length - 1, source.index + Math.floor(exponent / 3)));
  return { value: shift(value, (source.index - index) * 3), unit: prefixes[index] + source.symbol };
}

function literal(text: string, shown: string, stored: string) {
  const match = text.trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(.*)$/);
  if (!match) return NaN;
  const value = Number(match[1]);
  const unit = match[2] || shown;
  if (unit === stored) return value;
  const from = units.get(unit.replace(/^u/, "µ"));
  const to = units.get(stored);
  if (!from || !to || from.symbol !== to.symbol) return NaN;
  const result = shift(value, (from.index - to.index) * 3);
  return value && !result ? NaN : result;
}

export function parseQuantity(text: string, shown: string, stored: string) {
  const direct = literal(text, shown, stored);
  if (!Number.isNaN(direct)) return direct;
  // Bare arithmetic uses the displayed unit. Explicit units must yield one
  // power of the requested quantity, even when the display prefix changes.
  const scales: Record<string, number> = {};
  if (stored) scales[stored] = 1;
  const target = units.get(stored);
  if (target) {
    for (const [unit, source] of units) {
      if (source.symbol !== target.symbol) continue;
      scales[unit] = shift(1, (source.index - target.index) * 3);
      if (unit.startsWith("µ")) scales["u" + unit.slice(1)] = scales[unit];
    }
  }
  const suffixes = Object.keys(scales).map((u) => u.replace(/[.*+?^\$\{\}()|[\]\\]/g, "\\$&"));
  const lexer = new RegExp(
    [/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.source, ...suffixes, /\S/.source].join("|"), "g",
  );
  try {
    const [value, power] = evaluate(text.replaceAll("×", "*").replaceAll("−", "-"), new Map(), scales, lexer);
    if (power === 1) return +value.toPrecision(14);
    if (power !== 0 || text.match(lexer)?.some((token) => Object.hasOwn(scales, token))) return NaN;
    return literal(String(+value.toPrecision(14)), shown, stored);
  } catch {
    return NaN;
  }
}

export function formatQuantity(value: number, unit: string, places = 7) {
  const display = displayQuantity(+value.toPrecision(places), unit);
  return (display.value + " " + display.unit).trim();
}

// The geometry uses micrometres, while flux and source densities use SI.
export function formatIntegral(value: number, unit: string, dimension: 2 | 3) {
  const measure = dimension === 2 ? "m²" : "m³";
  const product = unit.endsWith("/" + measure) ? unit.slice(0, -3) : "(" + unit + ") " + measure;
  return formatQuantity(value * (dimension === 2 ? 1e-12 : 1e-18), product, 6);
}
