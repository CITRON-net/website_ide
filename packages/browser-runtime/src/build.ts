/**
 * Compiles and links one C file with Clang and LLD, given as a function so the
 * same code runs with the verified bundle in the compiler worker and with the
 * npm copy of @yowasp/clang in Node.js tests.
 */
import type { Command, Exit, Tree } from "@yowasp/clang";
import { c17BuildArguments, PROGRAM_FILE, SOURCE_FILE } from "./profile.ts";

/** What one clang invocation produced. */
export interface ClangResult {
  /** False when clang exited with a non-zero status. */
  readonly ok: boolean;
  /** Everything clang wrote to its standard output and error, as text. */
  readonly output: string;
  /** The working directory afterwards, with the files clang wrote. */
  readonly files: Tree;
}

export type ClangCommand = (args: string[], files: Tree) => Promise<ClangResult>;

export type BuildResult =
  /** Compiled and linked. `diagnostics` holds any warnings. */
  | { readonly ok: true; readonly diagnostics: string; readonly wasm: Uint8Array }
  /** Compiler or linker errors; there is no program. */
  | { readonly ok: false; readonly diagnostics: string };

/**
 * Wraps @yowasp/clang's `commands.clang`: collects its output as text and
 * turns its `Exit` exception into `ok: false`.
 */
export function wrapClang(clang: Command, exitClass: typeof Exit): ClangCommand {
  return async (args, files) => {
    const chunks: Uint8Array[] = [];
    const collect = (bytes: Uint8Array | null): void => {
      if (bytes !== null) chunks.push(bytes.slice());
    };
    const output = (): string => {
      const decoder = new TextDecoder();
      return (
        chunks.map((chunk) => decoder.decode(chunk, { stream: true })).join("") + decoder.decode()
      );
    };
    try {
      // Without decodeASCII: false, @yowasp/clang returns files that look like
      // ASCII as strings.
      const result = await clang(args, files, {
        stdout: collect,
        stderr: collect,
        decodeASCII: false,
      });
      return { ok: true, output: output(), files: result ?? files };
    } catch (error) {
      if (!(error instanceof exitClass)) throw error;
      return { ok: false, output: output(), files };
    }
  };
}

/**
 * Builds `source`, the bytes of a C file, as strict C17 (profile.ts). The
 * bytes reach the compiler unchanged: no decoding, no line-ending changes.
 */
export async function buildC17(clang: ClangCommand, source: Uint8Array): Promise<BuildResult> {
  const result = await clang(c17BuildArguments(), { [SOURCE_FILE]: source });
  if (!result.ok) return { ok: false, diagnostics: result.output };
  const wasm = result.files[PROGRAM_FILE];
  if (!(wasm instanceof Uint8Array)) {
    throw new Error(`clang reported success but wrote no ${PROGRAM_FILE}`);
  }
  return { ok: true, diagnostics: result.output, wasm };
}
