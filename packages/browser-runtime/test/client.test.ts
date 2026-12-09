// The page side of the runtime, with scripted workers in place of real ones.
import type { BundleProgress } from "@klisson/toolchain";
import { describe, expect, it, vi } from "vitest";
import { BrowserRuntime, type RunStage, type WorkerLike } from "../src/client.ts";
import type {
  BuildRequest,
  CompilerMessage,
  ProgramEnded,
  RunnerMessage,
  RunRequest,
} from "../src/protocol.ts";
import { DEFAULT_STREAM_LIMITS, NO_OUTPUT, type StreamCounts } from "../src/streams.ts";

/** A worker whose replies the test writes: `reply` is called with each posted message. */
class ScriptedWorker implements WorkerLike {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly posted: unknown[] = [];
  terminated = false;

  constructor(private readonly reply: (message: unknown, worker: ScriptedWorker) => void) {}

  postMessage(message: unknown): void {
    this.posted.push(message);
    // Like a real worker, answer after the current task.
    queueMicrotask(() => {
      this.reply(message, this);
    });
  }

  terminate(): void {
    this.terminated = true;
  }

  send(data: CompilerMessage | RunnerMessage): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  fail(message: string): void {
    this.onerror?.({ message, preventDefault: () => undefined } as ErrorEvent);
  }
}

const progress: BundleProgress = {
  file: "llvm.core.wasm",
  attempt: 1,
  doneBytes: 10,
  totalBytes: 100,
  source: "network",
};
const wasm = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
const hello = new TextEncoder().encode('int main(void) { puts("hi"); }\n');
const hi = { stream: "stdout", bytes: new TextEncoder().encode("hi\n") } as const;
const afterHi: StreamCounts = { stdout: { written: 3, kept: 3 }, stderr: { written: 0, kept: 0 } };
const exited: ProgramEnded = { kind: "exited", exitCode: 0, counts: afterHi };

/** A compiler that downloads, starts, compiles and succeeds; and a runner that exits. */
function setup(
  compile: (request: BuildRequest, worker: ScriptedWorker) => void = (request, worker) => {
    const { runId } = request;
    worker.send({ kind: "progress", runId, progress });
    worker.send({ kind: "stage", runId, stage: "starting" });
    worker.send({ kind: "stage", runId, stage: "compiling" });
    worker.send({ kind: "built", runId, diagnostics: "a warning\n", wasm });
  },
  run: (request: RunRequest, worker: ScriptedWorker) => void = (request, worker) => {
    worker.send({ kind: "output", runId: request.runId, chunks: [hi], counts: afterHi });
    worker.send({ kind: "ran", runId: request.runId, result: exited });
  },
) {
  const compilers: ScriptedWorker[] = [];
  const runners: ScriptedWorker[] = [];
  const runtime = new BrowserRuntime({
    bundleBaseUrl: "https://ide.example/toolchain/",
    createCompilerWorker: () => {
      const worker = new ScriptedWorker((message, self) => {
        compile(message as BuildRequest, self);
      });
      compilers.push(worker);
      return worker;
    },
    createRunnerWorker: () => {
      const worker = new ScriptedWorker((message, self) => {
        run(message as RunRequest, self);
      });
      runners.push(worker);
      return worker;
    },
  });
  return { runtime, compilers, runners };
}

