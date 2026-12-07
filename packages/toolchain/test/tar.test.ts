import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isSafeRelativePath, joinTar, readTar, writeTar } from "../src/tar.ts";

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const files = new Map([
  ["c23-compat/lib/libc23compat.a", new Uint8Array(1500).fill(7)],
  ["c23-compat/include/stdbit.h", bytes("/* stdbit */\n")],
  ["c23-compat/include/__klisson_c23compat/stdbit-extra.h", bytes("")],
]);

describe("writeTar and readTar", () => {
  it("round-trip files, with each directory before its contents", () => {
    const entries = readTar(writeTar(files));
    expect(entries.map((entry) => `${entry.type} ${entry.path}`)).toEqual([
      "directory c23-compat",
      "directory c23-compat/include",
      "directory c23-compat/include/__klisson_c23compat",
      "file c23-compat/include/__klisson_c23compat/stdbit-extra.h",
      "file c23-compat/include/stdbit.h",
      "directory c23-compat/lib",
      "file c23-compat/lib/libc23compat.a",
    ]);
    for (const entry of entries.filter((e) => e.type === "file")) {
      expect(entry.data).toEqual(files.get(entry.path));
    }
  });

  it("write the same bytes for the same files in any order", () => {
    const reversed = new Map([...files].reverse());
    expect(writeTar(reversed)).toEqual(writeTar(files));
  });

  it("write archives that the system tar reads", () => {
    const dir = mkdtempSync(join(tmpdir(), "klisson-tar-"));
    const archive = join(dir, "test.tar");
    writeFileSync(archive, writeTar(files));
    const listing = execFileSync("tar", ["-tvf", archive], { encoding: "utf8" });
    expect(listing).toContain("c23-compat/lib/libc23compat.a");
    expect(listing).toMatch(/-rw-r--r-- 0\/0 +1500 1970-01-01/);
  });

  it("joinTar rebuilds an archive from some of its entries, byte for byte", () => {
    const archive = writeTar(files);
    expect(joinTar(readTar(archive))).toEqual(archive);
    const withoutLib = readTar(archive).filter((entry) => !entry.path.includes("lib"));
    expect(readTar(joinTar(withoutLib)).map((entry) => entry.path)).toEqual(
      withoutLib.map((entry) => entry.path),
    );
  });

  it("refuse unsafe paths, links, damaged headers and truncated archives", () => {
    expect(() => writeTar(new Map([["../escape", bytes("")]]))).toThrow("unsafe path");
    expect(() =>
      writeTar(
        new Map([
          ["a", bytes("")],
          ["a/b", bytes("")],
        ]),
      ),
    ).toThrow("both a file and a directory");
    const archive = writeTar(new Map([["a.h", bytes("x")]]));

    const link = archive.slice();
    link[156] = "2".charCodeAt(0); // symbolic link
    expect(() => readTar(link)).toThrow(/checksum|unsupported entry type/);

    const damaged = archive.slice();
    damaged[0] = "b".charCodeAt(0);
    expect(() => readTar(damaged)).toThrow("bad header checksum");

    expect(() => readTar(archive.subarray(0, 512))).toThrow(/truncated|end marker/);
  });

  it("checks relative paths strictly", () => {
    for (const path of ["include/stdio.h", "a", "a/b.c"])
      expect(isSafeRelativePath(path)).toBe(true);
    for (const path of ["", "/etc/passwd", "a/../b", "./a", "a//b", "a/", "a\\b"]) {
      expect(isSafeRelativePath(path)).toBe(false);
    }
  });
});
