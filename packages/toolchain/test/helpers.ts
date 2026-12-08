import { createHash } from "node:crypto";
import type { BundleStore } from "../src/cache.ts";
import type { BundleManifest } from "../src/manifest.ts";
import { writeTar } from "../src/tar.ts";
import type { BundlePin, Fetch } from "../src/verify.ts";

export const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

export interface FakeBundle {
  readonly manifest: BundleManifest;
  readonly manifestBytes: Uint8Array;
  readonly pin: BundlePin;
  readonly files: Map<string, Uint8Array>;
}

/** A small bundle with the same shape as a real one. */
export function fakeBundle(change?: (manifest: BundleManifest) => BundleManifest): FakeBundle {
  const overlayFile = bytes("int stdc_answer(void);\n");
  const files = new Map<string, Uint8Array>([
    ["llvm.core.wasm", bytes("compiler")],
    ["llvm.core2.wasm", bytes("compiler 2")],
    ["sysroot-c.tar", writeTar(new Map([["include/stdio.h", bytes("int puts(const char *);\n")]]))],
    ["c23-compat.tar", writeTar(new Map([["c23-compat/include/stdbit.h", overlayFile]]))],
    ["NOTICES.txt", bytes("licences\n")],
  ]);
  const role = (name: string): BundleManifest["files"][number]["role"] =>
    name.startsWith("llvm")
      ? "compiler"
      : name.startsWith("sysroot")
        ? "sysroot"
        : name.endsWith(".tar")
          ? "overlay"
          : "notices";
  let manifest: BundleManifest = {
    format: "klisson-toolchain",
    formatVersion: 0,
    id: "c-test-0123456789ab",
    language: "c",
    target: "wasm32-wasip1",
    compiler: { runtime: "@yowasp/clang 21.1.4-3", version: "clang version 21.1.4" },
    libc: "wasi-libc test",
    files: [...files].map(([name, data]) => ({
      name,
      role: role(name),
      size: data.length,
      sha256: sha256(data),
    })),
    overlays: [
      {
        name: "c23-compat",
        file: "c23-compat.tar",
        standards: ["c23", "c2y"],
        compileFlags: ["-isystem", "c23-compat/include"],
        linkInputs: [],
        files: { "c23-compat/include/stdbit.h": sha256(overlayFile) },
      },
    ],
  };
  if (change !== undefined) manifest = change(manifest);
  const manifestBytes = bytes(`${JSON.stringify(manifest, null, 2)}\n`);
  return {
    manifest,
    manifestBytes,
    pin: { id: manifest.id, manifestSha256: sha256(manifestBytes) },
    files,
  };
}

/**
 * What the fake server answers for one file: bytes, or a function of the
 * attempt number (1 for the first request of that file) and the request.
 */
export type FakeAnswer =
  Uint8Array | ((attempt: number, init: RequestInit | undefined) => Response | Promise<Response>);

/** Serves a fake bundle at https://cdn.test/<id>/, with optional per-file answers. */
export function fakeServer(
  bundle: FakeBundle,
  override: Record<string, FakeAnswer> = {},
): { fetch: Fetch; requested: string[]; urls: string[] } {
  const requested: string[] = [];
  const urls: string[] = [];
  const fetchFile: Fetch = async (url, init) => {
    urls.push(url);
    const name = url.slice(`https://cdn.test/${bundle.manifest.id}/`.length);
    requested.push(name);
    const answer =
      override[name] ?? (name === "manifest.json" ? bundle.manifestBytes : bundle.files.get(name));
    if (typeof answer === "function") {
      return answer(requested.filter((other) => other === name).length, init);
    }
    if (answer === undefined) return new Response("not found", { status: 404 });
    return new Response(answer as BodyInit);
  };
  return { fetch: fetchFile, requested, urls };
}

/** A store in memory. Its entries, keyed "<bundle ID>/<file>", can be damaged by tests. */
export function memoryStore(): BundleStore & { readonly entries: Map<string, Uint8Array> } {
  const entries = new Map<string, Uint8Array>();
  const key = (bundleId: string, file: string): string => `${bundleId}/${file}`;
  return {
    entries,
    get: (bundleId, file) => {
      const bytes = entries.get(key(bundleId, file));
      return Promise.resolve(bytes === undefined ? null : new Response(bytes.slice() as BodyInit));
    },
    put: (bundleId, file, bytes) => {
      entries.set(key(bundleId, file), bytes.slice());
      return Promise.resolve();
    },
    delete: (bundleId, file) => {
      entries.delete(key(bundleId, file));
      return Promise.resolve();
    },
  };
}
