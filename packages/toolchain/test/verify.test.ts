import { describe, expect, it } from "vitest";
import {
  BundleDownload,
  BundleError,
  loadVerifiedBundle,
  sha256Hex,
  type BundleProgress,
} from "../src/verify.ts";
import { fakeBundle, fakeServer, sha256, type FakeAnswer } from "./helpers.ts";

const BASE = "https://cdn.test/";
const NO_WAIT = { retryDelayMs: 0 };

async function rejection(promise: Promise<unknown>): Promise<BundleError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BundleError) return error;
    throw error;
  }
  throw new Error("expected a BundleError");
}

/** A response whose body fails after `bytes`, like a dropped connection. */
const cutAfter = (bytes: Uint8Array, count: number): Response =>
  new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, count));
        controller.error(new TypeError("network error"));
      },
    }),
  );

/** A response that never ends until the request is aborted. */
const hanging = (_attempt: number, init: RequestInit | undefined): Promise<Response> =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("aborted", "AbortError"));
    });
  });

const fileNames = (bundle: ReturnType<typeof fakeBundle>): string[] => [...bundle.files.keys()];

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
    const verified = await loadVerifiedBundle(BASE, bundle.pin, { fetch: server.fetch });
    expect(verified.manifest).toEqual(bundle.manifest);
    expect([...verified.files.keys()]).toEqual(fileNames(bundle));
    expect(server.urls[0]).toBe(`https://cdn.test/${bundle.pin.id}/manifest.json`);
    expect(server.requested).toEqual(["manifest.json", ...fileNames(bundle)]);
  });

  it("rejects a manifest that is not the pinned one, before downloading files", async () => {
    const bundle = fakeBundle();
    const other = fakeBundle((manifest) => ({ ...manifest, libc: "wasi-libc other" }));
    const server = fakeServer(bundle, { "manifest.json": other.manifestBytes });
    const error = await rejection(loadVerifiedBundle(BASE, bundle.pin, { fetch: server.fetch }));
    expect(error).toMatchObject({
      code: "manifest-digest",
      file: "manifest.json",
      retryable: false,
    });
    expect(server.requested).toEqual(["manifest.json"]);
  });

  it("rejects a pinned manifest that is not valid", async () => {
    const bundle = fakeBundle((manifest) => ({ ...manifest, formatVersion: 1 as 0 }));
    const server = fakeServer(bundle);
    const error = await rejection(loadVerifiedBundle(BASE, bundle.pin, { fetch: server.fetch }));
    expect(error).toMatchObject({ code: "manifest-invalid", file: "manifest.json" });
    expect(error.message).toContain("unsupported manifest version 1");
  });

  it("rejects a pinned manifest that is not JSON", async () => {
    const bundle = fakeBundle();
    const text = new TextEncoder().encode("{ not json");
    const pin = { id: bundle.pin.id, manifestSha256: sha256(text) };
    const server = fakeServer(bundle, { "manifest.json": text });
    const error = await rejection(loadVerifiedBundle(BASE, pin, { fetch: server.fetch }));
    expect(error.code).toBe("manifest-invalid");
  });

  it("rejects a manifest that describes another bundle", async () => {
    const bundle = fakeBundle();
    const pin = { id: "c-other", manifestSha256: bundle.pin.manifestSha256 };
    const server = fakeServer(bundle);
    const fetchAny = (url: string) => server.fetch(url.replace("/c-other/", `/${bundle.pin.id}/`));
    const error = await rejection(loadVerifiedBundle(BASE, pin, { fetch: fetchAny }));
    expect(error).toMatchObject({ code: "manifest-invalid" });
    expect(error.message).toContain("not c-other");
  });

  it("rejects a file whose content changed, without retrying", async () => {
    const bundle = fakeBundle();
    const server = fakeServer(bundle, { "llvm.core.wasm": new TextEncoder().encode("compilex") });
    const error = await rejection(
      loadVerifiedBundle(BASE, bundle.pin, { fetch: server.fetch, ...NO_WAIT }),
    );
    expect(error).toMatchObject({ code: "file-digest", file: "llvm.core.wasm", retryable: false });
    expect(server.requested.filter((name) => name === "llvm.core.wasm")).toHaveLength(1);
  });

  it("rejects truncated files after retrying, and oversized files at once", async () => {
    const bundle = fakeBundle();
    const short = fakeServer(bundle, { "NOTICES.txt": new TextEncoder().encode("licences") });
    const shortError = await rejection(
      loadVerifiedBundle(BASE, bundle.pin, { fetch: short.fetch, ...NO_WAIT }),
    );
    expect(shortError).toMatchObject({ code: "file-size", file: "NOTICES.txt", retryable: true });
    expect(short.requested.filter((name) => name === "NOTICES.txt")).toHaveLength(3);

    // An endless response is cut off as soon as it passes the expected size.
    let pulled = 0;
    const endless = (): Response =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulled++;
            controller.enqueue(new Uint8Array(1024));
          },
        }),
      );
    const long = fakeServer(bundle, { "NOTICES.txt": endless });
    const longError = await rejection(
      loadVerifiedBundle(BASE, bundle.pin, { fetch: long.fetch, ...NO_WAIT }),
    );
    expect(longError).toMatchObject({ code: "file-size", file: "NOTICES.txt", retryable: false });
    expect(pulled).toBeLessThan(5);
  });

  it("reports missing files as permanent and network failures as retryable", async () => {
    const bundle = fakeBundle();
    const missing = fakeServer(bundle, {
      "sysroot-c.tar": () => new Response("", { status: 404 }),
    });
    const notFound = await rejection(
      loadVerifiedBundle(BASE, bundle.pin, { fetch: missing.fetch, ...NO_WAIT }),
    );
    expect(notFound).toMatchObject({ code: "download", file: "sysroot-c.tar", retryable: false });
    expect(missing.requested.filter((name) => name === "sysroot-c.tar")).toHaveLength(1);

    const offline = () => Promise.reject(new TypeError("Failed to fetch"));
    const failed = await rejection(
      loadVerifiedBundle(BASE, bundle.pin, { fetch: offline, ...NO_WAIT }),
    );
    expect(failed).toMatchObject({ code: "download", file: "manifest.json", retryable: true });
  });
});

