/**
 * WEB-01 experiment page: snapshot three files, compile and link them in the
 * compiler worker, then run the program in a fresh, disposable runner worker.
 */
import greetC from "../fixtures/two-file-c17/greet.c?raw";
import greetH from "../fixtures/two-file-c17/greet.h?raw";
import mainC from "../fixtures/two-file-c17/main.c?raw";
import {
  C_STANDARDS,
  type CompileRequest,
  type CompilerMessage,
  type CStandard,
  type RunRequest,
  type RunnerMessage,
  type SourceFiles,
  type ToolStep,
} from "./protocol";

const FILES = { "main.c": mainC, "greet.c": greetC, "greet.h": greetH } as const;
type FileName = keyof typeof FILES;

/** The first compile includes fetching and compiling about 100 MB of toolchain. */
const COLD_COMPILE_DEADLINE_MS = 300_000;
const WARM_COMPILE_DEADLINE_MS = 60_000;
/** Backstop only; WEB-08 owns Stop, timeouts and resource limits. */
const RUN_DEADLINE_MS = 5_000;

export type Outcome =
  | { phase: "compile-failed"; toolchain: string; loadMs: number; steps: readonly ToolStep[]; wallMs: number }
  | {
      phase: "exited" | "trapped";
      toolchain: string;
      loadMs: number;
      steps: readonly ToolStep[];
      exitCode: number | null;
      message: string | null;
      stdout: string;
      stderr: string;
      truncated: boolean;
      runMs: number | null;
      wallMs: number;
    }
  | { phase: "compile-timeout" | "run-timeout" | "internal-error"; message: string; wallMs: number };

export interface Profile {
  readonly standard: CStandard;
  readonly strict: boolean;
}

declare global {
  interface Window {
    /** Used by scripts/smoke.mjs and scripts/standards.mjs; not an API. */
    web01: {
      outcomes: Outcome[];
      compileAndRun: (files: SourceFiles, profile: Profile) => Promise<Outcome>;
    };
  }
}

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
};
const runButton = byId<HTMLButtonElement>("run");
const statusLine = byId<HTMLParagraphElement>("status");
const compilerLog = byId<HTMLPreElement>("compiler-log");
const stdoutView = byId<HTMLPreElement>("stdout");
const stderrView = byId<HTMLPreElement>("stderr");
const exitView = byId<HTMLParagraphElement>("exit");
const standardPicker = byId<HTMLSelectElement>("standard");
const strictToggle = byId<HTMLInputElement>("strict");
const editors = Object.fromEntries(
  (Object.keys(FILES) as FileName[]).map((name) => {
    const editor = byId<HTMLTextAreaElement>(`file-${name}`);
    editor.value = FILES[name];
    return [name, editor];
  }),
) as Record<FileName, HTMLTextAreaElement>;

let compiler: Worker | null = null;
let compilerWarm = false;

type Waited<T> = { timedOut: true } | { timedOut: false; data: T };

/** Resolves with the first final message, or times out; never leaves a listener behind. */
function exchange<T extends { kind: string }>(
  worker: Worker,
  message: CompileRequest | RunRequest,
  transfer: Transferable[],
  deadlineMs: number,
  onInterim: (data: T) => boolean,
): Promise<Waited<T>> {
  return new Promise((resolve, reject) => {
    const finish = (result: Waited<T> | Error) => {
      clearTimeout(timer);
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      if (result instanceof Error) reject(result);
      else resolve(result);
    };
    const onMessage = (event: MessageEvent<T>) => {
      if (!onInterim(event.data)) finish({ timedOut: false, data: event.data });
    };
    const onError = (event: ErrorEvent) => finish(new Error(event.message || "Worker failed to start"));
    const timer = setTimeout(() => finish({ timedOut: true }), deadlineMs);
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);
    worker.postMessage(message, transfer);
  });
}

