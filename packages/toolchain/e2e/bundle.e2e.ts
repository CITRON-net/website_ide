/**
 * WEB-02 acceptance: a clean browser downloads the pinned C bundle, verifies
 * its manifest and every file, and only then uses it. Altered bundles are
 * rejected before the compiler starts.
 *
 * WEB-03 acceptance: the download shows progress, can be cancelled, retries
 * by itself after a network failure and on request after a failure, and an
 * interrupted download never changes the page's draft or activates an
 * incomplete bundle.
 *
 * WEB-04 acceptance: verified files are kept in a browser cache of their own,
 * so a warm load downloads nothing; a damaged cached file is rejected and
 * downloaded again.
 */
import { expect, test, type Page, type Route } from "@playwright/test";
import { storeKey, TOOLCHAIN_CACHE } from "../src/cache.ts";
import { PINNED_C_BUNDLE } from "../src/pinned.ts";

const folder = `/${PINNED_C_BUNDLE.id}/`;
/** The chunk built from @yowasp/clang's gen/bundle.js, imported only on activation. */
const TOOLCHAIN_CHUNK = /^\/assets\/bundle-[\w-]+\.js$/;
const BUNDLE_FILES = [
  "NOTICES.txt",
  "c23-compat.tar",
  "llvm.core.wasm",
  "llvm.core2.wasm",
  "llvm.core3.wasm",
  "llvm.core4.wasm",
  "manifest.json",
  "sysroot-c.tar",
];
const DRAFT = "int main(void) { return 0; } /* unsaved draft */";

interface CheckPage {
  /** Paths of every request the page and its workers made. */
  readonly requests: string[];
  readonly errors: string[];
}

async function openCheck(page: Page): Promise<CheckPage> {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  return { requests, errors };
}

async function finalState(page: Page, pattern = /^(done|rejected|error)$/): Promise<string> {
  await expect(page.locator("#state")).toHaveAttribute("data-state", pattern, {
    timeout: 110_000,
  });
  return (await page.locator("#state").getAttribute("data-state")) ?? "";
}

async function result(page: Page): Promise<Record<string, unknown>> {
  return JSON.parse((await page.locator("#result").textContent()) ?? "{}") as Record<
    string,
    unknown
  >;
}

/** How many times each bundle file was requested. */
const requestCounts = (requests: string[]): Record<string, number> =>
  Object.fromEntries(
    BUNDLE_FILES.map((name) => [
      name,
      requests.filter((path) => path === `${folder}${name}`).length,
    ]),
  );
const once = (overrides: Record<string, number> = {}): Record<string, number> => ({
  ...Object.fromEntries(BUNDLE_FILES.map((name) => [name, 1])),
  ...overrides,
});

/** The same source ("network" or "cache") for every bundle file. */
const allFrom = (source: string): Record<string, string> =>
  Object.fromEntries(BUNDLE_FILES.map((name) => [name, source]));

/** The URLs of everything in the toolchain cache, sorted. */
const cachedKeys = (page: Page): Promise<string[]> =>
  page.evaluate(async (name) => {
    const cache = await caches.open(name);
    return (await cache.keys()).map((request) => request.url).sort();
  }, TOOLCHAIN_CACHE);

/** Bundle files requested since `from`, the length of `requests` at that time. */
const bundleRequestsSince = (requests: string[], from: number): string[] =>
  requests.slice(from).filter((path) => path.startsWith(folder));

/** Types a draft and marks the page, to prove later that neither was lost. */
async function writeDraft(page: Page): Promise<void> {
  await page.locator("#draft").fill(DRAFT);
  await page.evaluate(() => {
    (window as unknown as { pageMarker: string }).pageMarker = "same page";
  });
}

async function expectDraftKept(page: Page): Promise<void> {
  await expect(page.locator("#draft")).toHaveValue(DRAFT);
  const marker = await page.evaluate(
    () => (window as unknown as { pageMarker?: string }).pageMarker,
  );
  expect(marker).toBe("same page");
}

