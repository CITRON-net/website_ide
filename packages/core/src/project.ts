import type { FileId, ProjectId } from "./ids";

/**
 * One file of a project.
 *
 * `path` is the project-relative path exactly as stored, with `/` separators. The model never
 * normalizes it (no case folding, Unicode normalization or `.` segments are applied); the rules
 * that reject unsafe or malformed paths belong to the virtual filesystem (CORE-08).
 *
 * `bytes` are the file contents. The model never decodes or re-encodes them, so line endings,
 * byte-order marks and a missing final newline are preserved.
 */
export interface ProjectFile {
  readonly id: FileId;
  readonly path: string;
  readonly bytes: Uint8Array;
}

/**
 * A multi-file C or C++ project. File order is significant: serialization keeps it.
 *
 * The project keeps the byte arrays it is given. A caller that keeps modifying an array must pass
 * a copy; immutable source snapshots for runs are a separate contract (CORE-03).
 */
export interface Project {
  readonly id: ProjectId;
  readonly files: readonly ProjectFile[];
}
