/**
 * Compiler worker: runs Clang and LLD (built to WebAssembly by YoWASP) on a
 * snapshot of the project's files, one translation unit at a time, then links.
 *
 * The toolchain is fetched on the first request and kept for later requests.
 * The page terminates this worker if it misses its deadline.
 */
import { Exit, commands, type Tree } from "@yowasp/clang";
import {
  BoundedText,
  C_STANDARDS,
  type CompileRequest,
  type CompilerMessage,
  type CStandard,
  type ToolStep,
} from "./protocol";

/** Explicit profile: never rely on the compiler's default dialect or target. */
const compileFlags = (standard: CStandard, strict: boolean): string[] => [
  "--target=wasm32-wasip1",
  `-std=${standard}`,
  "-O0",
  "-Wall",
  "-Wextra",
  ...(strict ? ["-pedantic-errors"] : []),
  "-fno-color-diagnostics",
];

const LINK_FLAGS = [
  "--target=wasm32-wasip1",
  // 64 MiB linear-memory ceiling and a 1 MiB stack placed first, so a stack
  // overflow traps instead of silently overwriting the program's globals.
  "-Wl,--max-memory=67108864",
  "-Wl,--stack-first,-z,stack-size=1048576",
] as const;

/** Flat names only in this experiment; CORE-08 owns real path rules. */
const SOURCE_NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*\.[ch]$/;

interface WorkerScope {
  onmessage: ((event: MessageEvent<CompileRequest>) => void) | null;
  postMessage(message: CompilerMessage, options?: StructuredSerializeOptions): void;
}
const scope = globalThis as unknown as WorkerScope;

let toolchain: string | null = null;

async function loadToolchain(): Promise<{ version: string; loadMs: number }> {
  if (toolchain !== null) return { version: toolchain, loadMs: 0 };
  const started = performance.now();
  const out = new BoundedText();
  // `clang --version` forces the download and compilation of every asset.
  await commands.clang(["--version"], {}, {
    stdout: (bytes) => out.push(bytes),
    stderr: null,
    fetchProgress: ({ doneLength, totalLength }) =>
      scope.postMessage({ kind: "download", doneBytes: doneLength, totalBytes: totalLength }),
  });
  toolchain = out.value().split("\n")[0]?.trim() || "unknown clang";
  return { version: toolchain, loadMs: performance.now() - started };
}

async function runStep(args: string[], files: Tree): Promise<{ step: ToolStep; files: Tree }> {
  const command = ["clang", ...args];
  const stderr = new BoundedText();
  const started = performance.now();
  try {
    const result = (await commands.clang(args, files, {
      stdout: (bytes) => stderr.push(bytes),
      stderr: (bytes) => stderr.push(bytes),
      decodeASCII: false,
    })) as Tree;
    const step = { command, ok: true, stderr: stderr.value(), durationMs: performance.now() - started };
    return { step, files: result };
  } catch (error) {
    if (!(error instanceof Exit)) throw error;
    const step = { command, ok: false, stderr: stderr.value(), durationMs: performance.now() - started };
    return { step, files };
  }
}

async function compile(request: CompileRequest): Promise<CompilerMessage> {
  const names = Object.keys(request.files).sort();
  const bad = names.filter((name) => !SOURCE_NAME.test(name));
  if (bad.length > 0) {
    return { kind: "internal-error", message: `Rejected file names: ${bad.join(", ")}` };
  }
  if (!(C_STANDARDS as readonly string[]).includes(request.standard)) {
    return { kind: "internal-error", message: `Unsupported standard: ${String(request.standard)}` };
  }
  const flags = compileFlags(request.standard, request.strict === true);
  const sources = names.filter((name) => name.endsWith(".c"));
  if (sources.length === 0) {
    return { kind: "internal-error", message: "No .c file to compile." };
  }

  const { version, loadMs } = await loadToolchain();
  // A fresh tree per request: nothing from an earlier build is visible.
  const inputs: Tree = { ...request.files };
  const steps: ToolStep[] = [];
  const objects: Tree = {};

  // Compile every translation unit, even after a failure, to report all diagnostics.
  for (const source of sources) {
    const object = source.replace(/\.c$/, ".o");
    const { step, files } = await runStep(
      [...flags, "-c", source, "-o", object],
      inputs,
    );
    const bytes = files[object];
    if (step.ok && bytes instanceof Uint8Array) {
      objects[object] = bytes;
      steps.push(step);
    } else {
      steps.push({ ...step, ok: false, stderr: step.stderr || `No ${object} was produced.` });
    }
  }

  if (steps.some((step) => !step.ok)) {
    return { kind: "compiled", toolchain: version, loadMs, steps, wasm: null };
  }

  const { step, files } = await runStep(
    [...LINK_FLAGS, ...Object.keys(objects), "-o", "program.wasm"],
    objects,
  );
  steps.push(step);
  const linked = files["program.wasm"];
  // Copy into a standalone buffer so it can be transferred to the page.
  const wasm = step.ok && linked instanceof Uint8Array ? new Uint8Array(linked) : null;
  return { kind: "compiled", toolchain: version, loadMs, steps, wasm };
}

scope.onmessage = (event) => {
  compile(event.data).then(
    (message) => {
      const transfer = message.kind === "compiled" && message.wasm ? [message.wasm.buffer] : [];
      scope.postMessage(message, { transfer });
    },
    (error: unknown) => {
      scope.postMessage({ kind: "internal-error", message: String(error) });
    },
  );
};
