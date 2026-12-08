import { defineConfig, devices } from "@playwright/test";

const port = 4174;
const isCI = Boolean(process.env["CI"]);

// Runs against the production build in dist/check. Run `pnpm build` first.
export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  forbidOnly: isCI,
  timeout: 120_000,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${String(port)}`,
  },
  // The engines of the target browsers (handbook, "First targets"): Chromium for
  // Chrome and Edge, Firefox, and WebKit for Safari. CI also runs WebKit on macOS.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: `pnpm exec vite preview --config check/vite.config.ts --port ${String(port)} --strictPort`,
    url: `http://localhost:${String(port)}`,
    reuseExistingServer: !isCI,
  },
});
