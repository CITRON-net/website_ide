/**
 * Reads the units in `units/`. A unit is one folder, so adding or removing a
 * unit never requires editing a shared list. See README.md for the layout.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const UNITS_DIR = join(PACKAGE_ROOT, "units");

/** Contents of `units/<id>/unit.json`. */
export interface UnitMetadata {
  /** One line for people: what the unit adds. */
  readonly title: string;
  /** Clause of ISO/IEC 9899:2024 (C23) that specifies what the unit adds. */
  readonly reference: string;
  /** Inventory item IDs this unit makes available (see inventory.ts). */
  readonly provides: readonly string[];
  /** Extra link arguments for this unit's own test, if any. */
  readonly testLinkFlags?: readonly string[];
}

export interface Unit extends UnitMetadata {
  readonly id: string;
  readonly dir: string;
  /** New headers, from `include/`: file name to text. */
  readonly headers: ReadonlyMap<string, string>;
  /** Additions to existing headers, from `extends/`: header name to text. */
  readonly extends: ReadonlyMap<string, string>;
  /** C sources compiled into the archive, from `src/`: file name to text. */
  readonly sources: ReadonlyMap<string, string>;
  /** `test.c` and its expected standard output. */
  readonly test: { readonly source: string; readonly expected: string };
  /** `fail-*.c` programs that must not compile, with the diagnostic they must show. */
  readonly failTests: ReadonlyMap<string, { readonly source: string; readonly expect: string }>;
}

const UNIT_ID = /^[a-z0-9][a-z0-9_-]*$/;
const HEADER_NAME = /^[a-z0-9_]+\.h$/;

const readDir = (dir: string): Map<string, string> => {
  const files = new Map<string, string>();
  if (!existsSync(dir)) return files;
  for (const name of readdirSync(dir).sort())
    files.set(name, readFileSync(join(dir, name), "utf8"));
  return files;
};

function parseMetadata(id: string, text: string): UnitMetadata {
  const value = JSON.parse(text) as Partial<Record<keyof UnitMetadata, unknown>>;
  const strings = (field: unknown): field is string[] =>
    Array.isArray(field) && field.every((item) => typeof item === "string");
  if (typeof value.title !== "string" || typeof value.reference !== "string") {
    throw new Error(`units/${id}/unit.json: "title" and "reference" must be strings`);
  }
  if (!strings(value.provides) || value.provides.length === 0) {
    throw new Error(`units/${id}/unit.json: "provides" must list at least one inventory item`);
  }
  if (value.testLinkFlags !== undefined && !strings(value.testLinkFlags)) {
    throw new Error(`units/${id}/unit.json: "testLinkFlags" must be a list of strings`);
  }
  const known = new Set(["title", "reference", "provides", "testLinkFlags"]);
  const unknown = Object.keys(value).filter((key) => !known.has(key));
  if (unknown.length > 0)
    throw new Error(`units/${id}/unit.json: unknown fields ${unknown.join(", ")}`);
  return {
    title: value.title,
    reference: value.reference,
    provides: value.provides,
    ...(value.testLinkFlags === undefined ? {} : { testLinkFlags: value.testLinkFlags }),
  };
}

/** Loads every unit in `units/`, sorted by ID, and validates its layout. */
export function loadUnits(dir: string = UNITS_DIR): Unit[] {
  const units: Unit[] = [];
  for (const id of readdirSync(dir).sort()) {
    const unitDir = join(dir, id);
    // units/LICENSE and other plain files are not units.
    if (!statSync(unitDir).isDirectory()) continue;
    if (!UNIT_ID.test(id))
      throw new Error(`units/${id}: unit folders use lowercase letters, digits, - and _`);
    const metadata = parseMetadata(id, readFileSync(join(unitDir, "unit.json"), "utf8"));
    const headers = readDir(join(unitDir, "include"));
    const extensions = readDir(join(unitDir, "extends"));
    const sources = readDir(join(unitDir, "src"));
    for (const name of [...headers.keys(), ...extensions.keys()]) {
      if (!HEADER_NAME.test(name)) throw new Error(`units/${id}: unexpected header name ${name}`);
    }
    for (const name of sources.keys()) {
      if (!/^[a-z0-9_]+\.c$/.test(name))
        throw new Error(`units/${id}/src: unexpected file ${name}`);
    }
    const failTests = new Map<string, { source: string; expect: string }>();
    for (const name of readdirSync(unitDir)
      .filter((file) => /^fail-.*\.c$/.test(file))
      .sort()) {
      const source = readFileSync(join(unitDir, name), "utf8");
      const expect = /^\/\/ expect-error: (.+)$/m.exec(source)?.[1];
      if (expect === undefined)
        throw new Error(`units/${id}/${name}: missing "// expect-error: …" line`);
      failTests.set(name, { source, expect });
    }
    units.push({
      id,
      dir: unitDir,
      ...metadata,
      headers,
      extends: extensions,
      sources,
      test: {
        source: readFileSync(join(unitDir, "test.c"), "utf8"),
        expected: readFileSync(join(unitDir, "test.expected.txt"), "utf8"),
      },
      failTests,
    });
  }
  return units;
}
