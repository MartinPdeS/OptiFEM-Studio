import generated from "./generated-examples.json";
export type Example = {name:string; category:string; description:string; kind:string; catalog_order:number; new:boolean; model:unknown; image:string; thumbnail_caption:string};
export const exampleData = Object.values(generated) as Example[];
exampleData.sort((a,b) => a.catalog_order - b.catalog_order);
export function loadExample(name:string, kind:string): unknown {
  const entry = exampleData.find(item => item.name === name && item.kind === kind);
  if (!entry) throw Error("Unknown example: " + name);
  return structuredClone(entry.model);
}
