import type { Scalar } from "./solid";

// Compile the restricted expression once, then evaluate at each reported sample.
export function derive(fields: Scalar[], expression: string, name: string, unit: string) {
  if (!name.trim() || fields.some((f) => f.name === name) || !fields.length || expression.length > 180)
    throw Error("Choose a unique name and a formula up to 180 characters.");
  const tokens = expression.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|\w+|\S/g) ?? [];
  const functions: Record<string, (x: number) => number> = {
    abs: Math.abs,
    sqrt: Math.sqrt,
    log: Math.log,
    log10: Math.log10,
    exp: Math.exp,
    sin: Math.sin,
    cos: Math.cos,
  };
  let pos = 0;
  type Term = (i: number) => number;
  function parse(rank = 0): Term {
    const token = tokens[pos++];
    let left: Term;
    if (token === "min" || token === "max") {
      if (tokens[pos++] !== "(") throw Error("Expected (");
      const arg = parse();
      if (tokens[pos++] !== ")") throw Error("Expected )");
      let extreme = token === "min" ? Infinity : -Infinity;
      for (let i=0;i<fields[0].values.length;i++) {
        const sample = arg(i);
        if (!Number.isFinite(sample)) throw Error("Non-finite reduction input.");
        extreme = token === "min" ? Math.min(extreme,sample) : Math.max(extreme,sample);
      }
      left = () => extreme;
    } else if (token === "(" || Object.hasOwn(functions, token)) {
      if (token !== "(" && tokens[pos++] !== "(") throw Error("Expected (");
      const arg = parse();
      if (tokens[pos++] !== ")") throw Error("Expected )");
      left = token === "(" ? arg : (i) => functions[token](arg(i));
    } else if (token === "-" || token === "+") {
      const arg = parse(2);
      left = token === "-" ? (i) => -arg(i) : arg;
    } else if (/^f[1-9]\d*$/.test(token) && fields[+token.slice(1) - 1]) {
      const f = fields[+token.slice(1) - 1];
      left = (i) => f.values[i];
    } else if (Number.isFinite(Number(token))) left = () => Number(token);
    else throw Error("Unknown term " + (token ?? ""));
    while (pos < tokens.length) {
      const op = tokens[pos],
        power = op === "^" ? 3 : op === "*" || op === "/" ? 2 : op === "+" || op === "-" ? 1 : 0;
      if (power <= rank) break;
      pos++;
      const a = left,
        b = parse(op === "^" ? 2 : power);
      left = (i) =>
        op === "+"
          ? a(i) + b(i)
          : op === "-"
            ? a(i) - b(i)
            : op === "*"
              ? a(i) * b(i)
              : op === "/"
                ? a(i) / b(i)
                : a(i) ** b(i);
    }
    return left;
  }
  const evaluate = parse();
  if (pos !== tokens.length) throw Error("Unexpected " + tokens[pos]);
  const values = fields[0].values.map((_, i) => evaluate(i));
  if (!values.every(Number.isFinite)) throw Error("Expression produced non-finite samples.");
  return { name, unit, values, expression };
}
