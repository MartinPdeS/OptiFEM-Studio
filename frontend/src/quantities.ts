// Prefix only the numerator. In particular, TW/m³ is still per cubic metre.
const prefixes = ["a", "f", "p", "n", "µ", "m", "", "k", "M", "G", "T", "P", "E"];
const units = new Map<string, { symbol: string; index: number }>();
for (const symbol of [
  "m", "s", "Hz", "V", "A", "W", "J", "Pa", "V/m", "A/m²", "C/m²", "S/m",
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

export function parseQuantity(text: string, shown: string, stored: string) {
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

export function formatQuantity(value: number, unit: string, places = 7) {
  const display = displayQuantity(+value.toPrecision(places), unit);
  return (display.value + " " + display.unit).trim();
}
