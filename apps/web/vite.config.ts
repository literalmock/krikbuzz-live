import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

const root = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ mode }) => {
  // The same .env the server reads, so the two always agree on the port.
  const port = loadEnv(mode, root, "PORT").PORT ?? "4000";
  return {
    plugins: [react()],
    server: {
      proxy: {
        "/api": `http://127.0.0.1:${port}`,
        "/ws": { target: `ws://127.0.0.1:${port}`, ws: true },
      },
    },
  };
});
