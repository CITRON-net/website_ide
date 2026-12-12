import {
  BrowserRuntime,
  DEFAULT_STREAM_LIMITS,
  isCut,
  type RunStageName,
} from "@klisson/browser-runtime";
import { outputSegments } from "../run-view";
import type { Report, Snapshot } from "./lesson";

// This preview only needs the final result. The ordinary IDE keeps streaming.
export function compiler() {
  return new BrowserRuntime({
    bundleBaseUrl: new URL(`${import.meta.env.BASE_URL}toolchain/`, location.href).href,
  });
}

export async function execute(
  runtime: BrowserRuntime,
  snapshot: Snapshot,
  stop: AbortController,
  stage: (value: RunStageName) => void,
): Promise<Report> {
  const result: Report = { snapshot, status: "failed", stderr: "", stdout: "", diagnostics: "" };
  const encoder = new TextEncoder();
  const stdin = encoder.encode(snapshot.input);
  if (stdin.length > DEFAULT_STREAM_LIMITS.stdin) return { ...result, status: "tooLarge" };
  let timer: number | undefined;
  const deadline = { expired: false };
  try {
    const outcome = await runtime.run(encoder.encode(snapshot.source), {
      stdin,
      signal: stop.signal,
      limits: { stdout: 16384, stderr: 16384 },
      onStage: ({ stage: value }) => {
        stage(value);
        if (value === "running")
          timer = window.setTimeout(() => {
            deadline.expired = true;
            stop.abort();
          }, 5000);
      },
    });
    if ("diagnostics" in outcome) result.diagnostics = outcome.diagnostics.trimEnd();
    if ("output" in outcome) {
      for (const segment of outputSegments(outcome.output)) result[segment.stream] += segment.text;
      result.cut = isCut(outcome.counts, "stdout") || isCut(outcome.counts, "stderr");
    }
    switch (outcome.kind) {
      case "exited":
        return { ...result, status: "exited", code: outcome.exitCode };
      case "stopped":
        return { ...result, status: deadline.expired ? "timeout" : "stopped" };
      case "build-failed":
        return { ...result, status: "build" };
      case "runtime-failure":
        return {
          ...result,
          status: "trap",
          diagnostics: [result.diagnostics, outcome.message].filter(Boolean).join("\n"),
        };
      default:
        return { ...result, diagnostics: outcome.message };
    }
  } catch (error) {
    return { ...result, diagnostics: String(error) };
  } finally {
    window.clearTimeout(timer);
  }
}
