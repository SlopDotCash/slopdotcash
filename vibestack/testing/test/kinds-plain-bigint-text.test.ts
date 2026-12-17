import { describe, expect, it } from "vitest";
import { plain } from "../../gen/kinds.ts";

describe("plain #bigint", () => {
  it("refuses a non-decimal bigint string", () => {
    expect(() => plain({ "#bigint": "" }, () => false)).toThrow(/not a decimal integer/);
    expect(() => plain({ "#bigint": "0x10" }, () => false)).toThrow(/not a decimal integer/);
    expect(() => plain({ "#bigint": " 1 " }, () => false)).toThrow(/not a decimal integer/);
  });
  it("still converts a decimal bigint string", () => {
    expect(plain({ "#bigint": "42" }, () => false)).toBe(42);
    expect(plain({ "#bigint": "-7" }, () => false)).toBe(-7);
  });
});
