// WEB-01 smoke test: serves the production build and drives it in headless
// Chromium through Playwright. Run `pnpm build` first. Prints a JSON evidence
// record and exits non-zero if any check fails.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (path) => readFile(new URL(`../fixtures/${path}`, import.meta.url), "utf8");

const original = {
  "main.c": await fixture("two-file-c17/main.c"),
  "greet.c": await fixture("two-file-c17/greet.c"),
  "greet.h": await fixture("two-file-c17/greet.h"),
};
const expectedStdout = await fixture("two-file-c17/expected-stdout.txt");

const failures = [];
const check = (name, condition, detail) => {
  if (!condition) failures.push(`${name}: ${detail}`);
};

const server = await preview({ root, logLevel: "warn" });
const url = server.resolvedUrls?.local[0];
if (!url) throw new Error("vite preview did not report a URL");

const browser = await chromium.launch();
const page = await browser.newPage();
const consoleErrors = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => consoleErrors.push(String(error)));
const downloads = [];
page.on("requestfinished", async (request) => {
  const response = await request.response();
  const sizes = await request.sizes();
  downloads.push({
    path: new URL(request.url()).pathname,
    status: response?.status(),
    contentEncoding: (await response?.allHeaders())?.["content-encoding"] ?? null,
    bodyBytes: sizes.responseBodySize,
  });
});

await page.goto(url);

async function runCase(overrides, timeoutMs) {
  const files = { ...original, ...overrides };
  for (const [name, text] of Object.entries(files)) {
    await page.locator(`[id="file-${name}"]`).fill(text);
  }
  const before = await page.evaluate(() => window.web01.outcomes.length);
  await page.click("#run");
  await page.waitForFunction((count) => window.web01.outcomes.length > count, before, {
    timeout: timeoutMs,
  });
  return page.evaluate(() => window.web01.outcomes.at(-1));
}

const summary = (outcome) => ({
  phase: outcome.phase,
  exitCode: outcome.exitCode ?? null,
  loadMs: outcome.loadMs === undefined ? null : Math.round(outcome.loadMs),
  stepsMs: outcome.steps?.map((step) => Math.round(step.durationMs)) ?? null,
  runMs: outcome.runMs == null ? null : Number(outcome.runMs.toFixed(2)),
  wallMs: Math.round(outcome.wallMs),
});

const results = {};
let outcome;

// 1. Cold: downloads the toolchain, compiles two translation units, links, runs.
outcome = await runCase({}, 300_000);
results.coldTwoFile = summary(outcome);
results.toolchain = outcome.toolchain;
results.commands = outcome.steps?.map((step) => step.command.join(" "));
check("cold phase", outcome.phase === "exited", JSON.stringify(outcome));
check("cold exit code", outcome.exitCode === 0, outcome.exitCode);
check("cold stdout", outcome.stdout === expectedStdout, JSON.stringify(outcome.stdout));
check("cold steps", outcome.steps?.length === 3 && outcome.steps.every((s) => s.ok), "expected 2 compiles + 1 link");
check("cold warnings", outcome.steps?.every((s) => s.stderr === ""), "fixture should build without diagnostics");
check("explicit C17", outcome.steps?.slice(0, 2).every((s) => s.command.includes("-std=c17")), "missing -std=c17");

// 2. Warm: same worker, toolchain already loaded.
outcome = await runCase({}, 60_000);
results.warmTwoFile = summary(outcome);
check("warm phase", outcome.phase === "exited" && outcome.exitCode === 0, JSON.stringify(outcome));
check("warm stdout", outcome.stdout === expectedStdout, JSON.stringify(outcome.stdout));
check("warm no reload", outcome.loadMs === 0, outcome.loadMs);

// 3. A compile error is reported with file, line and column; nothing is linked.
outcome = await runCase({ "greet.c": await fixture("negative/compile-error.greet.c") }, 60_000);
results.compileError = { ...summary(outcome), diagnostic: outcome.steps?.find((s) => !s.ok)?.stderr.split("\n")[0] };
check("compile error phase", outcome.phase === "compile-failed", outcome.phase);
check("compile error location", /greet\.c:6:\d+: error: use of undeclared identifier 'nme'/.test(outcome.steps?.find((s) => s.command.includes("greet.c"))?.stderr ?? ""), JSON.stringify(outcome.steps));
check("compile error no link", outcome.steps?.length === 2, outcome.steps?.length);

// 4. An undefined symbol is rejected by the linker.
outcome = await runCase({ "main.c": await fixture("negative/link-error.main.c") }, 60_000);
results.linkError = { ...summary(outcome), diagnostic: outcome.steps?.at(-1)?.stderr.split("\n")[0] };
check("link error phase", outcome.phase === "compile-failed", outcome.phase);
check("link error message", /undefined symbol: farewell/.test(outcome.steps?.at(-1)?.stderr ?? ""), outcome.steps?.at(-1)?.stderr);

// 5. A non-zero exit status and stderr reach the page separately from stdout.
outcome = await runCase({ "main.c": await fixture("negative/exit-code.main.c") }, 60_000);
results.exitCode = summary(outcome);
check("exit code", outcome.phase === "exited" && outcome.exitCode === 3, JSON.stringify(outcome));
check("exit stderr", outcome.stderr === "about to fail\n" && outcome.stdout === "", JSON.stringify(outcome));

// 6. The program cannot open host or project files: it has no preopened directory.
outcome = await runCase({ "main.c": await fixture("negative/host-file.main.c") }, 60_000);
results.hostFile = { ...summary(outcome), stdout: outcome.stdout };
check("host file phase", outcome.phase === "exited" && outcome.exitCode === 0, JSON.stringify(outcome));
check("host file blocked", outcome.stdout?.split("\n").filter((l) => l.startsWith("blocked ")).length === 3 && !outcome.stdout.includes("OPENED"), outcome.stdout);

// 7. A program importing anything outside WASI fails to instantiate, so it never starts.
outcome = await runCase({ "main.c": await fixture("negative/foreign-import.main.c") }, 60_000);
results.foreignImport = { ...summary(outcome), message: outcome.message };
check("foreign import phase", outcome.phase === "trapped", JSON.stringify(outcome));
// A missing import module is a TypeError, a missing name a LinkError; both stop instantiation.
check("foreign import refused", /(TypeError|LinkError): WebAssembly\.instantiate\(\)/.test(outcome.message ?? "") && outcome.stdout === "", outcome.message);

// 8. An endless loop is stopped by terminating its worker; the next run still works.
outcome = await runCase({ "main.c": await fixture("negative/runaway.main.c") }, 60_000);
results.runaway = summary(outcome);
check("runaway phase", outcome.phase === "run-timeout", outcome.phase);
check("runaway page responsive", (await page.evaluate(() => document.querySelector("#run")?.disabled)) === false, "button still disabled");
outcome = await runCase({}, 60_000);
results.afterRunaway = summary(outcome);
check("after runaway", outcome.phase === "exited" && outcome.stdout === expectedStdout, JSON.stringify(outcome));

results.browser = `chromium ${browser.version()}`;
results.downloads = downloads.filter((d) => /\.(wasm|tar)$/.test(d.path));
results.consoleErrors = consoleErrors;
check("no console errors (incl. CSP violations)", consoleErrors.length === 0, consoleErrors.join(" | "));
results.failures = failures;

await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));

console.log(JSON.stringify(results, null, 2));
process.exitCode = failures.length === 0 ? 0 : 1;
