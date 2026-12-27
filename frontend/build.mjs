import { build } from "esbuild";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
const outdir = process.env.STUDIO_OUT || "../optifem_studio/assets";
const demoTests = process.argv.includes("--demo-tests");
if (demoTests && !process.env.STUDIO_OUT) throw Error("Demo tests require a temporary output directory.");
await build({
  entryPoints: ["src/app.tsx", "src/flowWorker.ts"],
  bundle: true,
  minify: true,
  legalComments: "inline",
  outdir,
  target: ["es2022"],
  define: { DEMO_TESTS: JSON.stringify(demoTests), "process.env.NODE_ENV": '"production"' },
});
// Three.js embeds GLSL with trailing tabs and spaces in template strings.
const bundle = outdir + "/app.js";
writeFileSync(bundle, readFileSync(bundle, "utf8").replace(/[ \t]+$/gm, ""));
copyFileSync("index.html", outdir + "/index.html");
writeFileSync(
  outdir + "/NOTICE.txt",
  ["react", "react-dom", "scheduler", "lucide-react", "three"]
    .map((n) => n + "\n" + readFileSync("node_modules/" + n + "/LICENSE", "utf8"))
    .join("\n"),
);
