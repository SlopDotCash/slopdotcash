import { describe, expect, it } from "vitest";
import { feeOn, receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const payment = (id: string, asset: string, day: number): VaultPayment => ({
  id,
  projectId: "feed",
  network: "base-mainnet",
  month: "2026-10",
  asset,
  decimals: 6,
  net: 100_000_000n,
  tx: `0x${id.repeat(64)}`,
  indexedAt: `2026-11-0${day}T00:00:00.000Z`,
});

describe("receipt asset grouping", () => {
  it("groups checksummed and lowercase spellings of one EVM asset into one receipt", () => {
    const payments = [
      payment("a", "0x833589fCD6eDb6E08f4c7C32D4f71b54bDA02913", 1),
      payment("b", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", 2),
    ];
    const items = receiptsFrom({
      payments,
      recipients: new Map(payments.map((row, index) => [row.id, { actor: String(55_551 + index), login: `user${index}` }])),
      projects: new Map([
        [
          "feed",
          {
            id: "feed",
            name: "Feed",
            steward: { github: { type: "User", actorId: "99999" } },
            rewardAsset: { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC" },
          },
        ],
      ]),
      totals: new Map([
        [
          "feed|base-mainnet|0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
          { paid: 200_000_000n, fees: feeOn(100_000_000n) * 2n, reserved: 0n },
        ],
      ]),
      confirmed: new Set(payments.map((row) => `${row.network}:${row.tx}`)),
      now: new Date("2026-11-10T00:00:00.000Z"),
      teamIds: [],
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ total: "200", contributors: 2 });
  });
});
