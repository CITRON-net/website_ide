/**
 * WEB-06 acceptance: the editor stays usable while the compiler downloads,
 * starts and compiles and while a program runs, and Stop ends the busy worker,
 * so its memory is released, without touching the source.
 *
 * "Usable" is measured, not assumed: while a run is busy the test types into
 * the editor and records, for each key, how long the browser took to handle
 * it, and the page records the longest pause of its main thread. Every typed
 * character must arrive, in order, and the pauses must stay well below what a
 * person notices as a frozen page.
 *
 * Whether a worker has ended is what the browser reports to Playwright: a
 * terminated worker's thread and memory are gone.
 */
import { fixture } from "@klisson/browser-runtime/fixtures";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import {
  BUNDLE_FILES,
  COMPILER_WORKER,
  editor,
  FINISHED,
  FIRST_RUN,
  folder,
  LATER_RUN,
  openIde,
  output,
  type PageWorker,
  run,
  RUNNER_WORKER,
  status,
  statusLog,
  text,
} from "./ide.ts";

const HELLO = new TextDecoder().decode(fixture("c17-hello").source);

/** A program that never ends on its own. */
const NEVER_ENDS = `#include <stdio.h>

int main(void) {
    volatile unsigned long turns = 0;
    puts("spinning");
    for (;;) {
        turns++;
    }
}
`;

/**
 * Valid C17 that takes clang several seconds to compile: three arrays of a
 * million zeros, written by the preprocessor. In Node.js the same compiler
 * needs about 8 s for it.
 */
const SLOW_TO_COMPILE = `#define E 0,
#define T(x) x x x x x x x x x x
static const int a[] = { T(T(T(T(T(T(E)))))) };
static const int b[] = { T(T(T(T(T(T(E)))))) };
static const int c[] = { T(T(T(T(T(T(E)))))) };

int main(void) {
    return a[1] + b[2] + c[3];
}
`;

/**
 * Limits for "usable". A person notices a pause of about 100 ms when typing.
 * The page's main thread is the measure that matters: if the compiler or a
 * program ran on it, it would freeze for seconds. A key's time is measured
 * from the test, so it also includes the browser's automation protocol and
 * the load of a shared CI machine: its limits only catch a key that is stuck.
 */
const MAX_MAIN_THREAD_PAUSE_MS = 250;
const MAX_MEDIAN_KEY_MS = 100;
const MAX_KEY_MS = 1_000;

const STOPPED_RUNNING = "Stopped the program before it finished. Press Run to start again.";
const STOPPED_COMPILING = "Stopped while compiling main.c. Press Run to start again.";
const STOPPED_LOADING = "Stopped while loading the C compiler. Press Run to start again.";

/**
 * Records, from the first paint, the longest pause of the page's main
 * thread: a timer asks to run every 10 ms, and any longer gap means the
 * thread was busy.
 */
async function watchMainThread(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = { last: performance.now(), longest: 0 };
    (window as unknown as { mainThread: typeof state }).mainThread = state;
    setInterval(() => {
      const now = performance.now();
      state.longest = Math.max(state.longest, now - state.last - 10);
      state.last = now;
    }, 10);
  });
}

/** Starts a new measurement and returns the longest pause since the last one. */
const longestPause = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const state = (window as unknown as { mainThread: { last: number; longest: number } })
      .mainThread;
    const longest = state.longest;
    state.longest = 0;
    return longest;
  });

interface Typing {
  /** What was typed, one letter per key. */
  readonly typed: string;
  /** For each key, how long the browser took to take it, in ms. */
  readonly keyMs: number[];
  /** The longest pause of the page's main thread meanwhile, in ms. */
  readonly longestPauseMs: number;
}

/**
 * Types letters at the end of the editor, one key every 40 ms, until `until`
 * says to stop and at least `minimum` keys are typed.
 */
async function typeWhile(
  page: Page,
  until: () => Promise<boolean>,
  minimum: number,
): Promise<Typing> {
  const box = editor(page);
  await box.focus();
  await box.evaluate((element: HTMLTextAreaElement) => {
    element.setSelectionRange(element.value.length, element.value.length);
  });
  await longestPause(page);
  const keyMs: number[] = [];
  let typed = "";
  while (typed.length < minimum || !(await until())) {
    if (typed.length >= 3000) throw new Error("typed 3000 keys and the run is still busy");
    const letter = "abcdefghijklmnopqrstuvwxyz"[typed.length % 26] ?? "x";
    const started = performance.now();
    await page.keyboard.press(letter);
    keyMs.push(performance.now() - started);
    typed += letter;
    await page.waitForTimeout(40);
  }
  return { typed, keyMs, longestPauseMs: await longestPause(page) };
}