/**
 * A page in a persistent profile, as in an ordinary browser window, for the
 * cases that reload the page and expect the cache to survive. WebKit's default
 * test contexts are ephemeral, like private browsing, and there the cache the
 * worker filled is empty again after a reload.
 */
const persistentTest = test.extend<{ persistentPage: Page }>({
  persistentPage: async ({ playwright, browserName, baseURL }, use, testInfo) => {
    const context = await playwright[browserName].launchPersistentContext(
      testInfo.outputPath("profile"),
      baseURL === undefined ? {} : { baseURL },
    );
    try {
      await use(context.pages()[0] ?? (await context.newPage()));
    } finally {
      await context.close();
    }
  },
});

/** Serves one bundle file with its bytes changed by `alter`. */
const alterFile =
  (alter: (bytes: Buffer) => Buffer) =>
  async (route: Route): Promise<void> => {
    const response = await route.fetch();
    await route.fulfill({ response, body: alter(await response.body()) });
  };

test("a clean browser downloads and verifies the pinned C bundle, then builds C with it", async ({
  page,
}) => {
  const { requests, errors } = await openCheck(page);
  expect(await finalState(page)).toBe("done");
  const outcome = await result(page);

  expect(outcome["bundleId"]).toBe(PINNED_C_BUNDLE.id);
  // The compiler that runs is the one the manifest describes.
  expect(outcome["clangVersion"]).toBe(outcome["manifestVersion"]);
  expect(outcome["clangVersion"]).toMatch(/^clang version 21\.1\.4 /);

  expect(outcome["c17"]).toEqual({
    compiled: true,
    diagnostics: "",
    exitCode: 0,
    stdout: "Hello from C17, __STDC_VERSION__ 201710\n",
  });
  // The C23 overlay ships in the bundle and applies to C23 only.
  expect(outcome["c23"]).toEqual({
    compiled: true,
    diagnostics: "",
    exitCode: 0,
    stdout: "stdc_count_ones(0xF0) = 4, stdc_bit_width(255) = 8\n",
  });
  expect(outcome["c23WithoutOverlay"]).toMatchObject({ compiled: false });
  expect(JSON.stringify(outcome["c23WithoutOverlay"])).toContain("'stdbit.h' file not found");
  // The C bundle has no C++ standard library.
  expect(outcome["cxx"]).toMatchObject({ compiled: false });
  expect(JSON.stringify(outcome["cxx"])).toContain("'iostream' file not found");
  // After activation, the compiler worker has no network access.
  expect(outcome["otherFetch"]).toMatch(/^refused: TypeError: The compiler worker may not fetch/);
  // A clean browser has nothing cached: every file came from the network.
  expect(outcome["sources"]).toEqual(allFrom("network"));

  // Exactly the manifest and the files it lists were downloaded, once each,
  // and nothing else: no unverified copy of the toolchain, no console errors.
  expect(requestCounts(requests)).toEqual(once());
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toHaveLength(1);
  const others = requests.filter((path) => !path.startsWith(folder));
  expect(others.filter((path) => path !== "/" && !path.startsWith("/assets/"))).toEqual([]);
  expect(errors).toEqual([]);

  // The progress bar ends full.
  const progress = page.locator("#progress");
  expect(await progress.evaluate((bar: HTMLProgressElement) => bar.value === bar.max)).toBe(true);
  await expect(page.locator("#status")).toHaveText("Compiler ready");
});

test("a corrupted file is rejected and the compiler never starts", async ({ page }) => {
  await page.route(
    `**${folder}sysroot-c.tar`,
    alterFile((bytes) => {
      const copy = Buffer.from(bytes);
      copy[copy.length >> 1] = (copy[copy.length >> 1] ?? 0) ^ 0x01;
      return copy;
    }),
  );
  const { requests } = await openCheck(page);
  expect(await finalState(page)).toBe("rejected");
  expect(await result(page)).toMatchObject({
    code: "file-digest",
    file: "sysroot-c.tar",
    retryable: false,
  });
  // Not retried: the same server would send the same bytes again.
  expect(requestCounts(requests)["sysroot-c.tar"]).toBe(1);
  // The toolchain's JavaScript (imported on activation) never loaded.
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toEqual([]);
});

