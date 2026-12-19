import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("initialOf", () => {
  it("skips leading whitespace instead of showing a blank initial", () => {
    expect(initialOf("  Alice")).toBe("A");
    expect(initialOf("\t\nBob")).toBe("B");
    expect(initialOf("   ")).toBe("");
    expect(initialOf("Alice")).toBe("A");
    expect(initialOf("")).toBe("");
  });
});
