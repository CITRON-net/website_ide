import { describe, expect, it } from "vitest";
import {
  assembleProject,
  parseProjectManifest,
  serializeProjectManifest,
  type FileId,
  type Project,
  type ProjectId,
  type ProjectIssueCode,
  type ProjectResult,
} from "../src/index";

const PROJECT_ID = "prj_0123456789abcdef0123456789abcdef" as ProjectId;
const MAIN_ID = "fil_00000000000000000000000000000001" as FileId;
const UTIL_ID = "fil_00000000000000000000000000000002" as FileId;

const encoder = new TextEncoder();

function manifestText(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    format: "klisson-project",
    formatVersion: 0,
    projectId: PROJECT_ID,
    files: [
      { id: MAIN_ID, path: "main.c" },
      { id: UTIL_ID, path: "util/util.h" },
    ],
    ...overrides,
  });
}

function issueSummary<T>(result: ProjectResult<T>): [ProjectIssueCode, string | undefined][] {
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.issues.map((issue) => [issue.code, issue.pointer]);
}

describe("parseProjectManifest", () => {
  it("reads IDs and paths in manifest order", () => {
    const result = parseProjectManifest(manifestText());

    expect(result).toEqual({
      ok: true,
      value: {
        format: "klisson-project",
        formatVersion: 0,
        projectId: PROJECT_ID,
        files: [
          { id: MAIN_ID, path: "main.c" },
          { id: UTIL_ID, path: "util/util.h" },
        ],
      },
    });
  });

  it("reports text that is not JSON", () => {
    expect(issueSummary(parseProjectManifest("{ not json"))).toEqual([["invalid-json", undefined]]);
  });

  it.each([
    ["an array", "[]"],
    ["a string", '"klisson-project"'],
    ["null", "null"],
  ])("reports a manifest that is %s", (_, text) => {
    expect(issueSummary(parseProjectManifest(text))).toEqual([["invalid-manifest", ""]]);
  });

  it("stops at a foreign format without reporting its other fields", () => {
    const result = parseProjectManifest(manifestText({ format: "klisson-notebook", extra: true }));

    expect(issueSummary(result)).toEqual([["unsupported-format", "/format"]]);
  });

  it.each([
    ["a newer version", 1, "1"],
    ["a version string", "0", '"0"'],
    ["no version", undefined, "no version"],
  ])("refuses %s and names the declared version", (_, formatVersion, described) => {
    const result = parseProjectManifest(manifestText({ formatVersion }));

    expect(issueSummary(result)).toEqual([["unsupported-version", "/formatVersion"]]);
    expect(result.ok ? "" : result.issues[0]?.message).toContain(`declares ${described}`);
  });

  it("rejects unknown fields instead of dropping them on the next save", () => {
    const text = manifestText({
      name: "Lemons",
      files: [{ id: MAIN_ID, path: "main.c", "open/in~tab": true }],
    });

    expect(issueSummary(parseProjectManifest(text))).toEqual([
      ["unknown-field", "/name"],
      ["unknown-field", "/files/0/open~1in~0tab"],
    ]);
  });

  it("rejects a __proto__ key as an unknown field", () => {
    const text = manifestText().replace('"format"', '"__proto__": {}, "format"');

    expect(issueSummary(parseProjectManifest(text))).toEqual([["unknown-field", "/__proto__"]]);
  });

  it("reports every invalid ID and path together", () => {
    const text = manifestText({
      projectId: "prj_123",
      files: [
        { id: "main", path: "main.c" },
        { id: UTIL_ID, path: "" },
        { id: MAIN_ID, path: 7 },
        "main.c",
      ],
    });

    expect(issueSummary(parseProjectManifest(text))).toEqual([
      ["invalid-project-id", "/projectId"],
      ["invalid-manifest", "/files/3"],
      ["invalid-file-id", "/files/0/id"],
      ["invalid-path", "/files/1/path"],
      ["invalid-path", "/files/2/path"],
    ]);
  });

  it("reports a files field that is not an array", () => {
    const result = parseProjectManifest(manifestText({ files: { "main.c": MAIN_ID } }));

    expect(issueSummary(result)).toEqual([["invalid-manifest", "/files"]]);
  });

  it("reports duplicate file IDs and duplicate paths", () => {
    const text = manifestText({
      files: [
        { id: MAIN_ID, path: "main.c" },
        { id: MAIN_ID, path: "other.c" },
        { id: UTIL_ID, path: "main.c" },
      ],
    });

    expect(issueSummary(parseProjectManifest(text))).toEqual([
      ["duplicate-file-id", "/files/1/id"],
      ["duplicate-path", "/files/2/path"],
    ]);
  });

  it("compares paths exactly, without case folding or Unicode normalization", () => {
    const composed = "src/données.c";
    const decomposed = "src/données.c";
    const text = manifestText({
      files: [
        { id: MAIN_ID, path: composed },
        { id: UTIL_ID, path: decomposed },
      ],
    });

    const result = parseProjectManifest(text);

    expect(result.ok && result.value.files.map((file) => file.path)).toEqual([
      composed,
      decomposed,
    ]);
  });
});

