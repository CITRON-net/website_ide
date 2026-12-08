// Runs real programs, built with the npm copy of the bundle's toolchain, under
// the same WASI host as the runner worker.
import { beforeAll, describe, expect, it } from "vitest";
import { buildC17 } from "../src/build.ts";
import { runProgram } from "../src/run.ts";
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

    expect(returned).toEqual({ kind: "exited", exitCode: 3, output: [] });
    expect(exited).toEqual({ kind: "exited", exitCode: 4, output: [] });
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

  it("gives the program its name, no environment and an empty standard input", async () => {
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
