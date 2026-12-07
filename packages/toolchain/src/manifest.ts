/**
 * The toolchain bundle manifest (`manifest.json`, format version 0): what a
 * bundle contains and the size and SHA-256 of every file. The format is
 * experimental until the runtime that uses it ships (WEB-05).
 */
import { isSafeRelativePath } from "./tar.ts";

export const BUNDLE_FORMAT = "klisson-toolchain";
export const BUNDLE_FORMAT_VERSION = 0;

/** Largest manifest the loader reads. Real manifests are about 3 KB. */
export const MAX_MANIFEST_BYTES = 64 * 1024;
/** Largest single file a manifest may declare (the compiler is about 73 MB). */
export const MAX_FILE_BYTES = 256 * 1024 * 1024;

/**
 * - `compiler`: a WebAssembly module of the compiler and linker, served to the
 *   toolchain under its own name.
 * - `sysroot`: the headers and libraries, mounted read-only at /usr.
 * - `overlay`: an archive the runtime adds to the compiler's working directory
 *   for some standards only (see `overlays`).
 * - `notices`: licence texts of what the bundle redistributes.
 */
export type FileRole = "compiler" | "sysroot" | "overlay" | "notices";
const ROLES: readonly FileRole[] = ["compiler", "sysroot", "overlay", "notices"];

export interface BundleFile {
  readonly name: string;
  readonly role: FileRole;
  readonly size: number;
  readonly sha256: string;
}

/** An archive used only for some standards, e.g. the C23 compatibility module. */
export interface BundleOverlay {
  readonly name: string;
  /** Name of the archive in `files`. */
  readonly file: string;
  /** `-std` values that get the overlay. */
  readonly standards: readonly string[];
  /** Added to every compile step for those standards. */
  readonly compileFlags: readonly string[];
  /** Added after the program's object files on the link step. */
  readonly linkInputs: readonly string[];
  /** SHA-256 of every file in the archive, by path. */
  readonly files: Readonly<Record<string, string>>;
}

export interface BundleManifest {
  readonly format: typeof BUNDLE_FORMAT;
  readonly formatVersion: typeof BUNDLE_FORMAT_VERSION;
  /** Unique name of this exact content; also the bundle's folder name. */
  readonly id: string;
  /** A bundle serves one language: C projects never download C++ files. */
  readonly language: "c";
  /** Target of the programs it builds. */
  readonly target: "wasm32-wasip1";
  readonly compiler: {
    /** The npm package whose JavaScript runs these files; must match the app's copy. */
    readonly runtime: string;
    /** First line of `clang --version`. */
    readonly version: string;
  };
  /** The C library in the sysroot, e.g. "wasi-libc <commit>". */
  readonly libc: string;
  readonly files: readonly BundleFile[];
  readonly overlays: readonly BundleOverlay[];
}

/** Bundle IDs and file names: one path segment of safe characters. */
export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SHA256 = /^[0-9a-f]{64}$/;

export class ManifestError extends Error {
  override readonly name = "ManifestError";
}

type Json = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function object(value: unknown, where: string, keys: readonly string[]): Json {
  if (!isObject(value)) throw new ManifestError(`${where} must be an object`);
  const unknown = Object.keys(value).filter((key) => !keys.includes(key));
  if (unknown.length > 0)
    throw new ManifestError(`${where} has unknown keys: ${unknown.join(", ")}`);
  return value;
}

function string(value: unknown, where: string, pattern?: RegExp): string {
  if (typeof value !== "string" || value === "") {
    throw new ManifestError(`${where} must be a non-empty string`);
  }
  if (pattern !== undefined && !pattern.test(value)) throw new ManifestError(`${where} is invalid`);
  return value;
}

function strings(value: unknown, where: string): string[] {
  if (!Array.isArray(value)) throw new ManifestError(`${where} must be an array`);
  return value.map((item, index) => string(item, `${where}[${String(index)}]`));
}

function file(value: unknown, where: string): BundleFile {
  const json = object(value, where, ["name", "role", "size", "sha256"]);
  const role = json["role"];
  if (!ROLES.includes(role as FileRole)) throw new ManifestError(`${where}.role is invalid`);
  const size = json["size"];
  if (
    typeof size !== "number" ||
    !Number.isSafeInteger(size) ||
    size < 0 ||
    size > MAX_FILE_BYTES
  ) {
    throw new ManifestError(`${where}.size is invalid`);
  }
  return {
    name: string(json["name"], `${where}.name`, NAME),
    role: role as FileRole,
    size,
    sha256: string(json["sha256"], `${where}.sha256`, SHA256),
  };
}

