// spec/settlement/money.md, "Ordinary fees round upward and private splits require exact division"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";
import { payoutFee } from "../src/kernels/payout.ts";

describe("payout and disposition recording spelling", () => {
  it("charges a padded ordinary payout the ordinary fee", () => {
    expect(payoutFee({ gross: 1_000_000n, policy: " Ordinary " as never })).toBe(payoutFee({ gross: 1_000_000n, policy: "ordinary" }));
    expect(payoutFee({ gross: 1_000_000n, policy: "ordinary" })).toBeDefined();
    expect(payoutFee({ gross: 1_000_000n, policy: " Security-Bounty " as never }))
      .toBe(payoutFee({ gross: 1_000_000n, policy: "security-bounty" }));
  });

  it("counts a wallet authorized in time on a padded chain", () => {
    const wallets = [{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 10 }];
    expect(walletRegisteredInTime(wallets, "base", 20)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 10 }], " Base ", 20)).toBe(true);
    expect(walletRegisteredInTime(wallets, "solana", 20)).toBe(false);
    expect(walletRegisteredInTime(wallets, "base", 10)).toBe(false);
  });
});
