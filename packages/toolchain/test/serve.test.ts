// toolchainBundle(): an app serves and ships the pinned bundle, and nothing else.
import { mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  copyBundleFiles,
  pinnedBundleFiles,
  serveBundleFiles,
  type BundleResponse,
} from "../vite-plugin.ts";
import { fakeBundle, type FakeBundle } from "./helpers.ts";

let bundle: FakeBundle;
let root: string;
let folder: string;

beforeEach(() => {
  bundle = fakeBundle();
  root = mkdtempSync(join(tmpdir(), "klisson-serve-"));
  folder = join(root, bundle.manifest.id);
  mkdirSync(folder);
  writeFileSync(join(folder, "manifest.json"), bundle.manifestBytes);
  for (const [name, bytes] of bundle.files) writeFileSync(join(folder, name), bytes);
  // A stray file next to the bundle's files must never be served or copied.
  writeFileSync(join(folder, "secret.txt"), "not part of the bundle");
});

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
  passedOn: boolean;
}

function request(url: string, pin = bundle.pin): Answer {
  const answer: Answer = { status: 200, headers: {}, body: Buffer.alloc(0), passedOn: false };
  const response: BundleResponse = {
    set statusCode(value: number) {
      answer.status = value;
    },
    setHeader(name: string, value: string) {
      answer.headers[name] = value;
    },
    end(body?: Uint8Array | string) {
      answer.body = Buffer.from(body ?? "");
    },
  };
  const prefix = `/toolchain/${bundle.manifest.id}/`;
  serveBundleFiles(prefix, folder, pin)({ url }, response, () => {
    answer.passedOn = true;
  });
  return answer;
}

describe("pinnedBundleFiles", () => {
  it("lists the manifest and the files it names", () => {
    expect(pinnedBundleFiles(folder, bundle.pin)).toEqual([
      "manifest.json",
      ...bundle.manifest.files.map((file) => file.name),
    ]);
  });

  it("refuses a bundle whose manifest is not the pinned one", () => {
    const otherPin = { ...bundle.pin, manifestSha256: "0".repeat(64) };
    expect(() => pinnedBundleFiles(folder, otherPin)).toThrow("is not the pinned manifest");
  });

  it("explains how to build a missing bundle", () => {
    const missing = { ...bundle.pin, id: "c-not-built-000000000000" };
    expect(() => pinnedBundleFiles(join(root, missing.id), missing)).toThrow(
      "pnpm --filter @klisson/toolchain bundle",
    );
  });
});

describe("serveBundleFiles (dev server)", () => {
  const id = (): string => bundle.manifest.id;

  it("serves a bundle file with its type and length", () => {
    const answer = request(`/toolchain/${id()}/sysroot-c.tar`);
    const bytes = bundle.files.get("sysroot-c.tar") ?? new Uint8Array();

    expect(answer).toMatchObject({ status: 200, passedOn: false });
    expect(answer.headers).toEqual({
      "content-type": "application/x-tar",
      "content-length": String(bytes.length),
    });
    expect(new Uint8Array(answer.body)).toEqual(bytes);
    expect(request(`/toolchain/${id()}/manifest.json`).headers["content-type"]).toBe(
      "application/json",
    );
    expect(request(`/toolchain/${id()}/llvm.core.wasm?v=1`).headers["content-type"]).toBe(
      "application/wasm",
    );
  });

  it("answers 404 for anything the manifest does not list", () => {
    for (const name of ["secret.txt", "../manifest.json", "%2e%2e/secret.txt", "", "sub/x"]) {
      expect(request(`/toolchain/${id()}/${name}`), name).toMatchObject({
        status: 404,
        passedOn: false,
      });
    }
  });

  it("answers 404 with the reason when the built bundle is not the pinned one", () => {
    const answer = request(`/toolchain/${id()}/manifest.json`, {
      ...bundle.pin,
      manifestSha256: "0".repeat(64),
    });

    expect(answer.status).toBe(404);
    expect(answer.body.toString()).toContain("is not the pinned manifest");
  });

  it("passes every other request on", () => {
    expect(request("/")).toMatchObject({ passedOn: true });
    expect(request("/toolchain/c-other-bundle-0000/manifest.json")).toMatchObject({
      passedOn: true,
    });
  });
});

describe("copyBundleFiles (build)", () => {
  it("copies exactly the pinned bundle's files, byte for byte", () => {
    const target = join(root, "out", "toolchain", bundle.manifest.id);

    copyBundleFiles(folder, bundle.pin, target);

    const expected = ["manifest.json", ...bundle.files.keys()].sort();
    expect(readdirSync(target).sort()).toEqual(expected);
    expect(new Uint8Array(readFileSync(join(target, "manifest.json")))).toEqual(
      bundle.manifestBytes,
    );
    for (const [name, bytes] of bundle.files) {
      expect(new Uint8Array(readFileSync(join(target, name))), name).toEqual(bytes);
    }
  });

  it("fails the build when the bundle is not the pinned one", () => {
    const otherPin = { ...bundle.pin, manifestSha256: "0".repeat(64) };
    expect(() => copyBundleFiles(folder, otherPin, join(root, "out"))).toThrow(
      "is not the pinned manifest",
    );
  });
});
