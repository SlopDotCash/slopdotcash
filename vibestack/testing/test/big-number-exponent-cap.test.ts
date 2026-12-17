import { describe, expect, it } from "vitest";
import { bigNumberInteger } from "../../gen/types.ts";

const value = (c: string, e: string, s = "1") => ({
  c: [{ "#bigint": c }], e: { "#bigint": e }, s: { "#bigint": s },
});

describe("bigNumberInteger exponent", () => {
  it("refuses an absurd exponent instead of building the integer", () => {
    expect(bigNumberInteger(value("1", "999999999"))).toBeUndefined();
  });
  it("still converts an ordinary bignumber", () => {
    expect(bigNumberInteger(value("123", "2"))).toBe(123n);
    expect(bigNumberInteger(value("1", "0", "-1"))).toBe(-1n);
  });
});
