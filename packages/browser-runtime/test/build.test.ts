// Builds real C with the npm copy of the bundle's toolchain.
import { beforeAll, describe, expect, it } from "vitest";
import { buildC17, wrapClang } from "../src/build.ts";
import { build, bytes, clang, fixture, loadClang } from "./helpers.ts";

beforeAll(loadClang, 60_000);

describe("buildC17", () => {
  it("builds the hello-world fixture into a WebAssembly program, with no diagnostics", async () => {
    const { source, expected } = fixture("c17-hello");
    const result = await buildC17(clang, source);

    expect(result).toMatchObject({ ok: true, diagnostics: expected.diagnostics });
    if (!result.ok) return;
    // "\0asm" and version 1: a WebAssembly binary module.
    expect([...result.wasm.subarray(0, 8)]).toEqual([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]);
  });

  it("reports a compile error with its file, line and column, and produces no program", async () => {
    const result = await build("int main(void) { return x; }\n");

    expect(result.ok).toBe(false);
    expect(result.diagnostics).toContain("main.c:1:25: error: use of undeclared identifier 'x'");
    expect(result).not.toHaveProperty("wasm");
  });

  it("keeps warnings when the build succeeds", async () => {
    const result = await build("int main(void) { int unused; return 0; }\n");

    expect(result.ok).toBe(true);
    expect(result.diagnostics).toContain(
      "main.c:1:22: warning: unused variable 'unused' [-Wunused-variable]",
    );
  });

  it("reports a link error", async () => {
    const result = await build("void missing(void);\nint main(void) { missing(); return 0; }\n");

    expect(result.ok).toBe(false);
    expect(result.diagnostics).toMatch(/wasm-ld: error: .*undefined symbol: missing/);
  });

  it("compiles as strict ISO C17, not as a GNU dialect or a later standard", async () => {
    const strict = await build(
      [
        "#ifndef __STRICT_ANSI__",
        "#error not strict ISO C",
        "#endif",
        '_Static_assert(__STDC_VERSION__ == 201710L, "C17");',
        "int main(void) { return 0; }",
        "",
      ].join("\n"),
    );
    // A GNU extension is an error, not a warning.
    const gnu = await build("int main(void) { return ({ 0; }); }\n");
    // bool is a keyword only from C23 on.
    const c23 = await build("int main(void) { bool b = 1; return b; }\n");

    expect(strict).toMatchObject({ ok: true, diagnostics: "" });
    expect(gnu.ok).toBe(false);
    expect(gnu.diagnostics).toContain("error: use of GNU statement expression extension");
    expect(c23.ok).toBe(false);
    expect(c23.diagnostics).toContain("error: use of undeclared identifier 'bool'");
  });

  it("passes the source bytes unchanged: CRLF line endings and UTF-8 in a string", async () => {
    const source = bytes(
      '#include <stdio.h>\r\nint main(void) {\r\n  puts("« Bonjour »");\r\n}\r\n',
    );
    const result = await buildC17(clang, source);

    expect(result).toMatchObject({ ok: true, diagnostics: "" });
  });
});

describe("wrapClang", () => {
  class FakeExit extends Error {}

  it("turns the toolchain's Exit into a failed result with the output so far", async () => {
    const failing = wrapClang((_args, _files, options) => {
      options?.stderr?.(bytes("main.c:1:1: error: oops\n"));
      throw new FakeExit();
    }, FakeExit as never);

    await expect(failing([], {})).resolves.toEqual({
      ok: false,
      output: "main.c:1:1: error: oops\n",
      files: {},
    });
  });

  it("lets any other error through", async () => {
    const broken = wrapClang(() => {
      throw new TypeError("not an exit");
    }, FakeExit as never);

    await expect(broken([], {})).rejects.toThrow("not an exit");
  });

  it("decodes UTF-8 split across output chunks", async () => {
    const text = bytes("« é »\n");
    const split = wrapClang((_args, files, options) => {
      options?.stdout?.(text.subarray(0, 3));
      options?.stdout?.(text.subarray(3));
      return files ?? {};
    }, FakeExit as never);

    await expect(split([], {})).resolves.toMatchObject({ ok: true, output: "« é »\n" });
  });

  it("asks for files as bytes, never as decoded text", async () => {
    let decodeASCII: boolean | undefined;
    const spy = wrapClang((_args, files, options) => {
      decodeASCII = options?.decodeASCII;
      return files ?? {};
    }, FakeExit as never);

    await spy([], {});
    expect(decodeASCII).toBe(false);
  });
});

describe("a build that reports success without a program", () => {
  it("is an error, not a failed build", async () => {
    const noOutput = wrapClang((_args, files) => files ?? {}, Error as never);

    await expect(buildC17(noOutput, bytes("int main(void) { return 0; }\n"))).rejects.toThrow(
      "clang reported success but wrote no main.wasm",
    );
  });
});
