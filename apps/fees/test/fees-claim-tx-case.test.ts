// spec/fees/conversion.md, "A claim delivers the accrued amount to the configured fee wallet and shares the native budget"
import { describe, expect, it } from "vitest";
import { withoutOwnClaims } from "../src/claims/accrual.vibe";

describe("fees own claim exclusion", () => {
  it("a Solana signature differing only in case is not our claim", () => {
    const own = { amounts: new Map(), transactions: new Set(["AbC123", "0xabc123"]) };
    const transfers = [
      { receipt: "AbC123:0", token: "usdc", amount: 1n },
      { receipt: "aBc123:0", token: "usdc", amount: 2n },
      { receipt: "0xABC123:0", token: "usdc", amount: 3n },
    ];
    expect(withoutOwnClaims(transfers, own).map((transfer) => transfer.amount)).toEqual([2n]);
  });
});
