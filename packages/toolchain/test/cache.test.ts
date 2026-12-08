import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheStorageStore, storeKey, TOOLCHAIN_CACHE, type BundleStore } from "../src/cache.ts";
import { BundleDownload, BundleError, type BundleProgress } from "../src/verify.ts";
import { fakeBundle, fakeServer, memoryStore, type FakeBundle } from "./helpers.ts";

const BASE = "https://cdn.test/";
const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const fileNames = (bundle: FakeBundle): string[] => [...bundle.files.keys()];

/** A fetch that fails like a browser without network, and records what was asked. */
function offline(): { fetch: (url: string) => Promise<Response>; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    fetch: (url) => {
      urls.push(url);
      return Promise.reject(new TypeError("Failed to fetch"));
    },
  };
}

/** Loads the bundle once from the fake server into `store`. */
async function warm(bundle: FakeBundle, store: BundleStore): Promise<void> {
  await new BundleDownload(BASE, bundle.pin, { fetch: fakeServer(bundle).fetch, store }).load();
}

function stored(store: ReturnType<typeof memoryStore>, bundle: FakeBundle, file: string) {
  const bytes = store.entries.get(`${bundle.pin.id}/${file}`);
  if (bytes === undefined) throw new Error(`${file} is not in the store`);
  return bytes;
}

async function rejection(promise: Promise<unknown>): Promise<BundleError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof BundleError) return error;
    throw error;
  }
  throw new Error("expected a BundleError");
}

