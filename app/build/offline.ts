// Part of the production build: writes sw.js, with the list of every file the app is made of, so
// the browser can keep the whole app on the computer (src/services/serviceWorker.ts).
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import { build, type Plugin, type ResolvedConfig } from "vite";
import type { Release } from "../src/core/offline/shelf";

/** For browsers so old that the app doesn't run there anyway (20 MB), and Kazoo's own hearing (48 MB), which is fetched and kept once it is turned on. */
const LEFT_OUT = /nosimd|^hearing\/|^sw\.js$/;

const fingerprint = (data: string | Buffer) => createHash("sha256").update(data).digest("hex").slice(0, 16);

async function releaseIn(dir: string): Promise<Release> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = entries.filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join("/")).filter((p) => !LEFT_OUT.test(p)).sort();
  const files = await Promise.all(paths.map(async (p) => [p === "index.html" ? "" : p, fingerprint(await readFile(join(dir, p)))] as const));
  return { version: fingerprint(JSON.stringify(files)), files };
}

export function offline(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "bandmate-offline",
    apply: "build",
    configResolved: (c) => void (config = c),
    async closeBundle() {
      const outDir = resolve(config.root, config.build.outDir);
      const release = await releaseIn(outDir);
      await build({
        configFile: false,
        root: config.root,
        publicDir: false,
        logLevel: "warn",
        define: { __RELEASE__: JSON.stringify(release) },
        build: { outDir, emptyOutDir: false, target: "es2022", rollupOptions: { input: join(config.root, "src/services/serviceWorker.ts"), output: { format: "iife", entryFileNames: "sw.js" } } },
      });
      config.logger.info(`Works offline: ${release.files.length} files, version ${release.version}`);
    },
  };
}
