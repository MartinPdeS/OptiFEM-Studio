import { build } from "esbuild";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
const outdir = process.env.STUDIO_OUT || "../optifem_studio/assets";
const demoTests = process.argv.includes("--demo-tests");
if (demoTests && !process.env.STUDIO_OUT) throw Error("Demo tests require a temporary output directory.");
const { outputFiles } = await build({
  write: false,
  entryPoints: ["src/app.tsx", "src/resultViewer.tsx", "src/flowWorker.ts","src/fieldWorker.ts","src/stepWorker.ts","src/differenceWorker.ts"],
  bundle: true,
  loader: {".svg":"dataurl"},
  minify: true,
  legalComments: "inline",
  outdir,
  target: ["es2022"],
  define: { DEMO_TESTS: JSON.stringify(demoTests), "process.env.NODE_ENV": '"production"' },
});
// A running Studio server can still be streaming the previous bundle during a rebuild.
mkdirSync(outdir, { recursive: true });
const notices = ["gifenc", "mp4-muxer", "react", "react-dom", "scheduler", "lucide-react", "three", "yaml"]
  .map((n) => n + "\n" + readFileSync("node_modules/" + n + (n === "gifenc" ? "/LICENSE.md" : "/LICENSE"), "utf8"))
  .join("\n");
for (const file of [
  ...outputFiles,
  { path: outdir + "/NOTICE.txt", contents: notices },
  { path: outdir + "/result.html", contents: readFileSync("index.html", "utf8").replace("/assets/app.js", "/assets/resultViewer.js") },
  { path: outdir + "/index.html", contents: readFileSync("index.html") },
]) {
  const pending = file.path + "." + process.pid + ".tmp";
  // Three.js embeds GLSL with trailing tabs and spaces in template strings.
  const contents = basename(file.path) === "app.js" ? file.text.replace(/[ \t]+$/gm, "") : file.contents;
  writeFileSync(pending, contents);
  renameSync(pending, file.path);
}
