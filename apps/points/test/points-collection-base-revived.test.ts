import { describe, expect, it } from "vitest";
import { revived, written } from "../src/collect/base/canonical.ts";

describe("revived saved collection base", () => {
  it("refuses duplicate or malformed tagged map/set entries instead of collapsing them", () => {
    expect(revived(written(new Map([["a", 1], ["b", 2]])))).toEqual(new Map([["a", 1], ["b", 2]]));
    expect(revived(written(new Set([1, 2])))).toEqual(new Set([1, 2]));
    expect(() => revived({ $map: [["a", 1], ["a", 2]] })).toThrow(/duplicate \$map key/);
    expect(() => revived({ $map: [["a"]] })).toThrow(/malformed \$map entry/);
    expect(() => revived({ $set: [1, 1] })).toThrow(/duplicate \$set member/);
    // Nested tagged collections are distinct members/keys, not duplicates:
    // JSON.stringify of a Map/Set is "{}" for all of them.
    const setOfMaps = new Set([new Map([["a", 1]]), new Map([["b", 2]])]);
    expect(revived(written(setOfMaps))).toEqual(setOfMaps);
    const mapBySets = new Map([[new Set([1]), "a"], [new Set([2]), "b"]]);
    expect(revived(written(mapBySets))).toEqual(mapBySets);
    expect(() => revived({ $set: [{ $map: [["a", 1]] }, { $map: [["a", 1]] }] })).toThrow(/duplicate \$set member/);
  });
});
