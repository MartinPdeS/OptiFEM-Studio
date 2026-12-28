// Johnson & Christy, Phys. Rev. B 6, 4370 (1972) and 9, 5056 (1974).
// CC0 refractiveindex.info database, main/{symbol}/nk/Johnson.yml. Wavelengths converted from µm to nm.
import data from "../../../optifem_studio/materials.json";
export const metals: Record<string, [number, number, number][]> = Object.fromEntries(
  data.catalog.filter(item=>item.spectrum).map(item=>[item.formula,item.spectrum!.rows as [number,number,number][]]),
);
