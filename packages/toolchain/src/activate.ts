/**
 * Hands a verified bundle to the compiler, and nothing else.
 *
 * @yowasp/clang fetches its files itself, from URLs next to its own module. In
 * the app, the `yowaspAssets` Vite plugin (vite-plugin.ts) rewrites those URLs
 * to `klisson-toolchain:/<file>`, an address no network request can reach, so
 * an unverified copy can never be downloaded by mistake. A dedicated compiler
 * worker then replaces its global `fetch` with the function below before it
 * first imports @yowasp/clang, which keeps that `fetch`.
 */
import type { BundleManifest } from "./manifest.ts";
import { readTar } from "./tar.ts";
import { sha256Hex, type VerifiedBundle } from "./verify.ts";

/** Scheme of the rewritten toolchain URLs. */
export const TOOLCHAIN_SCHEME = "klisson-toolchain:";

/** The name @yowasp/clang requests for its headers and libraries. */
export const YOWASP_SYSROOT_NAME = "llvm-resources.tar";

/** The files @yowasp/clang 21 requests, by the name it uses. */
export function toolchainAssets(bundle: VerifiedBundle): Map<string, Uint8Array> {
  const assets = new Map<string, Uint8Array>();
  for (const entry of bundle.manifest.files) {
    const bytes = bundle.files.get(entry.name);
    if (bytes === undefined) throw new Error(`${entry.name} is missing from the verified bundle`);
    if (entry.role === "compiler") assets.set(entry.name, bytes);
    if (entry.role === "sysroot") assets.set(YOWASP_SYSROOT_NAME, bytes);
  }
  return assets;
}

/**
 * A `fetch` that answers `klisson-toolchain:/<name>` from the verified bundle
 * and refuses every other request, so the compiler worker has no network.
 */
export function createToolchainFetch(bundle: VerifiedBundle): typeof fetch {
  const assets = toolchainAssets(bundle);
  return (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const name = url.pathname.replace(/^\/+/, "");
    const bytes = url.protocol === TOOLCHAIN_SCHEME ? assets.get(name) : undefined;
    if (bytes === undefined) {
      return Promise.reject(new TypeError(`The compiler worker may not fetch ${url.href}`));
    }
    const type = name.endsWith(".wasm") ? "application/wasm" : "application/x-tar";
    return Promise.resolve(
      new Response(bytes as BodyInit, {
        headers: { "content-type": type, "content-length": String(bytes.length) },
      }),
    );
  };
}

/**
 * The files of an overlay, by path (e.g. "c23-compat/include/stdbit.h"), after
 * checking that the archive holds exactly the files the manifest lists, each
 * with its SHA-256.
 */
export async function overlayFiles(
  bundle: VerifiedBundle,
  name: string,
): Promise<Map<string, Uint8Array>> {
  const overlay = bundle.manifest.overlays.find((entry) => entry.name === name);
  const archive = overlay === undefined ? undefined : bundle.files.get(overlay.file);
  if (overlay === undefined || archive === undefined) {
    throw new Error(`The bundle has no overlay named ${name}`);
  }
  const files = new Map<string, Uint8Array>();
  for (const entry of readTar(archive)) {
    if (entry.type === "directory") continue;
    const expected = overlay.files[entry.path];
    if (expected === undefined) throw new Error(`${overlay.file}: unexpected file ${entry.path}`);
    if ((await sha256Hex(entry.data)) !== expected) {
      throw new Error(`${overlay.file}: ${entry.path} differs from the manifest`);
    }
    files.set(entry.path, entry.data);
  }
  const missing = Object.keys(overlay.files).filter((path) => !files.has(path));
  if (missing.length > 0) throw new Error(`${overlay.file}: missing ${missing.join(", ")}`);
  return files;
}

/** The overlays a `-std` value gets, e.g. the C23 compatibility module for c23. */
export const overlaysFor = (
  manifest: BundleManifest,
  standard: string,
): BundleManifest["overlays"] =>
  manifest.overlays.filter((overlay) => overlay.standards.includes(standard));
