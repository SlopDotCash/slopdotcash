import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("padded name initial", () => {
  it("a name recorded with leading whitespace still shows its first grapheme as its initial", () => {
    expect(initialOf("  Alice")).toBe("A");
    expect(initialOf("\t\nBob")).toBe("B");
    expect(initialOf("\u00a0Citra")).toBe("C");
    expect(initialOf("  \u{1f680} Rocket")).toBe("\u{1f680}");
    expect(initialOf("  E\u0301lan")).toBe("E\u0301");
    expect(initialOf("   ")).toBe("");
    expect(initialOf("octocat")).toBe("o");
    expect(initialOf("")).toBe("");
  });
});
