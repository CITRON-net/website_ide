// Runs real programs, built with the npm copy of the bundle's toolchain, under
// the same WASI host as the runner worker.
import { beforeAll, describe, expect, it } from "vitest";
import { buildC17 } from "../src/build.ts";
import { runProgram } from "../src/run.ts";
import { NO_OUTPUT, streamLimits, type OutputChunk, type StreamCounts } from "../src/streams.ts";
import { bytes, clang, fixture, loadClang, program, streamText } from "./helpers.ts";

beforeAll(loadClang, 60_000);

describe("the hello-world fixture (WEB-05)", () => {
  it("builds and runs as expected.json says", async () => {
    const { source, expected } = fixture("c17-hello");
    const built = await buildC17(clang, source);
    if (!built.ok) throw new Error(built.diagnostics);
    const result = await runProgram(built.wasm);

    expect(expected.standard).toBe("c17");
    expect(built.diagnostics).toBe(expected.diagnostics);
    expect(result).toMatchObject({ kind: expected.outcome, exitCode: expected.exitCode });
    expect(streamText(result.output, "stdout")).toBe(expected.stdout);
    expect(streamText(result.output, "stderr")).toBe(expected.stderr);
  });
});

/** `(module (type (func)) (import "<module>" "<name>" (func (type 0))))`, in binary. */
function importingModule(module: string, name: string): Uint8Array {
  const text = (value: string): number[] => [value.length, ...bytes(value)];
  const imports = [1, ...text(module), ...text(name), 0x00, 0x00];
  return new Uint8Array([
    ...[0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00],
    ...[0x01, 0x04, 0x01, 0x60, 0x00, 0x00],
    ...[0x02, imports.length, ...imports],
  ]);
}

describe("runProgram", () => {
  it("reports the exit code from main's return value and from exit()", async () => {
    const returned = await runProgram(await program("int main(void) { return 3; }\n"));
    const exited = await runProgram(
      await program("#include <stdlib.h>\nint main(void) { exit(4); }\n"),
    );

    expect(returned).toEqual({ kind: "exited", exitCode: 3, output: [], counts: NO_OUTPUT });
    expect(exited).toEqual({ kind: "exited", exitCode: 4, output: [], counts: NO_OUTPUT });
  });

  it("keeps standard output and error apart, in the order the program wrote them", async () => {
    const wasm = await program(
      [
        "#include <stdio.h>",
        "int main(void) {",
        '  printf("a\\n");',
        '  fprintf(stderr, "b\\n");',
        '  printf("c");',
        "  return 0;",
        "}",
        "",
      ].join("\n"),
    );
    const { output } = await runProgram(wasm);

    expect(output.map((chunk) => [chunk.stream, new TextDecoder().decode(chunk.bytes)])).toEqual([
      ["stdout", "a\n"],
      ["stderr", "b\n"],
      ["stdout", "c"],
    ]);
  });

  it("returns output bytes exactly as written, UTF-8 included", async () => {
    const wasm = await program('#include <stdio.h>\nint main(void) { puts("« Bonjour »"); }\n');
    const { output } = await runProgram(wasm);

    expect(Buffer.concat(output.map((chunk) => chunk.bytes))).toEqual(
      Buffer.from(bytes("« Bonjour »\n")),
    );
  });

  it("gives the program its name, no environment and, by default, an empty standard input", async () => {
    const wasm = await program(
      [
        "#include <stdio.h>",
        "#include <stdlib.h>",
        "int main(int argc, char **argv) {",
        '  printf("%d %s %d %d\\n", argc, argv[0], getenv("HOME") == NULL, getchar() == EOF);',
        "  return 0;",
        "}",
        "",
      ].join("\n"),
    );
    const result = await runProgram(wasm);

    expect(result.kind).toBe("exited");
    expect(streamText(result.output, "stdout")).toBe("1 main 1 1\n");
  });

  it("reports abort() as a runtime failure and keeps the output written before it", async () => {
    const wasm = await program(
      [
        "#include <stdio.h>",
        "#include <stdlib.h>",
        "int main(void) {",
        '  printf("before\\n");',
        "  fflush(stdout);",
        "  abort();",
        "}",
        "",
      ].join("\n"),
    );
    const result = await runProgram(wasm);

    expect(result).toMatchObject({ kind: "runtime-failure", message: "RuntimeError: unreachable" });
    expect(streamText(result.output, "stdout")).toBe("before\n");
  });

  it("reports an integer division by zero as a runtime failure", async () => {
    const wasm = await program("int main(void) { volatile int zero = 0; return 1 / zero; }\n");

    await expect(runProgram(wasm)).resolves.toMatchObject({
      kind: "runtime-failure",
      message: "RuntimeError: divide by zero",
    });
  });

  it("stops a stack overflow with a trap instead of overwriting the program's data", async () => {
    const wasm = await program(
      [
        "static int depth(int n) {",
        "  volatile char frame[1024];",
        "  frame[0] = (char)n;",
        "  return depth(n + 1) + frame[0];",
        "}",
        "int main(void) { return depth(0); }",
        "",
      ].join("\n"),
    );

    await expect(runProgram(wasm)).resolves.toMatchObject({
      kind: "runtime-failure",
      message: "RuntimeError: memory access out of bounds",
    });
  });

  it("offers nothing but WASI: a module importing anything else cannot start", async () => {
    const otherModule = await runProgram(importingModule("env", "f"));
    const unknownFunction = await runProgram(importingModule("wasi_snapshot_preview1", "nope"));

    expect(otherModule).toMatchObject({ kind: "runtime-failure", output: [] });
    expect(otherModule.kind === "runtime-failure" && otherModule.message).toMatch(/^TypeError: /);
    expect(unknownFunction).toMatchObject({ kind: "runtime-failure", output: [] });
    expect(unknownFunction.kind === "runtime-failure" && unknownFunction.message).toMatch(
      /^LinkError: /,
    );
  });

  it("reports bytes that are not WebAssembly as a runtime failure", async () => {
    const result = await runProgram(bytes("not wasm"));

    expect(result).toMatchObject({ kind: "runtime-failure", output: [] });
    expect(result.kind === "runtime-failure" && result.message).toMatch(/^CompileError: /);
  });
});

