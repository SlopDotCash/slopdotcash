// spec/settlement/publicRecords.md, "The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart"
import { describe, expect, it } from "vitest";
import { moneyReceived } from "../src/screens/profiles/profile.ts";

const vaultPayment = (network: string, chain: string, assetAddress: string, netBase: string) =>
  ({
    id: "slop:2026-11",
    projectId: "slop",
    network,
    chain,
    contributionMonth: "2026-11",
    assetAddress,
    assetDecimals: 6,
    netBase,
    transactionId: "0x" + "a".repeat(64),
    indexedAt: "2026-12-03T00:00:00.000Z",
  }) as never;

describe("profile received total asset spelling", () => {
  it("counts a Base USDC vault payment recorded with an uppercase 0X prefix", () => {
    const payment = vaultPayment("base-mainnet", "base", "0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913", "50000000");
    expect(moneyReceived({ tier: "production", direct: [], vault: [payment] })).toBe(50_000_000n);
  });

  it("keeps Solana mint comparison case-sensitive", () => {
    const payment = vaultPayment("solana-mainnet", "solana", "epjfwdd5aufqssqem2qn1xzybapc8g4weggkzwydt1v", "50000000");
    expect(moneyReceived({ tier: "production", direct: [], vault: [payment] })).toBe(0n);
  });
});