describe("BundleDownload with a store", () => {
  it("stores the manifest and every verified file under the bundle ID", async () => {
    const bundle = fakeBundle();
    const store = memoryStore();
    await warm(bundle, store);
    expect([...store.entries.keys()].sort()).toEqual(
      ["manifest.json", ...fileNames(bundle)].map((name) => `${bundle.pin.id}/${name}`).sort(),
    );
    expect(stored(store, bundle, "manifest.json")).toEqual(bundle.manifestBytes);
    for (const [name, bytes] of bundle.files) expect(stored(store, bundle, name)).toEqual(bytes);
  });

  it("loads a stored bundle without downloading anything", async () => {
    const bundle = fakeBundle();
    const store = memoryStore();
    await warm(bundle, store);

    const network = offline();
    const events: BundleProgress[] = [];
    const verified = await new BundleDownload(BASE, bundle.pin, {
      fetch: network.fetch,
      store,
      onProgress: (progress) => events.push(progress),
    }).load();
    expect(network.urls).toEqual([]);
    expect(verified.manifest).toEqual(bundle.manifest);
    expect(new Map(verified.files)).toEqual(bundle.files);

    // One "cache" event per file, after it was verified, in manifest order.
    expect(events.map((event) => [event.file, event.source])).toEqual(
      ["manifest.json", ...fileNames(bundle)].map((name) => [name, "cache"]),
    );
    const total = [...bundle.files.values()].reduce((sum, bytes) => sum + bytes.length, 0);
    expect(events.at(-1)).toEqual({
      file: "NOTICES.txt",
      attempt: 1,
      doneBytes: total,
      totalBytes: total,
      source: "cache",
    });
  });

  it("downloads again only the stored files that changed, and replaces them", async () => {
    const bundle = fakeBundle();
    const store = memoryStore();
    await warm(bundle, store);
    const id = bundle.pin.id;
    const flipped = stored(store, bundle, "sysroot-c.tar").slice();
    flipped[100] = (flipped[100] ?? 0) ^ 0x01;
    store.entries.set(`${id}/sysroot-c.tar`, flipped); // same size, other content
    store.entries.set(`${id}/llvm.core2.wasm`, text("compiler")); // shorter
    store.entries.set(`${id}/NOTICES.txt`, text("licences\nand more\n")); // longer

    const server = fakeServer(bundle);
    const events: BundleProgress[] = [];
    const verified = await new BundleDownload(BASE, bundle.pin, {
      fetch: server.fetch,
      store,
      onProgress: (progress) => events.push(progress),
    }).load();
    expect(server.requested).toEqual(["llvm.core2.wasm", "sysroot-c.tar", "NOTICES.txt"]);
    expect(new Map(verified.files)).toEqual(bundle.files);
    for (const [name, bytes] of bundle.files) expect(stored(store, bundle, name)).toEqual(bytes);
    const sources = Object.fromEntries(events.map((event) => [event.file, event.source]));
    expect(sources).toEqual({
      "manifest.json": "cache",
      "llvm.core.wasm": "cache",
      "llvm.core2.wasm": "network",
      "sysroot-c.tar": "network",
      "c23-compat.tar": "cache",
      "NOTICES.txt": "network",
    });
  });

  it("ignores a stored manifest that is not the pinned one", async () => {
    const bundle = fakeBundle();
    const store = memoryStore();
    await warm(bundle, store);
    const other = fakeBundle((manifest) => ({ ...manifest, libc: "wasi-libc other" }));
    store.entries.set(`${bundle.pin.id}/manifest.json`, other.manifestBytes);

    const server = fakeServer(bundle);
    await new BundleDownload(BASE, bundle.pin, { fetch: server.fetch, store }).load();
    expect(server.requested).toEqual(["manifest.json"]);
    expect(stored(store, bundle, "manifest.json")).toEqual(bundle.manifestBytes);
  });

  it("reads a stored file no further than the manifest's size for it", async () => {
    const bundle = fakeBundle();
    const store = memoryStore();
    await warm(bundle, store);
    // A stored copy of 1 MB where the manifest expects 8 bytes.
    let pulled = 0;
    const oversized: BundleStore = {
      ...store,
      get: (bundleId, file) =>
        file === "llvm.core.wasm"
          ? Promise.resolve(
              new Response(
                new ReadableStream<Uint8Array>({
                  pull(controller) {
                    pulled++;
                    controller.enqueue(new Uint8Array(1024));
                    if (pulled === 1024) controller.close();
                  },
                }),
              ),
            )
          : store.get(bundleId, file),
    };
    const server = fakeServer(bundle);
    await new BundleDownload(BASE, bundle.pin, { fetch: server.fetch, store: oversized }).load();
    expect(pulled).toBeLessThan(5);
    expect(server.requested).toEqual(["llvm.core.wasm"]);
  });

  it("downloads as usual when the store fails or its copy breaks while read", async () => {
    const bundle = fakeBundle();
    const failing: BundleStore = {
      get: () => Promise.reject(new DOMException("denied", "SecurityError")),
      put: () => Promise.reject(new DOMException("full", "QuotaExceededError")),
      delete: () => Promise.reject(new Error("unavailable")),
    };
    const server = fakeServer(bundle);
    const verified = await new BundleDownload(BASE, bundle.pin, {
      fetch: server.fetch,
      store: failing,
    }).load();
    expect(new Map(verified.files)).toEqual(bundle.files);
    expect(server.requested).toEqual(["manifest.json", ...fileNames(bundle)]);

    const broken: BundleStore = {
      ...failing,
      get: () =>
        Promise.resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new Uint8Array(4));
                controller.error(new TypeError("disk error"));
              },
            }),
          ),
        ),
    };
    const again = fakeServer(bundle);
    await new BundleDownload(BASE, bundle.pin, { fetch: again.fetch, store: broken }).load();
    expect(again.requested).toEqual(["manifest.json", ...fileNames(bundle)]);
  });

  it("never stores a manifest or a file that failed verification", async () => {
    const bundle = fakeBundle();
    const wrongManifest = memoryStore();
    const other = fakeBundle((manifest) => ({ ...manifest, libc: "wasi-libc other" }));
    const server = fakeServer(bundle, { "manifest.json": other.manifestBytes });
    const manifestError = await rejection(
      new BundleDownload(BASE, bundle.pin, { fetch: server.fetch, store: wrongManifest }).load(),
    );
    expect(manifestError.code).toBe("manifest-digest");
    expect(wrongManifest.entries.size).toBe(0);

    const store = memoryStore();
    const size = bundle.files.get("c23-compat.tar")?.length ?? 0;
    const changed = fakeServer(bundle, { "c23-compat.tar": new Uint8Array(size) });
    const fileError = await rejection(
      new BundleDownload(BASE, bundle.pin, { fetch: changed.fetch, store }).load(),
    );
    expect(fileError).toMatchObject({ code: "file-digest", file: "c23-compat.tar" });
    expect([...store.entries.keys()]).toEqual(
      ["manifest.json", "llvm.core.wasm", "llvm.core2.wasm", "sysroot-c.tar"].map(
        (name) => `${bundle.pin.id}/${name}`,
      ),
    );
  });

  it("keeps a good stored copy when cancelled while reading it", async () => {
    const bundle = fakeBundle();
    const store = memoryStore();
    await warm(bundle, store);
    const controller = new AbortController();
    const slow: BundleStore = {
      ...store,
      get: async (bundleId, file) => {
        if (file !== "sysroot-c.tar") return store.get(bundleId, file);
        const bytes = stored(store, bundle, file);
        return new Response(
          new ReadableStream<Uint8Array>({
            start(stream) {
              stream.enqueue(bytes.slice(0, 16));
              controller.abort(); // cancelled while the rest is still being read
            },
          }),
        );
      },
    };
    const network = offline();
    const error = await rejection(
      new BundleDownload(BASE, bundle.pin, { fetch: network.fetch, store: slow }).load(
        controller.signal,
      ),
    );
    expect(error).toMatchObject({ code: "cancelled", file: "sysroot-c.tar" });
    expect(stored(store, bundle, "sysroot-c.tar")).toEqual(bundle.files.get("sysroot-c.tar"));

    await new BundleDownload(BASE, bundle.pin, { fetch: network.fetch, store }).load();
    expect(network.urls).toEqual([]);
  });

  it("keeps bundles apart by ID", async () => {
    const bundle = fakeBundle();
    const store = memoryStore();
    await warm(bundle, store);
    const next = fakeBundle((manifest) => ({ ...manifest, id: "c-test-ba9876543210" }));
    const server = fakeServer(next);
    await new BundleDownload(BASE, next.pin, { fetch: server.fetch, store }).load();
    expect(server.requested).toEqual(["manifest.json", ...fileNames(next)]);
    expect(store.entries.size).toBe(2 * (1 + bundle.files.size));
  });
});