describe("BrowserRuntime", () => {
  it("builds in the compiler worker, runs in a new runner worker, then ends that runner", async () => {
    const { runtime, compilers, runners } = setup();
    const stages: RunStage[] = [];

    const outcome = await runtime.run(hello, { onStage: (stage) => stages.push(stage) });

    expect(outcome).toEqual({ ...exited, diagnostics: "a warning\n", output: [hi] });
    expect(stages).toEqual([
      { stage: "toolchain", progress },
      { stage: "starting" },
      { stage: "compiling" },
      { stage: "running" },
    ]);
    expect(compilers[0]?.posted).toEqual([
      { kind: "build", runId: 1, bundleBaseUrl: "https://ide.example/toolchain/", source: hello },
    ]);
    expect(runners[0]?.posted).toEqual([
      { kind: "run", runId: 1, wasm, stdin: new Uint8Array(0), limits: DEFAULT_STREAM_LIMITS },
    ]);
    expect(runners[0]?.terminated).toBe(true);
    expect(compilers[0]?.terminated).toBe(false);
    expect(runtime.busy).toBe(false);
  });

  it("keeps the compiler worker for the next run, and uses a new runner each time", async () => {
    const { runtime, compilers, runners } = setup();

    await runtime.run(hello);
    await runtime.run(hello);

    expect(compilers).toHaveLength(1);
    expect(compilers[0]?.posted).toMatchObject([{ runId: 1 }, { runId: 2 }]);
    expect(runners.map((runner) => runner.terminated)).toEqual([true, true]);
  });

  it("runs nothing when the build fails", async () => {
    const { runtime, runners } = setup((request, worker) => {
      worker.send({ kind: "build-failed", runId: request.runId, diagnostics: "main.c:1:1: error" });
    });

    await expect(runtime.run(hello)).resolves.toEqual({
      kind: "build-failed",
      diagnostics: "main.c:1:1: error",
    });
    expect(runners).toHaveLength(0);
  });

  it("reports a toolchain download failure, and the next run asks the same worker again", async () => {
    let attempts = 0;
    const { runtime, compilers } = setup((request, worker) => {
      attempts += 1;
      const { runId } = request;
      if (attempts === 1) {
        worker.send({
          kind: "toolchain-failed",
          runId,
          code: "download",
          file: "sysroot-c.tar",
          message: "sysroot-c.tar: HTTP 503",
          retryable: true,
        });
      } else {
        worker.send({ kind: "built", runId, diagnostics: "", wasm });
      }
    });

    await expect(runtime.run(hello)).resolves.toEqual({
      kind: "toolchain-failed",
      code: "download",
      file: "sysroot-c.tar",
      message: "sysroot-c.tar: HTTP 503",
      retryable: true,
    });
    await expect(runtime.run(hello)).resolves.toMatchObject({ kind: "exited" });
    expect(compilers).toHaveLength(1);
  });

  it("ignores messages that belong to an earlier run", async () => {
    const { runtime } = setup((request, worker) => {
      const { runId } = request;
      worker.send({ kind: "build-failed", runId: runId - 1, diagnostics: "stale" });
      worker.send({ kind: "built", runId, diagnostics: "", wasm });
    });

    await expect(runtime.run(hello)).resolves.toMatchObject({ kind: "exited" });
  });

  it("refuses a second run while one is in progress", async () => {
    const { runtime } = setup();

    const first = runtime.run(hello);
    expect(runtime.busy).toBe(true);
    await expect(runtime.run(hello)).rejects.toThrow("a run is already in progress");
    await expect(first).resolves.toMatchObject({ kind: "exited" });
  });

  it("passes on a program's runtime failure with the build's diagnostics", async () => {
    const trapped: ProgramEnded = {
      kind: "runtime-failure",
      message: "RuntimeError: unreachable",
      counts: NO_OUTPUT,
    };
    const { runtime } = setup(undefined, (request, worker) => {
      worker.send({ kind: "ran", runId: request.runId, result: trapped });
    });

    await expect(runtime.run(hello)).resolves.toEqual({
      ...trapped,
      diagnostics: "a warning\n",
      output: [],
    });
  });

  it("replaces a compiler worker that failed", async () => {
    let attempts = 0;
    const { runtime, compilers } = setup((request, worker) => {
      attempts += 1;
      if (attempts === 1) worker.fail("SyntaxError: bad chunk");
      else worker.send({ kind: "built", runId: request.runId, diagnostics: "", wasm });
    });

    await expect(runtime.run(hello)).resolves.toEqual({
      kind: "failed",
      message: "The compiler stopped: SyntaxError: bad chunk",
    });
    expect(compilers[0]?.terminated).toBe(true);
    await expect(runtime.run(hello)).resolves.toMatchObject({ kind: "exited" });
    expect(compilers).toHaveLength(2);
  });

  it("reports a runner worker that failed, and ends it", async () => {
    const { runtime, runners } = setup(undefined, (_request, worker) => {
      worker.fail("");
    });

    await expect(runtime.run(hello)).resolves.toEqual({
      kind: "failed",
      message: "The program runner stopped unexpectedly.",
    });
    expect(runners[0]?.terminated).toBe(true);
  });

  it("ends the compiler worker on dispose", async () => {
    const { runtime, compilers } = setup();
    await runtime.run(hello);

    runtime.dispose();

    expect(compilers[0]?.terminated).toBe(true);
  });

  it("removes a finished run's handlers from the kept compiler worker", async () => {
    const { runtime, compilers, runners } = setup();

    await runtime.run(hello, { onStage: () => undefined });

    // The compiler worker no longer refers to the run or its callbacks.
    expect(compilers[0]?.onmessage).toBeNull();
    expect(compilers[0]?.onerror).toBeNull();
    expect(runners[0]?.onmessage).toBeNull();
  });
});

