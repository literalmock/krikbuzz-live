import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["{apps,packages}/**/*.test.ts"],
          exclude: ["**/node_modules/**", "**/*.integration.test.ts"],
        },
      },
      // Needs Postgres (npm run db:up).
      { test: { name: "integration", include: ["apps/**/*.integration.test.ts"] } },
      // Needs a running server. Set TARGET_URL to test a deployed one.
      { test: { name: "contract", include: ["tests/contract/**/*.test.ts"] } },
    ],
  },
});
