import type { CheckMessage, CheckRequest } from "./protocol.ts";

const element = <T extends HTMLElement>(id: string, type: new () => T): T => {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`check page markup is missing #${id}`);
  return found;
};
const state = element("state", HTMLParagraphElement);
const result = element("result", HTMLPreElement);
const progress = element("progress", HTMLProgressElement);
const status = element("status", HTMLSpanElement);
const cancel = element("cancel", HTMLButtonElement);
const retry = element("retry", HTMLButtonElement);

const megabytes = (bytes: number): string => (bytes / 1e6).toFixed(1);

/** Says so when the whole bundle came from the browser cache. */
const readyText = (sources: Readonly<Record<string, string>>): string =>
  Object.values(sources).every((source) => source === "cache")
    ? "Compiler ready, from the browser cache"
    : "Compiler ready";

function setState(kind: string, text: string): void {
  state.textContent = kind;
  state.dataset["state"] = kind;
  status.textContent = text;
}

// The download and the compiler run in a worker, so the page (and any draft
// in it) stays responsive and is never touched by a failed download.
const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
const send = (request: CheckRequest): void => {
  worker.postMessage(request);
};

function start(): void {
  cancel.disabled = false;
  retry.disabled = true;
  setState("running", "Starting the download");
  send({ kind: "load", baseUrl: new URL("/", location.href).href });
}

worker.onmessage = (event: MessageEvent<CheckMessage>) => {
  const message = event.data;
  switch (message.kind) {
    case "progress": {
      progress.max = Math.max(message.totalBytes, 1);
      progress.value = message.doneBytes;
      progress.dataset["file"] = message.file;
      progress.dataset["attempt"] = String(message.attempt);
      progress.dataset["source"] = message.source;
      const tries = message.attempt > 1 ? `, try ${String(message.attempt)}` : "";
      const amount = `${megabytes(message.doneBytes)} of ${megabytes(message.totalBytes)} MB`;
      if (message.totalBytes === 0) status.textContent = `Checking the manifest${tries}`;
      else if (message.source === "cache")
        status.textContent = `Checked ${message.file} from the browser cache: ${amount}`;
      else status.textContent = `Downloading ${message.file}: ${amount}${tries}`;
      return;
    }
    case "cancelled":
      cancel.disabled = true;
      retry.disabled = false;
      setState("cancelled", "Download cancelled. Files already checked are kept.");
      return;
    case "rejected":
      cancel.disabled = true;
      retry.disabled = false;
      result.textContent = JSON.stringify(message, null, 2);
      setState("rejected", `Download failed: ${message.message}`);
      return;
    case "done":
    case "error":
      cancel.disabled = true;
      retry.disabled = true;
      result.textContent = JSON.stringify(message, null, 2);
      setState(
        message.kind,
        message.kind === "done" ? readyText(message.sources) : message.message,
      );
      worker.terminate();
      return;
  }
};
worker.onerror = (event) => {
  result.textContent = event.message;
  setState("error", event.message);
};
cancel.addEventListener("click", () => {
  cancel.disabled = true;
  send({ kind: "cancel" });
});
retry.addEventListener("click", start);
start();
