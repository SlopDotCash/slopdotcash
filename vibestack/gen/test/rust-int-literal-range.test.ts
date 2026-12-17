import { describe, expect, it } from "vitest";
import { intLiteral } from "../rust.ts";
describe("intLiteral range checks", () => {
  it("accepts exact fixed-width boundaries", () => {
    expect(intLiteral((1n << 63n) - 1n, "I64")).toBe("9223372036854775807_i64");
    expect(intLiteral(-(1n << 63n), "I64")).toBe("i64::MIN");
    expect(intLiteral((1n << 64n) - 1n, "U64")).toContain("_u64");
    expect(intLiteral((1n << 255n) - 1n, "I256")).toContain("parse_i256_lit");
    expect(intLiteral((1n << 256n) - 1n, "U256")).toContain("parse_u256_lit");
  });
  it("refuses literals outside their declared type", () => {
    expect(() => intLiteral(1n << 63n, "I64")).toThrow(/outside I64 bounds/);
    expect(() => intLiteral(1n << 64n, "U64")).toThrow(/outside U64 bounds/);
    expect(() => intLiteral(1n << 127n, "I128")).toThrow(/outside I128 bounds/);
    expect(() => intLiteral(1n << 128n, "U128")).toThrow(/outside U128 bounds/);
    expect(() => intLiteral(1n << 255n, "I256")).toThrow(/outside I256 bounds/);
    expect(() => intLiteral(1n << 256n, "U256")).toThrow(/outside U256 bounds/);
  });
});
