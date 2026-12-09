/**
 * What the IDE's browser tests share: opening the page with its requests,
 * errors, workers and status line recorded, and the parts of the page.
 */
import { fileURLToPath } from "node:url";
import { PINNED_C_BUNDLE } from "@klisson/toolchain";
import { pinnedBundleFiles } from "@klisson/toolchain/vite-plugin";
import type { Locator, Page } from "@playwright/test";

export const folder = `/toolchain/${PINNED_C_BUNDLE.id}/`;
/** The bundle files the build serves: manifest.json and the files it lists. */
export const BUNDLE_FILES = pinnedBundleFiles(
  fileURLToPath(new URL(`../dist${folder}`, import.meta.url)),
  PINNED_C_BUNDLE,
);
export const COMPILER_WORKER = /^\/assets\/compiler-worker-[\w-]+\.js$/;
export const RUNNER_WORKER = /^\/assets\/runner-worker-[\w-]+\.js$/;

/** A first run downloads 84 MB and compiles the compiler; later runs take well under a second. */
export const FIRST_RUN = { timeout: 110_000 };
export const LATER_RUN = { timeout: 30_000 };

export const READY = "Ready. The first run downloads the C compiler.";
export const FINISHED = "Finished: exit code 0";

export interface IdePage {
  /** Paths of every request the page and its workers made. */
  readonly requests: string[];
  readonly errors: string[];
  /** Every worker the page started, in order, and whether it has ended. */
  readonly workers: PageWorker[];
}

export interface PageWorker {
  /** The path of the worker's script, e.g. "/assets/runner-worker-abc123.js". */
  readonly path: string;
  /** Set when the worker is terminated, which releases its memory. */
  closed: boolean;
}

export async function openIde(page: Page): Promise<IdePage> {
  const requests: string[] = [];
  const errors: string[] = [];
  const workers: PageWorker[] = [];
  page.on("worker", (worker) => {
    const entry: PageWorker = { path: new URL(worker.url()).pathname, closed: false };
    workers.push(entry);
    worker.on("close", () => {
      entry.closed = true;
    });
  });
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  // Records every text the status line shows, in order, from the first paint.
  await page.addInitScript(() => {
    const log: string[] = [];
    (window as unknown as { statusLog: string[] }).statusLog = log;
    new MutationObserver(() => {
      const text = document.querySelector('[role="status"]')?.textContent;
      if (text != null && text !== log.at(-1)) log.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto("/");
  return { requests, errors, workers };
}

export const editor = (page: Page): Locator => page.getByLabel("main.c");
export const status = (page: Page): Locator => page.getByRole("status");
export const diagnostics = (page: Page): Locator => page.locator("pre.diagnostics");
export const output = (page: Page): Locator => page.locator("pre.output");
export const exitLine = (page: Page): Locator => page.locator("p.exit");

export async function run(page: Page, source?: string): Promise<void> {
  if (source !== undefined) await editor(page).fill(source);
  await page.getByRole("button", { name: "Run" }).click();
}

export const text = async (locator: Locator): Promise<string> =>
  (await locator.textContent()) ?? "";

export const statusLog = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { statusLog: string[] }).statusLog);
