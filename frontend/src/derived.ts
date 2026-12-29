import { fieldUnit, scalar, unitName } from "./fieldUnits";
import type { Scalar } from "./solid";

// Compile the restricted expression once, then evaluate at each reported sample.
export function derive(fields: Scalar[], expression: string, name: string, unit: string, dimensional = false) {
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
  function parse(rank = 0): [Term, number[], boolean] {
    let dimension = scalar, constant = true;
    const token = tokens[pos++];
    let left: Term;
    if (token === "min" || token === "max") {
      if (tokens[pos++] !== "(") throw Error("Expected (");
      const [arg, dims, fixed] = parse();
      dimension = dims;
      constant = fixed;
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
      const [arg, dims, fixed] = parse();
      dimension = dims;
      constant = fixed;
      if (tokens[pos++] !== ")") throw Error("Expected )");
      if (dimensional && token === "sqrt") dimension = dimension.map(v=>v/2);
      else if (dimensional && !["(","abs"].includes(token) && dimension.some(Boolean))
        throw Error(token+" requires a dimensionless input.");
      left = token === "(" ? arg : (i) => functions[token](arg(i));
    } else if (token === "-" || token === "+") {
      const [arg,dims,fixed] = parse(2);
      dimension = dims;
      constant = fixed;
      left = token === "-" ? (i) => -arg(i) : arg;
    } else if (/^f[1-9]\d*$/.test(token) && fields[+token.slice(1) - 1]) {
      const f = fields[+token.slice(1) - 1];
      const input = dimensional ? fieldUnit(f.unit) : {scale:1,dimension:scalar};
      dimension = input.dimension;
      constant = false;
      left = (i) => f.values[i] * input.scale;
    } else if (Number.isFinite(Number(token))) left = () => Number(token);
    else throw Error("Unknown term " + (token ?? ""));
    while (pos < tokens.length) {
      const op = tokens[pos],
        power = op === "^" ? 3 : op === "*" || op === "/" ? 2 : op === "+" || op === "-" ? 1 : 0;
      if (power <= rank) break;
      pos++;
      const a = left,
        [b,right,fixed] = parse(op === "^" ? 2 : power);
      constant &&= fixed;
      if (dimensional) {
        if (op==="^") {
          if (right.some(Boolean) || (!fixed && dimension.some(Boolean)))
            throw Error("Use a constant dimensionless exponent for a dimensional base.");
          if (dimension.some(Boolean)) dimension = dimension.map(v=>v*b(0));
        } else if (power===1) {
          if (dimension.some((v,i)=>v!==right[i])) throw Error("Cannot add or subtract different dimensions.");
        } else dimension=dimension.map((v,i)=>v+(op==="*"?1:-1)*right[i]);
      }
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
    return [left,dimension,constant];
  }
  const [evaluate,dimension] = parse();
  let scale = 1;
  if (dimensional) {
    if (!dimension.every(Number.isSafeInteger)) throw Error("Use an expression with integral unit powers.");
    const inferred = unitName(dimension);
    if (!unit.trim()) unit = inferred;
    else {
      const requested = fieldUnit(unit);
      if (dimension.some((v,i)=>v!==requested.dimension[i])) throw Error("Expected units compatible with "+inferred+".");
      scale=requested.scale;
    }
  }
  if (pos !== tokens.length) throw Error("Unexpected " + tokens[pos]);
  const values = fields[0].values.map((_, i) => evaluate(i)/scale);
  if (!values.every(Number.isFinite)) throw Error("Expression produced non-finite samples.");
  return { name, unit, values, expression };
}
