import { describe, expect, it } from "vitest";
import { filterParams } from "../src/chain/solanaWire.ts";
describe("account filter bounds", () => {
  it("an impossible size or offset is refused", () => {
    expect(() => filterParams([{ kind: "dataSize", size: -1 }])).toThrow(RangeError);
    expect(() => filterParams([{ kind: "memcmp", offset: 0.5, bytes: new Uint8Array([1]) }])).toThrow(RangeError);
    expect(filterParams([{ kind: "dataSize", size: 165 }])).toEqual([{ dataSize: 165 }]);
  });
});
