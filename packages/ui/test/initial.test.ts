// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("avatar initial", () => {
  it("skips leading blank and invisible characters", () => {
    expect(initialOf("  Ada")).toBe("A");
    expect(initialOf("\u2060Ada")).toBe("A");
    expect(initialOf("\ufeffAda")).toBe("A");
  });

  it("keeps a visible first grapheme and returns nothing for a blank name", () => {
    expect(initialOf("Ada")).toBe("A");
    expect(initialOf("   ")).toBe("");
    expect(initialOf("")).toBe("");
  });
});
