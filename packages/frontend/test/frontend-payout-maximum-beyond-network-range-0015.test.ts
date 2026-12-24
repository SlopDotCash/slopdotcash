// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { MAX_BASE_UNITS, MAX_SOLANA_BASE_UNITS } from "@repo/settlement/kernels/amounts";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout fee maximum", () => {
  it("takes no fee for a gross beyond the network range even under a wider maximum", () => {
    expect(payoutFee({ gross: MAX_BASE_UNITS + 1n, policy: "ordinary", maximum: MAX_BASE_UNITS * 2n })).toBeUndefined();
    expect(payoutFee({ gross: MAX_BASE_UNITS + 5n, policy: "security-bounty", maximum: MAX_BASE_UNITS * 2n })).toBeUndefined();
  });

  it("still fees an ordinary gross, and a narrower maximum still narrows", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: "ordinary" })).toBe(20_000n);
    expect(payoutFee({ gross: MAX_BASE_UNITS, policy: "ordinary", maximum: MAX_BASE_UNITS * 2n })).toBe((MAX_BASE_UNITS + 49n) / 50n);
    expect(payoutFee({ gross: MAX_SOLANA_BASE_UNITS + 1n, policy: "ordinary", maximum: MAX_SOLANA_BASE_UNITS })).toBeUndefined();
  });
});
