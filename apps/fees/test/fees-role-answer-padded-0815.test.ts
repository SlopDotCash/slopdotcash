// spec/fees/conversion.md, "A claim delivers the accrued amount to the configured fee wallet and shares the native budget"
import { describe, expect, it } from "vitest";
import { roleAddress } from "../src/claims/escrowAbi.ts";

const answer = (text: string) => text as Parameters<typeof roleAddress>[0];

describe("role answers", () => {
  it("reads a padded role answer as its address", () => {
    expect(roleAddress(answer(` 0x${"0".repeat(24)}1234567890ABCDEF1234567890abcdef12345678 `))).toBe("0x1234567890abcdef1234567890abcdef12345678");
    expect(roleAddress(answer(" 0x1234 "))).toBeUndefined();
    expect(roleAddress(answer("  "))).toBeUndefined();
  });
});
