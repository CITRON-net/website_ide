// C standards matrix: serves the production build and, in headless Chromium,
// compiles, links and runs programs for C89 to C23 (and the C2y draft)
// through the page's compiler and runner workers. Run `pnpm build` first.
// Prints a Markdown report; exits non-zero if a sanity check fails.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";
import { FEATURES, LABELS, LIBRARY, STANDARDS, program } from "./c-standard-cases.mjs";

const label = (standard) => LABELS[standard] ?? standard;

const root = fileURLToPath(new URL("..", import.meta.url));
const fixture = (path) => readFile(new URL(`../fixtures/${path}`, import.meta.url), "utf8");

const server = await preview({ root, logLevel: "warn" });
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(server.resolvedUrls.local[0]);

const run = (files, standard, strict) =>
  page.evaluate(([f, s, x]) => window.web01.compileAndRun(f, { standard: s, strict: x }), [files, standard, strict]);

const failures = [];
const lines = [];
const out = (line = "") => lines.push(line);

// Load the toolchain once so later timings are warm.
await run({ "main.c": "int main(void) { return 0; }\n" }, "c17", false);

const diagnostics = (outcome) => (outcome.steps ?? []).map((s) => s.stderr).join("\n");
const firstDiagnostic = (outcome) =>
  diagnostics(outcome)
    .split("\n")
    .find((l) => /(error|warning):/.test(l))
    ?.replace(/^[\w.-]+:\d+:\d+: /, "") ?? "";
const classify = (outcome) => {
  if (outcome.phase === "compile-failed") {
    const failed = outcome.steps.find((s) => !s.ok);
    return failed?.command.includes("-c") ? "error" : "link error";
  }
  // A program that compiled but trapped or exited non-zero is not a passing probe.
  if (outcome.phase === "trapped") return "trapped";
  if (outcome.phase === "exited" && outcome.exitCode !== 0) return `exit ${outcome.exitCode}`;
  if (outcome.phase === "exited") {
    return /(warning|error):/.test(diagnostics(outcome)) ? "warning" : "ok";
  }
  return outcome.phase;
};

// 1. One program per edition, run in every edition (lenient and strict).
const editions = {
  c89: { "main.c": await fixture("standards/c89.c") },
  c99: { "main.c": await fixture("standards/c99.c") },
  c11: { "main.c": await fixture("standards/c11.c") },
  // Asserts __STDC_VERSION__ == 201710L, so it only runs in its own column.
  c17: {
    "main.c": await fixture("two-file-c17/main.c"),
    "greet.c": await fixture("two-file-c17/greet.c"),
    "greet.h": await fixture("two-file-c17/greet.h"),
  },
  c23: { "main.c": await fixture("standards/c23.c"), "c23-data.h": await fixture("standards/c23-data.h") },
};
const expected = {
  c89: await fixture("standards/c89.expected.txt"),
  c99: await fixture("standards/c99.expected.txt"),
  c11: await fixture("standards/c11.expected.txt"),
  c17: await fixture("two-file-c17/expected-stdout.txt"),
  c23: await fixture("standards/c23.expected.txt"),
};

out("## Edition programs");
out();
out("Rows are programs written for one edition; columns are the `-std` used. `ok` means it compiled with no diagnostic, linked, ran and exited 0; `warning` means it ran after a diagnostic; `error` means it did not compile. Lenient / strict (`-pedantic-errors`).");
out();
out(`| Program | ${STANDARDS.map(label).join(" | ")} |`);
out(`| --- | ${STANDARDS.map(() => "---").join(" | ")} |`);
const notes = [];
for (const [name, files] of Object.entries(editions)) {
  const cells = [];
  for (const standard of STANDARDS) {
    if (name === "c17" && standard !== "c17") {
      cells.push("n/a");
      continue;
    }
    const pair = [];
    for (const strict of [false, true]) {
      const outcome = await run(files, standard, strict);
      const verdict = classify(outcome);
      if (standard === name) {
        if (outcome.stdout !== expected[name] || verdict !== "ok") {
          failures.push(`${name} program in its own edition (${strict ? "strict" : "lenient"}): ${verdict} ${JSON.stringify(outcome.stdout)}`);
        }
      }
      if (verdict !== "ok" && strict && STANDARDS.indexOf(standard) > STANDARDS.indexOf(name)) {
        notes.push(`${name} program under ${label(standard)} strict: ${firstDiagnostic(outcome)}`);
      }
      pair.push(verdict);
    }
    cells.push(pair[0] === pair[1] ? pair[0] : pair.join(" / "));
  }
  out(`| ${name}${name === "c17" ? " (two files, asserts C17)" : ""} | ${cells.join(" | ")} |`);
}
out();
if (notes.length) {
  out("Newer editions rejecting an older program:");
  out();
  for (const note of notes) out(`- ${note}`);
  out();
}

