import {exampleData} from "./exampleData";
export const previews = Object.fromEntries(exampleData.map(entry => [entry.name, entry.image]));
export const captions = Object.fromEntries(exampleData.map(entry => [entry.name, entry.thumbnail_caption]));
