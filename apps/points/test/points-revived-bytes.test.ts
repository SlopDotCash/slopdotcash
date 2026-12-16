import { describe, expect, it } from "vitest";
import { revivedFromParts } from "../src/collect/base/canonical.ts";

describe("revived bytes", () => {
  it("a bytes value that is not a list of bytes is refused, not wrapped", () => {
    expect(() => revivedFromParts({ $bytes: [256] }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: [-1] }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: [1.5] }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: ["2"] }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: "ab" }, [])).toThrow();
    expect(() => revivedFromParts({ $bytes: 5 }, [])).toThrow();
  });
  it("written bytes revive as written", () => {
    expect(revivedFromParts({ $bytes: [0, 127, 255] }, [])).toEqual(new Uint8Array([0, 127, 255]));
  });
});
