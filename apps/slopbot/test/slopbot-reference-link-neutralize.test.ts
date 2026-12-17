import { describe, expect, it } from "vitest";
import { isNeutral, neutralize } from "../src/publish/text.ts";
describe("reference link neutralize", () => {
  it("a reference-style link is neutralized", () => {
    expect(neutralize("[a][b]")).toBe("[a] [b]");
    expect(isNeutral(neutralize("[a][b]"))).toBe(true);
    expect(neutralize("plain")).toBe("plain");
  });
});
