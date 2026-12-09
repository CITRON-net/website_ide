import type { BundleProgress, OutputChunk, RunOutcome } from "@klisson/browser-runtime";
import { describe, expect, it } from "vitest";
import { downloadProgress, outputSegments, progressText, statusText } from "./run-view";

const progress = (overrides: Partial<BundleProgress> = {}): BundleProgress => ({
  file: "llvm.core.wasm",
  attempt: 1,
  doneBytes: 12_340_000,
  totalBytes: 83_849_827,
  source: "network",
  ...overrides,
});
const done = (outcome: RunOutcome): string => statusText({ kind: "done", outcome });
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("statusText", () => {
  it("says what each stage of a run is doing", () => {
    const stage = (value: Parameters<typeof statusText>[0]): string => statusText(value);
    expect(stage({ kind: "idle" })).toBe("Ready. The first run downloads the C compiler.");
    expect(stage({ kind: "running", stage: null })).toBe("Starting");
    expect(stage({ kind: "running", stage: { stage: "toolchain", progress: progress() } })).toBe(
      "Downloading the C compiler",
    );
    expect(
      stage({
        kind: "running",
        stage: { stage: "toolchain", progress: progress({ source: "cache" }) },
      }),
    ).toBe("Checking the C compiler saved in this browser");
    expect(stage({ kind: "running", stage: { stage: "starting" } })).toBe(
      "Starting the C compiler",
    );
    expect(stage({ kind: "running", stage: { stage: "compiling" } })).toBe(
      "Compiling main.c as C17",
    );
    expect(stage({ kind: "running", stage: { stage: "running" } })).toBe("Running");
  });

  it("does not change while the download progresses, so it is announced once", () => {
    const at = (doneBytes: number): string =>
      statusText({
        kind: "running",
        stage: { stage: "toolchain", progress: progress({ doneBytes }) },
      });
    expect(at(1)).toBe(at(80_000_000));
  });

  it("says how each kind of run ended", () => {
    expect(done({ kind: "exited", exitCode: 0, diagnostics: "", output: [] })).toBe(
      "Finished: exit code 0",
    );
    expect(done({ kind: "exited", exitCode: 3, diagnostics: "", output: [] })).toBe(
      "Finished with exit code 3",
    );
    expect(
      done({
        kind: "runtime-failure",
        message: "RuntimeError: unreachable",
        diagnostics: "",
        output: [],
      }),
    ).toBe("The program stopped with an error: RuntimeError: unreachable");
    expect(done({ kind: "build-failed", diagnostics: "main.c:1:1: error" })).toBe(
      "Build failed: see the compiler messages",
    );
    expect(done({ kind: "failed", message: "The compiler stopped unexpectedly." })).toBe(
      "Something went wrong: The compiler stopped unexpectedly. Press Run to try again.",
    );
  });

  it("says why the compiler could not be loaded, and when trying again may help", () => {
    const failure = { kind: "toolchain-failed", file: "sysroot-c.tar", retryable: false } as const;
    // A download failure, temporary (503) or not (404): the server may answer next time.
    expect(
      done({ ...failure, code: "download", message: "sysroot-c.tar: HTTP 503", retryable: true }),
    ).toBe("Could not download the C compiler (sysroot-c.tar: HTTP 503). Press Run to try again.");
    expect(done({ ...failure, code: "download", message: "sysroot-c.tar: HTTP 404" })).toBe(
      "Could not download the C compiler (sysroot-c.tar: HTTP 404). Press Run to try again.",
    );
    expect(
      done({ ...failure, code: "cancelled", message: "sysroot-c.tar: download cancelled" }),
    ).toBe("The C compiler download was cancelled. Press Run to try again.");
    // A short file is retried: the connection may have dropped.
    expect(
      done({
        ...failure,
        code: "file-size",
        message: "sysroot-c.tar: 12 bytes short",
        retryable: true,
      }),
    ).toBe(
      "The C compiler download was cut short (sysroot-c.tar: 12 bytes short). Press Run to try again.",
    );
    // Wrong content is never used, and trying again would fetch the same bytes.
    const rejected = (code: "file-digest" | "file-size" | "manifest-digest" | "manifest-invalid") =>
      done({ ...failure, code, message: "sysroot-c.tar: content differs from the manifest" });
    for (const code of [
      "file-digest",
      "file-size",
      "manifest-digest",
      "manifest-invalid",
    ] as const) {
      expect(rejected(code)).toBe(
        "The downloaded C compiler failed its integrity check " +
          "(sysroot-c.tar: content differs from the manifest), so it was not used.",
      );
    }
  });

  it("says at which stage a run was stopped, and that Run starts again", () => {
    expect(done({ kind: "stopped", during: null })).toBe("Stopped. Press Run to start again.");
    expect(done({ kind: "stopped", during: "toolchain" })).toBe(
      "Stopped while loading the C compiler. Press Run to start again.",
    );
    expect(done({ kind: "stopped", during: "starting" })).toBe(
      "Stopped while starting the C compiler. Press Run to start again.",
    );
    expect(done({ kind: "stopped", during: "compiling" })).toBe(
      "Stopped while compiling main.c. Press Run to start again.",
    );
    expect(done({ kind: "stopped", during: "running", diagnostics: "" })).toBe(
      "Stopped the program before it finished. Press Run to start again.",
    );
  });
});

describe("download progress", () => {
  it("is shown only while the toolchain loads and its size is known", () => {
    const loading = {
      kind: "running",
      stage: { stage: "toolchain", progress: progress() },
    } as const;
    expect(downloadProgress(loading)).toEqual(progress());
    expect(progressText(progress())).toBe("12.3 of 83.8 MB");
    expect(
      downloadProgress({
        kind: "running",
        stage: { stage: "toolchain", progress: progress({ totalBytes: 0 }) },
      }),
    ).toBeNull();
    expect(downloadProgress({ kind: "running", stage: { stage: "compiling" } })).toBeNull();
    expect(downloadProgress({ kind: "idle" })).toBeNull();
  });
});

describe("outputSegments", () => {
  it("keeps the order of the two streams and joins consecutive writes to one stream", () => {
    const output: OutputChunk[] = [
      { stream: "stdout", bytes: bytes("a") },
      { stream: "stdout", bytes: bytes("b\n") },
      { stream: "stderr", bytes: bytes("oops\n") },
      { stream: "stdout", bytes: bytes("c\n") },
    ];
    expect(outputSegments(output)).toEqual([
      { stream: "stdout", text: "ab\n" },
      { stream: "stderr", text: "oops\n" },
      { stream: "stdout", text: "c\n" },
    ]);
  });

  it("keeps a UTF-8 character whole when a write splits it, and marks invalid bytes", () => {
    const text = bytes("é");
    const output: OutputChunk[] = [
      { stream: "stdout", bytes: text.subarray(0, 1) },
      { stream: "stderr", bytes: bytes("!") },
      { stream: "stdout", bytes: text.subarray(1) },
      { stream: "stdout", bytes: new Uint8Array([0xff]) },
    ];
    expect(outputSegments(output)).toEqual([
      { stream: "stderr", text: "!" },
      { stream: "stdout", text: "é�" },
    ]);
  });
});
