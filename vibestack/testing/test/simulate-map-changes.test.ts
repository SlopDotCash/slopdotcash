import { describe, expect, it } from "vitest";
import { changes } from "../../simulate.ts";

describe("changes", () => {
  it("a map state that changed does not read as no change", () => {
    expect(changes({ m: new Map([["a", 1]]) }, { m: new Map([["a", 2]]) })).toEqual(['m = {"a":2}']);
    expect(changes({ m: new Map([["a", 1]]) }, { m: new Map([["a", 1]]) })).toEqual([]);
    expect(changes({ x: 1 }, { x: 2 })).toEqual(["x = 2"]);
  });
});
