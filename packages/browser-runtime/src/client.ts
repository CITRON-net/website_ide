/**
 * The page's side of the browser runtime: builds a C file in the compiler
 * worker, then runs the program in a fresh runner worker. Compiling and
 * running happen off the page's main thread; WEB-06 verifies that the editor
 * stays usable meanwhile.
 */
import type { BundleErrorCode, BundleProgress } from "@klisson/toolchain";
import type { BuildRequest, CompilerMessage, RunnerMessage, RunRequest } from "./protocol.ts";
import type { OutputChunk } from "./run.ts";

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

/** Where a run is. Download progress is reported as often as data arrives. */
export type RunStage =
  /** The toolchain is downloading, or being checked from the browser cache. */
  | { readonly stage: "toolchain"; readonly progress: BundleProgress }
  /** The verified compiler is being prepared, once per page. */
  | { readonly stage: "starting" }
  | { readonly stage: "compiling" }
  | { readonly stage: "running" };

/**
 * How a run ended. Provisional: CORE-05 defines the shared result contract,
 * and WEB-08 adds timeouts and Stop.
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
  /** The runtime itself failed, for example a worker that could not start. */
  | { readonly kind: "failed"; readonly message: string };

type Built = { readonly kind: "built"; readonly diagnostics: string; readonly wasm: Uint8Array };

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
  #busy = false;

  constructor(options: BrowserRuntimeOptions) {
    this.#bundleBaseUrl = options.bundleBaseUrl;
    this.#createCompilerWorker = options.createCompilerWorker ?? compilerWorker;
    this.#createRunnerWorker = options.createRunnerWorker ?? runnerWorker;
  }

  /** True from the start of `run` until its outcome is known. */
  get busy(): boolean {
    return this.#busy;
  }

  /**
   * Builds `source`, the bytes of main.c, as strict C17 and runs it. The
   * caller passes a copy it no longer changes: edits made during the run do
   * not affect it. One run at a time.
   */
  async run(
    source: Uint8Array,
    onStage: (stage: RunStage) => void = () => undefined,
  ): Promise<RunOutcome> {
    if (this.#busy) throw new Error("Klisson runtime: a run is already in progress.");
    this.#busy = true;
    const runId = ++this.#runId;
    try {
      const built = await this.#build(runId, source, onStage);
      if (built.kind !== "built") return built;
      onStage({ stage: "running" });
      const ran = await this.#runProgram(runId, built.wasm);
      if (ran.kind === "failed") return ran;
      return { ...ran, diagnostics: built.diagnostics };
    } finally {
      this.#busy = false;
    }
  }

  /** Stops the compiler worker. A later run starts a new one, which loads the toolchain again. */
  dispose(): void {
    this.#compiler?.terminate();
    this.#compiler = null;
  }

  #build(
    runId: number,
    source: Uint8Array,
    onStage: (stage: RunStage) => void,
  ): Promise<Built | Exclude<RunOutcome, { kind: "exited" | "runtime-failure" }>> {
    const compiler = (this.#compiler ??= this.#createCompilerWorker());
    return new Promise((resolve) => {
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
            resolve({ kind: "built", diagnostics: message.diagnostics, wasm: message.wasm });
            return;
          case "build-failed":
            resolve({ kind: "build-failed", diagnostics: message.diagnostics });
            return;
          case "toolchain-failed": {
            const { code, file, message: text, retryable } = message;
            resolve({ kind: "toolchain-failed", code, file, message: text, retryable });
            return;
          }
          case "failed":
            resolve({ kind: "failed", message: message.message });
            return;
        }
      };
      compiler.onerror = (event) => {
        // The worker could not start or failed outside a build: replace it.
        event.preventDefault();
        if (this.#compiler === compiler) this.dispose();
        resolve({ kind: "failed", message: workerError(event, "compiler") });
      };
      compiler.postMessage({
        kind: "build",
        runId,
        bundleBaseUrl: this.#bundleBaseUrl,
        source,
      } satisfies BuildRequest);
    });
  }

  #runProgram(
    runId: number,
    wasm: Uint8Array,
  ): Promise<RunnerMessage["result"] | { readonly kind: "failed"; readonly message: string }> {
    const runner = this.#createRunnerWorker();
    return new Promise<RunnerMessage["result"] | { kind: "failed"; message: string }>((resolve) => {
      runner.onmessage = (event) => {
        const message = event.data as RunnerMessage;
        if (message.runId === runId) resolve(message.result);
      };
      runner.onerror = (event) => {
        event.preventDefault();
        resolve({ kind: "failed", message: workerError(event, "program runner") });
      };
      runner.postMessage({ kind: "run", runId, wasm } satisfies RunRequest);
    }).finally(() => {
      // The program's memory goes with its worker.
      runner.terminate();
    });
  }
}
