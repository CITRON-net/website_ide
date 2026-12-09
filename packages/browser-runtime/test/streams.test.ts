// The stream pieces on their own: limits, the output capture and the input
// file descriptor, without a program.
import { wasi, type Fd } from "@bjorn3/browser_wasi_shim";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_STREAM_LIMITS,
  InputFd,
  isCut,
  MAX_STREAM_LIMIT,
  NO_OUTPUT,
  OutputCapture,
  streamLimits,
  type OutputChunk,
  type StreamCounts,
} from "../src/streams.ts";
import { bytes } from "./helpers.ts";

const text = (chunk: OutputChunk | null): string | null =>
  chunk && `${chunk.stream}:${new TextDecoder().decode(chunk.bytes)}`;

describe("streamLimits", () => {
  it("defaults to 1 MiB for each stream", () => {
    expect(streamLimits()).toEqual({ stdin: 1048576, stdout: 1048576, stderr: 1048576 });
    expect(DEFAULT_STREAM_LIMITS).toEqual(streamLimits());
  });

  it("overrides only the limits given, and the result cannot be changed", () => {
    const limits = streamLimits({ stdout: 0, stderr: MAX_STREAM_LIMIT });

    expect(limits).toEqual({ stdin: 1048576, stdout: 0, stderr: 64 * 1048576 });
    expect(Object.isFrozen(limits)).toBe(true);
    expect(Object.isFrozen(DEFAULT_STREAM_LIMITS)).toBe(true);
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_STREAM_LIMIT + 1, "10"])(
    "refuses %s",
    (value) => {
      expect(() => streamLimits({ stdin: value as number })).toThrow(RangeError);
    },
  );
});

describe("OutputCapture", () => {
  /** Writes `pieces` through the capture's file descriptors, as a program would. */
  function capture(stdout: number, stderr: number, pieces: [1 | 2, string][]) {
    const seen: [string | null, StreamCounts][] = [];
    const output = new OutputCapture({ stdin: 0, stdout, stderr }, (chunk, counts) =>
      seen.push([text(chunk), counts]),
    );
    const fds = { 1: output.fd("stdout"), 2: output.fd("stderr") };
    for (const [fd, piece] of pieces) {
      expect(fds[fd].fd_write(bytes(piece))).toEqual({
        ret: wasi.ERRNO_SUCCESS,
        nwritten: bytes(piece).length,
      });
    }
    return { output, seen };
  }

  it("keeps both streams apart, in the order written", () => {
    const { output } = capture(100, 100, [
      [1, "a"],
      [2, "b"],
      [1, "c"],
    ]);

    expect(output.chunks.map(text)).toEqual(["stdout:a", "stderr:b", "stdout:c"]);
    expect(output.counts).toEqual({
      stdout: { written: 2, kept: 2 },
      stderr: { written: 1, kept: 1 },
    });
  });

  it("cuts the write that crosses the limit, then counts and drops the rest", () => {
    const { output, seen } = capture(5, 100, [
      [1, "abc"],
      [1, "defg"],
      [1, "hi"],
      [2, "still kept"],
    ]);

    expect(seen.map(([chunk]) => chunk)).toEqual([
      "stdout:abc",
      "stdout:de",
      null,
      "stderr:still kept",
    ]);
    expect(output.counts).toEqual({
      stdout: { written: 9, kept: 5 },
      stderr: { written: 10, kept: 10 },
    });
    expect(isCut(output.counts, "stdout")).toBe(true);
    expect(isCut(output.counts, "stderr")).toBe(false);
  });

  it("keeps nothing with a limit of 0, but still counts", () => {
    const { output } = capture(0, 0, [
      [1, "x"],
      [2, "yy"],
    ]);

    expect(output.chunks).toEqual([]);
    expect(output.counts).toEqual({
      stdout: { written: 1, kept: 0 },
      stderr: { written: 2, kept: 0 },
    });
  });

  it("ignores empty writes", () => {
    const { output, seen } = capture(10, 10, [[1, ""]]);

    expect(seen).toEqual([]);
    expect(output.counts).toBe(NO_OUTPUT);
  });

  it("presents each stream as a write-only character device", () => {
    const fd = new OutputCapture(DEFAULT_STREAM_LIMITS).fd("stdout");

    const { ret, fdstat } = fd.fd_fdstat_get();
    expect(ret).toBe(wasi.ERRNO_SUCCESS);
    expect(fdstat?.fs_filetype).toBe(wasi.FILETYPE_CHARACTER_DEVICE);
    expect(fdstat?.fs_rights_base).toBe(BigInt(wasi.RIGHTS_FD_WRITE));
    expect(fd.fd_read(1).ret).toBe(wasi.ERRNO_BADF);
    expect(fd.fd_seek(0n, wasi.WHENCE_SET).ret).toBe(wasi.ERRNO_SPIPE);
  });
});

describe("InputFd", () => {
  it("returns as many bytes as asked for, then end of file", () => {
    const input = new InputFd(bytes("hello"));

    expect(text({ stream: "stdout", bytes: input.fd_read(2).data })).toBe("stdout:he");
    expect(text({ stream: "stdout", bytes: input.fd_read(10).data })).toBe("stdout:llo");
    expect(input.fd_read(10)).toEqual({ ret: wasi.ERRNO_SUCCESS, data: new Uint8Array(0) });
    expect(input.consumed).toBe(5);
  });

  it("hands out copies, so the program cannot change the input it was given", () => {
    const given = bytes("abc");
    const input = new InputFd(given);

    input.fd_read(3).data.fill(0);

    expect(given).toEqual(bytes("abc"));
  });

  it("can only be read: a read-only character device that refuses writes and seeks", () => {
    const created = new InputFd(bytes("abc"));
    // As the WASI host sees it: any file descriptor.
    const input: Fd = created;

    const { fdstat } = input.fd_fdstat_get();
    expect(fdstat?.fs_filetype).toBe(wasi.FILETYPE_CHARACTER_DEVICE);
    expect(fdstat?.fs_rights_base).toBe(BigInt(wasi.RIGHTS_FD_READ));
    expect(input.fd_write(bytes("x"))).toEqual({ ret: wasi.ERRNO_BADF, nwritten: 0 });
    expect(input.fd_seek(0n, wasi.WHENCE_SET).ret).toBe(wasi.ERRNO_SPIPE);
    expect(created.consumed).toBe(0);
  });
});