/** Checks the typing measurements and attaches them to the report. */
async function expectUsable(typing: Typing, what: string, testInfo: TestInfo): Promise<void> {
  const sorted = [...typing.keyMs].sort((a, b) => a - b);
  const slowestKey = sorted.at(-1) ?? 0;
  const medianKey = sorted[sorted.length >> 1] ?? 0;
  const summary = {
    what,
    keys: sorted.length,
    medianKeyMs: Math.round(medianKey),
    slowestKeyMs: Math.round(slowestKey),
    longestMainThreadPauseMs: Math.round(typing.longestPauseMs),
  };
  await testInfo.attach(`responsiveness: ${what}`, {
    body: JSON.stringify(summary, null, 2),
    contentType: "application/json",
  });
  console.log(`[${testInfo.project.name}] ${JSON.stringify(summary)}`);
  expect(medianKey, `median key while ${what}`).toBeLessThan(MAX_MEDIAN_KEY_MS);
  expect(slowestKey, `slowest key while ${what}`).toBeLessThan(MAX_KEY_MS);
  expect(typing.longestPauseMs, `longest main-thread pause while ${what}`).toBeLessThan(
    MAX_MAIN_THREAD_PAUSE_MS,
  );
}

const workersOf = (workers: PageWorker[], kind: RegExp): PageWorker[] =>
  workers.filter((worker) => kind.test(worker.path));

const runButton = (page: Page) => page.getByRole("button", { name: "Run" });
const stopButton = (page: Page) => page.getByRole("button", { name: "Stop" });

/** Presses Stop and returns how long the page took to say the run stopped, in ms. */
async function stop(page: Page, expected: string): Promise<number> {
  const started = Date.now();
  await stopButton(page).click();
  await expect(status(page)).toHaveText(expected, { timeout: 5_000 });
  return Date.now() - started;
}

test("the editor stays usable while the compiler downloads, starts and compiles", async ({
  page,
}, testInfo) => {
  await watchMainThread(page);
  const { errors } = await openIde(page);
  const source = `${HELLO}// typed during the run: `;

  await run(page, source);
  const before = await statusLog(page);
  const typing = await typeWhile(page, async () => (await text(status(page))) === FINISHED, 10);
  await expectUsable(typing, "the compiler downloads, starts and compiles", testInfo);

  // Typing went on through every stage of the first run, and the run used
  // the code as it was when Run was pressed.
  const during = (await statusLog(page)).slice(Math.max(before.length - 1, 0));
  expect(during).toContain("Downloading the C compiler");
  expect(during).toContain("Compiling main.c as C17");
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
  expect(await text(output(page))).toBe("Hello, world!\n");
  await expect(editor(page)).toHaveValue(source + typing.typed);
  expect(errors).toEqual([]);
});

test("the editor stays usable while a program runs, and Stop ends the program and its worker", async ({
  page,
}, testInfo) => {
  await watchMainThread(page);
  const { errors, workers } = await openIde(page);
  await run(page);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);

  await run(page, NEVER_ENDS);
  await expect(status(page)).toHaveText("Running", LATER_RUN);
  await expect(stopButton(page)).toHaveAttribute("aria-disabled", "false");
  await expect(runButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect.poll(() => workersOf(workers, RUNNER_WORKER).length).toBe(2);
  const runner = workersOf(workers, RUNNER_WORKER)[1];

  // Two seconds of typing while the program spins in its worker.
  const deadline = Date.now() + 2_000;
  const typing = await typeWhile(page, () => Promise.resolve(Date.now() > deadline), 20);
  await expect(status(page)).toHaveText("Running");
  expect(runner?.closed).toBe(false);
  await expectUsable(typing, "a program runs", testInfo);

  // Stop ends the program's worker at once and keeps the source as it is now.
  const stopMs = await stop(page, STOPPED_RUNNING);
  await expect.poll(() => runner?.closed).toBe(true);
  await testInfo.attach("stop: running", {
    body: `${String(stopMs)} ms`,
    contentType: "text/plain",
  });
  await expect(editor(page)).toHaveValue(NEVER_ENDS + typing.typed);
  expect(await text(output(page))).toBe("");
  await expect(runButton(page)).toHaveAttribute("aria-disabled", "false");
  await expect(stopButton(page)).toHaveAttribute("aria-disabled", "true");

  // The compiler was not affected: the next run uses the same worker.
  await run(page, HELLO);
  await expect(status(page)).toHaveText(FINISHED, LATER_RUN);
  expect(await text(output(page))).toBe("Hello, world!\n");
  const compilers = workersOf(workers, COMPILER_WORKER);
  expect(compilers.map((worker) => worker.closed)).toEqual([false]);
  // Every program's worker has ended: none is left behind.
  await expect
    .poll(() => workersOf(workers, RUNNER_WORKER).map((w) => w.closed))
    .toEqual([true, true, true]);
  expect(errors).toEqual([]);
});

