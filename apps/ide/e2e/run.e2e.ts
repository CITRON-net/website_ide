/**
 * WEB-05 acceptance: the hello-world fixture compiles and runs in the IDE, in
 * a browser that has never loaded the compiler, and the page shows what
 * happened in words.
 *
 * Also: what the page shows for the other ways a run ends, later runs reusing
 * the compiler, a second visit using the compiler saved in the browser
 * (WEB-04), and a failed compiler download tried again (WEB-03).
 *
 * The tests run against the production build, with its Content Security Policy.
 */
import { fixture } from "@klisson/browser-runtime/fixtures";
import { expect, test, type Page } from "@playwright/test";
import {
  BUNDLE_FILES,
  COMPILER_WORKER,
  diagnostics,
  editor,
  exitLine,
  FINISHED,
  FIRST_RUN,
  folder,
  LATER_RUN,
  openIde,
  output,
  READY,
  run,
  status,
  statusLog,
  text,
} from "./ide.ts";

/** The chunk built from @yowasp/clang's gen/bundle.js, imported by the compiler worker. */
const TOOLCHAIN_CHUNK = /^\/assets\/bundle-[\w-]+\.js$/;

/** The program output as the page shows it: one entry per stream change. */
const outputSegments = (page: Page): Promise<{ stream: string; text: string }[]> =>
  output(page)
    .locator("span")
    .evaluateAll((spans) =>
      spans.map((span) => ({ stream: span.getAttribute("class") ?? "", text: span.textContent })),
    );

/** How the page draws the first piece of a stream's output. */
const streamStyle = (page: Page, stream: string): Promise<{ color: string; fontStyle: string }> =>
  output(page)
    .locator(`span.${stream}`)
    .first()
    .evaluate((span) => {
      const style = getComputedStyle(span);
      return { color: style.color, fontStyle: style.fontStyle };
    });

/**
 * Checks that the status line went through `stages` in order. A stage that
 * lasts less than a frame may be skipped, except those in `required`.
 */
function expectStages(log: string[], stages: string[], required: string[]): void {
  const positions = log.map((entry) => stages.indexOf(entry));
  expect(positions, `unexpected status in ${JSON.stringify(log)}`).not.toContain(-1);
  expect(positions, `status out of order in ${JSON.stringify(log)}`).toEqual(
    [...positions].sort((a, b) => a - b),
  );
  for (const stage of required) expect(log).toContain(stage);
}

/** How many times each bundle file was requested. */
const requestCounts = (requests: string[]): Record<string, number> =>
  Object.fromEntries(
    BUNDLE_FILES.map((name) => [
      name,
      requests.filter((path) => path === `${folder}${name}`).length,
    ]),
  );
const once = (overrides: Record<string, number> = {}): Record<string, number> => ({
  ...Object.fromEntries(BUNDLE_FILES.map((name) => [name, 1])),
  ...overrides,
});
const toolchainRequests = (requests: string[]): string[] =>
  requests.filter((path) => path.startsWith("/toolchain/"));

test("the hello-world fixture compiles and runs in a browser that has never loaded the compiler", async ({
  page,
}) => {
  const { source, expected } = fixture("c17-hello");
  const { requests, errors } = await openIde(page);

  // Opening the page downloads no compiler: the first Run does.
  await expect(status(page)).toHaveText(READY);
  expect(toolchainRequests(requests)).toEqual([]);

  await run(page, new TextDecoder().decode(source));
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);

  // The fixture's expected outcome, as the page shows it.
  expect(expected).toMatchObject({ standard: "c17", outcome: "exited", exitCode: 0 });
  expect(await text(diagnostics(page))).toBe(expected.diagnostics.trimEnd() || "None");
  expect(await outputSegments(page)).toEqual(
    [
      { stream: "stdout", text: expected.stdout },
      { stream: "stderr", text: expected.stderr },
    ].filter((segment) => segment.text !== ""),
  );
  await expect(exitLine(page)).toHaveText(`Exit code ${String(expected.exitCode)}`);

  // The page said what it was doing at each stage.
  expectStages(
    await statusLog(page),
    [
      READY,
      "Starting",
      "Downloading the C compiler",
      "Starting the C compiler",
      "Compiling main.c as C17",
      "Running",
      FINISHED,
    ],
    [READY, "Downloading the C compiler", "Compiling main.c as C17", FINISHED],
  );

  // The pinned bundle's files were downloaded once each, the compiler's code
  // once, and nothing else: no other copy of the toolchain, no console errors.
  expect(requestCounts(requests)).toEqual(once());
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toHaveLength(1);
  expect(requests.filter((path) => COMPILER_WORKER.test(path))).toHaveLength(1);
  const others = requests.filter(
    (path) => path !== "/" && !path.startsWith("/assets/") && !path.startsWith(folder),
  );
  expect(others).toEqual([]);
  expect(errors).toEqual([]);
});

const COMPILE_ERROR = `#include <stdio.h>

int main(void) {
    printf("%d\\n", missing);
    return 0;
}
`;

const BOTH_STREAMS = `#include <stdio.h>

int main(void) {
    int unused;
    printf("C standard %ld\\n", __STDC_VERSION__);
    fprintf(stderr, "something went wrong\\n");
    puts("still running");
    return 3;
}
`;

const ABORTS = `#include <stdio.h>
#include <stdlib.h>

int main(void) {
    puts("before the crash");
    abort();
}
`;

