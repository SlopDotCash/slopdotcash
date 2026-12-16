import { describe, expect, it } from "vitest";
import { revivedFromParts } from "../src/collect/base/canonical.ts";

describe("revived tagged scalars", () => {
  it("a bigint or undefined marker not spelled as written is refused", () => {
    expect(() => revivedFromParts({ $bigint: "" }, [])).toThrow();
    expect(() => revivedFromParts({ $bigint: " 0x10 " }, [])).toThrow();
    expect(() => revivedFromParts({ $bigint: "007" }, [])).toThrow();
    expect(() => revivedFromParts({ $bigint: "-0" }, [])).toThrow();
    expect(() => revivedFromParts({ $bigint: 7 }, [])).toThrow();
    expect(() => revivedFromParts({ $undefined: false }, [])).toThrow();
  });
  it("written scalars revive as written", () => {
    expect(revivedFromParts({ $bigint: "-42" }, [])).toBe(-42n);
    expect(revivedFromParts({ $undefined: true }, [])).toBeUndefined();
  });
});
