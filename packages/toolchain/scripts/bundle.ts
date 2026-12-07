/**
 * `pnpm bundle`: builds the C toolchain bundle in dist/bundle/<id>/ and checks
 * that its manifest is the one src/pinned.ts pins.
 *
 *   manifest.json      sizes and SHA-256 of every file below (src/manifest.ts)
 *   llvm.core*.wasm    Clang and LLD, unchanged from @yowasp/clang
 *   sysroot-c.tar      @yowasp/clang's headers and libraries without C++ (sysroot.ts)
 *   c23-compat.tar     the C23 compatibility overlay (packages/c23-compat)
 *   NOTICES.txt        licences of everything above (notices/)
 *
 * `pnpm bundle --update-pin` rewrites src/pinned.ts instead of failing when the
 * content changed. Building the same inputs always gives the same bytes.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import {
  BUNDLE_FORMAT,
  BUNDLE_FORMAT_VERSION,
  parseManifest,
  type BundleFile,
  type BundleManifest,
  type BundleOverlay,
  type FileRole,
} from "../src/manifest.ts";
import { writeTar } from "../src/tar.ts";
import { splitSysroot } from "./sysroot.ts";

const PACKAGE_ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUT = join(PACKAGE_ROOT, "dist", "bundle");
const PINNED = join(PACKAGE_ROOT, "src", "pinned.ts");

/** Download budget of the C package (docs/architecture.md, "First targets"). */
export const C_BUDGET_GZIP_BYTES = 30_000_000;

/**
 * The C library inside each supported @yowasp/clang build. An upgrade must add
 * its entry after checking the revision (WEB-01 README, "Versions").
 */
const LIBC_BY_YOWASP: Readonly<Record<string, string>> = {
  "21.1.4-3": "wasi-libc 93bd1f6048b163ca9b12336a4758a6f5c11c908c",
};

/** The compiler's WebAssembly modules, as @yowasp/clang 21 names them. */
const COMPILER_FILES = ["llvm.core.wasm", "llvm.core2.wasm", "llvm.core3.wasm", "llvm.core4.wasm"];

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

function fail(message: string): never {
  console.error(`bundle: ${message}`);
  process.exit(1);
}

