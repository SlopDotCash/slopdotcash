import { describe, expect, it } from "vitest";
import { parseExactBigInt } from "../solidity.ts";

describe("parseExactBigInt", () => {
  it("refuses a number that is already outside the safe integer range", () => {
    expect(() => parseExactBigInt(Number.MAX_SAFE_INTEGER + 2, "amount")).toThrow(/not a safe integer/);
    expect(() => parseExactBigInt(1e21, "amount")).toThrow(/not a safe integer/);
  });

  it("still accepts safe numbers and exact strings and bigints", () => {
    expect(parseExactBigInt(Number.MAX_SAFE_INTEGER, "amount")).toBe(9007199254740991n);
    expect(parseExactBigInt("9007199254740993", "amount")).toBe(9007199254740993n);
    expect(parseExactBigInt(9007199254740993n, "amount")).toBe(9007199254740993n);
  });
});
