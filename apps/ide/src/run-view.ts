/**
 * What the page says about a run, in words (handbook, "Interface design":
 * show downloading, compiling, running, stopped and finished states in words). Kept
 * apart from React so it can be tested on its own.
 */
import type { BundleProgress, OutputChunk, RunOutcome, RunStage } from "@klisson/browser-runtime";

export type RunView =
  | { readonly kind: "idle" }
  | { readonly kind: "running"; readonly stage: RunStage | null }
  | { readonly kind: "done"; readonly outcome: RunOutcome };

const megabytes = (bytes: number): string => (bytes / 1e6).toFixed(1);

/**
 * The status line. Screen readers announce it, so it changes only when the
 * run moves to another stage; download progress is shown beside it instead.
 */
export function statusText(view: RunView): string {
  switch (view.kind) {
    case "idle":
      return "Ready. The first run downloads the C compiler.";
    case "running":
      return view.stage === null ? "Starting" : stageText(view.stage);
    case "done":
      return outcomeText(view.outcome);
  }
}

function stageText(stage: RunStage): string {
  switch (stage.stage) {
    case "toolchain":
      return stage.progress.source === "cache"
        ? "Checking the C compiler saved in this browser"
        : "Downloading the C compiler";
    case "starting":
      return "Starting the C compiler";
    case "compiling":
      return "Compiling main.c as C17";
    case "running":
      return "Running";
  }
}

function outcomeText(outcome: RunOutcome): string {
  switch (outcome.kind) {
    case "exited":
      return outcome.exitCode === 0
        ? "Finished: exit code 0"
        : `Finished with exit code ${String(outcome.exitCode)}`;
    case "runtime-failure":
      return `The program stopped with an error: ${outcome.message}`;
    case "build-failed":
      return "Build failed: see the compiler messages";
    case "toolchain-failed":
      return toolchainFailureText(outcome);
    case "stopped":
      return stoppedText(outcome.during);
    case "failed":
      return `Something went wrong: ${outcome.message.replace(/\.$/, "")}. Press Run to try again.`;
  }
}

/** What was stopped. The source is never touched, so the page only says how to go on. */
function stoppedText(during: Extract<RunOutcome, { kind: "stopped" }>["during"]): string {
  switch (during) {
    case null:
      return "Stopped. Press Run to start again.";
    case "toolchain":
      return "Stopped while loading the C compiler. Press Run to start again.";
    case "starting":
      return "Stopped while starting the C compiler. Press Run to start again.";
    case "compiling":
      return "Stopped while compiling main.c. Press Run to start again.";
    case "running":
      return "Stopped the program before it finished. Press Run to start again.";
  }
}

/**
 * Why the compiler could not be loaded. A file that fails verification is
 * never used (WEB-02), so the page says so rather than only "failed".
 */
function toolchainFailureText({
  code,
  message,
  retryable,
}: Extract<RunOutcome, { kind: "toolchain-failed" }>): string {
  if (code === "download") {
    return `Could not download the C compiler (${message}). Press Run to try again.`;
  }
  if (code === "cancelled") {
    return "The C compiler download was cancelled. Press Run to try again.";
  }
  if (code === "file-size" && retryable) {
    return `The C compiler download was cut short (${message}). Press Run to try again.`;
  }
  return `The downloaded C compiler failed its integrity check (${message}), so it was not used.`;
}

/** The toolchain download's progress, while there is one to show. */
export function downloadProgress(view: RunView): BundleProgress | null {
  return view.kind === "running" &&
    view.stage?.stage === "toolchain" &&
    view.stage.progress.totalBytes > 0
    ? view.stage.progress
    : null;
}

/** For example "12.3 of 84.0 MB". */
export const progressText = ({ doneBytes, totalBytes }: BundleProgress): string =>
  `${megabytes(doneBytes)} of ${megabytes(totalBytes)} MB`;

export interface OutputSegment {
  readonly stream: OutputChunk["stream"];
  readonly text: string;
}

/**
 * Program output as text, one segment per change of stream, in the order the
 * program wrote it. Each stream is decoded as UTF-8 on its own, so a
 * character split across two writes is kept whole; invalid bytes show as U+FFFD.
 */
export function outputSegments(output: readonly OutputChunk[]): OutputSegment[] {
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  const segments: { stream: OutputChunk["stream"]; text: string }[] = [];
  const append = (stream: OutputChunk["stream"], text: string): void => {
    if (text.length === 0) return;
    const last = segments.at(-1);
    if (last?.stream === stream) last.text += text;
    else segments.push({ stream, text });
  };
  for (const chunk of output) {
    append(chunk.stream, decoders[chunk.stream].decode(chunk.bytes, { stream: true }));
  }
  append("stdout", decoders.stdout.decode());
  append("stderr", decoders.stderr.decode());
  return segments;
}
