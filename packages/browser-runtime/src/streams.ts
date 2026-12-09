/**
 * A program's three standard streams in the browser (WEB-07): the bytes given
 * as standard input, and standard output and error captured apart, each up to
 * a limit.
 *
 * These are this package's own types until CORE-05 defines the shared bounded
 * stream contract. Nothing here touches the page or a worker, so the same code
 * runs in the runner worker and in Node.js tests.
 */
import { Fd, wasi } from "@bjorn3/browser_wasi_shim";

/** One output stream of a program. */
export type OutputStream = "stdout" | "stderr";

/** Bytes the program wrote to one of its output streams, in the order it wrote them. */
export interface OutputChunk {
  readonly stream: OutputStream;
  readonly bytes: Uint8Array;
}

/** The largest number of bytes kept or given for each stream of a run. */
export interface StreamLimits {
  /** Standard input: a longer input is refused before the run starts. */
  readonly stdin: number;
  /** Standard output: bytes past the limit are counted, not kept. */
  readonly stdout: number;
  /** Standard error: bytes past the limit are counted, not kept. */
  readonly stderr: number;
}

/** 1 MiB. */
const MIB = 1024 * 1024;

/**
 * 1 MiB per stream: far more than a learning program prints or reads, small
 * enough that a program printing in a loop cannot fill the page's memory.
 */
export const DEFAULT_STREAM_LIMITS: StreamLimits = Object.freeze({
  stdin: MIB,
  stdout: MIB,
  stderr: MIB,
});

/** No limit may be set above this: 64 MiB per stream. */
export const MAX_STREAM_LIMIT = 64 * MIB;

/**
 * `overrides` on top of the default limits. Throws a RangeError for a limit
 * that is not a whole number from 0 to MAX_STREAM_LIMIT, so that a mistake in
 * the caller cannot lift the bound.
 */
export function streamLimits(overrides: Partial<StreamLimits> = {}): StreamLimits {
  const limits = { ...DEFAULT_STREAM_LIMITS, ...overrides };
  for (const [name, value] of Object.entries(limits)) {
    if (!Number.isSafeInteger(value) || value < 0 || value > MAX_STREAM_LIMIT) {
      throw new RangeError(
        `Klisson runtime: the ${name} limit must be a whole number of bytes from 0 to ${String(MAX_STREAM_LIMIT)}, not ${String(value)}.`,
      );
    }
  }
  return Object.freeze(limits);
}

/** How much a program wrote to one output stream, and how much of it was kept. */
export interface StreamCount {
  /** Every byte the program wrote. */
  readonly written: number;
  /** The bytes kept: the first `kept` bytes written, never more than the limit. */
  readonly kept: number;
}

/** Both output streams' counts. A stream was cut when `written > kept`. */
export interface StreamCounts {
  readonly stdout: StreamCount;
  readonly stderr: StreamCount;
}

export const NO_OUTPUT: StreamCounts = Object.freeze({
  stdout: Object.freeze({ written: 0, kept: 0 }),
  stderr: Object.freeze({ written: 0, kept: 0 }),
});

/** True when a stream reached its limit and bytes were dropped. */
export const isCut = (counts: StreamCounts, stream: OutputStream): boolean =>
  counts[stream].written > counts[stream].kept;

/** Called for each write: the kept part, or null when the whole write was past the limit. */
export type CaptureListener = (chunk: OutputChunk | null, counts: StreamCounts) => void;

/**
 * Captures standard output and standard error apart, in the order they are
 * written, keeping the first `limits.stdout` and `limits.stderr` bytes of
 * each. Past its limit a stream's bytes are counted and dropped; the program
 * is not told and keeps running (stopping it is WEB-08's job).
 */
export class OutputCapture {
  readonly #limits: StreamLimits;
  readonly #listener: CaptureListener;
  readonly #chunks: OutputChunk[] = [];
  #counts: StreamCounts = NO_OUTPUT;

  constructor(limits: StreamLimits, listener: CaptureListener = () => undefined) {
    this.#limits = limits;
    this.#listener = listener;
  }

