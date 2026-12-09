/**
 * The runtime's fixtures: C programs, each with the outcome that building and
 * running it must give. The unit tests check them in Node.js with the same
 * compiler, and the IDE's browser tests check the same files in each browser
 * (WEB-05). Node.js only: it reads the files from disk.
 *
 * A fixture is a folder holding its source file, `expected.json` and, for a
 * program that reads standard input, the input file `expected.json` names.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** What `expected.json` says. */
export interface FixtureExpectation {
  /** The language standard the fixture is built with, as in `-std=`. */
  readonly standard: string;
  /** The source file, in the fixture's folder. */
  readonly source: string;
  /** The file given as standard input, in the fixture's folder; none means empty input. */
  readonly stdin?: string;
  /** All the compiler's messages: "" for a clean build. */
  readonly diagnostics: string;
  readonly outcome: "exited";
  readonly exitCode: number;
  /** Everything the program writes to stdout, then to stderr, as UTF-8. */
  readonly stdout: string;
  readonly stderr: string;
}

export interface Fixture {
  /** The source file's bytes, exactly as stored. */
  readonly source: Uint8Array;
  /** The standard input's bytes, exactly as stored; empty when the fixture names none. */
  readonly stdin: Uint8Array;
  readonly expected: FixtureExpectation;
}

const FIXTURES = import.meta.dirname;

/** Reads a fixture, for example "c17-hello". */
export function fixture(name: string): Fixture {
  const read = (file: string): Uint8Array =>
    new Uint8Array(readFileSync(join(FIXTURES, name, file)));
  const expected = JSON.parse(
    readFileSync(join(FIXTURES, name, "expected.json"), "utf8"),
  ) as FixtureExpectation;
  return {
    source: read(expected.source),
    stdin: expected.stdin === undefined ? new Uint8Array(0) : read(expected.stdin),
    expected,
  };
}
