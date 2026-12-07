/**
 * Runner worker: executes one linked guest program, then is discarded.
 *
 * The guest receives only `wasi_snapshot_preview1` from browser_wasi_shim with
 * an empty stdin, captured stdout/stderr and no preopened directories, so it
 * has no file, network or host API access. Any other import fails to link.
 * The page enforces the wall-clock deadline by terminating this worker.
 */
import { ConsoleStdout, File, OpenFile, WASI } from "@bjorn3/browser_wasi_shim";
import { BoundedText, type RunRequest, type RunnerMessage } from "./protocol";

interface WorkerScope {
  onmessage: ((event: MessageEvent<RunRequest>) => void) | null;
  postMessage(message: RunnerMessage): void;
}
const scope = globalThis as unknown as WorkerScope;

async function run({ wasm }: RunRequest): Promise<RunnerMessage> {
  const stdout = new BoundedText();
  const stderr = new BoundedText();
  const wasi = new WASI(
    ["program.wasm"],
    [],
    [
      new OpenFile(new File(new Uint8Array(0), { readonly: true })),
      new ConsoleStdout((bytes) => stdout.push(bytes)),
      new ConsoleStdout((bytes) => stderr.push(bytes)),
    ],
  );
  const captured = () => {
    const out = stdout.value();
    const err = stderr.value();
    return { stdout: out, stderr: err, truncated: stdout.truncated || stderr.truncated };
  };

  try {
    const module = await WebAssembly.compile(wasm);
    const instance = await WebAssembly.instantiate(module, {
      wasi_snapshot_preview1: wasi.wasiImport,
    });
    const started = performance.now();
    const exitCode = wasi.start(
      instance as unknown as Parameters<typeof wasi.start>[0],
    );
    return { kind: "exited", exitCode, durationMs: performance.now() - started, ...captured() };
  } catch (error) {
    return { kind: "trapped", message: String(error), ...captured() };
  }
}

scope.onmessage = (event) => {
  void run(event.data).then((message) => scope.postMessage(message));
};
