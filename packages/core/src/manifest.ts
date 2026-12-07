import { isFileId, isProjectId, type FileId, type ProjectId } from "./ids";
import type { Project, ProjectFile } from "./project";

/** Value of the manifest's `format` field. */
export const PROJECT_MANIFEST_FORMAT = "klisson-project";

/** The only manifest version this release reads and writes. Version 0 is experimental. */
export const PROJECT_MANIFEST_VERSION = 0;

/** Maps each stable file ID to its current path, in project order. */
export interface ProjectManifest {
  readonly format: typeof PROJECT_MANIFEST_FORMAT;
  readonly formatVersion: typeof PROJECT_MANIFEST_VERSION;
  readonly projectId: ProjectId;
  readonly files: readonly ProjectManifestEntry[];
}

export interface ProjectManifestEntry {
  readonly id: FileId;
  readonly path: string;
}

export type ProjectIssueCode =
  | "invalid-json"
  | "invalid-manifest"
  | "unsupported-format"
  | "unsupported-version"
  | "unknown-field"
  | "invalid-project-id"
  | "invalid-file-id"
  | "invalid-path"
  | "duplicate-file-id"
  | "duplicate-path"
  | "missing-file";

export interface ProjectIssue {
  readonly code: ProjectIssueCode;
  readonly message: string;
  /** JSON Pointer (RFC 6901) to the manifest value concerned, when there is one. */
  readonly pointer?: string;
}

export type ProjectResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly ProjectIssue[] };

const MANIFEST_FIELDS: readonly string[] = ["format", "formatVersion", "projectId", "files"];
const ENTRY_FIELDS: readonly string[] = ["id", "path"];

/**
 * Parses and validates a project manifest. All problems found are reported together. Unknown fields
 * are rejected rather than ignored, because saving the project again would silently drop them.
 */
export function parseProjectManifest(text: string): ProjectResult<ProjectManifest> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return failure([
      { code: "invalid-json", message: `The manifest is not valid JSON: ${detail}` },
    ]);
  }

  if (!isPlainObject(data)) {
    return failure([
      { code: "invalid-manifest", message: "The manifest must be a JSON object.", pointer: "" },
    ]);
  }
  if (data["format"] !== PROJECT_MANIFEST_FORMAT) {
    return failure([
      {
        code: "unsupported-format",
        message: `Expected "format": "${PROJECT_MANIFEST_FORMAT}"; this file is not a Klisson project manifest.`,
        pointer: "/format",
      },
    ]);
  }
  if (data["formatVersion"] !== PROJECT_MANIFEST_VERSION) {
    return failure([
      {
        code: "unsupported-version",
        message: `This version of Klisson reads project format version ${String(PROJECT_MANIFEST_VERSION)}; the manifest declares ${describeVersion(data["formatVersion"])}.`,
        pointer: "/formatVersion",
      },
    ]);
  }

  const issues: ProjectIssue[] = unknownFieldIssues(data, MANIFEST_FIELDS, "");
  const projectId = data["projectId"];
  if (!isProjectId(projectId)) {
    issues.push({
      code: "invalid-project-id",
      message: 'The project ID must be "prj_" followed by 32 lowercase hexadecimal digits.',
      pointer: "/projectId",
    });
  }

  const files = data["files"];
  const entries: ProjectManifestEntry[] = [];
  if (!Array.isArray(files)) {
    issues.push({
      code: "invalid-manifest",
      message: "The files field must be an array.",
      pointer: "/files",
    });
  } else {
    files.forEach((entry: unknown, index) => {
      const pointer = `/files/${String(index)}`;
      if (!isPlainObject(entry)) {
        issues.push({
          code: "invalid-manifest",
          message: "Each file entry must be an object.",
          pointer,
        });
        return;
      }
      issues.push(...unknownFieldIssues(entry, ENTRY_FIELDS, pointer));
      const { id, path } = entry;
      if (isFileId(id) && typeof path === "string") {
        entries.push({ id, path });
      }
    });
    // Entries that are not objects were reported above.
    issues.push(
      ...entryIssues(files.map((entry: unknown) => (isPlainObject(entry) ? entry : undefined))),
    );
  }

  if (issues.length > 0 || !isProjectId(projectId)) {
    return failure(issues);
  }
  return {
    ok: true,
    value: {
      format: PROJECT_MANIFEST_FORMAT,
      formatVersion: PROJECT_MANIFEST_VERSION,
      projectId,
      files: entries,
    },
  };
}

