type Value = [number, number];
const lengthUnits: Record<string, number> = { nm: 0.001, um: 1, µm: 1, mm: 1000, m: 1e6 };
const tokenPattern = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_µ]\w*|[^\s]/g;
export function evaluate(source: string, vars: Map<string, Value>, scales = lengthUnits, lexer = tokenPattern) {
  if (source.length > 180) throw Error("Expression too long");
  const tokens = source.match(lexer) ?? [];
  let i = 0;
  function term(level = 0): Value {
    const t = tokens[i++];
    let v: Value;
    if (t === "(") {
      v = term();
      if (tokens[i++] !== ")") throw Error("Expected )");
    } else if (t === "-" || t === "+") {
      const [a, b] = term(3);
      v = [t === "-" ? -a : a, b];
    } else if (vars.has(t)) v = vars.get(t)!;
    else if (Number.isFinite(Number(t)))
      v = Object.hasOwn(scales, tokens[i]) ? [Number(t) * scales[tokens[i++]], 1] : [Number(t), 0];
    else throw Error("Unknown parameter " + (t ?? ""));
    while (i < tokens.length) {
      const op = tokens[i],
        rank = op === "+" || op === "-" ? 1 : op === "*" || op === "/" ? 2 : 0;
      if (rank <= level) break;
      i++;
      const [a, b] = term(rank);
      if (rank === 1 && v[1] !== b) throw Error("Different dimensions cannot be added");
      v = op === "*" ? [v[0] * a, v[1] + b] : op === "/" ? [v[0] / a, v[1] - b] : [v[0] + (op === "+" ? a : -a), b];
    }
    if (!Number.isFinite(v[0])) throw Error("Non-finite result");
    return v;
  }
  const result = term();
  if (i !== tokens.length || !Number.isFinite(result[0])) throw Error("Invalid expression: " + source);
  return result;
}

export function expressions(input: string) {
  const vars = new Map<string, Value>();
  const definitions = new Map<string, string>();
  for (const line of input.split("\n").filter((x) => x.trim())) {
    const match = line.match(/^\s*([A-Za-z_]\w*)\s*=\s*(.+)$/);
    if (!match || definitions.has(match[1]) || Object.hasOwn(lengthUnits, match[1])) throw Error("Use unique names, one per line");
    definitions.set(match[1], match[2]);
  }
  const visiting = new Set<string>();
  function visit(name: string) {
    if (vars.has(name)) return;
    if (visiting.has(name)) throw Error("Circular parameter reference involving " + name);
    visiting.add(name);
    const source = definitions.get(name)!;
    for (const token of source.match(tokenPattern) ?? []) {
      if (definitions.has(token)) visit(token);
    }
    vars.set(name, evaluate(source, vars));
    visiting.delete(name);
  }
  for (const name of definitions.keys()) visit(name);
  return {
    vars,
    length: (expr: string) => {
      const [v, d] = evaluate(expr, vars);
      if (d !== 1) throw Error("Use a length, e.g. 500 nm");
      return +v.toPrecision(12);
    },
  };
}
// Prefix only the numerator. In particular, TW/m³ is still per cubic metre.
const prefixes = ["a", "f", "p", "n", "µ", "m", "", "k", "M", "G", "T", "P", "E"];
const units = new Map<string, { symbol: string; index: number; step: number }>();
// Prefix the numerator only. In mm²/s the prefix is squared, but in mW/m²
// the denominator stays fixed. Keep custom units and dimensionless labels intact.
for (const symbol of [
  "m", "s", "Hz", "V", "A", "C", "W", "J", "Pa", "N", "T", "S", "F", "H", "Ω", "K", "eV", "rad",
  "m/s", "m/sec", "m/s²", "m²", "m³", "m²/s", "m²/s²", "m³/s", "m²/sr", "L", "L/s",
  "V/m", "V²/m²", "V²/m³", "A/m", "A/m²", "C/m²", "C/m³", "S/m", "m/V", "m/(m·K)",
  "N/m", "N/m²", "N/m³", "Pa·s", "Pa s", "Pa·s/m²", "Pa/µm", "g/m³", "g/s",
  "W/m", "W/m²", "W/m³", "W/m K", "W/m/K", "W/(m·K)", "W/m²/K", "W/m³/K",
  "J/m²", "J/m³", "J/m³/K", "J/m³ K", "J/kg K", "J/kg/K",
]) {
  const step = symbol[1] === "²" ? 6 : symbol[1] === "³" ? 9 : 3;
  prefixes.forEach((prefix, index) => units.set(prefix + symbol, { symbol, index, step }));
}

