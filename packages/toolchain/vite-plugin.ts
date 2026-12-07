/**
 * Vite plugin for apps that run @yowasp/clang from a verified bundle.
 *
 * @yowasp/clang locates its files with `new URL("./<file>", import.meta.url)`.
 * Left alone, Vite would copy all of them, C++ library included, next to the
 * app and the toolchain would download them unverified. This plugin points
 * those URLs at `klisson-toolchain:/<file>` instead, which only the verified
 * fetch of src/activate.ts answers. It fails the build if the expected URLs are
 * not found, so a changed @yowasp/clang cannot silently bypass verification.
 */
import type { Plugin } from "vite";
import { TOOLCHAIN_SCHEME } from "./src/activate.ts";

const BUNDLE = /[\\/]@yowasp[\\/]clang[\\/]gen[\\/]bundle\.js$/;
const ASSET_URL = /new URL\((["'`])\.\/([^"'`]*)\1, import\.meta\.url\)/g;

/** The URLs @yowasp/clang 21 builds: four modules, the sysroot, and one fallback. */
const EXPECTED = [
  "llvm.core.wasm",
  "llvm.core2.wasm",
  "llvm.core3.wasm",
  "llvm.core4.wasm",
  "llvm-resources.tar",
  "${name}",
];

export function rewriteYowaspAssetUrls(code: string, id: string): string {
  const found: string[] = [];
  const rewritten = code.replace(ASSET_URL, (_match, quote: string, file: string) => {
    found.push(file);
    return `new URL(${quote}./${file}${quote}, "${TOOLCHAIN_SCHEME}/")`;
  });
  if (rewritten.includes("import.meta.url") || found.join() !== EXPECTED.join()) {
    throw new Error(
      `${id}: @yowasp/clang loads its files differently than expected (${found.join(", ")}); ` +
        "update vite-plugin.ts and src/activate.ts together.",
    );
  }
  return rewritten;
}

export function yowaspAssets(): Plugin {
  return {
    name: "klisson-yowasp-assets",
    enforce: "pre",
    transform(code, id) {
      return BUNDLE.test(id.split("?")[0] ?? id)
        ? { code: rewriteYowaspAssetUrls(code, id), map: null }
        : null;
    },
  };
}
