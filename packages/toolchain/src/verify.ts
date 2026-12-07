/**
 * Downloads a toolchain bundle and verifies it before anything uses it.
 *
 * Trust chain: the app's own code (same origin, HTTPS, Content Security
 * Policy) pins the SHA-256 of the bundle's manifest; the manifest pins the size
 * and SHA-256 of every file. The loader returns all files or none, so an
 * incomplete or altered bundle is never activated.
 */
import {
  MAX_MANIFEST_BYTES,
  ManifestError,
  parseManifest,
  type BundleManifest,
} from "./manifest.ts";

/** What the app expects: written by `pnpm bundle --update-pin` to pinned.ts. */
export interface BundlePin {
  readonly id: string;
  readonly manifestSha256: string;
}

export interface VerifiedBundle {
  readonly manifest: BundleManifest;
  /** Every file the manifest lists, by name, verified. */
  readonly files: ReadonlyMap<string, Uint8Array>;
}

export type BundleErrorCode =
  /** The server did not return the file (HTTP status, network or CORS failure). */
  | "download"
  /** The manifest is not the pinned one. */
  | "manifest-digest"
  /** The manifest has the pinned digest but is not a usable manifest. */
  | "manifest-invalid"
  /** A file is shorter or longer than the manifest says. */
  | "file-size"
  /** A file has the right size but different content. */
  | "file-digest";

export class BundleError extends Error {
  override readonly name = "BundleError";
  readonly code: BundleErrorCode;
  /** The file concerned, e.g. "manifest.json" or "llvm.core.wasm". */
  readonly file: string;

  constructor(code: BundleErrorCode, file: string, message: string) {
    super(`${file}: ${message}`);
    this.code = code;
    this.file = file;
  }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Lowercase hexadecimal SHA-256, with Web Crypto (browsers, workers, Node.js). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Reads a response body into a buffer of the expected size, and stops as soon
 * as the server sends more, so a wrong or hostile file cannot fill memory.
 */
async function readExactly(response: Response, file: string, size: number): Promise<Uint8Array> {
  const out = new Uint8Array(size);
  let length = 0;
  if (response.body !== null) {
    const reader = response.body.getReader();
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (error) {
        throw new BundleError("download", file, `download interrupted: ${String(error)}`);
      }
      const { done, value } = chunk;
      if (done) break;
      if (length + value.length > size) {
        await reader.cancel();
        throw new BundleError("file-size", file, `larger than the expected ${String(size)} bytes`);
      }
      out.set(value, length);
      length += value.length;
    }
  }
  if (length !== size) {
    throw new BundleError("file-size", file, `${String(length)} bytes instead of ${String(size)}`);
  }
  return out;
}

async function download(fetchFile: Fetch, url: string, file: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetchFile(url, { credentials: "omit" });
  } catch (error) {
    throw new BundleError("download", file, `download failed: ${String(error)}`);
  }
  if (!response.ok) {
    throw new BundleError("download", file, `HTTP ${String(response.status)} from ${url}`);
  }
  return response;
}

/**
 * Downloads `<baseUrl>/<pin.id>/manifest.json` and every file it lists, and
 * returns them only if the manifest matches the pin and every file matches the
 * manifest. Throws a BundleError otherwise.
 */
export async function loadVerifiedBundle(
  baseUrl: string,
  pin: BundlePin,
  fetchFile: Fetch = (url, init) => fetch(url, init),
): Promise<VerifiedBundle> {
  const folder = `${baseUrl.replace(/\/+$/, "")}/${encodeURIComponent(pin.id)}`;

  const manifestResponse = await download(fetchFile, `${folder}/manifest.json`, "manifest.json");
  let manifestBytes: Uint8Array;
  try {
    manifestBytes = new Uint8Array(await manifestResponse.arrayBuffer());
  } catch (error) {
    throw new BundleError("download", "manifest.json", `download failed: ${String(error)}`);
  }
  if (manifestBytes.length > MAX_MANIFEST_BYTES) {
    throw new BundleError("manifest-digest", "manifest.json", "larger than any valid manifest");
  }
  if ((await sha256Hex(manifestBytes)) !== pin.manifestSha256) {
    throw new BundleError("manifest-digest", "manifest.json", "is not the manifest this app pins");
  }
  let manifest: BundleManifest;
  try {
    manifest = parseManifest(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(manifestBytes)),
    );
  } catch (error) {
    if (!(
      error instanceof ManifestError ||
      error instanceof SyntaxError ||
      error instanceof TypeError
    )) {
      throw error;
    }
    throw new BundleError("manifest-invalid", "manifest.json", error.message);
  }
  if (manifest.id !== pin.id) {
    throw new BundleError(
      "manifest-invalid",
      "manifest.json",
      `describes ${manifest.id}, not ${pin.id}`,
    );
  }

  // One file at a time keeps peak memory near the bundle's size; WEB-03 owns
  // progress, cancellation and retry.
  const files = new Map<string, Uint8Array>();
  for (const entry of manifest.files) {
    const response = await download(fetchFile, `${folder}/${entry.name}`, entry.name);
    const bytes = await readExactly(response, entry.name, entry.size);
    if ((await sha256Hex(bytes)) !== entry.sha256) {
      throw new BundleError("file-digest", entry.name, "content differs from the manifest");
    }
    files.set(entry.name, bytes);
  }
  return { manifest, files };
}