describe("the standard input sample (WEB-07)", () => {
  it("reads its input and writes separated streams as expected.json says", async () => {
    const { source, stdin, expected } = fixture("c17-stdin-sum");
    const built = await buildC17(clang, source);
    if (!built.ok) throw new Error(built.diagnostics);
    const result = await runProgram(built.wasm, { stdin });

    expect(stdin.length).toBeGreaterThan(0);
    expect(built.diagnostics).toBe(expected.diagnostics);
    expect(result).toMatchObject({ kind: expected.outcome, exitCode: expected.exitCode });
    expect(streamText(result.output, "stdout")).toBe(expected.stdout);
    expect(streamText(result.output, "stderr")).toBe(expected.stderr);
    const length = (text: string): number => bytes(text).length;
    expect(result.counts).toEqual({
      stdout: { written: length(expected.stdout), kept: length(expected.stdout) },
      stderr: { written: length(expected.stderr), kept: length(expected.stderr) },
    });
  });
});

describe("runProgram: standard input (WEB-07)", () => {
  const echo = [
    "#include <stdio.h>",
    "int main(void) {",
    "  int c;",
    "  long n = 0;",
    "  while ((c = getchar()) != EOF) { putchar(c); n++; }",
    '  printf("[%ld]\\n", n);',
    "  return 0;",
    "}",
    "",
  ].join("\n");

  it("gives the program its input byte for byte, then end of file", async () => {
    const input = new Uint8Array([0x61, 0x00, 0x0d, 0x0a, 0xff, 0xc3, 0xa9]);
    const result = await runProgram(await program(echo), { stdin: input });

    const out = Buffer.concat(result.output.map((chunk) => chunk.bytes));
    expect(out.subarray(0, input.length)).toEqual(Buffer.from(input));
    expect(out.subarray(input.length).toString()).toBe("[7]\n");
  });

  it("answers sequential scanf calls from the same input", async () => {
    const wasm = await program(
      [
        "#include <stdio.h>",
        "int main(void) {",
        "  int a, b; char name[16];",
        '  printf("Name? ");',
        '  if (scanf("%15s", name) != 1) return 1;',
        '  printf("Two numbers? ");',
        '  if (scanf("%d %d", &a, &b) != 2) return 2;',
        '  printf("%s: %d\\n", name, a * b);',
        '  printf("more: %d\\n", scanf("%d", &a));',
        "  return 0;",
        "}",
        "",
      ].join("\n"),
    );
    const result = await runProgram(wasm, { stdin: bytes("Ada\n6 7\n") });

    expect(result).toMatchObject({ kind: "exited", exitCode: 0 });
    expect(streamText(result.output, "stdout")).toBe("Name? Two numbers? Ada: 42\nmore: -1\n");
  });

  it("reads input larger than libc's buffer whole", async () => {
    const input = bytes("x".repeat(200_000));
    const result = await runProgram(await program(echo), { stdin: input });

    expect(streamText(result.output, "stdout")).toBe(`${"x".repeat(200_000)}[200000]\n`);
  });

  it("lets the program only read its input: writing fails with EBADF, seeking with ESPIPE", async () => {
    const wasm = await program(
      [
        "#include <errno.h>",
        "#include <stdio.h>",
        "#include <unistd.h>",
        "int main(void) {",
        '  errno = 0; long w = (long)write(0, "x", 1); int we = errno;',
        "  errno = 0; int s = fseek(stdin, 0, SEEK_SET); int se = errno;",
        "  errno = 0; char c; long r = (long)read(1, &c, 1); int re = errno;",
        '  printf("%ld %d %d %d %ld %d\\n", w, we == EBADF, s, se == ESPIPE, r, re == EBADF);',
        "  return 0;",
        "}",
        "",
      ].join("\n"),
    );

    const result = await runProgram(wasm, { stdin: bytes("abc") });

    expect(streamText(result.output, "stdout")).toBe("-1 1 -1 1 -1 1\n");
  });
});

