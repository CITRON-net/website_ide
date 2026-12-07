/**
 * Splits @yowasp/clang's sysroot (llvm-resources.tar, mounted at /usr) into
 * what a C project needs and the C++ standard library, which only C++ projects
 * download (owner decision, 2026-12-07: a project is C or C++, never both).
 *
 * Kept entries are copied byte for byte, in their original order, so the C
 * sysroot is exactly the upstream one minus the C++ parts.
 */
import { joinTar, readTar, type TarEntry } from "../src/tar.ts";

/** Paths that only C++ uses. Everything else stays in the C sysroot. */
export const CXX_ONLY: readonly RegExp[] = [
  /^include\/c\+\+(\/|$)/, // libc++ headers
  /^share\/libc\+\+(\/|$)/, // libc++ module sources (import std)
  /^lib\/wasm32-wasip1\/libc\+\+[^/]*$/, // libc++.a, libc++abi.a, libc++experimental.a, libc++.modules.json
  /^include\/cuda_wrappers(\/|$)/, // C++ wrappers of <new>, <cmath>… for CUDA
];

export const isCxxOnly = (path: string): boolean => CXX_ONLY.some((rule) => rule.test(path));

export interface SysrootSplit {
  readonly c: Uint8Array;
  readonly kept: readonly TarEntry[];
  readonly removed: readonly TarEntry[];
}

export function splitSysroot(upstream: Uint8Array): SysrootSplit {
  const entries = readTar(upstream);
  const kept = entries.filter((entry) => !isCxxOnly(entry.path));
  const removed = entries.filter((entry) => isCxxOnly(entry.path));
  return { c: joinTar(kept), kept, removed };
}
