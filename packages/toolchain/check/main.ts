import type { CheckRequest, CheckResult } from "./protocol.ts";

const state = document.getElementById("state");
const result = document.getElementById("result");
if (state === null || result === null) throw new Error("check page markup is missing");

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
worker.onmessage = (event: MessageEvent<CheckResult>) => {
  result.textContent = JSON.stringify(event.data, null, 2);
  state.textContent = event.data.kind;
  state.dataset["state"] = event.data.kind;
  worker.terminate();
};
worker.onerror = (event) => {
  result.textContent = event.message;
  state.textContent = "error";
  state.dataset["state"] = "error";
};
state.textContent = "running";
state.dataset["state"] = "running";
const request: CheckRequest = { baseUrl: new URL("/", location.href).href };
worker.postMessage(request);
