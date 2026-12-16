import { describe, expect, it } from "vitest";
import { asNumberArray, asStringArray } from "../server.ts";

describe("safe array narrowing", () => {
  it("rejects arrays containing non-string items instead of dropping them", () => {
    expect(asStringArray(["a", 1, "b"])).toBeUndefined();
    expect(asStringArray(["a", "b"])).toEqual(["a", "b"]);
    expect(asStringArray([])).toEqual([]);
    expect(asStringArray("a")).toBeUndefined();
  });
  it("rejects arrays containing non-numeric items instead of dropping them", () => {
    expect(asNumberArray([1, "x", 2])).toBeUndefined();
    expect(asNumberArray([1, null])).toBeUndefined();
    expect(asNumberArray(["1", 2])).toEqual([1, 2]);
    expect(asNumberArray(3)).toEqual([3]);
    expect(asNumberArray([])).toEqual([]);
  });
});
