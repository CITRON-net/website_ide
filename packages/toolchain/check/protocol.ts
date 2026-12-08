/** Messages between the check page and its worker. */
import type { BundleErrorCode, BundleProgress } from "../src/index.ts";

export type CheckRequest =
  /** Download what is still missing, then build the test programs. */
  | {
      readonly kind: "load";
      /** Where the bundle folders are served, e.g. "http://localhost:4174/". */
      readonly baseUrl: string;
    }
  | { readonly kind: "cancel" };

export interface ProgramResult {
  readonly compiled: boolean;
  readonly diagnostics: string;
  readonly exitCode: number | null;
  readonly stdout: string;
}

export type CheckMessage =
  | ({ readonly kind: "progress" } & BundleProgress)
  | { readonly kind: "cancelled"; readonly file: string }
  | {
      readonly kind: "rejected";
      readonly code: BundleErrorCode;
      readonly file: string;
      readonly message: string;
      readonly retryable: boolean;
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
      /** Where each file came from: downloaded, or verified from the browser cache. */
      readonly sources: Readonly<Record<string, BundleProgress["source"]>>;
    }
  | { readonly kind: "error"; readonly message: string };
