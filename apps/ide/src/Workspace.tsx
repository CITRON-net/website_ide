import { BrowserRuntime } from "@klisson/browser-runtime";
import { useEffect, useRef, useState } from "react";
import {
  downloadProgress,
  outputSegments,
  progressText,
  statusText,
  type RunView,
} from "./run-view";
import { STARTER_SOURCE } from "./starter";

/** Where the toolchain bundle folders are served (toolchainBundle() in vite.config.ts). */
const toolchainUrl = (): string =>
  new URL(`${import.meta.env.BASE_URL}toolchain/`, window.location.href).href;

/**
 * One C17 file, Run and Stop buttons and what the run gave (WEB-05, WEB-06).
 * A plain text area stands in for the editor (IDE-04, IDE-20), and the output
 * view is minimal (IDE-10).
 *
 * Compiling and running happen in workers, so the editor stays usable during
 * a run. Stop ends the run's busy worker at once.
 */
export function Workspace() {
  const [source, setSource] = useState(STARTER_SOURCE);
  const [view, setView] = useState<RunView>({ kind: "idle" });
  const runtime = useRef<BrowserRuntime | null>(null);
  /** Stops the current run; null when there is none. */
  const stopRun = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      // Leaving the page ends the run and the compiler worker.
      runtime.current?.dispose();
      runtime.current = null;
    },
    [],
  );

  const running = view.kind === "running";

  const run = (): void => {
    if (running) return;
    runtime.current ??= new BrowserRuntime({ bundleBaseUrl: toolchainUrl() });
    // The run gets its own copy: edits made while it runs do not change it.
    const snapshot = new TextEncoder().encode(source);
    const stop = new AbortController();
    stopRun.current = stop;
    setView({ kind: "running", stage: null });
    runtime.current
      .run(snapshot, {
        signal: stop.signal,
        onStage: (stage) => {
          setView({ kind: "running", stage });
        },
      })
      .finally(() => {
        if (stopRun.current === stop) stopRun.current = null;
      })
      .then(
        (outcome) => {
          setView({ kind: "done", outcome });
        },
        (error: unknown) => {
          setView({ kind: "done", outcome: { kind: "failed", message: String(error) } });
        },
      );
  };

  const stop = (): void => {
    stopRun.current?.abort();
  };

  const outcome = view.kind === "done" ? view.outcome : null;
  // "None" only after a build: a failed download never reached the compiler.
  const diagnostics =
    outcome !== null && "diagnostics" in outcome ? outcome.diagnostics.trimEnd() || "None" : "";
  const output = outcome !== null && "output" in outcome ? outputSegments(outcome.output) : [];
  const download = downloadProgress(view);

  return (
    <>
      <section className="editor" aria-label="Source">
        <label htmlFor="source">main.c</label>
        <textarea
          id="source"
          value={source}
          onChange={(event) => {
            setSource(event.target.value);
          }}
          rows={14}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          wrap="off"
        />
      </section>

      <div className="toolbar">
        {/* aria-disabled rather than disabled, so keyboard focus stays on the button. */}
        <button type="button" onClick={run} aria-disabled={running}>
          Run
        </button>
        <button type="button" className="stop" onClick={stop} aria-disabled={!running}>
          Stop
        </button>
        <span className="profile">C17, runs in this browser</span>
      </div>

      <p className="status" role="status">
        {statusText(view)}
      </p>
      {download !== null && (
        <p className="download">
          <progress
            aria-label="C compiler download"
            max={download.totalBytes}
            value={download.doneBytes}
          />{" "}
          <span>{progressText(download)}</span>
        </p>
      )}

      <section aria-labelledby="diagnostics-title">
        <h2 id="diagnostics-title">Compiler messages</h2>
        <pre className="diagnostics">{diagnostics}</pre>
      </section>

      <section aria-labelledby="output-title">
        <h2 id="output-title">Program output</h2>
        <pre className="output">
          {output.map((segment, index) => (
            <span key={index} className={segment.stream}>
              {segment.text}
            </span>
          ))}
        </pre>
        {outcome?.kind === "exited" && <p className="exit">Exit code {String(outcome.exitCode)}</p>}
      </section>
    </>
  );
}
