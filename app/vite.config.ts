import react from "@vitejs/plugin-react";
import { appendFileSync, mkdirSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { offline } from "./build/offline";

// Development only: the app POSTs each Kazoo log entry here and it is appended to
// logs/kazoo.log (git-ignored), so it can be read while debugging. Not part of the build.
function kazooLogFile(): Plugin {
  return {
    name: "kazoo-log-file",
    apply: "serve",
    configureServer(server) {
      const dir = new URL("./logs/", import.meta.url);
      server.middlewares.use("/__kazoo-log", (req, res) => {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          try {
            const e = JSON.parse(body) as { t: string; kind: string; text: string; part?: string };
            mkdirSync(dir, { recursive: true });
            appendFileSync(new URL("kazoo.log", dir), `${new Date().toISOString()} ${String(e.kind).padEnd(7)} ${`${e.part ? `[${e.part}] ` : ""}${e.text}`.replace(/\s+/g, " ").slice(0, 2500)}\n`);
          } catch {
            /* ignore a bad entry */
          }
          res.statusCode = 204;
          res.end();
        });
      });
    },
  };
}

// Port 5174 on 127.0.0.1 on purpose: the same origin as the earlier test page, so signs,
// settings and the OpenRouter key saved in this browser carry over.
// BANDMATE_PORT moves the dev server, so tests can run beside it (docs/guides/merge-train.md).
const port = Number(process.env.BANDMATE_PORT ?? 5174);

export default defineConfig({
  plugins: [react(), kazooLogFile(), offline()],
  server: { host: "127.0.0.1", port, strictPort: true },
  preview: { host: "127.0.0.1", port: 5174, strictPort: true },
  worker: { format: "es" }, // hand tracking loads its runtime as a module
  build: {
    target: "es2022",
    rollupOptions: { output: { manualChunks: { react: ["react", "react-dom", "zustand"], audio: ["tone"], strudel: ["@strudel/core", "@strudel/mini", "acorn"] } } },
  },
  test: { include: ["{src,scripts}/**/*.test.ts"], environment: "node" },
});
