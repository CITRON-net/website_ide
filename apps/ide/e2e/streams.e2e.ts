/**
 * WEB-07 acceptance: a sample program consumes the standard input typed in
 * the page and its standard output and error are shown apart, each kept up
 * to its limit, as the program writes them.
 *
 * Also: output appears while the program runs and stays after Stop, an input
 * over its limit is refused before anything starts, and the page stays
 * usable while a program floods its output.
 *
 * The tests run against the production build, with its Content Security Policy.
 */
import { DEFAULT_STREAM_LIMITS } from "@klisson/browser-runtime";
import { fixture } from "@klisson/browser-runtime/fixtures";
import { expect, test, type Page } from "@playwright/test";
import {
  FINISHED,
  FIRST_RUN,
  longestPause,
  openIde,
  output,
  outputSegments,
  run,
  RUNNER_WORKER,
  status,
  stdinBox,
  text,
  watchMainThread,
} from "./ide.ts";

const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

/** Everything one stream showed, joined. */
const streamText = async (page: Page, stream: "stdout" | "stderr"): Promise<string> =>
  (await outputSegments(page))
    .filter((segment) => segment.stream === stream)
    .map((segment) => segment.text)
    .join("");

const cutNotices = (page: Page) => page.locator("p.cut");

/** Same limit as the WEB-06 tests: what a person would notice as a frozen page. */
const MAX_MAIN_THREAD_PAUSE_MS = 250;

/**
 * 3 MB on standard output, 300,000 lines of 10 bytes, as fast as the program
 * can write them, then one line on standard error.
 */
const FLOOD = `#include <stdio.h>

int main(void) {
    for (int i = 0; i < 300000; i++) {
        printf("%09d\\n", i);
    }
    fputs("finished writing\\n", stderr);
    return 0;
}
`;

test("the standard input sample reads the input typed in the page and shows both streams apart", async ({
  page,
}) => {
  const { source, stdin, expected } = fixture("c17-stdin-sum");
  const { errors } = await openIde(page);

  await stdinBox(page).fill(decode(stdin));
  await run(page, decode(source));
  await expect(status(page)).toHaveText(
    `Finished with exit code ${String(expected.exitCode)}`,
    FIRST_RUN,
  );

  // Each stream shows exactly what the program wrote to it...
  expect(await streamText(page, "stdout")).toBe(expected.stdout);
  expect(await streamText(page, "stderr")).toBe(expected.stderr);
  // ...in the order it was written: lines 1 and 2, the complaint about line 3, then the rest.
  expect(await outputSegments(page)).toEqual([
    { stream: "stdout", text: "1: 12\n2: 30\n" },
    { stream: "stderr", text: 'line 3: not a whole number: "forty"\n' },
    { stream: "stdout", text: "4: -2\nSum of 3 numbers: 40\n" },
  ]);
  await expect(cutNotices(page)).toHaveCount(0);

  // The input is kept for the next run, which gives the same result.
  await expect(stdinBox(page)).toHaveValue(decode(stdin));
  await stdinBox(page).fill("5\n");
  await run(page);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
  expect(await outputSegments(page)).toEqual([
    { stream: "stdout", text: "1: 5\nSum of 1 numbers: 5\n" },
  ]);
  expect(errors).toEqual([]);
});

test("each output stream is kept up to its limit and the page says what was cut", async ({
  page,
}) => {
  const { errors } = await openIde(page);

  await run(page, FLOOD);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);

  const limit = DEFAULT_STREAM_LIMITS.stdout;
  const stdout = await streamText(page, "stdout");
  // The first 1 MiB exactly: lines 0, 1, 2... cut in the middle of a line.
  expect(stdout.length).toBe(limit);
  expect(stdout.startsWith("000000000\n000000001\n")).toBe(true);
  // 104,857 whole lines, then the first 6 bytes of line 104857.
  expect(stdout.endsWith("000104856\n000104")).toBe(true);
  // Standard error has its own limit, so the program's last line is still shown.
  expect(await streamText(page, "stderr")).toBe("finished writing\n");
  // 3,000,000 bytes written, 1,048,576 kept: 1,951,424 not kept.
  await expect(cutNotices(page)).toHaveText([
    "Standard output reached its limit: the first 1.0 MB are shown, the remaining 2.0 MB were not kept.",
  ]);
  expect(errors).toEqual([]);
});

test("output appears while the program runs and stays after Stop", async ({ page }) => {
  const { errors, workers } = await openIde(page);
  const program = `#include <stdio.h>

int main(void) {
    volatile unsigned long turns = 0;
    puts("started, now looping for ever");
    fputs("a warning on stderr\\n", stderr);
    for (;;) {
        turns++;
    }
}
`;

  await run(page, program);
  // The program never ends, so this output can only have come while it ran.
  await expect(output(page)).toHaveText(
    "started, now looping for ever\na warning on stderr\n",
    FIRST_RUN,
  );
  await expect(status(page)).toHaveText("Running");

  await page.getByRole("button", { name: "Stop" }).click();
  await expect(status(page)).toHaveText(
    "Stopped the program before it finished. Press Run to start again.",
  );
  expect(await outputSegments(page)).toEqual([
    { stream: "stdout", text: "started, now looping for ever\n" },
    { stream: "stderr", text: "a warning on stderr\n" },
  ]);
  const runner = workers.filter((worker) => RUNNER_WORKER.test(worker.path));
  await expect.poll(() => runner.map((worker) => worker.closed)).toEqual([true]);
  expect(errors).toEqual([]);
});

test("an input over its limit is refused before anything starts", async ({ page }) => {
  const { requests, workers, errors } = await openIde(page);
  const limit = DEFAULT_STREAM_LIMITS.stdin;

  // One byte over the limit, counted in UTF-8: "é" is two bytes.
  await stdinBox(page).fill(`${"x".repeat(limit - 1)}é`);
  await run(page);

  await expect(status(page)).toHaveText(
    "The standard input is 1.0 MB, more than the 1.0 MB limit. Shorten it and press Run again.",
  );
  expect(workers).toEqual([]);
  expect(requests.filter((path) => path.startsWith("/toolchain/"))).toEqual([]);
  // Nothing was lost: the input is still there to shorten.
  expect((await stdinBox(page).inputValue()).length).toBe(limit);

  // Exactly at the limit, it runs.
  await stdinBox(page).fill("x".repeat(limit));
  await run(page);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
  expect(errors).toEqual([]);
});

test("the page stays usable while a program floods its output", async ({ page }, testInfo) => {
  await watchMainThread(page);
  const { errors } = await openIde(page);
  // Load the compiler first, so the measurement covers only the flood.
  await run(page);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);

  await longestPause(page);
  const started = Date.now();
  await run(page, FLOOD);
  await expect(status(page)).toHaveText(FINISHED, { timeout: 60_000 });
  const pause = await longestPause(page);
  const summary = { runMs: Date.now() - started, longestMainThreadPauseMs: Math.round(pause) };
  await testInfo.attach("flood responsiveness", {
    body: JSON.stringify(summary, null, 2),
    contentType: "application/json",
  });
  console.log(`[${testInfo.project.name}] flood ${JSON.stringify(summary)}`);

  expect(pause).toBeLessThan(MAX_MAIN_THREAD_PAUSE_MS);
  expect((await text(output(page))).length).toBe(
    DEFAULT_STREAM_LIMITS.stdout + "finished writing\n".length,
  );
  expect(errors).toEqual([]);
});