test("a truncated file is retried, then rejected", async ({ page }) => {
  await page.route(
    `**${folder}llvm.core4.wasm`,
    alterFile((bytes) => bytes.subarray(0, bytes.length - 1)),
  );
  const { requests } = await openCheck(page);
  expect(await finalState(page)).toBe("rejected");
  expect(await result(page)).toMatchObject({ code: "file-size", file: "llvm.core4.wasm" });
  expect(requestCounts(requests)["llvm.core4.wasm"]).toBe(3); // first try and 2 retries
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toEqual([]);
});

test("a changed manifest is rejected before any file is downloaded", async ({ page }) => {
  await page.route(
    `**${folder}manifest.json`,
    alterFile((bytes) => Buffer.from(bytes.toString("utf8").replace('"size": 787', '"size": 788'))),
  );
  const { requests } = await openCheck(page);
  expect(await finalState(page)).toBe("rejected");
  expect(await result(page)).toMatchObject({ code: "manifest-digest", file: "manifest.json" });
  expect(requests.filter((path) => path.startsWith(folder))).toEqual([`${folder}manifest.json`]);
});

test("a missing bundle is reported as a download failure", async ({ page }) => {
  await page.route(`**${folder}manifest.json`, (route) => route.fulfill({ status: 404 }));
  await openCheck(page);
  expect(await finalState(page)).toBe("rejected");
  expect(await result(page)).toMatchObject({
    code: "download",
    file: "manifest.json",
    retryable: false,
  });
});

test("a cancelled download keeps the draft, activates nothing, and resumes on Try again", async ({
  page,
}) => {
  // Hold sysroot-c.tar so that the download is surely in progress when cancelled.
  let hold = true;
  await page.route(`**${folder}sysroot-c.tar`, async (route) => {
    if (hold) return; // never answered: the page cancels the request
    await route.continue();
  });
  const { requests } = await openCheck(page);
  await writeDraft(page);
  // The files before it are most of the bundle. Downloading and checking them
  // can take longer than the default 5 s wait, as on a macOS CI runner.
  await expect(page.locator("#progress")).toHaveAttribute("data-file", "sysroot-c.tar", {
    timeout: 110_000,
  });
  await expect(page.locator("#status")).toContainText("Downloading sysroot-c.tar");

  await page.getByRole("button", { name: "Cancel download" }).click();
  expect(await finalState(page, /^cancelled$/)).toBe("cancelled");
  await expect(page.getByRole("button", { name: "Try again" })).toBeEnabled();
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toEqual([]);
  await expectDraftKept(page);

  hold = false;
  await page.getByRole("button", { name: "Try again" }).click();
  expect(await finalState(page)).toBe("done");
  expect(await result(page)).toMatchObject({ c17: { exitCode: 0 } });
  // Files verified before the cancellation were not downloaded again.
  expect(requestCounts(requests)).toEqual(once({ "sysroot-c.tar": 2 }));
  await expectDraftKept(page);
});

test("a connection failure is retried automatically", async ({ page }) => {
  let calls = 0;
  await page.route(`**${folder}llvm.core3.wasm`, async (route) => {
    calls++;
    if (calls === 1) await route.abort("connectionreset");
    else await route.continue();
  });
  const { requests } = await openCheck(page);
  await writeDraft(page);
  expect(await finalState(page)).toBe("done");
  expect(requestCounts(requests)).toEqual(once({ "llvm.core3.wasm": 2 }));
  await expectDraftKept(page);
});

test("after repeated failures, Try again downloads only the missing file", async ({ page }) => {
  let calls = 0;
  await page.route(`**${folder}NOTICES.txt`, async (route) => {
    calls++;
    if (calls <= 3) await route.fulfill({ status: 503, body: "busy" });
    else await route.continue();
  });
  const { requests } = await openCheck(page);
  await writeDraft(page);
  expect(await finalState(page)).toBe("rejected");
  expect(await result(page)).toMatchObject({
    code: "download",
    file: "NOTICES.txt",
    retryable: true,
  });
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toEqual([]);
  await expectDraftKept(page);

  await page.getByRole("button", { name: "Try again" }).click();
  expect(await finalState(page)).toBe("done");
  expect(requestCounts(requests)).toEqual(once({ "NOTICES.txt": 4 }));
  await expectDraftKept(page);
});

