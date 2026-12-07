import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App";

describe("App", () => {
  it("names the workspace and states that running code is not available yet", () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain("<h1>Klisson IDE</h1>");
    expect(html).toContain("running C or C++ are not available yet");
  });
});
