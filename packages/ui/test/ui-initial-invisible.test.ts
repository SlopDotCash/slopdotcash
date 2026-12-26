import { describe, expect, it } from "vitest";
import { initialOf } from "../src/lib/initial.ts";

describe("initial of a name", () => {
  it("skips leading invisible graphemes", () => {
    expect(initialOf("  octocat")).toBe("o");
    expect(initialOf("\u200b\u2060octocat")).toBe("o");
    expect(initialOf("\u0301octocat")).toBe("o");
    expect(initialOf("E\u0301lan")).toBe("E\u0301");
    expect(initialOf(" \u200b")).toBe("");
  });
});