  /** The kept output, in order. */
  get chunks(): readonly OutputChunk[] {
    return this.#chunks;
  }

  get counts(): StreamCounts {
    return this.#counts;
  }

  /** The WASI file descriptor for one stream (fd 1 or fd 2). */
  fd(stream: OutputStream): Fd {
    return new OutputFd((bytes) => {
      this.#write(stream, bytes);
    });
  }

  #write(stream: OutputStream, bytes: Uint8Array): void {
    // wasi-libc also writes empty buffers; they carry nothing.
    if (bytes.length === 0) return;
    const { written, kept } = this.#counts[stream];
    const room = this.#limits[stream] - kept;
    const keep = Math.min(room, bytes.length);
    // The shim hands each write over as a fresh copy, so it can be kept as is.
    const chunk =
      keep > 0 ? { stream, bytes: keep === bytes.length ? bytes : bytes.slice(0, keep) } : null;
    if (chunk !== null) this.#chunks.push(chunk);
    this.#counts = {
      ...this.#counts,
      [stream]: { written: written + bytes.length, kept: kept + keep },
    };
    this.#listener(chunk, this.#counts);
  }
}

/** Write rights only: the program can write to the stream, never read or seek it. */
function streamStat(rights: number): wasi.Fdstat {
  const fdstat = new wasi.Fdstat(wasi.FILETYPE_CHARACTER_DEVICE, 0);
  fdstat.fs_rights_base = BigInt(rights);
  return fdstat;
}

/**
 * An output stream as the program sees it: a character device, like a
 * terminal, so wasi-libc line-buffers standard output as it would on one.
 * Every write succeeds in full, even past the limit. Reading fails with
 * EBADF and seeking with ESPIPE.
 */
class OutputFd extends Fd {
  readonly #write: (bytes: Uint8Array) => void;

  constructor(write: (bytes: Uint8Array) => void) {
    super();
    this.#write = write;
  }

  override fd_fdstat_get(): { ret: number; fdstat: wasi.Fdstat } {
    return { ret: wasi.ERRNO_SUCCESS, fdstat: streamStat(wasi.RIGHTS_FD_WRITE) };
  }

  override fd_write(data: Uint8Array): { ret: number; nwritten: number } {
    this.#write(data);
    return { ret: wasi.ERRNO_SUCCESS, nwritten: data.byteLength };
  }

  override fd_read(): { ret: number; data: Uint8Array } {
    return { ret: wasi.ERRNO_BADF, data: new Uint8Array(0) };
  }

  override fd_seek(): { ret: number; offset: bigint } {
    return { ret: wasi.ERRNO_SPIPE, offset: 0n };
  }
}

/**
 * Standard input given in full before the run, as with `main < input.txt`:
 * each read returns as many of the remaining bytes as the program asks for,
 * then end of file. The program can only read it: writing fails with EBADF
 * and seeking with ESPIPE, as on a pipe.
 * Interactive input, typed while the program waits, is WEB-14.
 */
export class InputFd extends Fd {
  readonly #bytes: Uint8Array;
  #position = 0;

  /** `bytes` is read, never changed. */
  constructor(bytes: Uint8Array) {
    super();
    this.#bytes = bytes;
  }

  /** How many bytes the program has read so far. */
  get consumed(): number {
    return this.#position;
  }

  override fd_fdstat_get(): { ret: number; fdstat: wasi.Fdstat } {
    return { ret: wasi.ERRNO_SUCCESS, fdstat: streamStat(wasi.RIGHTS_FD_READ) };
  }

  override fd_read(size: number): { ret: number; data: Uint8Array } {
    const end = Math.min(this.#bytes.length, this.#position + size);
    const data = this.#bytes.slice(this.#position, end);
    this.#position = end;
    return { ret: wasi.ERRNO_SUCCESS, data };
  }

  override fd_write(): { ret: number; nwritten: number } {
    return { ret: wasi.ERRNO_BADF, nwritten: 0 };
  }

  override fd_seek(): { ret: number; offset: bigint } {
    return { ret: wasi.ERRNO_SPIPE, offset: 0n };
  }
}