describe("runProgram: bounded output (WEB-07)", () => {
  const flood = (stream: "stdout" | "stderr", lines: number): string =>
    [
      "#include <stdio.h>",
      "int main(void) {",
      `  for (int i = 0; i < ${String(lines)}; i++) fprintf(${stream}, "line %06d\\n", i);`,
      `  fprintf(${stream === "stdout" ? "stderr" : "stdout"}, "done\\n");`,
      "  return 0;",
      "}",
      "",
    ].join("\n");

  it("keeps the first bytes of a stream up to its limit and counts the rest", async () => {
    // 1,000 lines of 12 bytes: 12,000 bytes written to stdout.
    const wasm = await program(flood("stdout", 1000));
    const result = await runProgram(wasm, { limits: streamLimits({ stdout: 100 }) });

    expect(result).toMatchObject({ kind: "exited", exitCode: 0 });
    expect(streamText(result.output, "stdout")).toBe(
      Array.from({ length: 1000 }, (_, i) => `line ${String(i).padStart(6, "0")}\n`)
        .join("")
        .slice(0, 100),
    );
    // The other stream has its own limit and is complete.
    expect(streamText(result.output, "stderr")).toBe("done\n");
    expect(result.counts).toEqual({
      stdout: { written: 12_000, kept: 100 },
      stderr: { written: 5, kept: 5 },
    });
  });

  it("bounds standard error separately", async () => {
    const wasm = await program(flood("stderr", 1000));
    const result = await runProgram(wasm, { limits: streamLimits({ stderr: 30 }) });

    expect(streamText(result.output, "stderr")).toBe("line 000000\nline 000001\nline 0");
    expect(streamText(result.output, "stdout")).toBe("done\n");
    expect(result.counts.stderr).toEqual({ written: 12_000, kept: 30 });
  });

  it("keeps no more than the default 1 MiB of each stream", async () => {
    // 200,000 lines of 12 bytes: 2.4 MB.
    const result = await runProgram(await program(flood("stdout", 200_000)));

    const kept = result.output
      .filter((chunk) => chunk.stream === "stdout")
      .reduce((total, chunk) => total + chunk.bytes.length, 0);
    expect(kept).toBe(1024 * 1024);
    expect(result.counts.stdout).toEqual({ written: 2_400_000, kept: 1024 * 1024 });
  });

  it("reports each write as it happens, in order, with the counts so far", async () => {
    const wasm = await program(flood("stdout", 3));
    const seen: [OutputChunk | null, StreamCounts][] = [];

    const result = await runProgram(wasm, {
      limits: streamLimits({ stdout: 20 }),
      onOutput: (chunk, counts) => seen.push([chunk, counts]),
    });

    // stdout is line-buffered: one write per line; the third is past the limit.
    expect(
      seen.map(([chunk, counts]) => [
        chunk && chunk.stream,
        chunk && new TextDecoder().decode(chunk.bytes),
        counts.stdout.written,
        counts.stdout.kept,
      ]),
    ).toEqual([
      ["stdout", "line 000000\n", 12, 12],
      ["stdout", "line 000", 24, 20],
      [null, null, 36, 20],
      ["stderr", "done\n", 36, 20],
    ]);
    expect(result.output).toEqual(seen.flatMap(([chunk]) => (chunk === null ? [] : [chunk])));
  });

  it("keeps the output written before a trap, within the limit", async () => {
    const wasm = await program(
      [
        "#include <stdio.h>",
        "#include <stdlib.h>",
        "int main(void) {",
        '  for (int i = 0; i < 100; i++) printf("%d\\n", i);',
        "  abort();",
        "}",
        "",
      ].join("\n"),
    );
    const result = await runProgram(wasm, { limits: streamLimits({ stdout: 6 }) });

    expect(result).toMatchObject({ kind: "runtime-failure" });
    expect(streamText(result.output, "stdout")).toBe("0\n1\n2\n");
    expect(result.counts.stdout).toEqual({ written: 290, kept: 6 });
  });
});