// 2. Individual language features in every edition.
out("## Language features");
out();
out("Each cell is lenient / strict (`-pedantic-errors`); one word means both agree. `warning` means accepted as an extension with a diagnostic.");
out();
out(`| Feature | Edition | ${STANDARDS.map(label).join(" | ")} | First diagnostic outside its edition |`);
out(`| --- | --- | ${STANDARDS.map(() => "---").join(" | ")} | --- |`);
for (const feature of FEATURES) {
  const files = program(feature);
  const cells = [];
  let sample = "";
  for (const standard of STANDARDS) {
    const pair = [];
    for (const strict of [false, true]) {
      const outcome = await run(files, standard, strict);
      const verdict = classify(outcome);
      pair.push(verdict);
      if (!sample && verdict !== "ok") sample = firstDiagnostic(outcome);
      if (feature.since === standard && feature.since !== "c2y" && strict && verdict !== "ok") {
        failures.push(`${feature.id} in ${standard} strict: ${verdict} ${firstDiagnostic(outcome)}`);
      }
      if (feature.until && !strict) {
        const compiles = verdict === "ok" || verdict === "warning";
        if (standard === feature.until && !compiles) failures.push(`${feature.id} should compile in ${standard}`);
        if (standard === "c23" && compiles) failures.push(`${feature.id} should fail in c23`);
      }
    }
    cells.push(pair[0] === pair[1] ? pair[0] : pair.join(" / "));
  }
  const edition = feature.since ? label(feature.since) : `until ${feature.until}`;
  out(`| ${feature.id} | ${edition} | ${cells.join(" | ")} | ${sample.replace(/\|/g, "\\|")} |`);
}
out();

// 3. Library facilities in their own edition (lenient).
out("## C library");
out();
out("Compiled, linked and run in the listed edition without `-pedantic-errors`. When a function is undeclared, the probe is retried with `#define _DEFAULT_SOURCE 1` to tell a hidden declaration from a missing function.");
out();
out("| Facility | Edition | Result | Detail |");
out("| --- | --- | --- | --- |");
for (const item of LIBRARY) {
  let outcome = await run(program(item), item.std, false);
  let retried = false;
  if (outcome.phase === "compile-failed" && /undeclared identifier|implicit declaration/.test(diagnostics(outcome))) {
    const first = firstDiagnostic(outcome);
    const second = await run(program({ ...item, define: "_DEFAULT_SOURCE 1" }), item.std, false);
    if (second.phase !== "compile-failed") {
      outcome = second;
      retried = first;
    }
  }
  let result;
  let detail = retried ? `without it: ${retried}; with _DEFAULT_SOURCE: ` : "";
  if (outcome.phase === "compile-failed") {
    result = classify(outcome);
    detail += firstDiagnostic(outcome);
  } else if (outcome.phase === "trapped") {
    result = "trapped";
    detail += `${outcome.message}${outcome.stderr ? `; stderr: ${outcome.stderr.trim()}` : ""}`;
  } else if (outcome.phase === "exited") {
    const text = outcome.stdout + (outcome.stderr ? ` stderr: ${outcome.stderr.trim()}` : "");
    if (item.expect === null) result = "info";
    else result = outcome.stdout === item.expect && outcome.exitCode === 0 ? "works" : "differs";
    if (retried && result === "works") result = "works with _DEFAULT_SOURCE";
    detail += `exit ${outcome.exitCode}; ${JSON.stringify(text.trim())}`;
    if (/(warning):/.test(diagnostics(outcome))) detail += `; ${firstDiagnostic(outcome)}`;
  } else {
    result = outcome.phase;
    detail += outcome.message ?? "";
  }
  out(`| ${item.id} | ${label(item.std)} | ${result} | ${detail.replace(/\|/g, "\\|").replace(/\n/g, " ")} |`);
}
out();

const browserVersion = browser.version();
await browser.close();
await new Promise((resolve) => server.httpServer.close(resolve));

console.log(`# C standards matrix\n\nChromium ${browserVersion}, ${new Date().toISOString().slice(0, 10)}.\n`);
console.log(lines.join("\n"));
if (failures.length) {
  console.log("## Sanity check failures\n");
  for (const failure of failures) console.log(`- ${failure}`);
}
process.exitCode = failures.length === 0 ? 0 : 1;
