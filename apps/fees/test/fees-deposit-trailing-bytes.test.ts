
import { describe, expect, it } from "vitest";
import { decodeDeposit } from "../src/submissionFee/abi.ts";
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const exact = `0x${word(1n)}${word(2n)}${word(100n)}${word(3n)}${word(4n)}${word(5n)}${word(1n)}` as const;
describe("deposit trailing bytes", () => {
  it("a deposit read with trailing bytes does not decode", () => {
    expect(decodeDeposit(`${exact}${word(9n)}` as const)).toBeUndefined();
    expect(decodeDeposit(exact)?.amount).toBe("100");
  });
});
