/**
 * `pnpm crosscheck`: compares each unit with a second, independent
 * implementation of the same C23 functions.
 *
 * Every unit with a crosscheck.c is built twice from the same source: with
 * this module for WebAssembly (pinned toolchain, run under the IDE's WASI
 * host) and natively with the host's C compiler and C library (glibc on the
 * CI runner). Both runs must succeed and print exactly the same text. The
 * programs print only what C23 specifies, so a difference means one of the two
 * implementations is wrong for that input.
 *
 * Needs a native compiler that accepts -std=c23 (Clang 18 or later; set
 * KLISSON_NATIVE_CC to choose another). Exits with status 1 on any failure.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { STANDARDS, buildOverlay } from "./overlay.ts";
import { buildProgram } from "./probe.ts";
import { runProgram } from "./toolchain.ts";
import { loadUnits } from "./units.ts";

const STRICT = ["-pedantic-errors", "-Wall", "-Wextra", "-Werror"];
const nativeCompiler = process.env.KLISSON_NATIVE_CC ?? "clang";

const failures: string[] = [];
const fail = (message: string): void => {
  failures.push(message);
  console.error(`FAIL ${message}`);
};

const firstLine = (command: string, args: string[]): string => {
  try {
    return execFileSync(command, args, { encoding: "utf8" }).split("\n")[0]?.trim() ?? "";
  } catch {
    return "";
  }
};
const compilerVersion = firstLine(nativeCompiler, ["--version"]);
if (compilerVersion === "") {
  console.error(
    `No native C compiler "${nativeCompiler}": install Clang or set KLISSON_NATIVE_CC.`,
  );
  process.exit(1);
}
const libcVersion = firstLine("getconf", ["GNU_LIBC_VERSION"]) || "unknown C library";
console.error(`Native reference: ${compilerVersion}, ${libcVersion}`);

/** First line that differs, for a short failure message. */
function firstDifference(expected: string, actual: string): string {
  const a = expected.split("\n");
  const b = actual.split("\n");
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i])
      return `line ${String(i + 1)}:\n  native: ${a[i] ?? "(none)"}\n  wasm:   ${b[i] ?? "(none)"}`;
  }
  return "(no difference)";
}

const units = loadUnits();
const overlay = await buildOverlay(units);
const work = mkdtempSync(join(tmpdir(), "c23-crosscheck-"));
try {
  for (const unit of units) {
    if (unit.crossCheck === null) {
      console.error(`skip ${unit.id}: ${unit.crossCheckSkipped ?? ""}`);
      continue;
    }
    const source = join(work, `${unit.id}.c`);
    const binary = join(work, unit.id);
    writeFileSync(source, unit.crossCheck);
    const compile = spawnSync(
      nativeCompiler,
      ["-std=c23", ...STRICT, "-O2", source, "-o", binary, "-lm"],
      { encoding: "utf8" },
    );
    if (compile.status !== 0) {
      fail(`units/${unit.id}/crosscheck.c does not build natively:\n${compile.stderr}`);
      continue;
    }
    // Same environment as the WebAssembly run: no arguments, UTC time zone.
    // A large buffer: some units compare thousands of lines (Node's default is 1 MiB).
    const native = spawnSync(binary, [], {
      encoding: "utf8",
      env: { TZ: "UTC" },
      maxBuffer: 64 * 1024 * 1024,
    });
    if (native.status !== 0) {
      fail(
        `units/${unit.id}/crosscheck.c fails natively (exit ${String(native.status)}${native.error ? `, ${native.error.message}` : ""}):\n${native.stderr}`,
      );
      continue;
    }
    for (const standard of STANDARDS) {
      const build = await buildProgram(unit.crossCheck, {
        standard,
        overlay,
        flags: STRICT.slice(1),
        linkFlags: unit.testLinkFlags ?? [],
      });
      if (build.wasm === null || build.output.trim() !== "") {
        fail(
          `units/${unit.id}/crosscheck.c (${standard}) does not build for WebAssembly:\n${build.output}`,
        );
        continue;
      }
      const run = await runProgram(build.wasm);
      if (run.exitCode !== 0) {
        fail(
          `units/${unit.id}/crosscheck.c (${standard}) fails: exit ${String(run.exitCode)} ${run.trap ?? ""}\n${run.stderr}`,
        );
      } else if (run.stdout !== native.stdout) {
        fail(
          `units/${unit.id}/crosscheck.c (${standard}) differs from the native C library, ${firstDifference(native.stdout, run.stdout)}`,
        );
      } else {
        const lines = run.stdout.split("\n").length - 1;
        console.error(`ok ${unit.id} (${standard}): ${String(lines)} identical lines`);
      }
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length > 0) {
  console.error(`\n${String(failures.length)} cross-check(s) failed.`);
  process.exit(1);
}
console.error("All cross-checks passed.");