/**
 * Builds a project from a manifest and a reader for file bytes. The reader receives each path
 * exactly as written in the manifest and returns `undefined` when the file is absent.
 */
export function assembleProject(
  manifest: ProjectManifest,
  readFile: (path: string) => Uint8Array | undefined,
): ProjectResult<Project> {
  const issues: ProjectIssue[] = [];
  const files: ProjectFile[] = [];
  manifest.files.forEach(({ id, path }, index) => {
    const bytes = readFile(path);
    if (bytes === undefined) {
      issues.push({
        code: "missing-file",
        message: `The manifest lists "${path}", but its contents were not found.`,
        pointer: `/files/${String(index)}`,
      });
    } else {
      files.push({ id, path, bytes });
    }
  });
  return issues.length > 0
    ? failure(issues)
    : { ok: true, value: { id: manifest.projectId, files } };
}

/**
 * Serializes a project's manifest deterministically: fixed field order, project file order,
 * two-space indentation and a final newline. File bytes are stored separately, under their paths.
 */
export function serializeProjectManifest(project: Project): ProjectResult<string> {
  const issues: ProjectIssue[] = [];
  if (!isProjectId(project.id)) {
    issues.push({
      code: "invalid-project-id",
      message: 'The project ID must be "prj_" followed by 32 lowercase hexadecimal digits.',
      pointer: "/projectId",
    });
  }
  issues.push(...entryIssues(project.files));
  if (issues.length > 0) {
    return failure(issues);
  }

  const manifest: ProjectManifest = {
    format: PROJECT_MANIFEST_FORMAT,
    formatVersion: PROJECT_MANIFEST_VERSION,
    projectId: project.id,
    files: project.files.map(({ id, path }) => ({ id, path })),
  };
  return { ok: true, value: `${JSON.stringify(manifest, null, 2)}\n` };
}

/**
 * Checks the ID and path of each file entry, and finds duplicates by exact string comparison.
 * `undefined` entries are skipped but keep their index in the reported pointers.
 */
function entryIssues(
  entries: readonly ({ readonly id?: unknown; readonly path?: unknown } | undefined)[],
): ProjectIssue[] {
  const issues: ProjectIssue[] = [];
  const firstIndexById = new Map<string, number>();
  const firstIndexByPath = new Map<string, number>();
  entries.forEach((entry, index) => {
    if (entry === undefined) {
      return;
    }
    const { id, path } = entry;
    const pointer = `/files/${String(index)}`;
    if (!isFileId(id)) {
      issues.push({
        code: "invalid-file-id",
        message: 'A file ID must be "fil_" followed by 32 lowercase hexadecimal digits.',
        pointer: `${pointer}/id`,
      });
    } else {
      const first = firstIndexById.get(id);
      if (first === undefined) {
        firstIndexById.set(id, index);
      } else {
        issues.push({
          code: "duplicate-file-id",
          message: `File ID ${id} is also used by entry ${String(first)}.`,
          pointer: `${pointer}/id`,
        });
      }
    }
    if (typeof path !== "string" || path.length === 0) {
      issues.push({
        code: "invalid-path",
        message: "A file path must be a non-empty string.",
        pointer: `${pointer}/path`,
      });
    } else {
      const first = firstIndexByPath.get(path);
      if (first === undefined) {
        firstIndexByPath.set(path, index);
      } else {
        issues.push({
          code: "duplicate-path",
          message: `Path "${path}" is also used by entry ${String(first)}.`,
          pointer: `${pointer}/path`,
        });
      }
    }
  });
  return issues;
}

function unknownFieldIssues(
  value: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
  pointer: string,
): ProjectIssue[] {
  return Object.keys(value)
    .filter((key) => !allowed.includes(key))
    .map((key) => ({
      code: "unknown-field",
      message: `Unknown field "${key}". Project format version 0 does not define it.`,
      pointer: `${pointer}/${escapePointerToken(key)}`,
    }));
}

function describeVersion(version: unknown): string {
  return version === undefined ? "no version" : JSON.stringify(version);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function escapePointerToken(token: string): string {
  return token.replaceAll("~", "~0").replaceAll("/", "~1");
}

function failure(issues: readonly ProjectIssue[]): { ok: false; issues: readonly ProjectIssue[] } {
  return { ok: false, issues };
}
