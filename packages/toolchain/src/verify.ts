/**
 * Downloads a toolchain bundle and verifies it before anything uses it.
 *
 * Trust chain: the app's own code (same origin, HTTPS, Content Security
 * Policy) pins the SHA-256 of the bundle's manifest; the manifest pins the size
 * and SHA-256 of every file. The loader returns all files or none, so an
 * incomplete or altered bundle is never activated.
 *
 * A download reports its progress, can be cancelled, retries network failures
 * by itself, and keeps the files it has verified, so that trying again after a
 * cancellation or an error downloads only what is still missing. With a store,
 * verified files are also kept between visits and checked again on every use.
 */
import type { BundleStore } from "./cache.ts";
import {
  MAX_MANIFEST_BYTES,
  ManifestError,
  parseManifest,
  type BundleFile,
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
  | "file-digest"
  /** The caller cancelled the download. */
  | "cancelled";

export class BundleError extends Error {
  override readonly name = "BundleError";
  readonly code: BundleErrorCode;
  /** The file concerned, e.g. "manifest.json" or "llvm.core.wasm". */
  readonly file: string;
  /**
   * Whether trying again may succeed without any change on the server: a
   * network failure, an interrupted or short download, or a temporary HTTP
   * error (408, 429, 5xx). The download retries these by itself first.
   */
  readonly retryable: boolean;

  constructor(code: BundleErrorCode, file: string, message: string, retryable = false) {
    super(`${file}: ${message}`);
    this.code = code;
    this.file = file;
    this.retryable = retryable;
  }
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface BundleProgress {
  /** The file being loaded: "manifest.json" first, then each bundle file. */
  readonly file: string;
  /** 1 for the first try of this file, 2 for its first retry, and so on. */
  readonly attempt: number;
  /** Bytes of the bundle's files received so far, verified files included. */
  readonly doneBytes: number;
  /** Total size of the bundle's files; 0 until the manifest is verified. */
  readonly totalBytes: number;
  /**
   * "network" while the file downloads. "cache" once for a file taken from
   * the store, after it was verified there; nothing was downloaded for it.
   */
  readonly source: "network" | "cache";
}

export interface DownloadOptions {
  /** Defaults to the global fetch. */
  readonly fetch?: Fetch;
  /** Called when a file starts and as its bytes arrive. */
  readonly onProgress?: (progress: BundleProgress) => void;
  /** Automatic retries of a file after a retryable failure. Default 2. */
  readonly retries?: number;
  /** Wait before the first automatic retry, doubled for each further one. Default 1000 ms. */
  readonly retryDelayMs?: number;
  /**
   * Where verified files are kept between visits (cache.ts). A stored file is
   * verified again before use, like a download; one that fails is deleted
   * and downloaded again. Errors of the store itself are ignored, so a full
   * or unavailable store only means downloading.
   */
  readonly store?: BundleStore;
}

/** Lowercase hexadecimal SHA-256, with Web Crypto (browsers, workers, Node.js). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const cancelled = (file: string): BundleError =>
  new BundleError("cancelled", file, "download cancelled");

/** A function, not `signal?.aborted`, so TypeScript does not assume it stays false across awaits. */
const aborted = (signal: AbortSignal | undefined): boolean => signal?.aborted === true;

/** Waits, unless the signal fires first. */
function delay(ms: number, signal: AbortSignal | undefined, file: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (aborted(signal)) {
      reject(cancelled(file));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(cancelled(file));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const temporaryStatus = (status: number): boolean =>
  status === 408 || status === 429 || status >= 500;

/**
 * Reads a body chunk by chunk, turning stream failures into retryable errors.
 * Returns false if `onChunk` stopped the reading by returning false.
 */
async function readChunks(
  response: Response,
  file: string,
  signal: AbortSignal | undefined,
  onChunk: (chunk: Uint8Array) => boolean,
): Promise<boolean> {
  if (response.body === null) return true;
  const reader = response.body.getReader();
  for (;;) {
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch (error) {
      if (aborted(signal)) throw cancelled(file);
      throw new BundleError("download", file, `download interrupted: ${String(error)}`, true);
    }
    if (chunk.done) return true;
    if (aborted(signal)) {
      await reader.cancel();
      throw cancelled(file);
    }
    if (!onChunk(chunk.value)) {
      await reader.cancel();
      return false;
    }
  }
}

/**
 * Reads a body into a buffer of the expected size, and stops as soon as the
 * server sends more, so a wrong or hostile file cannot fill memory.
 */
async function readExactly(
  response: Response,
  file: string,
  size: number,
  signal: AbortSignal | undefined,
  report: (received: number) => void,
): Promise<Uint8Array> {
  const out = new Uint8Array(size);
  let length = 0;
  const complete = await readChunks(response, file, signal, (chunk) => {
    if (length + chunk.length > size) return false;
    out.set(chunk, length);
    length += chunk.length;
    report(length);
    return true;
  });
  if (!complete) {
    throw new BundleError("file-size", file, `larger than the expected ${String(size)} bytes`);
  }
  if (length !== size) {
    // A short file is usually a cut connection: worth another try.
    const message = `${String(length)} bytes instead of ${String(size)}`;
    throw new BundleError("file-size", file, message, true);
  }
  return out;
}

/** Reads a whole body of at most `limit` bytes; null if it is longer. */
async function readAtMost(
  response: Response,
  file: string,
  limit: number,
  signal: AbortSignal | undefined,
): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const complete = await readChunks(response, file, signal, (chunk) => {
    length += chunk.length;
    if (length > limit) return false;
    chunks.push(chunk);
    return true;
  });
  if (!complete) return null;
  const out = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * One download of one bundle. `load()` can be called again after it failed or
 * was cancelled: the manifest and the files already verified are kept, and
 * only the rest is downloaded. Nothing is returned until every file is verified.
 */
export class BundleDownload {
  readonly #folder: string;
  readonly #pin: BundlePin;
  readonly #fetch: Fetch;
  readonly #onProgress: (progress: BundleProgress) => void;
  readonly #retries: number;
  readonly #retryDelayMs: number;
  readonly #store: BundleStore | null;
  #manifest: BundleManifest | null = null;
  readonly #verified = new Map<string, Uint8Array>();
  #running = false;

  constructor(baseUrl: string, pin: BundlePin, options: DownloadOptions = {}) {
    this.#folder = `${baseUrl.replace(/\/+$/, "")}/${encodeURIComponent(pin.id)}`;
    this.#pin = pin;
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.#onProgress = options.onProgress ?? (() => undefined);
    this.#retries = options.retries ?? 2;
    this.#retryDelayMs = options.retryDelayMs ?? 1000;
    this.#store = options.store ?? null;
  }

  /** Names of the files verified so far, in manifest order. */
  get verifiedFiles(): string[] {
    return [...this.#verified.keys()];
  }

  /**
   * Downloads and verifies whatever is still missing. Resolves with the whole
   * bundle, or rejects with a BundleError and keeps what was verified.
   */
  async load(signal?: AbortSignal): Promise<VerifiedBundle> {
    if (this.#running) throw new Error("This bundle is already downloading.");
    this.#running = true;
    try {
      this.#manifest ??=
        (await this.#storedManifest(signal)) ??
        (await this.#withRetries("manifest.json", signal, (attempt) =>
          this.#loadManifest(signal, attempt),
        ));
      const manifest = this.#manifest;
      const totalBytes = manifest.files.reduce((total, entry) => total + entry.size, 0);
      for (const entry of manifest.files) {
        if (this.#verified.has(entry.name)) continue;
        if (aborted(signal)) throw cancelled(entry.name);
        const stored = await this.#storedFile(entry, signal);
        if (stored !== null) {
          this.#verified.set(entry.name, stored);
          this.#onProgress({
            file: entry.name,
            attempt: 1,
            doneBytes: this.#verifiedBytes(),
            totalBytes,
            source: "cache",
          });
          continue;
        }
        const bytes = await this.#withRetries(entry.name, signal, async (attempt) => {
          const before = this.#verifiedBytes();
          const report = (received: number): void => {
            this.#onProgress({
              file: entry.name,
              attempt,
              doneBytes: before + received,
              totalBytes,
              source: "network",
            });
          };
          report(0);
          const response = await this.#download(entry.name, signal);
          const data = await readExactly(response, entry.name, entry.size, signal, report);
          if ((await sha256Hex(data)) !== entry.sha256) {
            throw new BundleError("file-digest", entry.name, "content differs from the manifest");
          }
          return data;
        });
        this.#verified.set(entry.name, bytes);
        await this.#remember(entry.name, bytes);
      }
      return { manifest, files: new Map(this.#verified) };
    } finally {
      this.#running = false;
    }
  }

  /**
   * The stored manifest if it is exactly the pinned one, or null. A stored
   * copy that is unreadable, too long or different is deleted.
   */
  async #storedManifest(signal: AbortSignal | undefined): Promise<BundleManifest | null> {
    const response = await this.#recall("manifest.json");
    if (response === null) return null;
    let manifest: BundleManifest | null = null;
    try {
      const bytes = await readAtMost(response, "manifest.json", MAX_MANIFEST_BYTES, signal);
      if (bytes !== null) manifest = await this.#checkManifest(bytes);
    } catch {
      if (aborted(signal)) throw cancelled("manifest.json");
    }
    if (manifest === null) {
      await this.#forget("manifest.json");
      return null;
    }
    this.#onProgress({
      file: "manifest.json",
      attempt: 1,
      doneBytes: 0,
      totalBytes: 0,
      source: "cache",
    });
    return manifest;
  }

  /**
   * The stored file if its size and SHA-256 match the manifest, or null. It is
   * read with the download's size limit; a copy that fails is deleted.
   */
  async #storedFile(
    entry: BundleFile,
    signal: AbortSignal | undefined,
  ): Promise<Uint8Array | null> {
    const response = await this.#recall(entry.name);
    if (response === null) return null;
    try {
      const bytes = await readExactly(response, entry.name, entry.size, signal, () => undefined);
      if ((await sha256Hex(bytes)) === entry.sha256) return bytes;
    } catch {
      if (aborted(signal)) throw cancelled(entry.name);
    }
    await this.#forget(entry.name);
    return null;
  }

  // The store only spares downloads: when it fails or is full, the files are
  // downloaded instead, now or on the next visit.
  async #recall(file: string): Promise<Response | null> {
    try {
      return (await this.#store?.get(this.#pin.id, file)) ?? null;
    } catch {
      return null;
    }
  }

  async #remember(file: string, bytes: Uint8Array): Promise<void> {
    try {
      await this.#store?.put(this.#pin.id, file, bytes);
    } catch {
      // Quota exceeded or storage unavailable: keep going without a copy.
    }
  }

  async #forget(file: string): Promise<void> {
    try {
      await this.#store?.delete(this.#pin.id, file);
    } catch {
      // Nothing more to do: the copy is not used either way.
    }
  }

  #verifiedBytes(): number {
    let total = 0;
    for (const bytes of this.#verified.values()) total += bytes.length;
    return total;
  }

  async #withRetries<T>(
    file: string,
    signal: AbortSignal | undefined,
    run: (attempt: number) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      if (aborted(signal)) throw cancelled(file);
      try {
        return await run(attempt);
      } catch (error) {
        if (aborted(signal)) throw cancelled(file);
        const retry = error instanceof BundleError && error.retryable && attempt <= this.#retries;
        if (!retry) throw error;
        await delay(this.#retryDelayMs * 2 ** (attempt - 1), signal, file);
      }
    }
  }

  async #download(file: string, signal: AbortSignal | undefined): Promise<Response> {
    const url = `${this.#folder}/${file}`;
    const init: RequestInit = { credentials: "omit" };
    if (signal !== undefined) init.signal = signal;
    let response: Response;
    try {
      response = await this.#fetch(url, init);
    } catch (error) {
      if (aborted(signal)) throw cancelled(file);
      throw new BundleError("download", file, `download failed: ${String(error)}`, true);
    }
    if (!response.ok) {
      const status = response.status;
      const message = `HTTP ${String(status)} from ${url}`;
      throw new BundleError("download", file, message, temporaryStatus(status));
    }
    return response;
  }

  async #loadManifest(signal: AbortSignal | undefined, attempt: number): Promise<BundleManifest> {
    this.#onProgress({
      file: "manifest.json",
      attempt,
      doneBytes: 0,
      totalBytes: 0,
      source: "network",
    });
    const response = await this.#download("manifest.json", signal);
    const bytes = await readAtMost(response, "manifest.json", MAX_MANIFEST_BYTES, signal);
    if (bytes === null) {
      throw new BundleError("manifest-digest", "manifest.json", "larger than any valid manifest");
    }
    const manifest = await this.#checkManifest(bytes);
    await this.#remember("manifest.json", bytes);
    return manifest;
  }

  /** The manifest in `bytes`, if they are exactly the pinned manifest. */
  async #checkManifest(bytes: Uint8Array): Promise<BundleManifest> {
    if ((await sha256Hex(bytes)) !== this.#pin.manifestSha256) {
      throw new BundleError(
        "manifest-digest",
        "manifest.json",
        "is not the manifest this app pins",
      );
    }
    let manifest: BundleManifest;
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      manifest = parseManifest(JSON.parse(text));
    } catch (error) {
      const known =
        error instanceof ManifestError ||
        error instanceof SyntaxError ||
        error instanceof TypeError;
      if (!known) throw error;
      throw new BundleError("manifest-invalid", "manifest.json", error.message);
    }
    if (manifest.id !== this.#pin.id) {
      const message = `describes ${manifest.id}, not ${this.#pin.id}`;
      throw new BundleError("manifest-invalid", "manifest.json", message);
    }
    return manifest;
  }
}

/**
 * Downloads `<baseUrl>/<pin.id>/manifest.json` and every file it lists, and
 * returns them only if the manifest matches the pin and every file matches the
 * manifest. Throws a BundleError otherwise. Use BundleDownload to keep the
 * verified files for another try.
 */
export function loadVerifiedBundle(
  baseUrl: string,
  pin: BundlePin,
  options: DownloadOptions & { readonly signal?: AbortSignal } = {},
): Promise<VerifiedBundle> {
  return new BundleDownload(baseUrl, pin, options).load(options.signal);
}
