// spec/fees/buybackDistribution.md, "The month's amount is split across projects by weight, and no project receives more than the cap"
import { describe, expect, it } from "vitest";
import { referenceStablecoin } from "../src/buybackDistribution/month.vibe";

describe("referenceStablecoin", () => {
  it("a reference stablecoin recorded with an uppercase 0X prefix still counts the month's weight", () => {
    expect(referenceStablecoin("base-mainnet", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 6)).toBe(true);
    expect(referenceStablecoin("base-mainnet", "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", 6)).toBe(true);
    expect(referenceStablecoin("base-mainnet", "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", 18)).toBe(false);
    expect(referenceStablecoin("solana-mainnet", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6)).toBe(true);
    expect(referenceStablecoin("solana-mainnet", "epjfWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6)).toBe(false);
    expect(referenceStablecoin("not-a-network", "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", 6)).toBe(false);
  });
});
