import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
if (existsSync(".cache/browsers"))
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(".cache/browsers");
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  workers: 2,
  timeout: 180000,
  use: {
    baseURL: "http://127.0.0.1:12327",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  },
  reporter: "list",
});
