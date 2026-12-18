import { describe, expect, it } from "vitest";
import { inspectedNameFor } from "../src/page/SplitView.tsx";

describe("inspectedNameFor", () => {
  it("falls back when the remembered component left the root", () => {
    expect(inspectedNameFor("Page", ["Header"], "Footer", "Header")).toBe("Header");
  });
  it("keeps the root and its descendants", () => {
    expect(inspectedNameFor("Page", ["Header"], "Page", "Header")).toBe("Page");
    expect(inspectedNameFor("Page", ["Header"], "Header", "Page")).toBe("Header");
  });
});