// Shift the decimal exponent directly to avoid displaying 0.1 * 1e-6 rounding noise.
function shift(value: number, power: number) {
  if (!power || !value) return value;
  const [digits, exponent = "0"] = String(value).split("e");
  return Number(digits + "e" + (Number(exponent) + power));
}

export function displayQuantity(value: number, unit: string, scaleWith = 0): {value: number; unit: string} {
  if (unit.startsWith("Δ ")) {
    const display = displayQuantity(value, unit.slice(2), scaleWith);
    return { value: display.value, unit: "Δ " + display.unit };
  }
  const source = units.get(unit);
  const magnitude = Math.max(Math.abs(value), Math.abs(scaleWith));
  if (!source || !Number.isFinite(value) || !magnitude || (magnitude >= 0.1 && magnitude < 1000)) {
    return { value, unit };
  }
  const exponent = Number(magnitude.toExponential().split("e")[1]);
  // A cubic prefix jumps by 10⁹. Avoid turning a small decimal into
  // millions when the next smaller length unit would be less readable.
  const offset = Math.floor((exponent + (source.step - 3) / 2) / source.step);
  const index = Math.max(0, Math.min(prefixes.length - 1, source.index + offset));
  return { value: shift(value, (source.index - index) * source.step), unit: prefixes[index] + source.symbol };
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
  const result = shift(value, (from.index - to.index) * from.step);
  return value && !result ? NaN : result;
}

export function parseQuantity(text: string, shown: string, stored: string): number {
  if (stored.startsWith("Δ ")) {
    return parseQuantity(text.replaceAll("Δ ", ""), shown.replace(/^Δ /, ""), stored.slice(2));
  }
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
      scales[unit] = shift(1, (source.index - target.index) * source.step);
      if (unit.startsWith("µ")) scales["u" + unit.slice(1)] = scales[unit];
    }
  }
  const suffixes = Object.keys(scales).sort((a,b)=>b.length-a.length).map((u) => u.replace(/[.*+?^\$\{\}()|[\]\\]/g, "\\$&"));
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


// Preferences remain usable when browser storage is disabled.
export function readLightTheme(key: string) {
  try { return localStorage.getItem(key) === "light"; }
  catch { return false; }
}

export function saveTheme(key: string, light: boolean) {
  try { localStorage.setItem(key, light ? "light" : "dark"); }
  catch { /* The host still applies the current theme in memory. */ }
}

export function choiceMode(count: number, selected: boolean, limit = 2) {
  if (!count) return "empty";
  if (count > limit) return "menu";
  return count === 1 && selected ? "fixed" : "buttons";
}

/** Rank all-word matches, retaining the workspace order for equal scores. */
export function commandMatches(labels: string[], query: string) {
  const text = query.toLowerCase().trim();
  const tokens = text.split(/\s+/);
  return labels.map((label, index) => {
    const name = label.toLowerCase();
    const rank = name === text ? 0 : name.startsWith(text) ? 1 :
      tokens.every(token => name.includes(token)) ? 2 : 3;
    return {index, rank};
  }).filter(item => item.rank < 3).sort((a,b) => a.rank-b.rank).map(item => item.index);
}

/** Attach a keyboard-accessible command list to a host dialog. Return its cleanup. */
export function bindCommands(input: HTMLInputElement, list: HTMLElement, labels: string[], run: (index:number)=>void) {
  let selected = 0;
  let matches: number[] = [];
  const controls = new AbortController();
  const {signal} = controls;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-controls", list.id);
  list.setAttribute("role", "listbox");
  function highlight(index: number) {
    list.children[selected]?.setAttribute("aria-selected", "false");
    selected = index;
    const row = list.children[selected];
    if (!row) {
      input.removeAttribute("aria-activedescendant");
      return;
    }
    input.setAttribute("aria-activedescendant", row.id);
    row.setAttribute("aria-selected", "true");
    row.scrollIntoView({block:"nearest"});
  }
  function render() {
    matches = commandMatches(labels, input.value);
    list.replaceChildren();
    for (const index of matches) {
      const row = document.createElement("button");
      row.type = "button";
      row.tabIndex = -1;
      row.id = list.id+"-"+index;
      row.setAttribute("role","option");
      row.textContent = labels[index];
      row.onclick = () => run(index);
      list.append(row);
    }
    if (!matches.length) list.textContent = "No matching commands";
    highlight(0);
  }
  input.addEventListener("input", render, {signal});
  input.addEventListener("keydown", event => {
    if (event.isComposing || !matches.length) return;
    if (event.key === "Enter") {
      event.preventDefault();
      run(matches[selected]);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      highlight((selected + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length);
    }
  }, {signal});
  render();
  input.focus();
  return () => {
    controls.abort();
    list.replaceChildren();
  };
}

/** Scroll only the inspector, leaving the camera and document position unchanged. */
export function revealRow(panel: HTMLElement, row: HTMLElement) {
  const bounds = panel.getBoundingClientRect();
  const target = row.getBoundingClientRect();
  if (target.top < bounds.top) panel.scrollTop += target.top - bounds.top;
  else if (target.bottom > bounds.bottom) panel.scrollTop += target.bottom - bounds.bottom;
}


/** Mesh density glyphs. Consumers choose physical spacing and optional adaptive modes. */
export const meshPresets = ["Coarse", "Medium", "Fine", "Extra Fine"].map((name, index) => {
  const count = [2, 3, 5, 7][index];
  const step = 30 / count;
  let path = "M30 0V30H0";
  for (let x = 0; x < count; x++) {
    path += `M${x * step} 0v30M0 ${x * step}h30`;
    for (let y = 0; y < count; y++) path += `M${x * step} ${y * step}l${step} ${step}`;
  }
  return { name, path };
});

/** Encode without duplicating a potentially large scientific image as a base64 string. */
export function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob(blob => {
    if (!blob) throw Error("Unable to encode the figure as PNG.");
    const link = document.createElement("a");
    link.download = filename;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }, "image/png");
}

