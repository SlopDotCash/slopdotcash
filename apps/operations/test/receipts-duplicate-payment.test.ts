// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { feeOn, receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const asset = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

function payment(id: string, txDigit: string): VaultPayment {
  return {
    id,
    projectId: "feed",
    network: "base-mainnet",
    month: "2026-10",
    asset,
    decimals: 6,
    net: 100_000_000n,
    tx: `0x${txDigit.repeat(64)}`,
    indexedAt: "2026-11-01T00:00:00.000Z",
  };
}

function build(payments: VaultPayment[]) {
  return receiptsFrom({
    payments,
    recipients: new Map(payments.map((row) => [row.id, { actor: "55551", login: "user0" }])),
    projects: new Map([
      [
        "feed",
        {
          id: "feed",
          name: "Feed",
          steward: { github: { type: "User", actorId: "99999" } },
          rewardAsset: { address: asset, symbol: "USDC" },
        },
      ],
    ]),
    totals: new Map([
      [`feed|base-mainnet|${asset}`, { paid: 100_000_000n, fees: feeOn(100_000_000n), reserved: 0n }],
    ]),
    confirmed: new Set(payments.map((row) => `${row.network}:${row.tx}`)),
    previous: [],
    now: new Date("2026-11-10T00:00:00.000Z"),
    teamIds: [],
  });
}

describe("receipt duplicate payments", () => {
  it(`counts a payment id repeated by overlapping pages once (${citation})`, () => {
    const row = payment("pay-1", "a");
    const items = build([row, { ...row }]);
    expect(items).toHaveLength(1);
    expect(items[0]?.total).toBe("100");
    expect(items[0]?.fee).toBe("2.04");
    expect(items[0]?.contributors).toBe(1);
    expect(items[0]?.recipients[0]?.received).toBe("100");
    expect(items[0]?.recipients[0]?.transactions).toHaveLength(1);
    expect(items[0]?.privateRecords).toBe(false);
    expect(items[0]?.feeExact).toBe(true);
  });

  it(`still sums distinct payment ids for the same recipient (${citation})`, () => {
    const items = build([payment("pay-1", "a"), payment("pay-2", "b")]);
    expect(items).toHaveLength(1);
    expect(items[0]?.total).toBe("200");
    expect(items[0]?.recipients[0]?.received).toBe("200");
    expect(items[0]?.recipients[0]?.transactions).toHaveLength(2);
  });
});