describe("BundleDownload", () => {
  it("reports progress from the manifest to the last byte", async () => {
    const bundle = fakeBundle();
    const events: BundleProgress[] = [];
    const download = new BundleDownload(BASE, bundle.pin, {
      fetch: fakeServer(bundle).fetch,
      onProgress: (progress) => events.push(progress),
    });
    await download.load();
    const total = [...bundle.files.values()].reduce((sum, bytes) => sum + bytes.length, 0);
    expect(events[0]).toEqual({
      file: "manifest.json",
      attempt: 1,
      doneBytes: 0,
      totalBytes: 0,
      source: "network",
    });
    expect(events.at(-1)).toEqual({
      file: "NOTICES.txt",
      attempt: 1,
      doneBytes: total,
      totalBytes: total,
      source: "network",
    });
    const files = events.slice(1);
    expect(files.every((event) => event.totalBytes === total)).toBe(true);
    expect(
      files.every((event, i) => i === 0 || event.doneBytes >= (files[i - 1]?.doneBytes ?? 0)),
    ).toBe(true);
    expect([...new Set(files.map((event) => event.file))]).toEqual(fileNames(bundle));
  });

  it("retries an interrupted file by itself and reports the attempt", async () => {
    const bundle = fakeBundle();
    const sysroot = bundle.files.get("sysroot-c.tar") ?? new Uint8Array();
    const answers: Record<string, FakeAnswer> = {
      "manifest.json": (attempt) =>
        attempt === 1
          ? Promise.reject(new TypeError("Failed to fetch"))
          : new Response(bundle.manifestBytes as BodyInit),
      "sysroot-c.tar": (attempt) =>
        attempt === 1 ? cutAfter(sysroot, 100) : new Response(sysroot as BodyInit),
      "NOTICES.txt": (attempt) =>
        attempt < 3
          ? new Response("busy", { status: 503 })
          : new Response(bundle.files.get("NOTICES.txt") as BodyInit),
    };
    const server = fakeServer(bundle, answers);
    const events: BundleProgress[] = [];
    const download = new BundleDownload(BASE, bundle.pin, {
      fetch: server.fetch,
      onProgress: (progress) => events.push(progress),
      ...NO_WAIT,
    });
    const verified = await download.load();
    expect([...verified.files.keys()]).toEqual(fileNames(bundle));
    const count = (name: string): number => server.requested.filter((n) => n === name).length;
    expect([count("manifest.json"), count("sysroot-c.tar"), count("NOTICES.txt")]).toEqual([
      2, 2, 3,
    ]);
    expect(events).toContainEqual(expect.objectContaining({ file: "sysroot-c.tar", attempt: 2 }));
    expect(events).toContainEqual(expect.objectContaining({ file: "NOTICES.txt", attempt: 3 }));
  });

  it("waits longer before each automatic retry", async () => {
    const bundle = fakeBundle();
    const times: number[] = [];
    const server = fakeServer(bundle, {
      "manifest.json": () => {
        times.push(performance.now());
        return Promise.reject(new TypeError("Failed to fetch"));
      },
    });
    const download = new BundleDownload(BASE, bundle.pin, {
      fetch: server.fetch,
      retries: 2,
      retryDelayMs: 40,
    });
    await rejection(download.load());
    expect(times).toHaveLength(3);
    const [first = 0, second = 0, third = 0] = times;
    expect(second - first).toBeGreaterThanOrEqual(35);
    expect(third - second).toBeGreaterThanOrEqual(75);
  });

  it("can be cancelled, and a later load downloads only what is missing", async () => {
    const bundle = fakeBundle();
    let hang = true;
    const server = fakeServer(bundle, {
      "c23-compat.tar": (attempt, init) =>
        hang
          ? hanging(attempt, init)
          : new Response(bundle.files.get("c23-compat.tar") as BodyInit),
    });
    const events: BundleProgress[] = [];
    const download = new BundleDownload(BASE, bundle.pin, {
      fetch: server.fetch,
      onProgress: (progress) => events.push(progress),
    });
    const controller = new AbortController();
    const first = download.load(controller.signal);
    await expect.poll(() => events.at(-1)?.file).toBe("c23-compat.tar");
    controller.abort();
    const error = await rejection(first);
    expect(error).toMatchObject({ code: "cancelled", file: "c23-compat.tar", retryable: false });
    expect(download.verifiedFiles).toEqual(["llvm.core.wasm", "llvm.core2.wasm", "sysroot-c.tar"]);

    hang = false;
    const verified = await download.load(new AbortController().signal);
    expect([...verified.files.keys()]).toEqual(fileNames(bundle));
    // Each finished file and the manifest were downloaded once; only the
    // cancelled file was requested again.
    expect(server.requested).toEqual([
      "manifest.json",
      "llvm.core.wasm",
      "llvm.core2.wasm",
      "sysroot-c.tar",
      "c23-compat.tar",
      "c23-compat.tar",
      "NOTICES.txt",
    ]);
  });

  it("stops waiting for a retry when cancelled", async () => {
    const bundle = fakeBundle();
    const server = fakeServer(bundle, {
      "manifest.json": () => Promise.reject(new TypeError("Failed to fetch")),
    });
    const download = new BundleDownload(BASE, bundle.pin, {
      fetch: server.fetch,
      retryDelayMs: 60_000,
    });
    const controller = new AbortController();
    const loading = download.load(controller.signal);
    await expect.poll(() => server.requested.length).toBe(1);
    controller.abort();
    expect(await rejection(loading)).toMatchObject({ code: "cancelled", file: "manifest.json" });
  });

  it("does not start when already cancelled, nor twice at once", async () => {
    const bundle = fakeBundle();
    const server = fakeServer(bundle);
    const download = new BundleDownload(BASE, bundle.pin, { fetch: server.fetch });
    const controller = new AbortController();
    controller.abort();
    expect(await rejection(download.load(controller.signal))).toMatchObject({ code: "cancelled" });
    expect(server.requested).toEqual([]);

    const running = download.load();
    await expect(download.load()).rejects.toThrow("already downloading");
    await running;
  });
});
