import { describe, expect, it } from "vitest";
import { injectBridge } from "../src/prototypes.ts";

describe("injectBridge", () => {
  it("does not inject inside a textarea holding a closing body tag", () => {
    const html = "<html><body><textarea></body></textarea></body></html>";
    const out = injectBridge(html, "index.html", "http://localhost");
    expect(out.indexOf("data-vs-proto-bridge")).toBeGreaterThan(out.indexOf("</textarea>"));
  });
  it("still injects before a plain closing body tag", () => {
    const out = injectBridge("<html><body>hi</body></html>", "index.html", "http://localhost");
    expect(out.indexOf("data-vs-proto-bridge")).toBeLessThan(out.indexOf("</body>"));
  });
});
