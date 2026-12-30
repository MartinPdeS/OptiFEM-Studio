// Only explicit refreshes read sibling repositories. CI verifies local pins.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const here = fileURLToPath(new URL(".", import.meta.url));
const refresh = process.argv.includes("--refresh");
const pins = resolve(here, "shared.json");
const manifest = refresh ? {} : JSON.parse(readFileSync(pins, "utf8"));
for (const project of ["Scientific-Renderer", "Scientific-Studio"]) {
  const root = resolve(here, "../..", project);
  const name = project.toLowerCase();
  if (refresh) {
    const metadata = readFileSync(resolve(root, "pyproject.toml"), "utf8");
    const version = metadata.match(/^version = "([^"]+)"/m)[1];
    manifest[project] = {version, files: {}};
  }
  const {files} = manifest[project];
  const folder = "vendor/" + name;
  const target = resolve(here, folder);
  if (refresh) {
    mkdirSync(target, {recursive:true});
    const source = resolve(root, "frontend/src");
    for (const file of ["LICENSE", ...readdirSync(source).filter(path => path.endsWith(".ts") || ["components.tsx", "plots.tsx", "views.tsx", "figures.tsx"].includes(path))]) {
      copyFileSync(resolve(file === "LICENSE" ? root : source, file), resolve(target, file));
      files[folder + "/" + file] = "";
    }
  }
  assert.deepEqual(readdirSync(target).sort(), Object.keys(files).map(path => path.split("/").pop()).sort());
  for (const path of Object.keys(files)) {
    const hash = createHash("sha256").update(readFileSync(resolve(here, path))).digest("hex");
    if (refresh) files[path] = hash;
    else assert.equal(files[path], hash, "Shared file differs from its pin: " + path);
  }
}
if (refresh) writeFileSync(pins, JSON.stringify(manifest, null, 2) + "\n");
