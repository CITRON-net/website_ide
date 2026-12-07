declare const idKind: unique symbol;

/**
 * Stable, opaque identifier of a project. It does not change when the project or its files are
 * renamed or moved.
 */
export type ProjectId = string & { readonly [idKind]: "ProjectId" };

/**
 * Stable, opaque identifier of a file within a project. It survives renames and moves, so
 * diagnostics, notebook cells and exercises can refer to a file whatever its current path.
 */
export type FileId = string & { readonly [idKind]: "FileId" };

/** A source of cryptographically strong random bytes, such as `globalThis.crypto`. */
export interface RandomSource {
  getRandomValues(array: Uint8Array<ArrayBuffer>): unknown;
}

const RANDOM_BYTES = 16;
const PROJECT_ID_PATTERN = /^prj_[0-9a-f]{32}$/;
const FILE_ID_PATTERN = /^fil_[0-9a-f]{32}$/;

/** Creates a new project ID: `prj_` followed by 128 random bits in lowercase hexadecimal. */
export function createProjectId(random: RandomSource): ProjectId {
  return `prj_${randomHex(random)}` as ProjectId;
}

/** Creates a new file ID: `fil_` followed by 128 random bits in lowercase hexadecimal. */
export function createFileId(random: RandomSource): FileId {
  return `fil_${randomHex(random)}` as FileId;
}

export function isProjectId(value: unknown): value is ProjectId {
  return typeof value === "string" && PROJECT_ID_PATTERN.test(value);
}

export function isFileId(value: unknown): value is FileId {
  return typeof value === "string" && FILE_ID_PATTERN.test(value);
}

function randomHex(random: RandomSource): string {
  const bytes = new Uint8Array(RANDOM_BYTES);
  random.getRandomValues(bytes);
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}
