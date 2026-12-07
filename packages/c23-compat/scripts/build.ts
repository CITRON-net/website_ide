/**
 * `pnpm build`: writes the overlay to dist/ for the runtime to bundle.
 *
 *   dist/manifest.json   toolchain, standards, flags, units and SHA-256 of every file
 *   dist/c23-compat/...  the files, at the paths the manifest's flags use
 *
 * The runtime places dist/c23-compat in the compiler's working directory and,
 * for the standards the manifest lists, adds `compileFlags` to every compile
 * step and `linkInputs` before the C library on the link step.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildOverlay } from "./overlay.ts";
import { PACKAGE_ROOT, loadUnits } from "./units.ts";

const dist = join(PACKAGE_ROOT, "dist");
const overlay = await buildOverlay(loadUnits());
rmSync(dist, { recursive: true, force: true });
for (const [path, bytes] of overlay.files) {
  const target = join(dist, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
}
writeFileSync(join(dist, "manifest.json"), `${JSON.stringify(overlay.manifest, null, 2)}\n`);
console.log(
  `Wrote ${String(overlay.files.size)} files and manifest.json to dist/ (${overlay.manifest.clang}).`,
);
