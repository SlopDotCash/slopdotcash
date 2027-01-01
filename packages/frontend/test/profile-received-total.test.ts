// spec/settlement/publicRecords.md, "Story: Publish finalized payments without fabricating a total"; spec/settlement/publicRecords.md, "The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart"
import { describe, expect, it } from "vitest";
import { moneyReceived } from "../src/screens/profiles/profile.ts";

const vault = (projectId: string, contributionMonth: string | null, netBase: string, asset: { readonly assetAddress: string; readonly assetDecimals: number } = { assetAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", assetDecimals: 6 }) =>
  ({
    id: `${projectId}:${contributionMonth}`,
    projectId,
    network: "base-mainnet",
    chain: "base",
    contributionMonth,
    ...asset,
    netBase,
    transactionId: "0x" + "a".repeat(64),
    indexedAt: "2026-12-03T00:00:00.000Z",
  }) as never;

describe("profile received total", () => {
  it("sums the USD-micro vault net once, with no cycle amount added on top (spec/settlement/publicRecords.md, \"The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart\")", () => {
    expect(moneyReceived({ tier: "production", direct: [], vault: [vault("slop", "2026-11", "200000000")] })).toBe(200_000_000n);
  });

  it("sums only direct transfers and USD-micro vault payments (spec/settlement/publicRecords.md, \"The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart\")", () => {
    expect(moneyReceived({ tier: "production", direct: [], vault: [vault("slop", "2026-11", "50000000")] })).toBe(50_000_000n);
    const direct = [{ projectId: "slop", contributionMonth: "2026-11", githubUserId: "1001", login: "alice", network: "base-mainnet", chain: "base", recipient: "0x00000000000000000000000000000000000a11ce", amountMicro: "70000000", transactionId: "0x" + "c".repeat(64), blockTime: "2026-12-03T00:00:00.000Z" }] as const;
    expect(moneyReceived({ tier: "production", direct, vault: [] })).toBe(70_000_000n);
    expect(moneyReceived({ tier: "production", direct, vault: [vault("slop", "2026-11", "10000")] })).toBe(70_010_000n);
  });

  it("keeps a vault payment in another asset out of the dollar total (spec/settlement/publicRecords.md, \"The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart\")", () => {
    expect(moneyReceived({ tier: "production", direct: [], vault: [vault("token", "2026-11", "25000000000000", { assetAddress: "0x0000000000000000000000000000000000000001", assetDecimals: 18 })] })).toBe(0n);
    expect(moneyReceived({ tier: "production", direct: [], vault: [vault("token", "2026-11", "250000000", { assetAddress: "0x0000000000000000000000000000000000000001", assetDecimals: 6 })] })).toBe(0n);
  });

  it("is undefined until both the direct and vault feeds are present (spec/settlement/publicRecords.md, \"The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart\")", () => {
    const payments = [vault("slop", "2026-11", "50000000")];
    expect(moneyReceived({ tier: "production", direct: [], vault: payments })).toBe(50_000_000n);
    expect(moneyReceived({ tier: "production", direct: undefined, vault: payments })).toBeUndefined();
    expect(moneyReceived({ tier: "production", direct: [], vault: undefined })).toBeUndefined();
  });

  it("counts a vault payment whose asset address is spelled with an uppercase 0X prefix (spec/settlement/publicRecords.md, \"The received total sums only 6-decimal reference stablecoins in micro-dollars over at most 20,000 records and keeps other assets apart\")", () => {
    expect(moneyReceived({ tier: "production", direct: [], vault: [vault("slop", "2026-11", "50000000", { assetAddress: "0X833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", assetDecimals: 6 })] })).toBe(50_000_000n);
  });
});