describe("assembleProject", () => {
  it("attaches each file's bytes under its stable ID", () => {
    const manifest = parseProjectManifest(manifestText());
    if (!manifest.ok) throw new Error("fixture manifest should parse");
    const bytes = new Map([
      ["main.c", encoder.encode("int main(void) { return 0; }\n")],
      ["util/util.h", encoder.encode("#pragma once")],
    ]);

    const result = assembleProject(manifest.value, (path) => bytes.get(path));

    expect(result).toEqual({
      ok: true,
      value: {
        id: PROJECT_ID,
        files: [
          { id: MAIN_ID, path: "main.c", bytes: bytes.get("main.c") },
          { id: UTIL_ID, path: "util/util.h", bytes: bytes.get("util/util.h") },
        ],
      },
    });
  });

  it("reports every file whose contents are missing", () => {
    const manifest = parseProjectManifest(manifestText());
    if (!manifest.ok) throw new Error("fixture manifest should parse");

    expect(issueSummary(assembleProject(manifest.value, () => undefined))).toEqual([
      ["missing-file", "/files/0"],
      ["missing-file", "/files/1"],
    ]);
  });
});

describe("serializeProjectManifest", () => {
  const project: Project = {
    id: PROJECT_ID,
    files: [
      { id: UTIL_ID, path: "util/util.h", bytes: encoder.encode("#pragma once\n") },
      { id: MAIN_ID, path: "main.c", bytes: encoder.encode("int main(void) { return 0; }\n") },
    ],
  };

  it("writes fixed field order, project file order, two-space indentation and a final newline", () => {
    expect(serializeProjectManifest(project)).toEqual({
      ok: true,
      value: [
        "{",
        '  "format": "klisson-project",',
        '  "formatVersion": 0,',
        `  "projectId": "${PROJECT_ID}",`,
        '  "files": [',
        "    {",
        `      "id": "${UTIL_ID}",`,
        '      "path": "util/util.h"',
        "    },",
        "    {",
        `      "id": "${MAIN_ID}",`,
        '      "path": "main.c"',
        "    }",
        "  ]",
        "}",
        "",
      ].join("\n"),
    });
  });

  it("round-trips non-ASCII and decomposed paths unchanged", () => {
    const paths = ["src/données.c", "include/élève.h"];
    const withUnicode: Project = {
      id: PROJECT_ID,
      files: paths.map((path, index) => ({
        id: index === 0 ? MAIN_ID : UTIL_ID,
        path,
        bytes: new Uint8Array(),
      })),
    };

    const text = serializeProjectManifest(withUnicode);
    const parsed = text.ok ? parseProjectManifest(text.value) : text;

    expect(parsed.ok && parsed.value.files.map((file) => file.path)).toEqual(paths);
  });

  it("refuses a project that would produce an unreadable manifest", () => {
    const [first] = project.files;
    if (first === undefined) throw new Error("test project needs a file");
    const broken: Project = {
      id: "project-1" as ProjectId,
      files: [first, { ...first, path: "other.h" }, { ...first, id: MAIN_ID }],
    };

    expect(issueSummary(serializeProjectManifest(broken))).toEqual([
      ["invalid-project-id", "/projectId"],
      ["duplicate-file-id", "/files/1/id"],
      ["duplicate-path", "/files/2/path"],
    ]);
  });
});
