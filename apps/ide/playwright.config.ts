import { defineConfig, devices } from "@playwright/test";

const port = 4173;
const isCI = Boolean(process.env["CI"]);

// Browser tests run against the production build in dist/. Run `pnpm build` first.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  forbidOnly: isCI,
  // A first run downloads the 84 MB C toolchain and compiles it in the browser.
  timeout: 120_000,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${String(port)}`,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `pnpm exec vite preview --port ${String(port)} --strictPort`,
    url: `http://localhost:${String(port)}`,
    reuseExistingServer: !isCI,
  },
});
