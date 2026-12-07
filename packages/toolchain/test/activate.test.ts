import { describe, expect, it } from "vitest";
import {
  createToolchainFetch,
  overlayFiles,
  overlaysFor,
  TOOLCHAIN_SCHEME,
} from "../src/activate.ts";
import { writeTar } from "../src/tar.ts";
import type { VerifiedBundle } from "../src/verify.ts";
import { fakeBundle, sha256 } from "./helpers.ts";

const fake = fakeBundle();
const verified: VerifiedBundle = { manifest: fake.manifest, files: fake.files };

describe("createToolchainFetch", () => {
  const fetchAsset = createToolchainFetch(verified);

  it("serves compiler modules and the sysroot under the names the toolchain uses", async () => {
    const wasm = await fetchAsset(`${TOOLCHAIN_SCHEME}/llvm.core.wasm`);
    expect(wasm.headers.get("content-type")).toBe("application/wasm");
    expect(new Uint8Array(await wasm.arrayBuffer())).toEqual(fake.files.get("llvm.core.wasm"));
    const sysroot = await fetchAsset(new URL(`${TOOLCHAIN_SCHEME}/llvm-resources.tar`));
    expect(new Uint8Array(await sysroot.arrayBuffer())).toEqual(fake.files.get("sysroot-c.tar"));
  });

  it("refuses every other request", async () => {
    for (const url of [
      "https://cdn.test/llvm.core.wasm",
      `${TOOLCHAIN_SCHEME}/sysroot-c.tar`,
      `${TOOLCHAIN_SCHEME}/NOTICES.txt`,
      `${TOOLCHAIN_SCHEME}/c23-compat.tar`,
      `${TOOLCHAIN_SCHEME}/llvm.core9.wasm`,
    ]) {
      await expect(fetchAsset(url), url).rejects.toThrow("The compiler worker may not fetch");
    }
  });
});

describe("overlayFiles", () => {
  it("returns the overlay's files after checking each one", async () => {
    const files = await overlayFiles(verified, "c23-compat");
    expect([...files.keys()]).toEqual(["c23-compat/include/stdbit.h"]);
    expect(overlaysFor(fake.manifest, "c23").map((o) => o.name)).toEqual(["c23-compat"]);
    expect(overlaysFor(fake.manifest, "c17")).toEqual([]);
  });

  it("refuses an archive with changed, extra or missing files", async () => {
    const withArchive = (archive: Uint8Array): VerifiedBundle => ({
      manifest: fake.manifest,
      files: new Map([...fake.files, ["c23-compat.tar", archive]]),
    });
    const header = new TextEncoder().encode("int stdc_answer(void);\n");
    const changed = writeTar(new Map([["c23-compat/include/stdbit.h", new Uint8Array(3)]]));
    await expect(overlayFiles(withArchive(changed), "c23-compat")).rejects.toThrow("differs");
    const extra = writeTar(
      new Map([
        ["c23-compat/include/stdbit.h", header],
        ["c23-compat/include/extra.h", header],
      ]),
    );
    await expect(overlayFiles(withArchive(extra), "c23-compat")).rejects.toThrow("unexpected file");
    await expect(overlayFiles(withArchive(writeTar(new Map())), "c23-compat")).rejects.toThrow(
      "missing",
    );
    expect(sha256(header)).toBe(fake.manifest.overlays[0]?.files["c23-compat/include/stdbit.h"]);
    await expect(overlayFiles(verified, "other")).rejects.toThrow("no overlay named other");
  });
});
