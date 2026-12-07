import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { assembleProject, parseProjectManifest, serializeProjectManifest } from "../src/index";

const FIXTURES = join(import.meta.dirname, "..", "fixtures", "projects");
const MANIFEST = "klisson-project.json";

function listFiles(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .sort();
}

function readFixture(directory: string, path: string): Uint8Array {
  return new Uint8Array(readFileSync(join(directory, ...path.split("/"))));
}

describe.each(["c17-multifile", "cpp17-multifile"])("fixture %s", (name) => {
  const directory = join(FIXTURES, name);
  const manifestBytes = readFixture(directory, MANIFEST);

  it("round-trips without changing any path or byte", () => {
    const manifest = parseProjectManifest(new TextDecoder().decode(manifestBytes));
    if (!manifest.ok) throw new Error(JSON.stringify(manifest.issues));
    const project = assembleProject(manifest.value, (path) => readFixture(directory, path));
    if (!project.ok) throw new Error(JSON.stringify(project.issues));

    const saved = serializeProjectManifest(project.value);

    expect(saved.ok && new TextEncoder().encode(saved.value)).toEqual(manifestBytes);
    for (const file of project.value.files) {
      expect(file.bytes, file.path).toEqual(readFixture(directory, file.path));
    }
    expect(project.value.files.map((file) => file.path)).toEqual(
      manifest.value.files.map((entry) => entry.path),
    );
  });

  it("lists every file in the fixture folder exactly once", () => {
    const manifest = parseProjectManifest(new TextDecoder().decode(manifestBytes));
    if (!manifest.ok) throw new Error(JSON.stringify(manifest.issues));

    const listed = manifest.value.files.map((entry) => entry.path).sort();

    expect(listed).toEqual(listFiles(directory).filter((path) => path !== MANIFEST));
  });
});

// These bytes are what the round trip must preserve. If a checkout rewrites line endings or
// strips the byte-order mark, these tests fail before the round trip can pass by accident.
describe("fixture bytes that a checkout or editor could alter", () => {
  it("keeps CRLF line endings in the C translation unit", () => {
    const bytes = readFixture(join(FIXTURES, "c17-multifile"), "src/greet.c");

    expect(Buffer.from(bytes).toString("latin1")).toMatch(/\r\n/);
    expect(Buffer.from(bytes).toString("latin1")).not.toMatch(/[^\r]\n/);
  });

  it("keeps the UTF-8 byte-order mark and non-ASCII text in the C++ main file", () => {
    const bytes = readFixture(join(FIXTURES, "cpp17-multifile"), "main.cpp");

    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain("marque d'ordre des octets");
  });

  it("keeps the C++ header without a final newline", () => {
    const bytes = readFixture(join(FIXTURES, "cpp17-multifile"), "shapes/shape.hpp");

    expect(bytes.at(-1)).not.toBe(0x0a);
  });

  it("keeps non-ASCII UTF-8 in the C main file", () => {
    const text = new TextDecoder().decode(readFixture(join(FIXTURES, "c17-multifile"), "main.c"));

    expect(text).toContain("« Bonjour, Klisson ! »");
  });
});
