/**
 * Runs a linked WASI program with @bjorn3/browser_wasi_shim, in whatever
 * thread calls it: the runner worker in the browser, Node.js in tests.
 *
 * The program gets its name as its only argument, no environment variables,
 * the standard input it is given and no files or directories. Its standard
 * output and error are captured apart, each up to a limit (WEB-07, see
 * streams.ts). Only the `wasi_snapshot_preview1` functions are offered: a
 * module that imports anything else fails to instantiate. Checking imports
 * before instantiation, virtual files and limits on time and memory are
 * WEB-08 and WEB-09.
 */
import { WASI, wasi as wasiDefs } from "@bjorn3/browser_wasi_shim";
import { PROGRAM_NAME } from "./profile.ts";
import {
  DEFAULT_STREAM_LIMITS,
  InputFd,
  OutputCapture,
  type CaptureListener,
  type OutputChunk,
  type StreamCounts,
  type StreamLimits,
} from "./streams.ts";

export type { OutputChunk } from "./streams.ts";

export type RunResult =
  /** The program ended normally: `main` returned or it called `exit`. */
  | {
      readonly kind: "exited";
      readonly exitCode: number;
      /** The kept output, in the order it was written. */
      readonly output: readonly OutputChunk[];
      /** How much was written to each stream and how much was kept. */
      readonly counts: StreamCounts;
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
      readonly counts: StreamCounts;
    };

export interface ProgramOptions {
  /** The program's standard input, read as given; empty by default. */
  readonly stdin?: Uint8Array;
  /** Output limits; `stdin` is checked by the caller (see BrowserRuntime.run). */
  readonly limits?: StreamLimits;
  /** Called for each write, as it happens: see OutputCapture. */
  readonly onOutput?: CaptureListener;
}

/** "RuntimeError: unreachable" for an error; the text itself for anything else thrown. */
export const describeError = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

export async function runProgram(
  wasm: Uint8Array,
  options: ProgramOptions = {},
): Promise<RunResult> {
  const { stdin = new Uint8Array(0), limits = DEFAULT_STREAM_LIMITS, onOutput } = options;
  const capture = new OutputCapture(limits, onOutput);
  const ended = (): { output: readonly OutputChunk[]; counts: StreamCounts } => ({
    output: capture.chunks,
    counts: capture.counts,
  });
  const wasi = new WASI(
    [PROGRAM_NAME],
    [],
    [new InputFd(stdin), capture.fd("stdout"), capture.fd("stderr")],
    // Without this, the shim logs every WASI call to the console.
    { debug: false },
  );
  gatherWrites(wasi);
  try {
    const module = await WebAssembly.compile(wasm as BufferSource);
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: wasi.wasiImport,
    });
    const exitCode = wasi.start(instance as unknown as Parameters<typeof wasi.start>[0]);
    return { kind: "exited", exitCode, ...ended() };
  } catch (error) {
    return { kind: "runtime-failure", message: describeError(error), ...ended() };
  }
}

/**
 * Makes each `fd_write` call one write. The shim hands each part of a
 * gathered write (an iovec) to the file descriptor on its own, and wasi-libc
 * writes a line of standard output as two parts, the buffered text and the
 * newline, so the program's output would arrive in twice as many pieces as
 * it wrote. Joined, a line is one chunk, as one `write` on a real system is.
 */
function gatherWrites(wasi: WASI): void {
  wasi.wasiImport.fd_write = (
    fd: number,
    iovsPtr: number,
    iovsLen: number,
    nwrittenPtr: number,
  ): number => {
    const target = wasi.fds[fd];
    if (target === undefined) return wasiDefs.ERRNO_BADF;
    const { buffer } = wasi.inst.exports.memory;
    const view = new DataView(buffer);
    const memory = new Uint8Array(buffer);
    const parts = wasiDefs.Ciovec.read_bytes_array(view, iovsPtr, iovsLen);
    let length = 0;
    for (const part of parts) {
      if (part.buf + part.buf_len > memory.length) return wasiDefs.ERRNO_FAULT;
      length += part.buf_len;
    }
    // A copy: the file descriptor may keep it after the program's memory changes.
    const data = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
      data.set(memory.subarray(part.buf, part.buf + part.buf_len), offset);
      offset += part.buf_len;
    }
    const { ret, nwritten } = target.fd_write(data);
    view.setUint32(nwrittenPtr, nwritten, true);
    return ret;
  };
}
