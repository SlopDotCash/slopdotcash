// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { approveCall, coversApproval, hexQuantity } from "../src/wallets/owner/evmCalls.ts";

describe("evm call quantities", () => {
  it("never writes a negative quantity or covers a non-positive gross", () => {
    expect(hexQuantity(-1n)).toBe("0x0");
    expect(hexQuantity(255n)).toBe("0xff");
    const terms = { vault: "0x0000000000000000000000000000000000000001", asset: "0x0000000000000000000000000000000000000002", native: false };
    const zeroApproval = approveCall(terms, 0n).data;
    expect(coversApproval(terms, -1n, zeroApproval)).toBe(false);
    expect(coversApproval(terms, 0n, zeroApproval)).toBe(false);
    expect(coversApproval(terms, 1n, approveCall(terms, 1n).data)).toBe(true);
  });
});
