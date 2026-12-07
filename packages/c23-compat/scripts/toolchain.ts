/**
 * Runs the pinned browser toolchain from Node.js: Clang, LLD and llvm-ar from
 * @yowasp/clang, the same WebAssembly binaries the browser IDE loads, and
 * compiled programs under @bjorn3/browser_wasi_shim, the IDE's WASI host.
 */
import { ConsoleStdout, File, OpenFile, WASI } from "@bjorn3/browser_wasi_shim";
import { Exit, commands, type Tree } from "@yowasp/clang";

export type { Tree };

/** Directory of the overlay inside a toolchain file tree. */
export const OVERLAY_DIR = "c23-compat";
export const OVERLAY_INCLUDE = `${OVERLAY_DIR}/include`;
export const OVERLAY_ARCHIVE = `${OVERLAY_DIR}/lib/libc23compat.a`;

/** Flags shared by every compile step: explicit target, no colour codes. */
export const TARGET_FLAGS = ["--target=wasm32-wasip1", "-fno-color-diagnostics"] as const;

/**
 * Same limits as the browser experiment's link step: a 64 MiB memory ceiling
 * and a 1 MiB stack placed first, so a stack overflow traps.
 */
export const LINK_FLAGS = [
  "-Wl,--max-memory=67108864",
  "-Wl,--stack-first,-z,stack-size=1048576",
] as const;

export interface ToolResult {
  readonly ok: boolean;
  readonly output: string;
  readonly files: Tree;
}

type Tool = "clang" | "ar";

// Load the toolchain once, quietly: without a progress callback, the first
// command prints download progress to the console.
let loaded: Promise<unknown> | null = null;
const load = (): Promise<unknown> =>
  (loaded ??= Promise.resolve(commands.clang(undefined, {}, { fetchProgress: () => undefined })));

async function run(tool: Tool, args: string[], files: Tree): Promise<ToolResult> {
  await load();
  const chunks: Uint8Array[] = [];
  const collect = (bytes: Uint8Array | null): void => {
    if (bytes !== null) chunks.push(bytes.slice());
  };
  const output = (): string => Buffer.concat(chunks).toString("utf8");
  try {
    const result = await commands[tool](args, files, {
      stdout: collect,
      stderr: collect,
      decodeASCII: false,
    });
    return { ok: true, output: output(), files: result ?? files };
  } catch (error) {
    if (!(error instanceof Exit)) throw error;
    return { ok: false, output: output(), files };
  }
}

export const clang = (args: string[], files: Tree): Promise<ToolResult> =>
  run("clang", args, files);
export const ar = (args: string[], files: Tree): Promise<ToolResult> => run("ar", args, files);

/** First line of `clang --version`, which names the LLVM release. */
export async function clangVersion(): Promise<string> {
  const { output } = await clang(["--version"], {});
  return output.split("\n")[0]?.trim() ?? "unknown";
}

export interface RunResult {
  /** Exit status, or null when the program trapped. */
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly trap: string | null;
}

/** Runs a linked program with no arguments, an empty stdin and no files. */
export async function runProgram(wasm: Uint8Array): Promise<RunResult> {
  const stdout: Uint8Array[] = [];
  const stderr: Uint8Array[] = [];
  const wasi = new WASI(
    ["program.wasm"],
    [],
    [
      new OpenFile(new File(new Uint8Array(0), { readonly: true })),
      new ConsoleStdout((bytes) => stdout.push(bytes.slice())),
      new ConsoleStdout((bytes) => stderr.push(bytes.slice())),
    ],
  );
  const text = (chunks: Uint8Array[]): string => Buffer.concat(chunks).toString("utf8");
  try {
    const module = await WebAssembly.compile(new Uint8Array(wasm));
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: wasi.wasiImport,
    });
    const exitCode = wasi.start(instance as unknown as Parameters<typeof wasi.start>[0]);
    return { exitCode, stdout: text(stdout), stderr: text(stderr), trap: null };
  } catch (error) {
    return { exitCode: null, stdout: text(stdout), stderr: text(stderr), trap: String(error) };
  }
}