describe("cacheStorageStore", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps files in its own cache, under reserved URLs per bundle ID and file", async () => {
    const opened: string[] = [];
    const entries = new Map<string, Response>();
    vi.stubGlobal("caches", {
      open: (name: string) => {
        opened.push(name);
        return Promise.resolve({
          match: (key: string) => Promise.resolve(entries.get(key)?.clone()),
          put: (key: string, response: Response) => {
            entries.set(key, response);
            return Promise.resolve();
          },
          delete: (key: string) => Promise.resolve(entries.delete(key)),
        });
      },
    });
    const store = cacheStorageStore();
    expect(await store.get("c-a", "llvm.core.wasm")).toBeNull();
    await store.put("c-a", "llvm.core.wasm", new Uint8Array([1, 2, 3]));
    expect([...entries.keys()]).toEqual(["https://toolchain.klisson.invalid/c-a/llvm.core.wasm"]);
    const response = await store.get("c-a", "llvm.core.wasm");
    expect(new Uint8Array((await response?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(
      new Uint8Array([1, 2, 3]),
    );
    expect(await store.get("c-b", "llvm.core.wasm")).toBeNull();
    await store.delete("c-a", "llvm.core.wasm");
    expect(entries.size).toBe(0);
    expect(opened).toEqual([TOOLCHAIN_CACHE]);
  });

  it("escapes bundle IDs and file names in its keys", () => {
    expect(storeKey("c-x y", "a/b.tar")).toBe(
      "https://toolchain.klisson.invalid/c-x%20y/a%2Fb.tar",
    );
  });

  it("fails without Cache Storage, and the loader then simply downloads", async () => {
    vi.stubGlobal("caches", undefined);
    const store = cacheStorageStore();
    await expect(store.get("c-a", "manifest.json")).rejects.toThrow(TypeError);

    const bundle = fakeBundle();
    const server = fakeServer(bundle);
    await new BundleDownload(BASE, bundle.pin, { fetch: server.fetch, store }).load();
    expect(server.requested).toEqual(["manifest.json", ...fileNames(bundle)]);
  });
});