/** A compiler that reports `stage` for the run, then waits for ever. */
const stalls =
  (stage: CompilerMessage) =>
  (request: BuildRequest, worker: ScriptedWorker): void => {
    worker.send({ ...stage, runId: request.runId });
  };
const builds = (request: BuildRequest, worker: ScriptedWorker): void => {
  worker.send({ kind: "built", runId: request.runId, diagnostics: "a warning\n", wasm });
};
/** A program that never ends: its runner never answers. */
const neverEnds = (): void => undefined;

/** Resolves once `stages` has received `stage`. */
function reached(stages: RunStage[], stage: RunStage["stage"]): Promise<void> {
  return vi.waitFor(() => {
    expect(stages.map((entry) => entry.stage)).toContain(stage);
  });
}

describe("BrowserRuntime: stopping a run", () => {
  it("stops a toolchain download by ending the compiler worker; the next run starts a new one", async () => {
    let attempts = 0;
    const { runtime, compilers } = setup((request, worker) => {
      attempts += 1;
      if (attempts === 1) stalls({ kind: "progress", runId: 0, progress })(request, worker);
      else builds(request, worker);
    });
    const stop = new AbortController();
    const stages: RunStage[] = [];

    const outcome = runtime.run(hello, { signal: stop.signal, onStage: (s) => stages.push(s) });
    await reached(stages, "toolchain");
    stop.abort();

    await expect(outcome).resolves.toEqual({ kind: "stopped", during: "toolchain" });
    expect(compilers[0]?.terminated).toBe(true);
    expect(compilers[0]?.onmessage).toBeNull();
    expect(runtime.busy).toBe(false);

    await expect(runtime.run(hello)).resolves.toMatchObject({ kind: "exited" });
    expect(compilers).toHaveLength(2);
    expect(compilers[1]?.terminated).toBe(false);
  });

  it("stops a build while clang compiles by ending the compiler worker", async () => {
    const { runtime, compilers, runners } = setup(
      stalls({ kind: "stage", runId: 0, stage: "compiling" }),
    );
    const stop = new AbortController();
    const stages: RunStage[] = [];

    const outcome = runtime.run(hello, { signal: stop.signal, onStage: (s) => stages.push(s) });
    await reached(stages, "compiling");
    stop.abort();

    await expect(outcome).resolves.toEqual({ kind: "stopped", during: "compiling" });
    expect(compilers[0]?.terminated).toBe(true);
    expect(runners).toHaveLength(0);
  });

  it("stops a program that never ends by ending its runner, and keeps the compiler", async () => {
    const { runtime, compilers, runners } = setup(builds, neverEnds);
    const stop = new AbortController();
    const stages: RunStage[] = [];

    const outcome = runtime.run(hello, { signal: stop.signal, onStage: (s) => stages.push(s) });
    await reached(stages, "running");
    await vi.waitFor(() => {
      expect(runners[0]?.posted).toHaveLength(1);
    });
    expect(runners[0]?.terminated).toBe(false);
    stop.abort();

    // The build's warnings are kept; the compiler stays for the next run.
    await expect(outcome).resolves.toEqual({
      kind: "stopped",
      during: "running",
      diagnostics: "a warning\n",
      output: [],
      counts: NO_OUTPUT,
    });
    expect(runners[0]?.terminated).toBe(true);
    expect(runners[0]?.onmessage).toBeNull();
    expect(compilers[0]?.terminated).toBe(false);
    expect(runtime.busy).toBe(false);
  });

  it("resolves at once when stopped, without waiting for the worker", async () => {
    const { runtime } = setup(builds, neverEnds);
    const stop = new AbortController();

    const outcome = runtime.run(hello, {
      signal: stop.signal,
      onStage: (stage) => {
        if (stage.stage === "running")
          queueMicrotask(() => {
            stop.abort();
          });
      },
    });

    await expect(outcome).resolves.toMatchObject({ kind: "stopped", during: "running" });
  });

  it("starts no worker when the signal is already aborted", async () => {
    const { runtime, compilers, runners } = setup();

    const outcome = await runtime.run(hello, { signal: AbortSignal.abort() });

    expect(outcome).toEqual({ kind: "stopped", during: null });
    expect(compilers).toHaveLength(0);
    expect(runners).toHaveLength(0);
    expect(runtime.busy).toBe(false);
  });

  it("starts no runner when the run is stopped as the build ends", async () => {
    const { runtime, compilers, runners } = setup();
    const stop = new AbortController();

    const outcome = await runtime.run(hello, {
      signal: stop.signal,
      onStage: (stage) => {
        // Stopped by the "running" report itself, before the runner exists.
        if (stage.stage === "running") stop.abort();
      },
    });

    expect(outcome).toEqual({
      kind: "stopped",
      during: "running",
      diagnostics: "a warning\n",
      output: [],
      counts: NO_OUTPUT,
    });
    expect(runners).toHaveLength(0);
    expect(compilers[0]?.terminated).toBe(false);
  });

  it("ignores a message the stopped worker sends afterwards", async () => {
    const { runtime, runners } = setup(builds, neverEnds);
    const stop = new AbortController();
    const stages: RunStage[] = [];

    const outcome = runtime.run(hello, { signal: stop.signal, onStage: (s) => stages.push(s) });
    await reached(stages, "running");
    stop.abort();
    await expect(outcome).resolves.toMatchObject({ kind: "stopped" });

    // A terminated worker sends nothing, but nothing would listen if it did.
    const runner = runners[0];
    expect(runner?.onmessage).toBeNull();
    expect(() => {
      runner?.send({ kind: "ran", runId: 1, result: exited });
    }).not.toThrow();
  });

  it("does nothing when the signal is aborted after the run ended", async () => {
    const { runtime, compilers } = setup();
    const stop = new AbortController();

    await runtime.run(hello, { signal: stop.signal });
    stop.abort();

    expect(compilers[0]?.terminated).toBe(false);
    await expect(runtime.run(hello)).resolves.toMatchObject({ kind: "exited" });
    expect(compilers).toHaveLength(1);
  });

  it("lets a new run start as soon as the stopped one has resolved", async () => {
    let attempts = 0;
    const { runtime, runners } = setup(builds, (request, worker) => {
      attempts += 1;
      if (attempts > 1) worker.send({ kind: "ran", runId: request.runId, result: exited });
    });
    const stop = new AbortController();
    const stages: RunStage[] = [];

    const first = runtime.run(hello, { signal: stop.signal, onStage: (s) => stages.push(s) });
    await reached(stages, "running");
    stop.abort();
    await first;

    await expect(runtime.run(hello)).resolves.toMatchObject({ kind: "exited" });
    expect(runners.map((runner) => runner.terminated)).toEqual([true, true]);
  });

  it("stops the current run on dispose and ends both workers", async () => {
    const { runtime, compilers, runners } = setup(builds, neverEnds);
    const stages: RunStage[] = [];

    const outcome = runtime.run(hello, { onStage: (s) => stages.push(s) });
    await reached(stages, "running");
    runtime.dispose();

    await expect(outcome).resolves.toMatchObject({ kind: "stopped", during: "running" });
    expect(runners[0]?.terminated).toBe(true);
    expect(compilers[0]?.terminated).toBe(true);
    expect(runtime.busy).toBe(false);
  });
});

