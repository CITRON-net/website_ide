/**
 * The small part of the POSIX ustar format that toolchain bundles use:
 * regular files and directories, paths of at most 255 bytes, no links and no
 * extended headers. Reading refuses anything else instead of guessing.
 */

const BLOCK = 512;

export interface TarEntry {
  /** Path without a trailing slash, e.g. "include/stdio.h". */
  readonly path: string;
  readonly type: "file" | "directory";
  readonly data: Uint8Array;
  /** The entry's header and data blocks, exactly as stored in the archive. */
  readonly raw: Uint8Array;
}

const decoder = new TextDecoder("utf-8", { fatal: true });
const encoder = new TextEncoder();

function field(header: Uint8Array, offset: number, length: number): string {
  const bytes = header.subarray(offset, offset + length);
  const end = bytes.indexOf(0);
  return decoder.decode(end === -1 ? bytes : bytes.subarray(0, end));
}

function octal(header: Uint8Array, offset: number, length: number, what: string): number {
  const text = field(header, offset, length).trim();
  if (!/^[0-7]+$/.test(text)) throw new Error(`tar: invalid ${what} "${text}"`);
  return Number.parseInt(text, 8);
}

function checksum(header: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : (header[i] ?? 0);
  return sum;
}

/** Rejects absolute paths, empty segments and "." or ".." segments. */
export function isSafeRelativePath(path: string): boolean {
  if (path === "" || path.startsWith("/") || path.includes("\\") || path.includes("\0")) {
    return false;
  }
  return path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/** Lists the entries of a ustar archive, in archive order. */
export function readTar(archive: Uint8Array): TarEntry[] {
  const entries: TarEntry[] = [];
  const seen = new Set<string>();
  let offset = 0;
  for (;;) {
    if (offset + BLOCK > archive.length) throw new Error("tar: archive ends without end marker");
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    if (octal(header, 148, 8, "checksum") !== checksum(header)) {
      throw new Error(`tar: bad header checksum at byte ${String(offset)}`);
    }
    if (field(header, 257, 6) !== "ustar") throw new Error("tar: not a ustar archive");
    const name = field(header, 0, 100);
    const prefix = field(header, 345, 155);
    const typeflag = String.fromCharCode(header[156] ?? 0);
    const type =
      typeflag === "0" || typeflag === "\0" ? "file" : typeflag === "5" ? "directory" : null;
    const fullName = prefix === "" ? name : `${prefix}/${name}`;
    if (type === null) throw new Error(`tar: ${fullName}: unsupported entry type "${typeflag}"`);
    const path = type === "directory" ? fullName.replace(/\/$/, "") : fullName;
    if (!isSafeRelativePath(path)) throw new Error(`tar: unsafe path "${fullName}"`);
    if (seen.has(path)) throw new Error(`tar: ${path} appears twice`);
    seen.add(path);
    const size = octal(header, 124, 12, "size");
    if (type === "directory" && size !== 0) throw new Error(`tar: directory ${path} has data`);
    const end = offset + BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    if (end > archive.length) throw new Error(`tar: ${path} is truncated`);
    entries.push({
      path,
      type,
      data: archive.subarray(offset + BLOCK, offset + BLOCK + size),
      raw: archive.subarray(offset, end),
    });
    offset = end;
  }
  return entries;
}

/** Joins raw entries, as returned by readTar, into a new archive. */
export function joinTar(entries: Iterable<TarEntry>): Uint8Array {
  const parts = [...entries].map((entry) => entry.raw);
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 2 * BLOCK));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function header(path: string, type: "file" | "directory", size: number): Uint8Array {
  const block = new Uint8Array(BLOCK);
  const put = (offset: number, length: number, text: string): void => {
    const bytes = encoder.encode(text);
    if (bytes.length > length) throw new Error(`tar: ${path}: field too long`);
    block.set(bytes, offset);
  };
  const putOctal = (offset: number, length: number, value: number): void => {
    put(offset, length, `${value.toString(8).padStart(length - 1, "0")}\0`);
  };
  const name = type === "directory" ? `${path}/` : path;
  if (encoder.encode(name).length > 100)
    throw new Error(`tar: ${path}: path longer than 100 bytes`);
  put(0, 100, name);
  putOctal(100, 8, type === "directory" ? 0o755 : 0o644);
  putOctal(108, 8, 0); // uid
  putOctal(116, 8, 0); // gid
  putOctal(124, 12, size);
  putOctal(136, 12, 0); // mtime: fixed, so the same files give the same bytes
  put(156, 1, type === "directory" ? "5" : "0");
  put(257, 6, "ustar\0");
  put(263, 2, "00");
  put(148, 8, `${checksum(block).toString(8).padStart(6, "0")}\0 `);
  return block;
}

/**
 * Writes a deterministic archive: entries sorted by path, each directory
 * before its contents, zero timestamps and owners, modes 644 and 755.
 */
export function writeTar(files: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const directories = new Set<string>();
  for (const path of files.keys()) {
    if (!isSafeRelativePath(path)) throw new Error(`tar: unsafe path "${path}"`);
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) directories.add(parts.slice(0, i).join("/"));
  }
  for (const directory of directories) {
    if (files.has(directory)) throw new Error(`tar: ${directory} is both a file and a directory`);
  }
  const paths = [...directories, ...files.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const blocks: Uint8Array[] = [];
  for (const path of paths) {
    const data = files.get(path);
    if (data === undefined) {
      blocks.push(header(path, "directory", 0));
    } else {
      blocks.push(header(path, "file", data.length));
      const padded = new Uint8Array(Math.ceil(data.length / BLOCK) * BLOCK);
      padded.set(data);
      blocks.push(padded);
    }
  }
  blocks.push(new Uint8Array(2 * BLOCK));
  const out = new Uint8Array(blocks.reduce((total, block) => total + block.length, 0));
  let offset = 0;
  for (const block of blocks) {
    out.set(block, offset);
    offset += block.length;
  }
  return out;
}