function yowasp(): { version: string; gen: string } {
  const gen = dirname(fileURLToPath(import.meta.resolve("@yowasp/clang")));
  const pkg = JSON.parse(readFileSync(join(gen, "..", "package.json"), "utf8")) as {
    version: string;
  };
  return { version: pkg.version, gen };
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

/** The built C23 overlay, checked against its own manifest and the compiler version. */
function c23Overlay(runtime: string): {
  archive: Uint8Array;
  overlay: BundleOverlay;
  clang: string;
} {
  const dist = join(PACKAGE_ROOT, "node_modules", "@klisson", "c23-compat", "dist");
  if (!existsSync(join(dist, "manifest.json"))) {
    fail("packages/c23-compat is not built: run `pnpm --filter @klisson/c23-compat build` first.");
  }
  const manifest = JSON.parse(readFileSync(join(dist, "manifest.json"), "utf8")) as {
    toolchain: string;
    clang: string;
    standards: string[];
    compileFlags: string[];
    linkInputs: string[];
    files: Record<string, string>;
  };
  if (manifest.toolchain !== runtime) {
    fail(`the C23 overlay was built for ${manifest.toolchain}, not ${runtime}. Rebuild it.`);
  }
  const files = new Map<string, Uint8Array>();
  for (const path of walk(join(dist, "c23-compat"))) {
    const name = relative(dist, path).split("\\").join("/");
    const bytes = readFileSync(path);
    if (manifest.files[name] !== sha256(bytes))
      fail(`${name} does not match the C23 overlay manifest.`);
    files.set(name, new Uint8Array(bytes));
  }
  const missing = Object.keys(manifest.files).filter((name) => !files.has(name));
  if (missing.length > 0) fail(`the C23 overlay is missing ${missing.join(", ")}.`);
  return {
    archive: writeTar(files),
    clang: manifest.clang,
    overlay: {
      name: "c23-compat",
      file: "c23-compat.tar",
      standards: manifest.standards,
      compileFlags: manifest.compileFlags,
      linkInputs: manifest.linkInputs,
      files: manifest.files,
    },
  };
}

interface NoticeSource {
  file: string;
  component: string;
  license: string;
  source: string;
  sha256: string;
}

function notices(): Uint8Array {
  const dir = join(PACKAGE_ROOT, "notices");
  const { notices: sources } = JSON.parse(readFileSync(join(dir, "sources.json"), "utf8")) as {
    notices: NoticeSource[];
  };
  const listed = new Set(sources.map((notice) => notice.file));
  const unlisted = readdirSync(dir).filter((name) => name !== "sources.json" && !listed.has(name));
  if (unlisted.length > 0)
    fail(`notices/ has files sources.json does not list: ${unlisted.join(", ")}`);
  const c23License = readFileSync(
    join(PACKAGE_ROOT, "node_modules", "@klisson", "c23-compat", "units", "LICENSE"),
    "utf8",
  );
  const rule = "=".repeat(78);
  const parts = [
    "Klisson C toolchain bundle: third-party notices",
    "",
    "This bundle redistributes the software below. Each part keeps its own licence.",
    "Programs compiled with it contain parts of wasi-libc and compiler-rt.",
  ];
  for (const notice of sources) {
    const text = readFileSync(join(dir, notice.file));
    if (sha256(text) !== notice.sha256) fail(`notices/${notice.file} differs from sources.json.`);
    parts.push(
      "",
      rule,
      `Component: ${notice.component}`,
      `Licence:   ${notice.license}`,
      `Source:    ${notice.source}`,
      rule,
      "",
      text.toString("utf8").trimEnd(),
    );
  }
  parts.push(
    "",
    rule,
    "Component: Klisson C23 compatibility runtime (c23-compat.tar), linked into C23 programs",
    "Licence:   MIT-0",
    "Source:    https://github.com/Klisson-net/website_ide/tree/main/packages/c23-compat/units",
    rule,
    "",
    c23License.trimEnd(),
    "",
  );
  return new TextEncoder().encode(parts.join("\n"));
}

function pinnedSource(manifest: BundleManifest, manifestSha256: string): string {
  return [
    "// Generated by `pnpm --filter @klisson/toolchain bundle --update-pin`. Do not edit.",
    "export const PINNED_C_BUNDLE = {",
    `  id: "${manifest.id}",`,
    `  manifestSha256: "${manifestSha256}",`,
    `  runtime: "${manifest.compiler.runtime}",`,
    "} as const;",
    "",
  ].join("\n");
}

const { version, gen } = yowasp();
const runtime = `@yowasp/clang ${version}`;
const libc = LIBC_BY_YOWASP[version] ?? fail(`no recorded C library for ${runtime}.`);
const c23 = c23Overlay(runtime);
const sysroot = splitSysroot(new Uint8Array(readFileSync(join(gen, "llvm-resources.tar"))));

const contents: [string, FileRole, Uint8Array][] = [
  ...COMPILER_FILES.map((name): [string, FileRole, Uint8Array] => [
    name,
    "compiler",
    new Uint8Array(readFileSync(join(gen, name))),
  ]),
  ["sysroot-c.tar", "sysroot", sysroot.c],
  ["c23-compat.tar", "overlay", c23.archive],
  ["NOTICES.txt", "notices", notices()],
];
const files: BundleFile[] = contents.map(([name, role, bytes]) => ({
  name,
  role,
  size: bytes.length,
  sha256: sha256(bytes),
}));
const contentId = sha256(
  new TextEncoder().encode(files.map((f) => `${f.name} ${f.sha256}\n`).join("")),
);
const manifest: BundleManifest = {
  format: BUNDLE_FORMAT,
  formatVersion: BUNDLE_FORMAT_VERSION,
  id: `c-yowasp-clang-${version}-${contentId.slice(0, 12)}`,
  language: "c",
  target: "wasm32-wasip1",
  compiler: { runtime, version: c23.clang },
  libc,
  files,
  overlays: [c23.overlay],
};
const manifestBytes = new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`);
parseManifest(JSON.parse(new TextDecoder().decode(manifestBytes))); // the loader must accept it
const manifestSha256 = sha256(manifestBytes);

rmSync(OUT, { recursive: true, force: true });
const folder = join(OUT, manifest.id);
mkdirSync(folder, { recursive: true });
for (const [name, , bytes] of contents) writeFileSync(join(folder, name), bytes);
writeFileSync(join(folder, "manifest.json"), manifestBytes);

const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;
let gzipTotal = 0;
console.log(`Bundle ${manifest.id} (manifest SHA-256 ${manifestSha256})`);
for (const [name, , bytes] of contents) {
  const gzip = gzipSync(bytes, { level: 9 }).length;
  gzipTotal += gzip;
  console.log(`  ${name.padEnd(16)} ${mb(bytes.length).padStart(9)}  gzip ${mb(gzip).padStart(8)}`);
}
console.log(
  `  C sysroot: ${String(sysroot.kept.length)} of ${String(sysroot.kept.length + sysroot.removed.length)} upstream entries; ${String(sysroot.removed.length)} C++-only entries left out`,
);
console.log(`  Total gzip ${mb(gzipTotal)} (budget ${mb(C_BUDGET_GZIP_BYTES)})`);
if (gzipTotal > C_BUDGET_GZIP_BYTES) fail("the C bundle is over its download budget.");

const expected = pinnedSource(manifest, manifestSha256);
if (process.argv.includes("--update-pin")) {
  writeFileSync(PINNED, expected);
  console.log("Updated src/pinned.ts.");
} else if (readFileSync(PINNED, "utf8") !== expected) {
  fail(
    "the bundle differs from the one src/pinned.ts pins. If the change is intended, run " +
      "`pnpm --filter @klisson/toolchain bundle --update-pin` and commit src/pinned.ts.",
  );
}
