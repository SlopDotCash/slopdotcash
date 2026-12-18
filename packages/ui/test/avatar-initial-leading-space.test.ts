import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("avatar initial", () => {
  it("shows the first letter of a name with leading space, not a blank", () => {
    expect(initialOf("  Ada")).toBe("A");
    expect(initialOf("\n\tGrace")).toBe("G");
    expect(initialOf("   ")).toBe("");
  });

  it("keeps a whole grapheme as the initial", () => {
    expect(initialOf("Émile")).toBe("É");
    expect(initialOf("ada")).toBe("a");
  });
});
