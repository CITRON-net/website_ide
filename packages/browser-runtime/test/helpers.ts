// Builds and runs C in Node.js with the npm copy of @yowasp/clang: the same
// WebAssembly toolchain the bundle carries, without the browser's download.
import { Exit, commands } from "@yowasp/clang";
import { buildC17, wrapClang, type BuildResult } from "../src/build.ts";
import type { OutputChunk } from "../src/run.ts";

export { fixture } from "../fixtures/index.ts";

export const clang = wrapClang(commands.clang, Exit);

/** Compiles the toolchain's WebAssembly once, quietly (it logs progress otherwise). */
export const loadClang = async (): Promise<void> => {
  await commands.clang(undefined, {}, { fetchProgress: () => undefined });
};

export const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

export const build = (source: string): Promise<BuildResult> => buildC17(clang, bytes(source));

/** Builds a program that must compile, and returns it. */
export async function program(source: string): Promise<Uint8Array> {
  const result = await build(source);
  if (!result.ok) throw new Error(`expected a clean build:\n${result.diagnostics}`);
  return result.wasm;
}

/** One stream's bytes, decoded as UTF-8. */
export const streamText = (output: readonly OutputChunk[], stream: OutputChunk["stream"]): string =>
  Buffer.concat(
    output.filter((chunk) => chunk.stream === stream).map((chunk) => chunk.bytes),
  ).toString("utf8");
