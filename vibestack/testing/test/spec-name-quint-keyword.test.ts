import { describe, expect, it } from "vitest";
import { badSpecName, specName } from "../../parse.ts";

describe("badSpecName", () => {
  it("a spec file named for a Quint keyword cannot name its module", () => {
    expect(badSpecName("action")).toContain("Quint keyword");
    expect(badSpecName("module")).toContain("Quint keyword");
    expect(() => specName("spec/action.md")).toThrow("Quint keyword");
    expect(badSpecName("order")).toBeUndefined();
    expect(specName("spec/orderBook.md")).toBe("orderBook");
  });
});
