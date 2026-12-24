import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const notices = [new URL("./LICENSE", import.meta.url), new URL("../LICENSE", pathToFileURL(require.resolve("three")))];
const result = await build({
  entryPoints: [fileURLToPath(new URL("./index.ts", import.meta.url))],
  outfile: process.argv[2] ?? "dist/studio-renderer.js",
  bundle: true,
  minify: true,
  target: "es2022",
  format: "esm",
  // Three embeds GLSL with trailing whitespace in template strings.
  write: false,
  banner: { js: "/*!\n" + notices.map(path => readFileSync(path, "utf8")).join("\n") + "*/" },
});
const file = result.outputFiles[0];
mkdirSync(dirname(file.path), { recursive: true });
writeFileSync(file.path, file.text.replace(/[ \t]+$/gm, ""));
