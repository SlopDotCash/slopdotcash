// spec/settlement/publicRecords.md, "Story: Publish finalized payments without fabricating a total"
import { describe, expect, it } from "vitest";
import { type CycleShare, moneyReceived } from "../src/screens/profiles/profile.ts";

const cycle = (projectId: string, cycleId: string, paidMinor: string, currency: "USDC" | null = "USDC"): CycleShare =>
  ({ contributor: { state: "paid", paidMinor }, cycle: { projectId, cycleId, reward: { currency } } }) as CycleShare;

const vault = (projectId: string, contributionMonth: string | null, netBase: string) =>
  ({
    id: `${projectId}:${contributionMonth}`,
    projectId,
    network: "base-mainnet",
    chain: "base",
    contributionMonth,
    assetAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    assetDecimals: 6,
    netBase,
    transactionId: "0x" + "a".repeat(64),
    indexedAt: "2026-12-03T00:00:00.000Z",
  }) as never;

describe("profile received total", () => {
  it("counts a paid cycle once when its vault payment is also listed", () => {
    expect(moneyReceived({ tier: "production", cycles: [cycle("slop", "2026-11", "200000000")], direct: [], vault: [vault("slop", "2026-11", "200000000")] })).toBe(200_000_000n);
  });

  it("sums only direct transfers and vault payments, whatever cycles are listed", () => {
    expect(moneyReceived({ tier: "production", cycles: [cycle("slop", "2026-10", "200000000")], direct: [], vault: [vault("slop", "2026-11", "50000000")] })).toBe(50_000_000n);
    expect(moneyReceived({ tier: "production", cycles: [cycle("other", "2026-11", "200000000")], direct: [], vault: [vault("slop", "2026-11", "50000000")] })).toBe(50_000_000n);
    const direct = [{ projectId: "slop", contributionMonth: "2026-11", githubUserId: "1001", login: "alice", network: "base-mainnet", chain: "base", recipient: "0x00000000000000000000000000000000000a11ce", amountMicro: "70000000", transactionId: "0x" + "c".repeat(64), blockTime: "2026-12-03T00:00:00.000Z" }] as const;
    expect(moneyReceived({ tier: "production", cycles: [cycle("slop", "2026-11", "200000000")], direct, vault: [] })).toBe(70_000_000n);
    expect(moneyReceived({ tier: "production", cycles: [cycle("slop", "2026-11", "200000000")], direct, vault: [vault("slop", "2026-11", "10000")] })).toBe(70_010_000n);
  });

  it("keeps a non-USDC cycle amount out of the dollar total", () => {
    expect(moneyReceived({ tier: "production", cycles: [cycle("token", "2026-11", "25000000000000", null)], direct: [], vault: [] })).toBe(0n);
  });

  it("uses the payment feeds when the cycle index is unavailable", () => {
    const payments = [vault("slop", "2026-11", "50000000")];
    expect(moneyReceived({ tier: "production", cycles: undefined, direct: [], vault: payments })).toBe(50_000_000n);
    expect(moneyReceived({ tier: "production", cycles: undefined, direct: undefined, vault: payments })).toBeUndefined();
    expect(moneyReceived({ tier: "production", cycles: undefined, direct: [], vault: undefined })).toBeUndefined();
  });
});
