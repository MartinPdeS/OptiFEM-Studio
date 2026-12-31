import assert from "node:assert/strict";
import { displayQuantity, parseQuantity, formatQuantity } from "./api.mjs";

// Unit prefixes affect presentation only, including for already-prefixed model units.
for (const [value, unit, expected, suffix] of [
  [1e7, "mm/s", 10, "km/s"], [1e4, "mm/s", 10, "m/s"], [-0.002, "m/s", -2, "mm/s"],
  [1e6, "µm²", 1, "mm²"], [1e9, "µm³", 1, "mm³"], [2e6, "mm²/s", 2, "m²/s"],
  [1e6, "V²/m²", 1, "kV²/m²"], [2000, "Pa·s", 2, "kPa·s"], [1e4, "Δ mm/s", 10, "Δ m/s"],
  [1e14, "W/m³", 100, "TW/m³"], [2e6, "J/m³/K", 2, "MJ/m³/K"],
  [-0.0000123, "V", -12.3, "µV"], [0.012, "µm", 12, "nm"],
  [0.5, "µm", 0.5, "µm"], [1000, "ns", 1, "µs"], [999.999, "S/m", 999.999, "S/m"],
  [0, "nm", 0, "nm"], [1e14, "custom", 1e14, "custom"], [0.0039, "1/K", 0.0039, "1/K"],
]) {
  assert.deepEqual(displayQuantity(value, unit), { value: expected, unit: suffix });
  assert.equal(parseQuantity(String(expected), suffix, unit), value);
}
assert.equal(formatQuantity(1e14, "W/m³"), "100 TW/m³");
assert.equal(parseQuantity("500 GW/m³", "TW/m³", "W/m³"), 5e11);
assert.equal(parseQuantity("1.2e-2", "TW/m³", "W/m³"), 1.2e10);
assert.ok(Number.isNaN(parseQuantity("4 W/m²", "TW/m³", "W/m³")));
assert.deepEqual(displayQuantity(0, "W/m³", 3e14), { value: 0, unit: "TW/m³" });
assert.deepEqual(displayQuantity(-2e12, "W/m³", 3e14), { value: -2, unit: "TW/m³" });
assert.equal(parseQuantity("(2 + 3) × 4", "mV", "V"), 0.02);
assert.equal(parseQuantity("1 V + 50 mV", "mV", "V"), 1.05);
assert.equal(parseQuantity("1 µm / 2 + 50 nm", "nm", "µm"), 0.55);
assert.equal(parseQuantity("500 GW/m³ / 2", "TW/m³", "W/m³"), 2.5e11);
assert.equal(parseQuantity("290 K + 3 K", "K", "K"), 293);
for (const source of ["1 V + 2", "2 K", "1 V / 0", "1 V / 2 V", "1 V * 2 V", "alert(1)", "1 / (1 / 0)"])
  assert.ok(Number.isNaN(parseQuantity(source, "mV", "V")), source);

assert.deepEqual(displayQuantity(-200, "mm/s", 10000), {value:-0.2,unit:"m/s"});
assert.equal(parseQuantity("1 m/s + 25 mm/s", "m/s", "mm/s"), 1025);
assert.ok(Number.isNaN(parseQuantity("1 m/s²", "m/s", "mm/s")));
