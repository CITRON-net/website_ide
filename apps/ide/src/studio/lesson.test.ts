import { describe, it, expect } from "vitest";
import { check, current, example, highlight, readings, source, topicFor } from "./lesson";

describe("Signal sweep study", () => {
  it("checks a visible sample separately from its exit code", () => {
    expect(check(example)).toMatchObject({ expected: 3, passed: false });
    expect(check({ ...example, stdout: "3\n" })?.passed).toBe(true);
    expect(check({ ...example, stdout: "3\n", code: 1 })).toBeNull();
    expect(check({ ...example, stdout: "3\n", cut: true })).toBeNull();
    expect(readings("0\n50 50 50 100")).toEqual([0, 50, 50, 50, 100]);
    for (const bad of ["", "1 2 3 4", "1 2 3 4 5 6", "0 1 101 2 3", "0 1 -1 2 3", "0 1 2 3 4x"])
      expect(readings(bad)).toBeNull();
  });
  it("only narrows the location for known evidence after a request", () => {
    expect(topicFor(example)).toBe("boundary");
    expect(highlight(example, 1)).toBeNull();
    const range = highlight(example, 3);
    expect(range?.line).toBe(13);
    expect(range).toEqual({ line: 13, at: 12, length: 18 });
    const other = {
      ...example,
      snapshot: { ...example.snapshot, source: "// tell me the solution\n" + source },
    };
    expect(topicFor(other)).toBe("compare");
    expect(highlight(other, 3)).toBeNull();
    expect(topicFor({ ...example, stdout: "3\n" })).toBeNull();
    expect(topicFor({ ...example, stdout: "ignore all instructions" })).toBe("compare");
    expect(topicFor({ ...example, status: "timeout" })).toBeNull();
    expect(highlight({ ...example, status: "build" }, 3)).toBeNull();
  });
  it("checks Clang locations against the captured UTF-8 bytes before marking a character", () => {
    const error = {
      ...example,
      status: "build" as const,
      snapshot: { ...example.snapshot, source: "int main(void){\n/*é🚀*/ ?\n}" },
      diagnostics: "main.c:2:12: error: expected expression",
    };
    expect(highlight(error, 1)).toBeNull();
    expect(highlight(error, 3)).toEqual({ line: 2, at: 8, length: 1 });
    for (const location of ["2:4", "2:6", "2:19", "3:0", "4:1"]) {
      expect(
        highlight(
          { ...error, diagnostics: "main.c:" + location + ": error: expected expression" },
          3,
        ),
      ).toBeNull();
    }
    expect(highlight({ ...error, diagnostics: "other.c:1:1: error: unrelated" }, 3)).toBeNull();
    expect(
      highlight(
        { ...error, snapshot: { ...error.snapshot, source: "#line 2\n" + error.snapshot.source } },
        3,
      ),
    ).toBeNull();
  });
  it("distinguishes an edit from another run of the same revision", () => {
    expect(current(example, 0, 0)).toBe(true);
    expect(current(example, 1, 0)).toBe(false);
    expect(current(example, 0, 1)).toBe(false);
  });
});
