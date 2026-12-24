import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

const root = fileURLToPath(new URL("../..", import.meta.url));

/** Writes the service worker, with the list of files that the app needs to open offline. */
function serviceWorker(): Plugin {
  let out = "";
  return {
    name: "krikbuzz-service-worker",
    apply: "build",
    configResolved(config) {
      out = join(config.root, config.build.outDir);
    },
    closeBundle() {
      const source = readFileSync(new URL("sw.js", import.meta.url), "utf8");
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name !== "sw.js")
        .map((entry) => join(entry.parentPath, entry.name).slice(out.length + 1))
        // Browsers fetch fonts for other scripts only when a page uses them.
        .filter((file) => !/-(cyrillic|greek|latin-ext|vietnamese)-/.test(file))
        .sort();
      const hash = createHash("sha256").update(source);
      for (const file of files) hash.update(file).update(readFileSync(join(out, file)));
      const paths = files.map((file) => (file === "index.html" ? "/" : `/${file}`));
      writeFileSync(
        join(out, "sw.js"),
        `const VERSION = "${hash.digest("hex").slice(0, 12)}";\nconst FILES = ${JSON.stringify(paths)};\n${source}`,
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  // The same .env the server reads, so the two always agree on the port.
  const port = loadEnv(mode, root, "PORT").PORT ?? "4000";
  return {
    plugins: [react(), serviceWorker()],
    server: {
      proxy: {
        "/api": `http://127.0.0.1:${port}`,
        "/ws": { target: `ws://127.0.0.1:${port}`, ws: true },
      },
    },
  };
});
