import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const target = process.env.STUDIO_BACKEND;
export default defineConfig({
  define: { DEMO_TESTS: "false" },
  optimizeDeps: { entries: ["src/app.tsx"] },
  server: {
    host: "127.0.0.1", strictPort: true, cors: false,
    fs: { allow: [".", "../optifem_studio", "../examples"] },
    proxy: { "/api": { target, ws: true }, "/assets": target },
  },
  plugins: [
    {
      name: "studio-development",
      enforce: "pre",
      configureServer(server) {
        const route = process.env.STUDIO_ROUTE;
        if (route && route !== "/") server.middlewares.use((request, response, next) => {
          // Studio consumes the example parameter after the first mount.
          // Restore it on a full browser reload of a named dev workspace.
          const [path, query] = request.url.split("?");
          const params = new URLSearchParams(query);
          if (path !== "/" || (query && (!params.has("devResult") || params.has("example")))) return next();
          response.writeHead(302, { Location: route });
          response.end();
        });
      },
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return html.replace(/<link rel="stylesheet".*?\/>/, "")
            .replace('<script defer src="/assets/app.js">', '<script type="module" src="/src/app.tsx">')
            .replace("</body>", '<script type="module" src="/dev.mjs"></script></body>');
        },
      },
      transform(code, id) {
        if (id.endsWith("/src/project3.ts") || id.endsWith("/src/materials/library.ts")) {
          return 'import {fixtureId} from "/dev.mjs";\n' + code.replaceAll("crypto.randomUUID()", "fixtureId()");
        }
        if (id.endsWith("/src/solver.ts")) {
          return 'import {runPath} from "/dev.mjs";\n' + code.replace('"/api/run"', 'runPath(action)');
        }
        if (id.includes("/src/") && code.includes("new Worker(")) {
          return code.replace(/new Worker\("\/assets\/(\w+Worker)\.js"\)/g,
            'new Worker(new URL("./$1.ts", import.meta.url), {type: "module"})');
        }
      },
    },
    react({ exclude: /\/src\/app\.tsx$/ }),
  ],
});