persistentTest(
  "a second visit takes the verified bundle from the browser cache and downloads nothing",
  async ({ persistentPage: page }) => {
    const { requests, errors } = await openCheck(page);
    expect(await finalState(page)).toBe("done");
    // The verified files are in a cache of their own, under this bundle's ID.
    expect(await page.evaluate(() => caches.keys())).toEqual([TOOLCHAIN_CACHE]);
    expect(await cachedKeys(page)).toEqual(
      BUNDLE_FILES.map((name) => storeKey(PINNED_C_BUNDLE.id, name)).sort(),
    );

    const firstVisit = requests.length;
    await page.reload();
    expect(await finalState(page)).toBe("done");
    expect(bundleRequestsSince(requests, firstVisit)).toEqual([]);
    const outcome = await result(page);
    expect(outcome["sources"]).toEqual(allFrom("cache"));
    expect(outcome["c17"]).toMatchObject({ compiled: true, exitCode: 0 });
    expect(outcome["c23"]).toMatchObject({ compiled: true, exitCode: 0 });
    await expect(page.locator("#status")).toHaveText("Compiler ready, from the browser cache");
    expect(errors).toEqual([]);
  },
);

persistentTest(
  "damaged files in the browser cache are rejected and downloaded again",
  async ({ persistentPage: page }) => {
    const { requests, errors } = await openCheck(page);
    expect(await finalState(page)).toBe("done");

    // Damage three cached copies: one bit changed, one byte cut off, a space
    // added to the manifest (still valid JSON, but not the pinned bytes).
    const key = (name: string): string => storeKey(PINNED_C_BUNDLE.id, name);
    await page.evaluate(
      async ({ name, keys }) => {
        const cache = await caches.open(name);
        const alter = async (url: string, change: (bytes: Uint8Array) => Uint8Array) => {
          const response = await cache.match(url);
          if (response === undefined) throw new Error(`${url} is not cached`);
          const bytes = change(new Uint8Array(await response.arrayBuffer()));
          await cache.put(url, new Response(bytes as BodyInit));
        };
        await alter(keys.sysroot, (bytes) => {
          const copy = bytes.slice();
          const middle = copy.length >> 1;
          copy[middle] = (copy[middle] ?? 0) ^ 0x01;
          return copy;
        });
        await alter(keys.compiler, (bytes) => bytes.slice(0, bytes.length - 1));
        await alter(keys.manifest, (bytes) => {
          const copy = new Uint8Array(bytes.length + 1);
          copy.set(bytes);
          copy[bytes.length] = 0x20;
          return copy;
        });
      },
      {
        name: TOOLCHAIN_CACHE,
        keys: {
          sysroot: key("sysroot-c.tar"),
          compiler: key("llvm.core2.wasm"),
          manifest: key("manifest.json"),
        },
      },
    );

    const firstVisit = requests.length;
    await page.reload();
    expect(await finalState(page)).toBe("done");
    // Only the damaged files were downloaded again; the others came from the cache.
    const damaged = { "manifest.json": 1, "sysroot-c.tar": 1, "llvm.core2.wasm": 1 };
    expect(requestCounts(requests.slice(firstVisit))).toEqual({
      ...Object.fromEntries(BUNDLE_FILES.map((name) => [name, 0])),
      ...damaged,
    });
    const outcome = await result(page);
    expect(outcome["sources"]).toEqual({
      ...allFrom("cache"),
      "manifest.json": "network",
      "sysroot-c.tar": "network",
      "llvm.core2.wasm": "network",
    });
    expect(outcome["c17"]).toMatchObject({ compiled: true, exitCode: 0 });

    // The good copies replaced the damaged ones: the next visit downloads nothing.
    const secondVisit = requests.length;
    await page.reload();
    expect(await finalState(page)).toBe("done");
    expect(bundleRequestsSince(requests, secondVisit)).toEqual([]);
    expect(errors).toEqual([]);
  },
);
