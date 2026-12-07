/** Messages between the check page and its worker. */
import type { BundleErrorCode } from "../src/index.ts";

export interface CheckRequest {
  /** Where the bundle folders are served, e.g. "http://localhost:4174/". */
  readonly baseUrl: string;
}

export interface ProgramResult {
  readonly compiled: boolean;
  readonly diagnostics: string;
  readonly exitCode: number | null;
  readonly stdout: string;
}

export type CheckResult =
  | {
      readonly kind: "rejected";
      readonly code: BundleErrorCode;
      readonly file: string;
      readonly message: string;
    }
  | {
      readonly kind: "done";
      readonly bundleId: string;
      readonly manifestVersion: string;
      readonly clangVersion: string;
      readonly c17: ProgramResult;
      readonly c23: ProgramResult;
      readonly c23WithoutOverlay: ProgramResult;
      readonly cxx: ProgramResult;
      /** What happened when the compiler worker tried an ordinary fetch afterwards. */
      readonly otherFetch: string;
    }
  | { readonly kind: "error"; readonly message: string };
