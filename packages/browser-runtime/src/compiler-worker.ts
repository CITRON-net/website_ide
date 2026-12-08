/**
 * The compiler worker. On its first build it loads the pinned C toolchain
 * exactly as WEB-02 to WEB-04 verified it: download or recall from the browser
 * cache, verify every file, and only then activate it, after which the worker
 * can fetch nothing but the verified files. It then compiles and links one C
 * file as strict C17. It never runs a program: the runner worker does.
 *
 * The worker stays alive between builds, so only the first build pays for the
 * download and for compiling the toolchain's WebAssembly.
 */
import {
  BundleDownload,
  BundleError,
  cacheStorageStore,
  createToolchainFetch,
  overlaysFor,
  PINNED_C_BUNDLE,
  type VerifiedBundle,
} from "@klisson/toolchain";
import { buildC17, wrapClang, type ClangCommand } from "./build.ts";
import { C17_STANDARD } from "./profile.ts";
import type { BuildRequest, CompilerMessage } from "./protocol.ts";
import { describeError } from "./run.ts";

interface CompilerScope {
  onmessage: ((event: MessageEvent<BuildRequest>) => void) | null;
  postMessage(message: CompilerMessage): void;
  fetch: typeof fetch;
}
const scope = globalThis as unknown as CompilerScope;

/** Kept after a failed or cancelled download, so that trying again fetches only what is missing. */
let download: BundleDownload | null = null;
/** The activated compiler, once the bundle is verified. */
let clang: ClangCommand | null = null;
/** The run that download progress belongs to. */
let currentRunId = 0;
let busy = false;

/** The verified bundle, or the error that stopped its download or verification. */
async function loadBundle(baseUrl: string): Promise<VerifiedBundle | BundleError> {
  download ??= new BundleDownload(baseUrl, PINNED_C_BUNDLE, {
    // Verified files stay in the browser's Cache Storage between visits (WEB-04).
    store: cacheStorageStore(),
    onProgress: (progress) => {
      scope.postMessage({ kind: "progress", runId: currentRunId, progress });
    },
  });
  try {
    return await download.load();
  } catch (error) {
    if (error instanceof BundleError) return error;
    throw error;
  }
}

/** Activates a verified bundle and prepares the compiler. */
async function activate(bundle: VerifiedBundle, runId: number): Promise<ClangCommand> {
  // C17 needs no overlay. A standard that has one (C23) needs the overlay's
  // files and flags in every build (toolchain README), which is not done here.
  const overlays = overlaysFor(bundle.manifest, C17_STANDARD).map((overlay) => overlay.name);
  if (overlays.length > 0) {
    throw new Error(
      `${C17_STANDARD} needs overlays that this worker does not apply: ${overlays.join()}`,
    );
  }
  scope.postMessage({ kind: "stage", runId, stage: "starting" });
  // From here on, this worker can fetch only the verified files.
  scope.fetch = createToolchainFetch(bundle);
  const { commands, Exit } = await import("@yowasp/clang");
  // Compile the toolchain's WebAssembly and unpack the sysroot now, so that
  // the "compiling" stage is only the build of main.c.
  await commands.clang(undefined, {}, { fetchProgress: () => undefined });
  return wrapClang(commands.clang, Exit);
}

async function build(request: BuildRequest): Promise<CompilerMessage> {
  const { runId } = request;
  if (clang === null) {
    const bundle = await loadBundle(request.bundleBaseUrl);
    if (bundle instanceof BundleError) {
      const { code, file, message, retryable } = bundle;
      return { kind: "toolchain-failed", runId, code, file, message, retryable };
    }
    clang = await activate(bundle, runId);
    download = null;
  }
  scope.postMessage({ kind: "stage", runId, stage: "compiling" });
  const result = await buildC17(clang, request.source);
  return result.ok
    ? { kind: "built", runId, diagnostics: result.diagnostics, wasm: result.wasm }
    : { kind: "build-failed", runId, diagnostics: result.diagnostics };
}

scope.onmessage = (event) => {
  const request = event.data;
  const { runId } = request;
  if (busy) {
    scope.postMessage({ kind: "failed", runId, message: "Another build is still running." });
    return;
  }
  busy = true;
  currentRunId = runId;
  void build(request)
    .catch((error: unknown): CompilerMessage => ({
      kind: "failed",
      runId,
      message: describeError(error),
    }))
    .then((message) => {
      busy = false;
      scope.postMessage(message);
    });
};
