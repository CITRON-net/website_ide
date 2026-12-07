/**
 * WEB-02 acceptance: a clean browser downloads the pinned C bundle, verifies
 * its manifest and every file, and only then uses it. Altered bundles are
 * rejected before the compiler starts.
 */
import { expect, test, type Page, type Route } from "@playwright/test";
import { PINNED_C_BUNDLE } from "../src/pinned.ts";

const folder = `/${PINNED_C_BUNDLE.id}/`;
/** The chunk built from @yowasp/clang's gen/bundle.js. */
const TOOLCHAIN_CHUNK = /^\/assets\/bundle-[\w-]+\.js$/;

interface Outcome {
  readonly result: Record<string, unknown>;
  /** Paths of every request the page and its workers made. */
  readonly requests: string[];
}

async function runCheck(page: Page): Promise<Outcome> {
  const requests: string[] = [];
  const errors: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  await expect(page.locator("#state")).toHaveAttribute("data-state", /^(done|rejected|error)$/, {
    timeout: 110_000,
  });
  const result = JSON.parse((await page.locator("#result").textContent()) ?? "{}") as Record<
    string,
    unknown
  >;
  return { result, requests: requests.concat(errors.map((error) => `console error: ${error}`)) };
}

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
  const { result, requests } = await runCheck(page);

  expect(result["kind"]).toBe("done");
  expect(result["bundleId"]).toBe(PINNED_C_BUNDLE.id);
  // The compiler that runs is the one the manifest describes.
  expect(result["clangVersion"]).toBe(result["manifestVersion"]);
  expect(result["clangVersion"]).toMatch(/^clang version 21\.1\.4 /);

  expect(result["c17"]).toEqual({
    compiled: true,
    diagnostics: "",
    exitCode: 0,
    stdout: "Hello from C17, __STDC_VERSION__ 201710\n",
  });
  // The C23 overlay ships in the bundle and applies to C23 only.
  expect(result["c23"]).toEqual({
    compiled: true,
    diagnostics: "",
    exitCode: 0,
    stdout: "stdc_count_ones(0xF0) = 4, stdc_bit_width(255) = 8\n",
  });
  expect(result["c23WithoutOverlay"]).toMatchObject({ compiled: false });
  expect(JSON.stringify(result["c23WithoutOverlay"])).toContain("'stdbit.h' file not found");
  // The C bundle has no C++ standard library.
  expect(result["cxx"]).toMatchObject({ compiled: false });
  expect(JSON.stringify(result["cxx"])).toContain("'iostream' file not found");
  // After activation, the compiler worker has no network access.
  expect(result["otherFetch"]).toMatch(/^refused: TypeError: The compiler worker may not fetch/);

  // Exactly the manifest and the files it lists were downloaded, once each,
  // and nothing else: no unverified copy of the toolchain, no console errors.
  const bundleRequests = requests.filter((path) => path.startsWith(folder)).sort();
  expect(bundleRequests).toEqual(
    [
      "NOTICES.txt",
      "c23-compat.tar",
      "llvm.core.wasm",
      "llvm.core2.wasm",
      "llvm.core3.wasm",
      "llvm.core4.wasm",
      "manifest.json",
      "sysroot-c.tar",
    ].map((name) => `${folder}${name}`),
  );
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toHaveLength(1);
  const others = requests.filter((path) => !path.startsWith(folder));
  expect(others.filter((path) => path !== "/" && !path.startsWith("/assets/"))).toEqual([]);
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
  const { result, requests } = await runCheck(page);
  expect(result).toMatchObject({ kind: "rejected", code: "file-digest", file: "sysroot-c.tar" });
  // The toolchain's JavaScript (a separate chunk, imported on activation) never loaded.
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toEqual([]);
});

test("a truncated file is rejected", async ({ page }) => {
  await page.route(
    `**${folder}llvm.core4.wasm`,
    alterFile((bytes) => bytes.subarray(0, bytes.length - 1)),
  );
  const { result } = await runCheck(page);
  expect(result).toMatchObject({ kind: "rejected", code: "file-size", file: "llvm.core4.wasm" });
});

test("a changed manifest is rejected before any file is downloaded", async ({ page }) => {
  await page.route(
    `**${folder}manifest.json`,
    alterFile((bytes) => Buffer.from(bytes.toString("utf8").replace('"size": 787', '"size": 788'))),
  );
  const { result, requests } = await runCheck(page);
  expect(result).toMatchObject({
    kind: "rejected",
    code: "manifest-digest",
    file: "manifest.json",
  });
  expect(requests.filter((path) => path.startsWith(folder))).toEqual([`${folder}manifest.json`]);
});

test("a missing bundle is reported as a download failure", async ({ page }) => {
  await page.route(`**${folder}manifest.json`, (route) => route.fulfill({ status: 404 }));
  const { result } = await runCheck(page);
  expect(result).toMatchObject({ kind: "rejected", code: "download", file: "manifest.json" });
});
