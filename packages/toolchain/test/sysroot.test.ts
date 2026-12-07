// Runs on the real sysroot of the pinned @yowasp/clang.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readTar } from "../src/tar.ts";
import { isCxxOnly, splitSysroot } from "../scripts/sysroot.ts";

const gen = dirname(fileURLToPath(import.meta.resolve("@yowasp/clang")));
const upstream = new Uint8Array(readFileSync(join(gen, "llvm-resources.tar")));
const split = splitSysroot(upstream);
const cPaths = new Set(readTar(split.c).map((entry) => entry.path));

describe("C sysroot", () => {
  it("leaves out only the C++ standard library", () => {
    for (const entry of split.removed) {
      expect(entry.path).toMatch(
        /^(include\/c\+\+|share\/libc\+\+|lib\/wasm32-wasip1\/libc\+\+|include\/cuda_wrappers)/,
      );
    }
    for (const path of cPaths) expect(path).not.toMatch(/c\+\+/);
    expect(split.removed.map((entry) => entry.path)).toEqual(
      expect.arrayContaining(["include/c++/v1/iostream", "lib/wasm32-wasip1/libc++.a"]),
    );
  });

  it("keeps the C library, the C runtime and the compiler's own headers", () => {
    for (const path of [
      "include/wasm32-wasip1/stdio.h",
      "include/stddef.h",
      "include/stdckdint.h",
      "lib/wasm32-wasip1/libc.a",
      "lib/wasm32-wasip1/crt1-command.o",
      "lib/wasm32-wasip1/libc-printscan-long-double.a",
      "lib/wasm32-wasip1/libwasi-emulated-process-clocks.a",
      "lib/wasm32-unknown-wasip1/libclang_rt.builtins.a",
    ]) {
      expect(cPaths.has(path), path).toBe(true);
    }
  });

  it("copies every kept entry unchanged and in upstream order", () => {
    const original = readTar(upstream).filter((entry) => !isCxxOnly(entry.path));
    const kept = readTar(split.c);
    expect(kept.map((entry) => entry.path)).toEqual(original.map((entry) => entry.path));
    expect(
      kept.every(
        (entry, i) => Buffer.compare(entry.raw, original[i]?.raw ?? new Uint8Array()) === 0,
      ),
    ).toBe(true);
    expect(split.kept.length + split.removed.length).toBe(readTar(upstream).length);
  });
});
