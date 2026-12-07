import { describe, expect, it } from "vitest";
import { ManifestError, parseManifest, type BundleManifest } from "../src/manifest.ts";
import { fakeBundle } from "./helpers.ts";

const valid = fakeBundle().manifest;
const parse = (change: (manifest: Record<string, unknown>) => unknown): BundleManifest =>
  parseManifest(change(structuredClone(valid) as unknown as Record<string, unknown>));
const withFiles = (files: unknown[]) => (manifest: Record<string, unknown>) => ({
  ...manifest,
  files,
});

describe("parseManifest", () => {
  it("accepts a complete manifest", () => {
    expect(parseManifest(structuredClone(valid))).toEqual(valid);
  });

  it("rejects other formats, versions, languages and targets", () => {
    expect(() => parse((m) => ({ ...m, format: "other" }))).toThrow("not a Klisson toolchain");
    expect(() => parse((m) => ({ ...m, formatVersion: 1 }))).toThrow(
      "unsupported manifest version",
    );
    expect(() => parse((m) => ({ ...m, language: "c++" }))).toThrow("manifest.language");
    expect(() => parse((m) => ({ ...m, target: "wasm32-wasip2" }))).toThrow("manifest.target");
    expect(() => parseManifest([])).toThrow(ManifestError);
  });

  it("rejects unknown keys instead of ignoring them", () => {
    expect(() => parse((m) => ({ ...m, signature: "x" }))).toThrow("unknown keys: signature");
    const [first] = valid.files;
    expect(() => parse(withFiles([{ ...first, url: "https://elsewhere.test/x" }]))).toThrow(
      "unknown keys: url",
    );
  });

  it("rejects file names that are paths, and malformed sizes and digests", () => {
    const [first, ...rest] = valid.files;
    for (const name of ["../llvm.core.wasm", "dir/file", ".hidden", "", "a b"]) {
      expect(() => parse(withFiles([{ ...first, name }, ...rest]))).toThrow(".name");
    }
    for (const size of [-1, 1.5, "12", 2 ** 40]) {
      expect(() => parse(withFiles([{ ...first, size }, ...rest]))).toThrow(".size is invalid");
    }
    for (const sha256 of ["ABC", "0".repeat(63), "G".repeat(64)]) {
      expect(() => parse(withFiles([{ ...first, sha256 }, ...rest]))).toThrow(".sha256");
    }
    expect(() => parse(withFiles([{ ...first, role: "script" }, ...rest]))).toThrow(".role");
  });

  it("rejects incomplete or inconsistent file lists", () => {
    const [first, ...rest] = valid.files;
    expect(() => parse(withFiles([first, first, ...rest]))).toThrow("listed twice");
    expect(() => parse(withFiles(valid.files.filter((f) => f.role !== "compiler")))).toThrow(
      "no compiler file",
    );
    expect(() => parse(withFiles(valid.files.filter((f) => f.role !== "sysroot")))).toThrow(
      "exactly one sysroot",
    );
    expect(() => parse(withFiles(valid.files.filter((f) => f.role !== "notices")))).toThrow(
      "no licence notices",
    );
    expect(() => parse(withFiles(valid.files.filter((f) => f.role !== "overlay")))).toThrow(
      "exactly one overlay",
    );
    expect(() => parse((m) => ({ ...m, overlays: [] }))).toThrow("exactly one overlay");
    const [overlay] = valid.overlays;
    expect(() => parse((m) => ({ ...m, overlays: [overlay, overlay] }))).toThrow(
      "overlay names must be unique",
    );
  });

  it("rejects unsafe overlay paths", () => {
    const [overlay] = valid.overlays;
    expect(() =>
      parse((m) => ({
        ...m,
        overlays: [{ ...overlay, files: { "../escape.h": "0".repeat(64) } }],
      })),
    ).toThrow("unsafe path");
  });
});
