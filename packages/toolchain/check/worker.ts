/**
 * Check worker: loads the pinned bundle exactly as a compiler worker would
 * (verify, then activate, then import the toolchain), and proves the verified
 * files work by compiling and running small programs.
 */
import { ConsoleStdout, File, OpenFile, WASI } from "@bjorn3/browser_wasi_shim";
import type { Tree } from "@yowasp/clang";
import {
  BundleDownload,
  BundleError,
  PINNED_C_BUNDLE,
  cacheStorageStore,
  createToolchainFetch,
  overlayFiles,
  overlaysFor,
  type BundleProgress,
  type VerifiedBundle,
} from "../src/index.ts";
import type { CheckMessage, CheckRequest, ProgramResult } from "./protocol.ts";

interface WorkerScope {
  onmessage: ((event: MessageEvent<CheckRequest>) => void) | null;
  postMessage(message: CheckMessage): void;
  fetch: typeof fetch;
}
const scope = globalThis as unknown as WorkerScope;

const HELLO_C17 = `#include <stdio.h>
int main(void) {
  printf("Hello from C17, __STDC_VERSION__ %ld\\n", __STDC_VERSION__);
  return 0;
}
`;

const STDBIT_C23 = `#include <stdbit.h>
#include <stdio.h>
int main(void) {
  printf("stdc_count_ones(0xF0) = %u, stdc_bit_width(255) = %u\\n",
         stdc_count_ones(0xF0u), stdc_bit_width(255u));
  return 0;
}
`;

const HELLO_CXX = `#include <iostream>
int main() { std::cout << "C++ should not build with the C bundle\\n"; }
`;

const decoder = new TextDecoder();
const text = (chunks: Uint8Array[]): string =>
  chunks.map((chunk) => decoder.decode(chunk)).join("");

function toTree(files: ReadonlyMap<string, Uint8Array | string>): Tree {
  const root: Tree = {};
  for (const [path, contents] of files) {
    const parts = path.split("/");
    const name = parts.pop() ?? path;
    let dir = root;
    for (const part of parts) dir = (dir[part] ??= {}) as Tree;
    dir[name] = contents;
  }
  return root;
}

/** Kept across tries, so that "Try again" downloads only what is missing. */
let download: BundleDownload | null = null;
let controller: AbortController | null = null;
/** Where each file came from, as its last progress report said. */
const sources: Record<string, BundleProgress["source"]> = {};

async function load(baseUrl: string): Promise<CheckMessage> {
  download ??= new BundleDownload(baseUrl, PINNED_C_BUNDLE, {
    onProgress: (progress) => {
      sources[progress.file] = progress.source;
      scope.postMessage({ kind: "progress", ...progress });
    },
    // Verified files stay in the browser's Cache Storage between visits.
    store: cacheStorageStore(),
    // Short waits keep the browser test fast; the default is 1 s, then 2 s.
    retryDelayMs: 100,
  });
  controller = new AbortController();
  let bundle: VerifiedBundle;
  try {
    bundle = await download.load(controller.signal);
  } catch (error) {
    if (!(error instanceof BundleError)) throw error;
    if (error.code === "cancelled") return { kind: "cancelled", file: error.file };
    const { code, file, message, retryable } = error;
    return { kind: "rejected", code, file, message, retryable };
  } finally {
    controller = null;
  }
  return build(bundle, baseUrl);
}

async function build(bundle: VerifiedBundle, baseUrl: string): Promise<CheckMessage> {
  // Activate: from here on, this worker can only fetch the verified files.
  scope.fetch = createToolchainFetch(bundle);
  const { Exit, commands } = await import("@yowasp/clang");

  const clang = async (tool: "clang" | "clang++", args: string[], files: Tree) => {
    const output: Uint8Array[] = [];
    const collect = (bytes: Uint8Array | null): void => {
      if (bytes !== null) output.push(bytes.slice());
    };
    try {
      const result = await commands[tool](args, files, {
        stdout: collect,
        stderr: collect,
        decodeASCII: false,
        fetchProgress: () => undefined,
      });
      return { ok: true, output: text(output), files: result ?? files };
    } catch (error) {
      if (!(error instanceof Exit)) throw error;
      return { ok: false, output: text(output), files };
    }
  };

  const run = async (wasm: Uint8Array): Promise<{ exitCode: number; stdout: string }> => {
    const stdout: Uint8Array[] = [];
    const wasi = new WASI(
      ["program.wasm"],
      [],
      [
        new OpenFile(new File(new Uint8Array(0), { readonly: true })),
        new ConsoleStdout((bytes) => stdout.push(bytes.slice())),
        new ConsoleStdout(() => undefined),
      ],
    );
    const module = await WebAssembly.compile(wasm as BufferSource);
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: wasi.wasiImport,
    });
    const exitCode = wasi.start(instance as unknown as Parameters<typeof wasi.start>[0]);
    return { exitCode, stdout: text(stdout) };
  };

  const build = async (
    tool: "clang" | "clang++",
    standard: string,
    source: [string, string],
    useOverlays: boolean,
  ): Promise<ProgramResult> => {
    const files = new Map<string, Uint8Array | string>([source]);
    const compileFlags: string[] = [];
    const linkInputs: string[] = [];
    if (useOverlays) {
      for (const overlay of overlaysFor(bundle.manifest, standard)) {
        for (const [path, bytes] of await overlayFiles(bundle, overlay.name))
          files.set(path, bytes);
        compileFlags.push(...overlay.compileFlags);
        linkInputs.push(...overlay.linkInputs);
      }
    }
    const args = [
      "--target=wasm32-wasip1",
      `-std=${standard}`,
      "-O0",
      "-Wall",
      "-Wextra",
      "-pedantic-errors",
      "-fno-color-diagnostics",
      ...compileFlags,
      source[0],
      ...linkInputs,
      "-o",
      "program.wasm",
    ];
    const result = await clang(tool, args, toTree(files));
    const wasm = result.files["program.wasm"];
    if (!result.ok || !(wasm instanceof Uint8Array)) {
      return { compiled: false, diagnostics: result.output, exitCode: null, stdout: "" };
    }
    const { exitCode, stdout } = await run(wasm);
    return { compiled: true, diagnostics: result.output, exitCode, stdout };
  };

  const version = await clang("clang", ["--version"], {});
  let otherFetch: string;
  try {
    await fetch(baseUrl);
    otherFetch = "allowed";
  } catch (error) {
    otherFetch = `refused: ${String(error)}`;
  }

  return {
    kind: "done",
    bundleId: bundle.manifest.id,
    manifestVersion: bundle.manifest.compiler.version,
    clangVersion: version.output.split("\n")[0]?.trim() ?? "",
    c17: await build("clang", "c17", ["main.c", HELLO_C17], true),
    c23: await build("clang", "c23", ["main.c", STDBIT_C23], true),
    c23WithoutOverlay: await build("clang", "c23", ["main.c", STDBIT_C23], false),
    cxx: await build("clang++", "c++17", ["main.cpp", HELLO_CXX], false),
    otherFetch,
    sources: { ...sources },
  };
}

scope.onmessage = (event) => {
  const request = event.data;
  if (request.kind === "cancel") {
    controller?.abort();
    return;
  }
  if (controller !== null) return; // already downloading
  load(request.baseUrl).then(
    (message) => {
      scope.postMessage(message);
    },
    (error: unknown) => {
      scope.postMessage({ kind: "error", message: String(error) });
    },
  );
};
