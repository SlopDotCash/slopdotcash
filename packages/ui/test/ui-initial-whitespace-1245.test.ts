import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("initialOf", () => {
  it("shows a name's first grapheme whole as its initial", () => {
    expect(initialOf("octocat")).toBe("o");
    expect(initialOf("\u{1f680} Rocket")).toBe("\u{1f680}");
    expect(initialOf("")).toBe("");
  });

  it("does not take leading whitespace as the initial", () => {
    expect(initialOf("  octocat")).toBe("o");
    expect(initialOf("\t\nE\u0301lan")).toBe("E\u0301");
    expect(initialOf("   ")).toBe("");
  });
});