function setState(state: string, text: string): void {
  document.body.dataset.state = state;
  statusLine.textContent = text;
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;
const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

function showSteps(steps: readonly ToolStep[]): void {
  compilerLog.textContent = steps
    .map((step) => {
      const verdict = `${step.ok ? "ok" : "FAILED"} in ${Math.round(step.durationMs)} ms`;
      const output = step.stderr.trimEnd();
      return `$ ${step.command.join(" ")}\n${output ? `${output}\n` : ""}[${verdict}]`;
    })
    .join("\n\n");
}

async function compileAndRun(files: SourceFiles, profile: Profile): Promise<Outcome> {
  const started = performance.now();
  const wall = () => performance.now() - started;

  if (!compiler) {
    compiler = new Worker(new URL("./compiler.worker.ts", import.meta.url), {
      type: "module",
      name: "klisson-web01-compiler",
    });
  }
  const worker = compiler;
  setState("compiling", compilerWarm ? "Compiling…" : "Downloading the compiler (first run only)…");

  const compiled = await exchange<CompilerMessage>(
    worker,
    { kind: "compile", files, standard: profile.standard, strict: profile.strict },
    [],
    compilerWarm ? WARM_COMPILE_DEADLINE_MS : COLD_COMPILE_DEADLINE_MS,
    (data) => {
      if (data.kind !== "download") return false;
      statusLine.textContent = `Downloading the compiler: ${megabytes(data.doneBytes)} of ${megabytes(data.totalBytes)}`;
      return true;
    },
  ).catch((error: unknown) => ({ timedOut: false as const, data: { kind: "internal-error" as const, message: String(error) } }));

  if (compiled.timedOut || compiled.data.kind !== "compiled") {
    worker.terminate();
    compiler = null;
    compilerWarm = false;
    return compiled.timedOut
      ? { phase: "compile-timeout", message: "The compiler missed its deadline and was stopped.", wallMs: wall() }
      : { phase: "internal-error", message: compiled.data.kind === "internal-error" ? compiled.data.message : "Unexpected message", wallMs: wall() };
  }
  compilerWarm = true;
  const { toolchain, loadMs, steps, wasm } = compiled.data;
  showSteps(steps);
  if (!wasm) return { phase: "compile-failed", toolchain, loadMs, steps, wallMs: wall() };

  setState("running", "Running…");
  const runner = new Worker(new URL("./runner.worker.ts", import.meta.url), {
    type: "module",
    name: "klisson-web01-runner",
  });
  try {
    const ran = await exchange<RunnerMessage>(runner, { kind: "run", wasm }, [wasm.buffer], RUN_DEADLINE_MS, () => false);
    if (ran.timedOut) {
      return { phase: "run-timeout", message: `The program ran longer than ${seconds(RUN_DEADLINE_MS)} and was stopped.`, wallMs: wall() };
    }
    const result = ran.data;
    return {
      phase: result.kind,
      toolchain,
      loadMs,
      steps,
      exitCode: result.kind === "exited" ? result.exitCode : null,
      message: result.kind === "trapped" ? result.message : null,
      stdout: result.stdout,
      stderr: result.stderr,
      truncated: result.truncated,
      runMs: result.kind === "exited" ? result.durationMs : null,
      wallMs: wall(),
    };
  } catch (error) {
    return { phase: "internal-error", message: String(error), wallMs: wall() };
  } finally {
    runner.terminate();
  }
}

function describe(outcome: Outcome): string {
  switch (outcome.phase) {
    case "compile-failed":
      return `Build failed. See the compiler log. (${seconds(outcome.wallMs)})`;
    case "exited": {
      const load = outcome.loadMs > 0 ? `toolchain load ${seconds(outcome.loadMs)}, ` : "";
      return `Finished with exit code ${outcome.exitCode} (${load}total ${seconds(outcome.wallMs)}).`;
    }
    case "trapped":
      return `The program stopped abnormally: ${outcome.message}`;
    default:
      return outcome.message;
  }
}

window.web01 = { outcomes: [], compileAndRun };

const selectedStandard = (): CStandard => {
  const value = standardPicker.value;
  const known = C_STANDARDS.find((standard) => standard === value);
  if (!known) throw new Error(`Unknown standard ${value}`);
  return known;
};

runButton.addEventListener("click", () => {
  // Snapshot before any await: edits made during the build do not affect it.
  const files = Object.fromEntries(
    (Object.keys(editors) as FileName[]).map((name) => [name, editors[name].value]),
  ) as SourceFiles;
  const profile: Profile = { standard: selectedStandard(), strict: strictToggle.checked };
  runButton.disabled = true;
  compilerLog.textContent = "";
  stdoutView.textContent = "";
  stderrView.textContent = "";
  exitView.textContent = "";

  void compileAndRun(files, profile).then((outcome) => {
    window.web01.outcomes.push(outcome);
    if (outcome.phase === "exited" || outcome.phase === "trapped") {
      stdoutView.textContent = outcome.stdout;
      stderrView.textContent = outcome.stderr;
      exitView.textContent =
        (outcome.phase === "exited" ? `Exit code ${outcome.exitCode}` : "Trapped") +
        (outcome.truncated ? " (output truncated)" : "");
    }
    setState(outcome.phase, describe(outcome));
    runButton.disabled = false;
  });
});
