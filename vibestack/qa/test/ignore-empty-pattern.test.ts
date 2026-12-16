import { describe, expect, it } from "vitest";
import { matchesAny } from "../evidence.ts";

describe("matchesAny", () => {
  it("an empty ignore pattern ignores nothing", () => {
    expect(matchesAny("boom", [""])).toBe(false);
    expect(matchesAny("boom", ["", "boo"])).toBe(true);
    expect(matchesAny("boom", [/^bo/])).toBe(true);
    expect(matchesAny("boom", undefined)).toBe(false);
  });
});
