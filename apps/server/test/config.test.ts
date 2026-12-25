import { expect, test } from "vitest";
import { loadConfig } from "../src/config.ts";

const env = {
  DATABASE_URL: "postgres://user:hunter2@localhost:5432/db",
  AUTH_SECRET: "0123456789abcdef0123456789abcdef",
};
const failure = (extra: NodeJS.ProcessEnv) => {
  try {
    loadConfig({ ...env, ...extra });
  } catch (error) {
    return String(error);
  }
  return expect.unreachable();
};

test("applies defaults, and treats empty admin settings as not set", () => {
  const config = loadConfig({ ...env, ADMIN_EMAIL: "", ADMIN_PASSWORD: "" });
  expect(config).toMatchObject({ PORT: 4000, HOST: "127.0.0.1" });
  expect(config.ADMIN_EMAIL).toBeUndefined();
});

test("names the bad variable without printing secret values", () => {
  expect(failure({ DATABASE_URL: undefined })).toContain("DATABASE_URL");
  expect(failure({ AUTH_SECRET: "" })).toContain("AUTH_SECRET");
  expect(failure({ ADMIN_EMAIL: "a@example.com" })).toContain("ADMIN_PASSWORD");
  expect(failure({ DEMO_FAN_EMAIL: "a@example.com" })).toContain("DEMO_FAN_PASSWORD");
  const message = failure({ PORT: "abc", AUTH_SECRET: "tooshort" });
  expect(message).toContain("PORT");
  expect(message).not.toMatch(/hunter2|tooshort/);
});
