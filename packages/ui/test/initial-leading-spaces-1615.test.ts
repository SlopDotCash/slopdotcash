// spec/ui/status.md, "Read states show loading, emptiness, staleness and failure differently"
import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("initial of a name", () => {
  it("shows the first letter of a name that starts with spaces", () => {
    expect(initialOf("  Ada")).toBe("A");
    expect(initialOf("   ")).toBe("");
  });
  it("still shows the first letter of an ordinary name", () => {
    expect(initialOf("Ada")).toBe("A");
  });
});
