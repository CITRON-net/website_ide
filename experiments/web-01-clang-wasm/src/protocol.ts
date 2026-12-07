/**
 * Messages between the page and the two experiment workers.
 *
 * WEB-01 experiment only: these shapes are not Klisson's run, diagnostics or
 * project contracts (CORE-03, CORE-04 and CORE-05 own those).
 */

/** Flat file name to UTF-8 source text, e.g. { "main.c": "..." }. */
export type SourceFiles = Readonly<Record<string, string>>;

/**
 * ISO C editions the experiment accepts, as Clang spells them: iso9899:199409
 * is C95 (C90 + Amendment 1) and c2y is the next standard's working draft.
 */
export const C_STANDARDS = ["c89", "iso9899:199409", "c99", "c11", "c17", "c23", "c2y"] as const;
export type CStandard = (typeof C_STANDARDS)[number];

export interface CompileRequest {
  readonly kind: "compile";
  readonly files: SourceFiles;
  readonly standard: CStandard;
  /** Adds -pedantic-errors: anything outside the selected edition is an error. */
  readonly strict: boolean;
}

/** One clang invocation (compile or link) and what it printed on stderr. */
export interface ToolStep {
  readonly command: readonly string[];
  readonly ok: boolean;
  readonly stderr: string;
  readonly durationMs: number;
}

export type CompilerMessage =
  | { readonly kind: "download"; readonly doneBytes: number; readonly totalBytes: number }
  | {
      readonly kind: "compiled";
      readonly toolchain: string;
      /** Time spent fetching and compiling the toolchain in this worker, 0 when warm. */
      readonly loadMs: number;
      readonly steps: readonly ToolStep[];
      /** Linked guest program, present only when every step succeeded. */
      readonly wasm: Uint8Array<ArrayBuffer> | null;
    }
  | { readonly kind: "internal-error"; readonly message: string };

export interface RunRequest {
  readonly kind: "run";
  readonly wasm: Uint8Array<ArrayBuffer>;
}

export type RunnerMessage =
  | {
      readonly kind: "exited";
      readonly exitCode: number;
      readonly stdout: string;
      readonly stderr: string;
      readonly truncated: boolean;
      readonly durationMs: number;
    }
  | {
      /** The guest trapped (e.g. unreachable, out-of-bounds) or failed to link to its imports. */
      readonly kind: "trapped";
      readonly message: string;
      readonly stdout: string;
      readonly stderr: string;
      readonly truncated: boolean;
    };

/** Per-stream cap on captured compiler and program output, in bytes. */
export const OUTPUT_LIMIT_BYTES = 64 * 1024;

/**
 * Collects a byte stream as text up to a fixed byte budget. Decodes UTF-8
 * across chunk boundaries and records whether anything was dropped.
 */
export class BoundedText {
  private readonly decoder = new TextDecoder("utf-8", { fatal: false });
  private text = "";
  private bytes = 0;
  truncated = false;

  constructor(private readonly limitBytes: number = OUTPUT_LIMIT_BYTES) {}

  push(chunk: Uint8Array | null): void {
    if (chunk === null || chunk.length === 0) return;
    const room = this.limitBytes - this.bytes;
    if (room <= 0) {
      this.truncated = true;
      return;
    }
    const kept = chunk.length > room ? chunk.subarray(0, room) : chunk;
    if (kept.length < chunk.length) this.truncated = true;
    this.bytes += kept.length;
    this.text += this.decoder.decode(kept, { stream: true });
  }

  value(): string {
    return this.text + this.decoder.decode();
  }
}
