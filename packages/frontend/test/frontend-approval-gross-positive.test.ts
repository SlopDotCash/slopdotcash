// spec/frontend/batchedDeposit.md, "Capabilities that require a wallet upgrade use the separate-signature path"
import { describe, expect, it } from "vitest";
import { approveCall, coversApproval } from "../src/wallets/owner/evmCalls.ts";
const terms = { vault: "0x0000000000000000000000000000000000000001", asset: "0x0000000000000000000000000000000000000002", native: false };
describe("approval gross positive", () => {
  it("no approval covers a gross naming no amount", () => {
    expect(coversApproval(terms, 0n, approveCall(terms, 0n).data)).toBe(false);
    expect(coversApproval(terms, -1n, approveCall(terms, 0n).data)).toBe(false);
  });
  it("an approval still covers its gross", () => {
    expect(coversApproval(terms, 5n, approveCall(terms, 5n).data)).toBe(true);
  });
});
