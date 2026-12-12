// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { feeOn, groupKey, receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const lower = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const mixed = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

function payment(id: string, asset: string): VaultPayment {
  return {
    id,
    projectId: "feed",
    network: "base-mainnet",
    month: "2026-10",
    asset,
    decimals: 6,
    net: 100_000_000n,
    tx: `0x${id.repeat(64)}`,
    indexedAt: "2026-11-01T00:00:00.000Z",
  };
}

describe("receipt asset address case", () => {
  it("groups checksummed and lowercase spellings of one EVM asset together", () => {
    expect(groupKey("feed", "2026-10", "base-mainnet", mixed)).toBe(groupKey("feed", "2026-10", "base-mainnet", lower));
    const payments = [payment("a", lower), payment("b", mixed)];
    const items = receiptsFrom({
      payments,
      recipients: new Map(payments.map((row, index) => [row.id, { actor: String(55_551 + index), login: `user${index}` }])),
      projects: new Map([
        ["feed", { id: "feed", name: "Feed", steward: { github: { type: "User", actorId: "99999" } }, rewardAsset: { address: lower, symbol: "USDC" } }],
      ]),
      totals: new Map([[`feed|base-mainnet|${lower}`, { paid: 200_000_000n, fees: feeOn(200_000_000n, "2026-10"), reserved: 0n }]]),
      confirmed: new Set(payments.map((row) => `${row.network}:${row.tx}`)),
      previous: [],
      now: new Date("2026-11-10T00:00:00.000Z"),
      teamIds: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.total).toBe("200");
    expect(items[0]?.contributors).toBe(2);
  });
});
