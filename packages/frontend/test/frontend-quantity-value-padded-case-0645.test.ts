// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { quantityValue } from "../src/wallets/owner/evmCalls.ts";

describe("quantity recording spelling", () => {
  it("reads a padded or capital-prefixed quantity the same as an ordinary one", () => {
    expect(quantityValue(" 0X10 ")).toBe(16n);
    expect(quantityValue("0X0")).toBe(0n);
    expect(quantityValue("0x10")).toBe(16n);
  });

  it("still reads a leading-zero, blank or non-string answer as no number", () => {
    expect(quantityValue(" 0x01 ")).toBeUndefined();
    expect(quantityValue("0x")).toBeUndefined();
    expect(quantityValue("   ")).toBeUndefined();
    expect(quantityValue(16)).toBeUndefined();
  });
});