test("later runs reuse the compiler and show how each run ended", async ({ page }) => {
  const { requests, errors } = await openIde(page);
  await run(page);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
  const afterFirstRun = requests.length;

  // A compile error: the compiler's messages, and nothing runs.
  await run(page, COMPILE_ERROR);
  await expect(status(page)).toHaveText("Build failed: see the compiler messages", LATER_RUN);
  expect(await text(diagnostics(page))).toContain(
    "main.c:4:20: error: use of undeclared identifier 'missing'",
  );
  expect(await text(output(page))).toBe("");
  await expect(exitLine(page)).toHaveCount(0);

  // A warning, both output streams in the order written, strict C17, exit code 3.
  await run(page, BOTH_STREAMS);
  await expect(status(page)).toHaveText("Finished with exit code 3", LATER_RUN);
  expect(await text(diagnostics(page))).toBe(
    "main.c:4:9: warning: unused variable 'unused' [-Wunused-variable]\n" +
      "    4 |     int unused;\n" +
      "      |         ^~~~~~\n" +
      "1 warning generated.",
  );
  expect(await outputSegments(page)).toEqual([
    { stream: "stdout", text: "C standard 201710\n" },
    { stream: "stderr", text: "something went wrong\n" },
    { stream: "stdout", text: "still running\n" },
  ]);
  await expect(exitLine(page)).toHaveText("Exit code 3");
  // Standard error looks different from standard output, in both themes.
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    const stdout = await streamStyle(page, "stdout");
    const stderr = await streamStyle(page, "stderr");
    expect(stderr.fontStyle, colorScheme).toBe("italic");
    expect(stderr.color, colorScheme).not.toBe(stdout.color);
  }
  await page.emulateMedia({ colorScheme: null });

  // A program that traps: its output so far is kept. The error message is the
  // browser's own, so only its type is checked.
  await run(page, ABORTS);
  await expect(status(page)).toHaveText(
    /^The program stopped with an error: RuntimeError: \S/,
    LATER_RUN,
  );
  expect(await text(diagnostics(page))).toBe("None");
  expect(await outputSegments(page)).toEqual([{ stream: "stdout", text: "before the crash\n" }]);
  await expect(exitLine(page)).toHaveCount(0);

  // And the hello-world fixture again, in a new runner.
  await run(page, new TextDecoder().decode(fixture("c17-hello").source));
  await expect(status(page)).toHaveText(FINISHED, LATER_RUN);
  expect(await text(output(page))).toBe("Hello, world!\n");

  // None of these runs downloaded anything from the bundle again.
  expect(toolchainRequests(requests.slice(afterFirstRun))).toEqual([]);
  expect(requests.filter((path) => COMPILER_WORKER.test(path))).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a failed compiler download is reported, keeps the draft, and Run tries again", async ({
  page,
}) => {
  let refuse = true;
  await page.route(`**${folder}manifest.json`, async (route) => {
    if (refuse) await route.fulfill({ status: 404 });
    else await route.continue();
  });
  const { requests, errors } = await openIde(page);
  const draft = '#include <stdio.h>\n\nint main(void) {\n    puts("draft");\n}\n';

  await run(page, draft);
  await expect(status(page)).toHaveText(
    new RegExp(
      String.raw`^Could not download the C compiler \(manifest\.json: HTTP 404 from \S+/manifest\.json\)\. Press Run to try again\.$`,
    ),
    LATER_RUN,
  );
  // Nothing was built, the compiler's code never loaded, and the draft is kept.
  expect(await text(diagnostics(page))).toBe("");
  expect(await text(output(page))).toBe("");
  expect(requests.filter((path) => TOOLCHAIN_CHUNK.test(path))).toEqual([]);
  await expect(editor(page)).toHaveValue(draft);

  refuse = false;
  await run(page);
  await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
  expect(await text(output(page))).toBe("draft\n");
  expect(requestCounts(requests)).toEqual(once({ "manifest.json": 2 }));
  await expect(editor(page)).toHaveValue(draft);
  // Some browsers log the refused request itself; nothing else may be logged.
  expect(errors.filter((error) => !/\b404\b/.test(error))).toEqual([]);
});

test("a second visit runs with the compiler saved in this browser and downloads nothing", async ({
  playwright,
  browserName,
  baseURL,
}, testInfo) => {
  // A persistent profile, as in an ordinary browser window. WebKit's default
  // test contexts are ephemeral, like private browsing, and there the cache
  // the compiler worker filled is empty again after a reload.
  const context = await playwright[browserName].launchPersistentContext(
    testInfo.outputPath("profile"),
    baseURL === undefined ? {} : { baseURL },
  );
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    const { requests, errors } = await openIde(page);
    await run(page);
    await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
    expect(requestCounts(requests)).toEqual(once());

    const firstVisit = requests.length;
    await page.reload();
    await run(page);
    await expect(status(page)).toHaveText(FINISHED, FIRST_RUN);
    expect(await text(output(page))).toBe("Hello, world!\n");
    expect(toolchainRequests(requests.slice(firstVisit))).toEqual([]);
    expectStages(
      await statusLog(page),
      [
        READY,
        "Starting",
        "Checking the C compiler saved in this browser",
        "Starting the C compiler",
        "Compiling main.c as C17",
        "Running",
        FINISHED,
      ],
      [READY, "Checking the C compiler saved in this browser", FINISHED],
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
