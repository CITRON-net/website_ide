/**
 * Runs a linked WASI program with @bjorn3/browser_wasi_shim, in whatever
 * thread calls it: the runner worker in the browser, Node.js in tests.
 *
 * The program gets its name as its only argument, no environment variables,
 * an empty standard input and no files or directories. Only the
 * `wasi_snapshot_preview1` functions are offered: a module that imports
 * anything else fails to instantiate. Checking imports before instantiation,
 * standard input, virtual files and limits on time, memory and output are
 * WEB-07, WEB-08 and WEB-09.
 */
import { ConsoleStdout, File, OpenFile, WASI } from "@bjorn3/browser_wasi_shim";
import { PROGRAM_NAME } from "./profile.ts";

/** Bytes the program wrote to one of its output streams, in the order it wrote them. */
export interface OutputChunk {
  readonly stream: "stdout" | "stderr";
  readonly bytes: Uint8Array;
}

export type RunResult =
  /** The program ended normally: `main` returned or it called `exit`. */
  | {
      readonly kind: "exited";
      readonly exitCode: number;
      readonly output: readonly OutputChunk[];
    }
  /**
   * The program was stopped by an error: a WebAssembly trap (for example
   * `abort()`, an integer division by zero or a stack overflow) or a module
   * that could not be instantiated. `output` holds what it wrote before.
   */
  | {
      readonly kind: "runtime-failure";
      readonly message: string;
      readonly output: readonly OutputChunk[];
    };

/** "RuntimeError: unreachable" for an error; the text itself for anything else thrown. */
export const describeError = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

export async function runProgram(wasm: Uint8Array): Promise<RunResult> {
  const output: OutputChunk[] = [];
  const capture =
    (stream: OutputChunk["stream"]) =>
    (bytes: Uint8Array): void => {
      // wasi-libc also writes empty buffers; they carry nothing.
      if (bytes.length > 0) output.push({ stream, bytes: bytes.slice() });
    };
  const wasi = new WASI(
    [PROGRAM_NAME],
    [],
    [
      // Standard input: empty, so reading it gives end-of-file (input is WEB-07).
      new OpenFile(new File(new Uint8Array(0), { readonly: true })),
      new ConsoleStdout(capture("stdout")),
      new ConsoleStdout(capture("stderr")),
    ],
    // Without this, the shim logs every WASI call to the console.
    { debug: false },
  );
  try {
    const module = await WebAssembly.compile(wasm as BufferSource);
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: wasi.wasiImport,
    });
    const exitCode = wasi.start(instance as unknown as Parameters<typeof wasi.start>[0]);
    return { kind: "exited", exitCode, output };
  } catch (error) {
    return { kind: "runtime-failure", message: describeError(error), output };
  }
}
