import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("initialOf", () => {
  it("returns the first grapheme of a name", () => {
    expect(initialOf("Alice")).toBe("A");
    expect(initialOf("")).toBe("");
  });

  it("skips leading whitespace and invisible characters instead of showing a blank initial", () => {
    expect(initialOf(" Alice")).toBe("A");
    expect(initialOf("\u200bBob")).toBe("B");
    expect(initialOf("  ")).toBe("");
  });
});
