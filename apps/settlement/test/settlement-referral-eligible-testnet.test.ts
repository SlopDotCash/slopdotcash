// spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order"
import { describe, expect, it } from "vitest";
import { eligibleSymbol } from "../src/referrals/source.vibe";

describe('referral eligible asset (spec/settlement/referralAccrual.md, "A complete immutable source snapshot is filed in ordinal-month order")', () => {
  it("accrues only on a mainnet reference stablecoin, never a testnet one", () => {
    expect(eligibleSymbol("base-mainnet", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6)).toBe("USDC");
    expect(eligibleSymbol("solana-mainnet", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6)).toBe("USDC");
    expect(eligibleSymbol("base-sepolia", "0x036cbd53842c5426634e7929541ec2318f3dcf7e", 6)).toBeUndefined();
    expect(eligibleSymbol("solana-devnet", "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", 6)).toBeUndefined();
    expect(eligibleSymbol("robinhood-testnet", "0x7e955252e15c84f5768b83c41a71f9eba181802f", 6)).toBeUndefined();
    expect(eligibleSymbol("ethereum-sepolia", "0x1c7d4b196cb0c7b01d743fbc6116a902379c7238", 6)).toBeUndefined();
  });
});
