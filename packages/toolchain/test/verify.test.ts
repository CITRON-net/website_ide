import { describe, expect, it } from "vitest";
import { BundleError, loadVerifiedBundle, sha256Hex } from "../src/verify.ts";
import { fakeBundle, fakeServer, sha256 } from "./helpers.ts";

const BASE = "https://cdn.test/";

async function rejection(promise: Promise<unknown>): Promise<BundleError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BundleError) return error;
    throw error;
  }
  throw new Error("expected a BundleError");
}

describe("sha256Hex", () => {
  it("matches Node's SHA-256", async () => {
    const bytes = new TextEncoder().encode("Klisson");
    expect(await sha256Hex(bytes)).toBe(sha256(bytes));
  });
});

describe("loadVerifiedBundle", () => {
  it("returns every file of a bundle that matches its pin", async () => {
    const bundle = fakeBundle();
    const server = fakeServer(bundle);
    const verified = await loadVerifiedBundle(BASE, bundle.pin, server.fetch);
    expect(verified.manifest).toEqual(bundle.manifest);
    expect([...verified.files.keys()]).toEqual([...bundle.files.keys()]);
    expect(server.requested[0]).toBe(`https://cdn.test/${bundle.pin.id}/manifest.json`);
    expect(server.requested).toHaveLength(bundle.files.size + 1);
  });

  it("rejects a manifest that is not the pinned one, before downloading files", async () => {
    const bundle = fakeBundle();
    const other = fakeBundle((manifest) => ({ ...manifest, libc: "wasi-libc other" }));
    const server = fakeServer(bundle, { "manifest.json": other.manifestBytes });
    const error = await rejection(loadVerifiedBundle(BASE, bundle.pin, server.fetch));
    expect(error).toMatchObject({ code: "manifest-digest", file: "manifest.json" });
    expect(server.requested).toHaveLength(1);
  });

  it("rejects a pinned manifest that is not valid", async () => {
    const bundle = fakeBundle((manifest) => ({ ...manifest, formatVersion: 1 as 0 }));
    const error = await rejection(loadVerifiedBundle(BASE, bundle.pin, fakeServer(bundle).fetch));
    expect(error).toMatchObject({ code: "manifest-invalid", file: "manifest.json" });
    expect(error.message).toContain("unsupported manifest version 1");
  });

  it("rejects a pinned manifest that is not JSON", async () => {
    const bundle = fakeBundle();
    const text = new TextEncoder().encode("{ not json");
    const pin = { id: bundle.pin.id, manifestSha256: sha256(text) };
    const server = fakeServer(bundle, { "manifest.json": text });
    const error = await rejection(loadVerifiedBundle(BASE, pin, server.fetch));
    expect(error.code).toBe("manifest-invalid");
  });

  it("rejects a manifest that describes another bundle", async () => {
    const bundle = fakeBundle();
    const pin = { id: "c-other", manifestSha256: bundle.pin.manifestSha256 };
    const server = fakeServer(bundle, { "manifest.json": bundle.manifestBytes });
    const fetchAny = (url: string) => server.fetch(url.replace("/c-other/", `/${bundle.pin.id}/`));
    const error = await rejection(loadVerifiedBundle(BASE, pin, fetchAny));
    expect(error).toMatchObject({ code: "manifest-invalid" });
    expect(error.message).toContain("not c-other");
  });

  it("rejects a file whose content changed", async () => {
    const bundle = fakeBundle();
    const changed = new TextEncoder().encode("compilex");
    const server = fakeServer(bundle, { "llvm.core.wasm": changed });
    const error = await rejection(loadVerifiedBundle(BASE, bundle.pin, server.fetch));
    expect(error).toMatchObject({ code: "file-digest", file: "llvm.core.wasm" });
  });

  it("rejects truncated and oversized files", async () => {
    const bundle = fakeBundle();
    const short = fakeServer(bundle, { "NOTICES.txt": new TextEncoder().encode("licences") });
    expect(await rejection(loadVerifiedBundle(BASE, bundle.pin, short.fetch))).toMatchObject({
      code: "file-size",
      file: "NOTICES.txt",
    });

    // An endless response is cut off as soon as it passes the expected size.
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(1024));
      },
    });
    const long = fakeServer(bundle, { "NOTICES.txt": new Response(endless) });
    expect(await rejection(loadVerifiedBundle(BASE, bundle.pin, long.fetch))).toMatchObject({
      code: "file-size",
      file: "NOTICES.txt",
    });
    expect(pulled).toBeLessThan(5);
  });

  it("reports HTTP errors, network errors and interrupted downloads as download failures", async () => {
    const bundle = fakeBundle();
    const missing = fakeServer(bundle, { "sysroot-c.tar": new Response("", { status: 404 }) });
    expect(await rejection(loadVerifiedBundle(BASE, bundle.pin, missing.fetch))).toMatchObject({
      code: "download",
      file: "sysroot-c.tar",
    });

    const offline = () => Promise.reject(new TypeError("Failed to fetch"));
    expect(await rejection(loadVerifiedBundle(BASE, bundle.pin, offline))).toMatchObject({
      code: "download",
      file: "manifest.json",
    });

    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new TypeError("network changed"));
      },
    });
    const interrupted = fakeServer(bundle, { "llvm.core.wasm": new Response(broken) });
    expect(await rejection(loadVerifiedBundle(BASE, bundle.pin, interrupted.fetch))).toMatchObject({
      code: "download",
      file: "llvm.core.wasm",
    });
  });
});
