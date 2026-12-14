import { describe, expect, it } from "vitest";
import { revived, written } from "../src/collect/base/canonical.ts";

describe("revived saved collection base", () => {
  it("refuses duplicate or malformed tagged map/set entries instead of collapsing them", () => {
    expect(revived(written(new Map([["a", 1], ["b", 2]])))).toEqual(new Map([["a", 1], ["b", 2]]));
    expect(revived(written(new Set([1, 2])))).toEqual(new Set([1, 2]));
    expect(() => revived({ $map: [["a", 1], ["a", 2]] })).toThrow(/duplicate \$map key/);
    expect(() => revived({ $map: [["a"]] })).toThrow(/malformed \$map entry/);
    expect(() => revived({ $set: [1, 1] })).toThrow(/duplicate \$set member/);
  });
});