export * from "./workspace";

export const fieldDefaults=Object.freeze({
  palette:"Auto",ghost:true,overlay:false,cross:false,density:6,
});
export const meshAppearance=(light:boolean)=>({meshOpacity:.55,meshColor:light?"#354563":"#b9c9de"});
export const shellOpacity=(view:string)=>view==="Streamlines"?.18:.16;
export const viewportDefaults = Object.freeze({grid:true,frame:true,perspective:true});

// Both WebGL scenes use a centered Z-up domain. Canvas hosts convert at projection.
export function floorGrid(size: number, light: boolean, zoom = 1) {
  const level = Math.min(3, Math.max(0, Math.floor(Math.log2(zoom))));
  return {
    span: 1.35 * size, offset: size * 0.002, divisions: 24 * 2 ** level, opacity: 0.42,
    center: light ? "#7d8f9e" : "#54718c", line: light ? "#a9bbc8" : "#40536e",
  };
}

export function floorGridLayers(size: number, depth: number, light: boolean, zoom = 1) {
  const { span, offset, divisions, opacity, center, line } = floorGrid(size, light, zoom);
  const half = span / 2, z = -depth / 2 - offset;
  const regular = new Float32Array(divisions * 12);
  const middle = new Float32Array(12);
  for (let i = 0, index = 0; i <= divisions; i++) {
    const t = span * (i / divisions - 0.5);
    const points = [t,-half,z,t,half,z,-half,t,z,half,t,z];
    if (i === divisions / 2) middle.set(points);
    else regular.set(points, 12 * index++);
  }
  return [
    { type: "segments" as const, positions: regular, color: line, opacity },
    { type: "segments" as const, positions: middle, color: center, opacity },
  ];
}

export const palettes = {
  Marine: ["#1c1f69","#1f73d6","#12d1c2","#ff8c29","#fffabf"],
  Turbo: ["#30123b","#28bbec","#a4fc3c","#fb8022","#7a0403"],
  Coolwarm: ["#3b4cc0","#8db0fe","#dddcdc","#f4987a","#b40426"],
  Ocean: ["#0c182c", "#153c78", "#2271b5", "#20bdcd", "#bcf2cf", "#fffaae"],
  Thermal: ["#100828", "#48216e", "#942c68", "#db503b", "#fd9d23", "#fcffa4"],
  Inferno: ["#000004", "#210c4a", "#57106e", "#8a226a", "#bc3754", "#e45a31", "#f98e09", "#f9cb35", "#fcffa4"],
  Magma: ["#000004", "#1d1147", "#51127c", "#832681", "#b73779", "#e75263", "#fc8961", "#fec488", "#fcfdbf"],
  Viridis: ["#440154", "#443983", "#31688e", "#21918c", "#35b779", "#90d743", "#fde725"],
  Balance: ["#204fa1", "#469ad3", "#b6dce9", "#f6f6ed", "#fac090", "#da5c44", "#962844"],
  Phase: ["#a13e95", "#704bc8", "#327bc4", "#139993", "#84ad57", "#e6a233", "#db6546", "#a13e95"],
  Gray: ["#111111", "#ffffff"],
};
export type Palette = keyof typeof palettes;
export * from "./view";

export { measureCurve, fitInterval, opticalProfile } from "./measurements";
