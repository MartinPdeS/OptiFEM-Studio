import type {Project} from "./model";
import {exampleData, loadExample} from "./exampleData";
export type ExampleName = string;
const sections = exampleData.filter(entry => entry.kind === "section" || entry.kind === "guided");
export const catalog = sections.map(entry => [entry.name, entry.category, entry.description] as const);
export const additions = sections.filter(entry => entry.new).map(entry => [entry.name, entry.category, entry.description] as const);
export function project(name:string):Project { return loadExample(name, "section") as Project; }
