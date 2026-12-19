import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("initialOf", () => {
  it("shows a name's first grapheme whole", () => {
    expect(initialOf("octocat")).toBe("o");
    expect(initialOf("E\u0301lan")).toBe("E\u0301");
    expect(initialOf("\u{1f680} Rocket")).toBe("\u{1f680}");
    expect(initialOf("")).toBe("");
  });

  it("skips padding before the name instead of showing it as the initial", () => {
    expect(initialOf(" Alice")).toBe("A");
    expect(initialOf("\t\nBob")).toBe("B");
    expect(initialOf("   ")).toBe("");
  });
});
