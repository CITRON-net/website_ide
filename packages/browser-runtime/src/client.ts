/**
 * The page's side of the browser runtime: builds a C file in the compiler
 * worker, then runs the program in a fresh runner worker. Compiling and
 * running happen off the page's main thread, so the page stays usable
 * meanwhile (WEB-06).
 *
 * A run can be stopped at any stage. Stopping terminates the worker that is
 * busy, which is the only way to interrupt clang or a WebAssembly program, and
 * so releases its memory at once.
 */
import type { BundleErrorCode, BundleProgress } from "@klisson/toolchain";
import type { BuildRequest, CompilerMessage, RunnerMessage, RunRequest } from "./protocol.ts";
import type { OutputChunk, RunResult } from "./run.ts";

/** The parts of a Worker the runtime uses, so tests can supply their own. */
export interface WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

export interface BrowserRuntimeOptions {
  /** Where the toolchain bundle folders are served, e.g. "https://example.org/toolchain/". */
  readonly bundleBaseUrl: string;
  /** For tests: creates the compiler worker. Defaults to compiler-worker.ts. */
  readonly createCompilerWorker?: () => WorkerLike;
  /** For tests: creates a runner worker. Defaults to runner-worker.ts. */
  readonly createRunnerWorker?: () => WorkerLike;
}

export interface RunOptions {
  /** Called each time the run reaches a stage, and for download progress. */
  readonly onStage?: (stage: RunStage) => void;
  /**
   * Aborting it stops the run: the busy worker is terminated and `run`
   * resolves with a "stopped" outcome straight away. A signal that is
   * already aborted stops the run before any worker starts.
   */
  readonly signal?: AbortSignal;
}

/** Where a run is. Download progress is reported as often as data arrives. */
export type RunStage =
  /** The toolchain is downloading, or being checked from the browser cache. */
  | { readonly stage: "toolchain"; readonly progress: BundleProgress }
  /** The verified compiler is being prepared, once per page. */
  | { readonly stage: "starting" }
  | { readonly stage: "compiling" }
  | { readonly stage: "running" };

/** The name of a stage: "toolchain", "starting", "compiling" or "running". */
export type RunStageName = RunStage["stage"];

/**
 * How a run ended. Provisional: CORE-05 defines the shared result contract,
 * and WEB-08 adds timeouts and limits.
 */
export type RunOutcome =
  /** The program ended normally, with an exit code. */
  | {
      readonly kind: "exited";
      readonly exitCode: number;
      /** Compiler warnings, if any. */
      readonly diagnostics: string;
      readonly output: readonly OutputChunk[];
    }
  /** The program was stopped by a trap or could not start. */
  | {
      readonly kind: "runtime-failure";
      readonly message: string;
      readonly diagnostics: string;
      readonly output: readonly OutputChunk[];
    }
  /** The compiler or linker reported errors; nothing ran. */
  | { readonly kind: "build-failed"; readonly diagnostics: string }
  /** The toolchain could not be downloaded or verified; running again retries. */
  | {
      readonly kind: "toolchain-failed";
      readonly code: BundleErrorCode;
      readonly file: string;
      readonly message: string;
      readonly retryable: boolean;
    }
  /**
   * The program was stopped while running. It produced no exit code; its
   * output is not kept yet, because it arrives only when a program ends
   * (WEB-07 streams it). `diagnostics` holds the build's warnings.
   */
  | { readonly kind: "stopped"; readonly during: "running"; readonly diagnostics: string }
  /**
   * The run was stopped before its program started: while the toolchain was
   * loading or starting, while compiling, or (`null`) before any stage began.
   */
  | {
      readonly kind: "stopped";
      readonly during: Exclude<RunStageName, "running"> | null;
    }
  /** The runtime itself failed, for example a worker that could not start. */
  | { readonly kind: "failed"; readonly message: string };

type Built = { readonly kind: "built"; readonly diagnostics: string; readonly wasm: Uint8Array };
/** How the compiler worker's part of a run can end. */
type BuildEnd = Built | Exclude<RunOutcome, { kind: "exited" | "runtime-failure" | "stopped" }>;
/** How the runner worker's part of a run can end. */
type ProgramEnd = RunResult | Extract<RunOutcome, { kind: "failed" }>;
/** The stages the compiler worker reports. */
type BuildStage = Exclude<RunStage, { stage: "running" }>;

/** What a phase of a run resolves with when the run was stopped. */
const STOPPED = Symbol("stopped");
type Stopped = typeof STOPPED;

const noop = (): void => undefined;

const compilerWorker = (): WorkerLike =>
  new Worker(new URL("./compiler-worker.ts", import.meta.url), {
    type: "module",
    name: "klisson-compiler",
  });

const runnerWorker = (): WorkerLike =>
  new Worker(new URL("./runner-worker.ts", import.meta.url), {
    type: "module",
    name: "klisson-runner",
  });

const workerError = (event: ErrorEvent, which: string): string =>
  event.message ? `The ${which} stopped: ${event.message}` : `The ${which} stopped unexpectedly.`;

export class BrowserRuntime {
  readonly #bundleBaseUrl: string;
  readonly #createCompilerWorker: () => WorkerLike;
  readonly #createRunnerWorker: () => WorkerLike;
  #compiler: WorkerLike | null = null;
  #runId = 0;
  /** Aborted to stop the current run; null when no run is in progress. */
  #stop: AbortController | null = null;

  constructor(options: BrowserRuntimeOptions) {
    this.#bundleBaseUrl = options.bundleBaseUrl;
    this.#createCompilerWorker = options.createCompilerWorker ?? compilerWorker;
    this.#createRunnerWorker = options.createRunnerWorker ?? runnerWorker;
  }

