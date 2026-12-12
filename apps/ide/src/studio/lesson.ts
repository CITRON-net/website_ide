/** IDE-01 study. One intentionally imperfect C17 exercise (sample code MIT-0). */
export const source = `#include <stdio.h>

#define THRESHOLD 50
#define SAMPLES 5

int main(void) {
    int strong = 0;

    for (int i = 0; i < SAMPLES; i++) {
        int signal;
        if (scanf("%d", &signal) != 1) return 1;

        if (signal > THRESHOLD) {
            strong++;
        }
    }

    printf("%d\\n", strong);
    return 0;
}
`;
export const input = "72 48 50 91 37\n";
export const files = ["main.c", "input.txt", "brief.md"] as const;
export type FileName = (typeof files)[number];
export type Snapshot = { run: number; revision: number; source: string; input: string };
export type Report = {
  snapshot: Snapshot;
  status: "exited" | "stopped" | "build" | "failed" | "trap" | "timeout" | "tooLarge";
  diagnostics: string;
  stdout: string;
  stderr: string;
  code?: number;
  cut?: boolean;
};

// A visible, reproducible example of the starting state. No compiler before Run.
export const example: Report = {
  snapshot: { run: 0, revision: 0, source, input },
  status: "exited",
  code: 0,
  diagnostics: "",
  stdout: "2\n",
  stderr: "",
};

export function readings(value: string) {
  const tokens = value.trim().split(/[ \t\n\r\f\v]+/);
  if (tokens.length !== 5 || tokens.some((s) => !/^(?:[0-9]{1,2}|100)$/.test(s))) return null;
  return tokens.map(Number);
}

export function check(report: Report) {
  const values = readings(report.snapshot.input);
  if (!values || report.status !== "exited" || report.code !== 0 || report.cut) return null;
  const expected = values.filter((v) => v >= 50).length;
  return { values, expected, passed: report.stdout.trim() === String(expected) };
}

export function current(report: Report, run: number, revision: number) {
  return report.snapshot.run === run && report.snapshot.revision === revision;
}

// These are the only range and message choices. A changed program may fail
// the same sample for a different reason. A matching number alone is no proof.
export type Topic = "boundary" | "compare" | "syntax";
export function topicFor(report: Report): Topic | null {
  if (report.status === "build")
    return /^main\.c:\d+:\d+: (?:fatal )?error: /.test(report.diagnostics) ? "syntax" : null;
  const sample = check(report);
  if (!sample || sample.passed) return null;
  if (
    report.snapshot.source === source &&
    sample.values.includes(50) &&
    report.stdout.trim() === String(sample.values.filter((v) => v > 50).length)
  )
    return "boundary";
  return "compare";
}

// Clang's text column is one-based and measured in bytes. Use the same
// source that was compiled. A byte inside a code point has no editor position.
function locateError(report: Report) {
  const match = /^main\.c:(\d+):(\d+): (?:fatal )?error: /.exec(report.diagnostics);
  if (!match) return null;
  const text = report.snapshot.source;
  if (/^\s*#\s*(?:line\b|\d)/m.test(text)) return null;
  const line = Number(match[1]);
  const column = Number(match[2]) - 1;
  const row = text.split("\n")[line - 1];
  if (!row || column < 0) return null;
  const encoded = new TextEncoder().encode(row);
  if (column > encoded.length || ((encoded[column] ?? 0) & 0xc0) === 0x80) return null;
  const at = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
    encoded.subarray(0, column),
  ).length;
  const length = Array.from(row.slice(at))[0]?.length ?? 0;
  // At end of line there is no character to mark. Keep just the line.
  return { line, at, length };
}

export function highlight(report: Report, step: number) {
  if (step !== 2 && step !== 3) return null;
  const topic = topicFor(report);
  if (topic === "syntax") return locateError(report);
  if (topic !== "boundary") return null;
  const text = report.snapshot.source;
  const comparison = "signal > THRESHOLD";
  const start = text.indexOf(comparison);
  if (start < 0) return null;
  const prefix = text.slice(0, start);
  return {
    line: prefix.split("\n").length,
    at: start - prefix.lastIndexOf("\n") - 1,
    length: comparison.length,
  };
}