function overlay(value: unknown, where: string): BundleOverlay {
  const json = object(value, where, [
    "name",
    "file",
    "standards",
    "compileFlags",
    "linkInputs",
    "files",
  ]);
  const files = json["files"];
  if (!isObject(files) || Object.keys(files).length === 0) {
    throw new ManifestError(`${where}.files must be a non-empty object`);
  }
  for (const [path, digest] of Object.entries(files)) {
    if (!isSafeRelativePath(path))
      throw new ManifestError(`${where}.files has unsafe path ${path}`);
    string(digest, `${where}.files["${path}"]`, SHA256);
  }
  return {
    name: string(json["name"], `${where}.name`, NAME),
    file: string(json["file"], `${where}.file`, NAME),
    standards: strings(json["standards"], `${where}.standards`),
    compileFlags: strings(json["compileFlags"], `${where}.compileFlags`),
    linkInputs: strings(json["linkInputs"], `${where}.linkInputs`),
    files: files as Readonly<Record<string, string>>,
  };
}

/**
 * Checks that untrusted JSON is a complete, consistent version 0 manifest.
 * Unknown keys, unknown versions and inconsistent file lists are errors.
 */
export function parseManifest(value: unknown): BundleManifest {
  const json = object(value, "manifest", [
    "format",
    "formatVersion",
    "id",
    "language",
    "target",
    "compiler",
    "libc",
    "files",
    "overlays",
  ]);
  if (json["format"] !== BUNDLE_FORMAT) throw new ManifestError("not a Klisson toolchain manifest");
  if (json["formatVersion"] !== BUNDLE_FORMAT_VERSION) {
    throw new ManifestError(
      `unsupported manifest version ${JSON.stringify(json["formatVersion"])}`,
    );
  }
  if (json["language"] !== "c") throw new ManifestError('manifest.language must be "c"');
  if (json["target"] !== "wasm32-wasip1") {
    throw new ManifestError('manifest.target must be "wasm32-wasip1"');
  }
  const compiler = object(json["compiler"], "manifest.compiler", ["runtime", "version"]);
  if (!Array.isArray(json["files"])) throw new ManifestError("manifest.files must be an array");
  if (!Array.isArray(json["overlays"]))
    throw new ManifestError("manifest.overlays must be an array");

  const files = json["files"].map((item, index) => file(item, `manifest.files[${String(index)}]`));
  const names = new Set<string>();
  for (const entry of files) {
    if (names.has(entry.name)) throw new ManifestError(`file ${entry.name} is listed twice`);
    if (entry.name === "manifest.json") throw new ManifestError("manifest.json cannot list itself");
    names.add(entry.name);
  }
  const count = (role: FileRole): number => files.filter((entry) => entry.role === role).length;
  if (count("compiler") === 0) throw new ManifestError("the bundle has no compiler file");
  if (count("sysroot") !== 1) throw new ManifestError("the bundle needs exactly one sysroot file");
  if (count("notices") === 0) throw new ManifestError("the bundle has no licence notices");

  const overlays = json["overlays"].map((item, index) =>
    overlay(item, `manifest.overlays[${String(index)}]`),
  );
  const overlayNames = overlays.map((entry) => entry.name);
  if (new Set(overlayNames).size !== overlayNames.length) {
    throw new ManifestError("overlay names must be unique");
  }
  const overlayFiles = files.filter((entry) => entry.role === "overlay").map((entry) => entry.name);
  const used = overlays.map((entry) => entry.file);
  if (new Set(used).size !== used.length || used.length !== overlayFiles.length) {
    throw new ManifestError("each overlay file must belong to exactly one overlay");
  }
  for (const name of used) {
    if (!overlayFiles.includes(name)) throw new ManifestError(`overlay file ${name} is not listed`);
  }

  return {
    format: BUNDLE_FORMAT,
    formatVersion: BUNDLE_FORMAT_VERSION,
    id: string(json["id"], "manifest.id", NAME),
    language: "c",
    target: "wasm32-wasip1",
    compiler: {
      runtime: string(compiler["runtime"], "manifest.compiler.runtime"),
      version: string(compiler["version"], "manifest.compiler.version"),
    },
    libc: string(json["libc"], "manifest.libc"),
    files,
    overlays,
  };
}
