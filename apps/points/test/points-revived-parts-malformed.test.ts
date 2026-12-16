import { describe, expect, it } from "vitest";
import { revivedFromParts } from "../src/collect/base/canonical.ts";
describe("revived parts", () => {
  it("malformed parts do not revive as a list or a map", () => {
    expect(() => revivedFromParts({ $parts: [0] }, [42])).toThrow();
    expect(() => revivedFromParts({ $map: ["ab"] }, [])).toThrow();
    expect(() => revivedFromParts({ $map: [["k", 1, 2]] }, [])).toThrow();
  });
  it("well-formed parts revive as written", () => {
    expect(revivedFromParts({ $parts: [0] }, [[1, 2]])).toEqual([1, 2]);
    expect(revivedFromParts({ $map: [["k", 1]] }, [])).toEqual(new Map([["k", 1]]));
  });
});