  /** True from the start of `run` until its outcome is known. */
  get busy(): boolean {
    return this.#stop !== null;
  }

  /**
   * Builds `source`, the bytes of main.c, as strict C17 and runs it. The
   * caller passes a copy it no longer changes: edits made during the run do
   * not affect it. One run at a time; `options.signal` stops it.
   */
  async run(source: Uint8Array, options: RunOptions = {}): Promise<RunOutcome> {
    if (this.#stop !== null) throw new Error("Klisson runtime: a run is already in progress.");
    const { onStage = noop, signal } = options;
    // The run's own controller, so that dispose() can stop it too.
    const stop = new AbortController();
    const forward = (): void => {
      stop.abort(signal?.reason);
    };
    if (signal?.aborted === true) forward();
    else signal?.addEventListener("abort", forward);
    this.#stop = stop;
    const runId = ++this.#runId;
    let during: BuildStage["stage"] | null = null;
    try {
      const built = await this.#build(runId, source, stop.signal, (stage) => {
        during = stage.stage;
        onStage(stage);
      });
      if (built === STOPPED) return { kind: "stopped", during };
      if (built.kind !== "built") return built;
      onStage({ stage: "running" });
      const ran = await this.#runProgram(runId, built.wasm, stop.signal);
      if (ran === STOPPED) {
        return { kind: "stopped", during: "running", diagnostics: built.diagnostics };
      }
      if (ran.kind === "failed") return ran;
      return { ...ran, diagnostics: built.diagnostics };
    } finally {
      signal?.removeEventListener("abort", forward);
      this.#stop = null;
    }
  }

  /**
   * Stops the current run, if any, and ends the compiler worker, releasing
   * the compiler's memory. The runtime stays usable: a later run starts a new
   * compiler worker, which loads the toolchain again (from the browser cache
   * when it is there).
   */
  dispose(): void {
    this.#stop?.abort();
    if (this.#compiler !== null) this.#endCompiler(this.#compiler);
  }

  #endCompiler(compiler: WorkerLike): void {
    compiler.terminate();
    if (this.#compiler === compiler) this.#compiler = null;
  }

  #build(
    runId: number,
    source: Uint8Array,
    signal: AbortSignal,
    onStage: (stage: BuildStage) => void,
  ): Promise<BuildEnd | Stopped> {
    if (signal.aborted) return Promise.resolve(STOPPED);
    const compiler = (this.#compiler ??= this.#createCompilerWorker());
    // A build cannot be interrupted inside clang, so stopping it ends the
    // compiler worker; the next run starts a new one.
    return phase<BuildEnd>(
      compiler,
      signal,
      () => {
        this.#endCompiler(compiler);
      },
      (settle) => {
        compiler.onmessage = (event) => {
          const message = event.data as CompilerMessage;
          if (message.runId !== runId) return;
          switch (message.kind) {
            case "progress":
              onStage({ stage: "toolchain", progress: message.progress });
              return;
            case "stage":
              onStage({ stage: message.stage });
              return;
            case "built":
              settle({ kind: "built", diagnostics: message.diagnostics, wasm: message.wasm });
              return;
            case "build-failed":
              settle({ kind: "build-failed", diagnostics: message.diagnostics });
              return;
            case "toolchain-failed": {
              const { code, file, message: text, retryable } = message;
              settle({ kind: "toolchain-failed", code, file, message: text, retryable });
              return;
            }
            case "failed":
              settle({ kind: "failed", message: message.message });
              return;
          }
        };
        compiler.onerror = (event) => {
          // The worker could not start or failed outside a build: replace it.
          event.preventDefault();
          this.#endCompiler(compiler);
          settle({ kind: "failed", message: workerError(event, "compiler") });
        };
        compiler.postMessage({
          kind: "build",
          runId,
          bundleBaseUrl: this.#bundleBaseUrl,
          source,
        } satisfies BuildRequest);
      },
    );
  }

  #runProgram(runId: number, wasm: Uint8Array, signal: AbortSignal): Promise<ProgramEnd | Stopped> {
    if (signal.aborted) return Promise.resolve(STOPPED);
    const runner = this.#createRunnerWorker();
    const end = (): void => {
      // The program's memory goes with its worker.
      runner.terminate();
    };
    return phase<ProgramEnd>(runner, signal, end, (settle) => {
      runner.onmessage = (event) => {
        const message = event.data as RunnerMessage;
        if (message.runId === runId) settle(message.result);
      };
      runner.onerror = (event) => {
        event.preventDefault();
        settle({ kind: "failed", message: workerError(event, "program runner") });
      };
      runner.postMessage({ kind: "run", runId, wasm } satisfies RunRequest);
    }).finally(end);
  }
}

/**
 * One phase of a run in `worker`. `start` sets the worker's handlers and
 * posts the request; they call `settle` with the phase's result. Aborting
 * `signal` first calls `stop`, which terminates the worker, then settles with
 * STOPPED. Either way the worker's handlers are removed afterwards, so the
 * worker no longer holds this run's callbacks, and a late message is ignored.
 */
function phase<T>(
  worker: WorkerLike,
  signal: AbortSignal,
  stop: () => void,
  start: (settle: (result: T) => void) => void,
): Promise<T | Stopped> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (result: T | Stopped): void => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      worker.onmessage = null;
      worker.onerror = null;
      resolve(result);
    };
    const onAbort = (): void => {
      stop();
      settle(STOPPED);
    };
    signal.addEventListener("abort", onAbort);
    start(settle);
  });
}
