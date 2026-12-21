// spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet's own signature"
import { describe, expect, it } from "vitest";
import { contractSignature } from "../src/chain/evm/transactions.ts";

const signature = `0x${"11".repeat(32)}${"0".repeat(63)}1${"1b"}`;

describe("contract signatures", () => {
  it("reads a padded contract signature as the signature", () => {
    expect(contractSignature(` ${signature.toUpperCase().replace("0X", "0x")} `)).toBe(signature);
    expect(contractSignature(` 0x${"11".repeat(32)}${"ff".repeat(32)}1b `)).toBeUndefined();
    expect(contractSignature("  ")).toBeUndefined();
  });
});