test("Stop during a long build ends the compiler worker, and the next run starts a new one", async ({
  page,
}, testInfo) => {
  await watchMainThread(page);
  const { errors, workers } = await openIde(page);
  await run(page);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);

  await run(page, SLOW_TO_COMPILE);
  await expect(status(page)).toHaveText("Compiling main.c as C17", LATER_RUN);
  // The editor is usable during the build too.
  const deadline = Date.now() + 1_000;
  const typing = await typeWhile(page, () => Promise.resolve(Date.now() > deadline), 10);
  await expect(status(page)).toHaveText("Compiling main.c as C17");
  await expectUsable(typing, "clang compiles a large file", testInfo);

  const stopMs = await stop(page, STOPPED_COMPILING);
  await testInfo.attach("stop: compiling", {
    body: `${String(stopMs)} ms`,
    contentType: "text/plain",
  });
  await expect.poll(() => workersOf(workers, COMPILER_WORKER).map((w) => w.closed)).toEqual([true]);
  // Nothing was built, so no program ran.
  expect(workersOf(workers, RUNNER_WORKER)).toHaveLength(1);
  await expect(editor(page)).toHaveValue(SLOW_TO_COMPILE + typing.typed);

  // The next run starts a new compiler worker, which loads the verified
  // toolchain again, and works.
  await run(page, HELLO);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
  expect(await text(output(page))).toBe("Hello, world!\n");
  expect(workersOf(workers, COMPILER_WORKER).map((w) => w.closed)).toEqual([true, false]);
  expect(errors).toEqual([]);
});

test("Stop during the compiler download ends the compiler worker, and Run starts again", async ({
  playwright,
  browserName,
  baseURL,
}, testInfo) => {
  // A persistent profile, as in an ordinary browser window: WebKit's default
  // test contexts are ephemeral, like private browsing, and there the files
  // the stopped worker saved in the browser cache are not kept for the next.
  const context = await playwright[browserName].launchPersistentContext(
    testInfo.outputPath("profile"),
    baseURL === undefined ? {} : { baseURL },
  );
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    // Hold back the last bundle file until the test lets it through.
    const held = BUNDLE_FILES.at(-1) ?? "";
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let requested = 0;
    await page.route(`**${folder}${held}`, async (route) => {
      requested += 1;
      await gate;
      // The first request belonged to the stopped worker and may be gone.
      await route.continue().catch(() => undefined);
    });
    const { errors, workers, requests } = await openIde(page);
    const draft = '#include <stdio.h>\n\nint main(void) {\n    puts("draft");\n}\n';

    await run(page, draft);
    await expect(status(page)).toHaveText("Downloading the C compiler", LATER_RUN);
    await expect.poll(() => requested, FIRST_RUN).toBe(1);

    await stop(page, STOPPED_LOADING);
    await expect
      .poll(() => workersOf(workers, COMPILER_WORKER).map((w) => w.closed))
      .toEqual([true]);
    await expect(editor(page)).toHaveValue(draft);
    expect(await text(output(page))).toBe("");

    release();
    await run(page);
    await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
    expect(await text(output(page))).toBe("draft\n");
    expect(workersOf(workers, COMPILER_WORKER).map((w) => w.closed)).toEqual([true, false]);
    // The new worker asked again only for the file that was in progress: the
    // files verified before Stop came from the browser cache.
    const counts = BUNDLE_FILES.map(
      (name) => requests.filter((path) => path === `${folder}${name}`).length,
    );
    expect(counts).toEqual(BUNDLE_FILES.map((name) => (name === held ? 2 : 1)));
    // Some browsers log the request the stopped worker left unfinished.
    expect(errors.filter((error) => !error.includes(held))).toEqual([]);
  } finally {
    await context.close();
  }
});
