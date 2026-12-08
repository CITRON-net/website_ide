/**
 * Vite plugins for apps that run @yowasp/clang from a verified bundle.
 * `toolchainBundle()`, at the end of this file, serves the bundle to the app.
 *
 * `yowaspAssets()`: @yowasp/clang locates its files with
 * `new URL("./<file>", import.meta.url)`.
 * Left alone, Vite would copy all of them, C++ library included, next to the
 * app and the toolchain would download them unverified. This plugin points
 * those URLs at `klisson-toolchain:/<file>` instead, which only the verified
 * fetch of src/activate.ts answers. It fails the build if the expected URLs are
 * not found, so a changed @yowasp/clang cannot silently bypass verification.
 */
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { TOOLCHAIN_SCHEME } from "./src/activate.ts";
import { parseManifest } from "./src/manifest.ts";
import { PINNED_C_BUNDLE } from "./src/pinned.ts";
import type { BundlePin } from "./src/verify.ts";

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

/**
 * The files an app may serve from a built bundle folder: manifest.json and
 * the files it lists. Fails unless the manifest is the pinned one, so an app
 * never ships a bundle its own loader would reject.
 */
export function pinnedBundleFiles(folder: string, pin: BundlePin): string[] {
  let manifestBytes: Buffer;
  try {
    manifestBytes = readFileSync(join(folder, "manifest.json"));
  } catch {
    throw new Error(
      `The toolchain bundle ${pin.id} is not built: run \`pnpm --filter @klisson/toolchain bundle\`.`,
    );
  }
  if (createHash("sha256").update(manifestBytes).digest("hex") !== pin.manifestSha256) {
    throw new Error(
      `${join(folder, "manifest.json")} is not the pinned manifest: ` +
        "run `pnpm --filter @klisson/toolchain bundle` again.",
    );
  }
  // The names come from a checked manifest, so none can leave the folder.
  const manifest = parseManifest(JSON.parse(manifestBytes.toString("utf8")));
  return ["manifest.json", ...manifest.files.map((file) => file.name)];
}

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  json: "application/json",
  tar: "application/x-tar",
  txt: "text/plain; charset=utf-8",
  wasm: "application/wasm",
};

/** What the dev server middleware reads of a Node.js request. */
export interface BundleRequest {
  readonly url?: string | undefined;
}

/** What the dev server middleware uses of a Node.js response. */
export interface BundleResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(body?: Uint8Array | string): unknown;
}

/**
 * Connect middleware for the dev server: answers `<prefix><file>` for the
 * pinned bundle's files only, and passes every other request on.
 */
export function serveBundleFiles(prefix: string, folder: string, pin: BundlePin) {
  return (request: BundleRequest, response: BundleResponse, next: () => void): void => {
    const path = (request.url ?? "").split("?")[0] ?? "";
    if (!path.startsWith(prefix)) {
      next();
      return;
    }
    const name = path.slice(prefix.length);
    let files: string[];
    try {
      files = pinnedBundleFiles(folder, pin);
    } catch (error) {
      response.statusCode = 404;
      response.end(error instanceof Error ? error.message : String(error));
      return;
    }
    if (!files.includes(name)) {
      response.statusCode = 404;
      response.end();
      return;
    }
    const bytes = readFileSync(join(folder, name));
    response.setHeader(
      "content-type",
      CONTENT_TYPES[name.split(".").pop() ?? ""] ?? "application/octet-stream",
    );
    response.setHeader("content-length", String(bytes.length));
    response.end(bytes);
  };
}

/** Copies the pinned bundle's files into `target`, unchanged. */
export function copyBundleFiles(folder: string, pin: BundlePin, target: string): string[] {
  const files = pinnedBundleFiles(folder, pin);
  mkdirSync(target, { recursive: true });
  for (const name of files) copyFileSync(join(folder, name), join(target, name));
  return files;
}

export interface ToolchainBundleOptions {
  /** Folder under the app's base URL that holds the bundle folders. Default "toolchain". */
  readonly path?: string;
  /** Where the built bundle folders are. Default: this package's dist/bundle. */
  readonly bundleRoot?: string;
  /** The bundle the app pins. Default: PINNED_C_BUNDLE. */
  readonly pin?: BundlePin;
}

/**
 * Serves the pinned bundle to an app at `<base><path>/<bundle ID>/<file>`:
 * from dist/bundle while `vite` runs, and copied into the build output by
 * `vite build`, so that `vite preview` and a static host serve it too. Build
 * the bundle first (`pnpm --filter @klisson/toolchain bundle`, or the root
 * `pnpm build`). Hosting the bundle elsewhere is WEB-15.
 */
export function toolchainBundle(options: ToolchainBundleOptions = {}): Plugin {
  const path = options.path ?? "toolchain";
  const pin = options.pin ?? PINNED_C_BUNDLE;
  const folder = join(
    options.bundleRoot ?? fileURLToPath(new URL("./dist/bundle/", import.meta.url)),
    pin.id,
  );
  let base = "/";
  let outDir = "dist";
  return {
    name: "klisson-toolchain-bundle",
    configResolved(config) {
      base = config.base;
      outDir = resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use(serveBundleFiles(`${base}${path}/${pin.id}/`, folder, pin));
    },
    writeBundle(output) {
      copyBundleFiles(folder, pin, join(output.dir ?? outDir, path, pin.id));
    },
  };
}
