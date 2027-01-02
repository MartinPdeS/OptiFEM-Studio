// Only explicit refreshes read sibling repositories. CI verifies local pins.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const here = fileURLToPath(new URL(".", import.meta.url));
const refresh = process.argv.includes("--refresh");
const pins = resolve(here, "shared.json");
const manifest = JSON.parse(readFileSync(pins, "utf8"));
const packages = ["Scientific-Plot", "Scientific-Studies"];
const projects = ["Scientific-Renderer", "Scientific-Studio", ...packages];
const selected = process.argv.slice(3);
for (const name of selected) assert(projects.includes(name), "Unknown project " + name);
for (const project of projects) {
  const update = refresh && (!selected.length || selected.includes(project));
  const standalone = packages.includes(project);
  const root = resolve(here, "../..", project);
  const name = project.toLowerCase();
  if (update) {
    const version = standalone
      ? JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")).version
      : readFileSync(resolve(root, "pyproject.toml"), "utf8").match(/^version = "([^"]+)"/m)[1];
    manifest[project] = {version, files: {}};
  }
  const {files} = manifest[project];
  const folder = "vendor/" + name;
  const target = resolve(here, folder);
  if (update) {
    mkdirSync(target, {recursive:true});
    const source = resolve(root, standalone ? "src" : "frontend/src");
    const licenses = project === "Scientific-Studies" ? ["LICENSE", "LICENSE-MIT.txt"] : ["LICENSE"];
    const modules = readdirSync(source).filter(file => {
      if (standalone) return /\.tsx?$/.test(file);
      if (project === "Scientific-Studio" && file === "scientific-plot.ts") return false;
      return file.endsWith(".ts") || ["components.tsx", "views.tsx"].includes(file);
    });
    for (const file of [...licenses, ...modules]) {
      // Preserve Scientific-Studio's public measurement exports without bundling two implementations.
      if (project === "Scientific-Studio" && file === "measurements.ts")
        writeFileSync(resolve(target, file), 'export * from "../scientific-plot/measurements";\n');
      else copyFileSync(resolve(licenses.includes(file) ? root : source, file), resolve(target, file));
      files[folder + "/" + file] = "";
    }
  }
  assert.deepEqual(readdirSync(target).sort(), Object.keys(files).map(path => path.split("/").pop()).sort());
  for (const path of Object.keys(files)) {
    const hash = createHash("sha256").update(readFileSync(resolve(here, path))).digest("hex");
    if (update) files[path] = hash;
    else assert.equal(files[path], hash, "Shared file differs from its pin: " + path);
  }
}
if (refresh) writeFileSync(pins, JSON.stringify(manifest, null, 2) + "\n");