describe("BrowserRuntime: standard input and output (WEB-07)", () => {
  const bytesOf = (text: string): Uint8Array => new TextEncoder().encode(text);
  const counts = (stdout: number, stderr: number): StreamCounts => ({
    stdout: { written: stdout, kept: stdout },
    stderr: { written: stderr, kept: stderr },
  });

  it("sends the standard input and the limits to the runner", async () => {
    const { runtime, runners } = setup();
    const stdin = bytesOf("3 4\n");

    await runtime.run(hello, { stdin, limits: { stdout: 10 } });

    expect(runners[0]?.posted).toEqual([
      {
        kind: "run",
        runId: 1,
        wasm,
        stdin,
        limits: { ...DEFAULT_STREAM_LIMITS, stdout: 10 },
      },
    ]);
  });

  it("refuses an input longer than its limit before starting any worker", async () => {
    const { runtime, compilers } = setup();

    await expect(
      runtime.run(hello, { stdin: bytesOf("12345"), limits: { stdin: 4 } }),
    ).rejects.toThrow(RangeError);
    await expect(
      runtime.run(hello, { stdin: bytesOf("12345"), limits: { stdin: 4 } }),
    ).rejects.toThrow("the standard input is 5 bytes, more than the 4-byte limit");
    expect(compilers).toHaveLength(0);
    expect(runtime.busy).toBe(false);
    // An input exactly at the limit is fine.
    await expect(
      runtime.run(hello, { stdin: bytesOf("1234"), limits: { stdin: 4 } }),
    ).resolves.toMatchObject({ kind: "exited" });
  });

  it.each([-1, 1.5, Number.NaN, 64 * 1024 * 1024 + 1])(
    "refuses an invalid limit (%s) before starting any worker",
    async (limit) => {
      const { runtime, compilers } = setup();

      await expect(runtime.run(hello, { limits: { stderr: limit } })).rejects.toThrow(
        "the stderr limit must be a whole number of bytes",
      );
      expect(compilers).toHaveLength(0);
    },
  );

  it("passes output on as it arrives, and gathers it in order in the outcome", async () => {
    const a = { stream: "stdout", bytes: bytesOf("a\n") } as const;
    const b = { stream: "stderr", bytes: bytesOf("b\n") } as const;
    const c = { stream: "stdout", bytes: bytesOf("c") } as const;
    const { runtime } = setup(undefined, (request, worker) => {
      const { runId } = request;
      worker.send({ kind: "output", runId, chunks: [a], counts: counts(2, 0) });
      worker.send({ kind: "output", runId, chunks: [b, c], counts: counts(3, 2) });
      worker.send({
        kind: "ran",
        runId,
        result: { kind: "exited", exitCode: 0, counts: counts(3, 2) },
      });
    });
    const batches: unknown[] = [];

    const outcome = await runtime.run(hello, { onOutput: (batch) => batches.push(batch) });

    expect(batches).toEqual([
      { chunks: [a], counts: counts(2, 0) },
      { chunks: [b, c], counts: counts(3, 2) },
    ]);
    expect(outcome).toMatchObject({ kind: "exited", output: [a, b, c], counts: counts(3, 2) });
  });

  it("keeps the output that arrived before a program was stopped", async () => {
    const { runtime, runners } = setup(builds, (request, worker) => {
      worker.send({ kind: "output", runId: request.runId, chunks: [hi], counts: afterHi });
      // ...then the program runs for ever.
    });
    const stop = new AbortController();
    const batches: unknown[] = [];

    const outcome = runtime.run(hello, {
      signal: stop.signal,
      onOutput: (batch) => {
        batches.push(batch);
        stop.abort();
      },
    });

    await expect(outcome).resolves.toEqual({
      kind: "stopped",
      during: "running",
      diagnostics: "a warning\n",
      output: [hi],
      counts: afterHi,
    });
    expect(batches).toHaveLength(1);
    expect(runners[0]?.terminated).toBe(true);
  });

  it("takes the final counts from the program's end, which includes writes past a limit", async () => {
    const cut: StreamCounts = {
      stdout: { written: 900, kept: 3 },
      stderr: { written: 0, kept: 0 },
    };
    const { runtime } = setup(undefined, (request, worker) => {
      const { runId } = request;
      worker.send({ kind: "output", runId, chunks: [hi], counts: afterHi });
      worker.send({ kind: "ran", runId, result: { kind: "exited", exitCode: 0, counts: cut } });
    });

    await expect(runtime.run(hello, { limits: { stdout: 3 } })).resolves.toMatchObject({
      output: [hi],
      counts: cut,
    });
  });

  it("ignores output from an earlier run", async () => {
    const { runtime } = setup(undefined, (request, worker) => {
      const { runId } = request;
      worker.send({ kind: "output", runId: runId - 1, chunks: [hi], counts: afterHi });
      worker.send({
        kind: "ran",
        runId,
        result: { kind: "exited", exitCode: 0, counts: NO_OUTPUT },
      });
    });

    await expect(runtime.run(hello)).resolves.toMatchObject({ output: [], counts: NO_OUTPUT });
  });
});
