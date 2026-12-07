/**
 * Runs one inventory probe: builds a tiny program with the pinned toolchain,
 * with or without the overlay, and classifies the result.
 */
import type { InventoryItem, Probe, Status } from "../inventory.ts";
import type { Overlay } from "./overlay.ts";
import {
  LINK_FLAGS,
  OVERLAY_ARCHIVE,
  TARGET_FLAGS,
  clang,
  runProgram,
  type Tree,
} from "./toolchain.ts";

export interface ProbeOptions {
  readonly standard: string;
  /** Build with the overlay's include directory and archive. */
  readonly overlay?: Overlay;
}

export interface ProbeResult {
  readonly status: Status;
  /** Compiler output or program output that explains the status. */
  readonly detail: string;
}

export interface Build {
  readonly compiled: boolean;
  readonly linked: boolean;
  /** Compiler and linker diagnostics. */
  readonly output: string;
  readonly wasm: Uint8Array | null;
}

/** Compiles and links one translation unit in one clang call. */
export async function buildProgram(
  source: string,
  options: ProbeOptions & {
    readonly flags?: readonly string[];
    readonly linkFlags?: readonly string[];
  },
): Promise<Build> {
  const overlay = options.overlay;
  const files: Tree = { ...(overlay?.tree ?? {}), "main.c": source };
  const args = [
    ...TARGET_FLAGS,
    `-std=${options.standard}`,
    "-pedantic-errors",
    ...(options.flags ?? []),
    ...(overlay ? overlay.manifest.compileFlags : []),
    ...LINK_FLAGS,
    "main.c",
    ...(overlay ? [OVERLAY_ARCHIVE] : []),
    ...(options.linkFlags ?? []),
    "-o",
    "main.wasm",
  ];
  const result = await clang(args, files);
  const wasm = result.files["main.wasm"];
  const linkFailed = /wasm-ld: error/.test(result.output);
  return {
    compiled: result.ok || linkFailed,
    linked: result.ok && wasm instanceof Uint8Array,
    output: result.output,
    wasm: result.ok && wasm instanceof Uint8Array ? wasm : null,
  };
}

const program = (headers: readonly string[], top: string, body: string): string =>
  [
    ...headers.map((header) => `#include <${header}>`),
    top,
    "int main(void) {",
    `  ${body}`,
    "  return 0;",
    "}",
    "",
  ].join("\n");

const firstError = (output: string): string =>
  output
    .split("\n")
    .find((line) => /(error|warning):/.test(line))
    ?.replace(/^main\.c:\d+:\d+: /, "")
    .trim() ??
  output.trim().split("\n")[0] ??
  "";

const STRICT = ["-Wall", "-Wextra", "-Werror"];

async function probeFunctions(
  item: InventoryItem,
  names: readonly string[],
  options: ProbeOptions,
): Promise<ProbeResult> {
  // typeof keeps the exact type, and the volatile pointer keeps the reference
  // until the linker, so an undefined function fails to link.
  const top = names
    .map(
      (name, index) =>
        `static typeof(&${name}) volatile klisson_probe_${String(index)} = &${name};`,
    )
    .join("\n");
  const body = names.map((_, index) => `(void)klisson_probe_${String(index)};`).join(" ");
  const source = program([item.header], top, body);
  const build = await buildProgram(source, { ...options, flags: STRICT });
  if (build.linked) return { status: "provided", detail: "" };
  if (build.compiled) return { status: "unlinked", detail: firstError(build.output) };
  const hidden = await buildProgram(`#define _GNU_SOURCE 1\n${source}`, {
    ...options,
    flags: STRICT,
  });
  if (hidden.linked) return { status: "hidden", detail: firstError(build.output) };
  return { status: "missing", detail: firstError(build.output) };
}

/** Classifies an inventory item with the given toolchain configuration. */
export async function runProbe(item: InventoryItem, options: ProbeOptions): Promise<ProbeResult> {
  const probe: Probe = item.probe;
  switch (probe.kind) {
    case "header": {
      const build = await buildProgram(program([item.header], "", ""), {
        ...options,
        flags: STRICT,
      });
      return build.linked
        ? { status: "provided", detail: "" }
        : { status: "missing", detail: firstError(build.output) };
    }
    case "functions":
      return probeFunctions(item, probe.names, options);
    case "macros": {
      const checks = probe.names
        .map((name) => `#ifndef ${name}\n#error "${name} is not defined"\n#endif`)
        .join("\n");
      const build = await buildProgram(program([item.header], checks, ""), {
        ...options,
        flags: STRICT,
      });
      return build.linked
        ? { status: "provided", detail: "" }
        : { status: "missing", detail: firstError(build.output) };
    }
    case "types": {
      const checks = probe.names
        .map((name, index) => `typedef ${name} klisson_probe_type_${String(index)};`)
        .join("\n");
      const build = await buildProgram(program([item.header], checks, ""), {
        ...options,
        flags: STRICT,
      });
      return build.linked
        ? { status: "provided", detail: "" }
        : { status: "missing", detail: firstError(build.output) };
    }
    case "compiles": {
      const build = await buildProgram(program([item.header], probe.top ?? "", probe.code), {
        ...options,
        flags: STRICT,
      });
      if (build.linked) return { status: "provided", detail: "" };
      return { status: build.compiled ? "unlinked" : "missing", detail: firstError(build.output) };
    }
    case "rejects": {
      const control = await buildProgram(program([item.header], probe.top ?? "", probe.control), {
        ...options,
        flags: STRICT,
      });
      if (!control.linked) {
        throw new Error(`Probe "${item.id}": the control program must build:\n${control.output}`);
      }
      const build = await buildProgram(program([item.header], probe.top ?? "", probe.code), {
        ...options,
        flags: STRICT,
      });
      return build.compiled
        ? { status: "missing", detail: "accepted without a diagnostic" }
        : { status: "provided", detail: firstError(build.output) };
    }
    case "output": {
      const headers = [...(probe.includes ?? []), item.header];
      // Old libraries may warn about the new format; only the output matters here.
      const build = await buildProgram(program(headers, "", probe.code), {
        ...options,
        flags: ["-w"],
      });
      if (build.wasm === null) {
        throw new Error(`Probe "${item.id}" must build in every configuration:\n${build.output}`);
      }
      const run = await runProgram(build.wasm);
      const printed = `${run.stdout}${run.trap === null ? "" : ` (trap: ${run.trap})`}`;
      return run.stdout === probe.expect && run.exitCode === 0
        ? { status: "provided", detail: "" }
        : { status: "missing", detail: `printed ${JSON.stringify(printed)}` };
    }
  }
}
