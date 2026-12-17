import { describe, expect, test } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("avatar initial", () => {
  test("a name with leading whitespace still shows its first letter", () => {
    expect(initialOf(" alice")).toBe("a");
    expect(initialOf("\tBob")).toBe("B");
    expect(initialOf("  \u{1F600} team")).toBe("\u{1F600}");
    expect(initialOf("   ")).toBe("");
    expect(initialOf("")).toBe("");
  });
});
