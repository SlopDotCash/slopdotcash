// spec/contracts/evmPrize.md, "Story: Create and fund a prize pot"
import { describe, expect, it } from "vitest";
import { maskedCode } from "../src/chain/evm/prizeFactory.ts";

describe("masked code", () => {
  it("refuses code that is not whole hex bytes", () => {
    expect(maskedCode("zz", [])).toBeUndefined();
    expect(maskedCode("0x123", [])).toBeUndefined();
    expect(maskedCode("1234", [])).toBeUndefined();
    expect(maskedCode("0x1234", [{ start: 1, length: 1 }])).toBe("0x1200");
    expect(maskedCode("0xABCD", [])).toBe("0xabcd");
    expect(maskedCode("0x", [])).toBe("0x");
  });
});
