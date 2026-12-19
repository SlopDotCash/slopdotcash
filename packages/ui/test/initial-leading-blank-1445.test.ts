import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("initial of a name", () => {
  it("skips leading blanks instead of showing a blank avatar", () => {
    expect(initialOf("  octocat")).toBe("o");
    expect(initialOf("octocat")).toBe("o");
    expect(initialOf("   ")).toBe("");
    expect(initialOf("")).toBe("");
  });
});
