/**
 * The runner worker: runs one linked program and reports how it ended. The
 * page starts a new runner for every run and terminates it afterwards, so a
 * program never shares a worker with the compiler, and its memory is released
 * as soon as it ends.
 */
import type { RunnerMessage, RunRequest } from "./protocol.ts";
import { runProgram } from "./run.ts";

interface RunnerScope {
  onmessage: ((event: MessageEvent<RunRequest>) => void) | null;
  postMessage(message: RunnerMessage): void;
}
const scope = globalThis as unknown as RunnerScope;

scope.onmessage = (event) => {
  const { runId, wasm } = event.data;
  void runProgram(wasm).then((result) => {
    scope.postMessage({ kind: "ran", runId, result });
  });
};
