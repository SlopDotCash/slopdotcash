// spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";
describe("name recorded with leading spaces", () => {
  it("still shows its first letter as the initial", () => {
    expect(initialOf("  Ada")).toBe("A");
    expect(initialOf("\t\nGrace")).toBe("G");
    expect(initialOf("  \u{1f680} Rocket")).toBe("\u{1f680}");
    expect(initialOf(" E\u0301lan")).toBe("E\u0301");
  });
  it("still reads an ordinary or blank name exactly as before", () => {
    expect(initialOf("Ada")).toBe("A");
    expect(initialOf("\u{1f1ee}\u{1f1e9} Nusantara")).toBe("\u{1f1ee}\u{1f1e9}");
    expect(initialOf("")).toBe("");
    expect(initialOf("   ")).toBe("");
  });
});
