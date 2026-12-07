// The pinned bundle, the app's copy of @yowasp/clang and the Vite plugin must agree.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PINNED_C_BUNDLE } from "../src/pinned.ts";
import { rewriteYowaspAssetUrls } from "../vite-plugin.ts";

const bundleJs = fileURLToPath(import.meta.resolve("@yowasp/clang"));
const yowaspVersion = (
  JSON.parse(readFileSync(join(dirname(bundleJs), "..", "package.json"), "utf8")) as {
    version: string;
  }
).version;

describe("pinned bundle", () => {
  it("was built for the installed @yowasp/clang, whose JavaScript runs it", () => {
    expect(PINNED_C_BUNDLE.runtime).toBe(`@yowasp/clang ${yowaspVersion}`);
    expect(PINNED_C_BUNDLE.id).toMatch(
      new RegExp(`^c-yowasp-clang-${yowaspVersion}-[0-9a-f]{12}$`),
    );
    expect(PINNED_C_BUNDLE.manifestSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("yowaspAssets Vite plugin", () => {
  const code = readFileSync(bundleJs, "utf8");

  it("points every toolchain file URL of @yowasp/clang at the verified fetch", () => {
    const rewritten = rewriteYowaspAssetUrls(code, bundleJs);
    expect(rewritten).not.toContain("import.meta.url");
    expect(rewritten.match(/"klisson-toolchain:\/"/g)).toHaveLength(6);
    expect(rewritten).toContain('new URL("./llvm-resources.tar", "klisson-toolchain:/")');
  });

  it("fails the build when @yowasp/clang loads files differently", () => {
    const extra = `${code}\nfetch(new URL("./llvm.core5.wasm", import.meta.url));\n`;
    expect(() => rewriteYowaspAssetUrls(extra, "bundle.js")).toThrow("differently than expected");
    const other = `${code}\nconsole.log(import.meta.url);\n`;
    expect(() => rewriteYowaspAssetUrls(other, "bundle.js")).toThrow("differently than expected");
  });
});
