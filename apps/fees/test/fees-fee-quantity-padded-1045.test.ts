// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { decimal, quantity } from "../src/evm/abi.ts";

describe("fee quantity reading", () => {
  it("reads a padded fee quantity as that quantity", () => {
    expect(quantity(" 0x10 ")).toBe(16n);
    expect(decimal(" 123 ")).toBe(123n);
    expect(quantity(" 0xZZ ")).toBeUndefined();
    expect(decimal(" 0123 ")).toBeUndefined();
    expect(decimal("   ")).toBeUndefined();
    expect(quantity(16)).toBeUndefined();
  });
});
