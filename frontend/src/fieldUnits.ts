// Independent basis V, A, m, s, K. A volt times an ampere is a watt.
export const symbols = new Map<string, number[]>([
  ["1",[0,0,0,0,0]], ["V",[1,0,0,0,0]], ["A",[0,1,0,0,0]], ["m",[0,0,1,0,0]],
  ["s",[0,0,0,1,0]], ["K",[0,0,0,0,1]], ["W",[1,1,0,0,0]], ["J",[1,1,0,1,0]],
  ["N",[1,1,-1,1,0]], ["Pa",[1,1,-3,1,0]], ["Hz",[0,0,0,-1,0]], ["C",[0,1,0,1,0]],
  ["S",[-1,1,0,0,0]], ["Ω",[1,-1,0,0,0]], ["F",[-1,1,0,1,0]],
  ["kg",[1,1,-2,3,0]], ["T",[1,0,-2,1,0]],
]);
const prefixes = new Map(Object.entries({p:1e-12,n:1e-9,µ:1e-6,u:1e-6,m:1e-3,k:1e3,M:1e6,G:1e9}));
export const scalar = symbols.get("1")!;

export function fieldUnit(text:string) {
  let scale = 1, dimension = scalar;
  const tokens=text.trim().replaceAll("²","^2").replaceAll("³","^3").replaceAll("·","*").replace(/\s*([*/])\s*/g,"$1").split(/([*/])/);
  for (let i=0;i<tokens.length;i+=2) {
    const match=/^([a-zA-ZµΩ]+|1)(?:\^(-?\d+))?$/.exec(tokens[i]);
    if (!match) throw Error("Unsupported field unit “"+text+"”. Use a known SI unit or manual labels.");
    const [,symbol,power]=match;
    const prefix=symbols.has(symbol) ? 1 : prefixes.get(symbol[0]);
    const base=symbols.get(symbols.has(symbol) ? symbol : symbol.slice(1));
    if (!base || !prefix) throw Error("Unknown field unit "+symbol);
    const exponent=(tokens[i-1]==="/" ? -1 : 1)*Number(power??1);
    if (Math.abs(exponent)>32) throw Error("Unit exponent exceeds 32.");
    scale*=prefix**exponent;
    dimension=dimension.map((v,j)=>v+base[j]*exponent);
  }
  if (!(scale>0 && Number.isFinite(scale))) throw Error("Invalid unit scale.");
  return {scale,dimension};
}

export function unitName(dimension:number[]) {
  for (const [symbol,d] of symbols) if (d.every((v,i)=>v===dimension[i])) return symbol;
  for (const name of ["K/m","Pa/m","W/m³","W/m²","V/m","A/m²","C/m²","m/s","W/m","J/m³","m²","m³"]) {
    if (fieldUnit(name).dimension.every((v,i)=>v===dimension[i])) return name;
  }
  return dimension.map((v,i)=>v ? ["V","A","m","s","K"][i]+(v===1?"":"^"+v) : "").filter(Boolean).join("·");
}
