// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { feeOn, receiptsFrom, type ReceiptItem, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const assets = {
  stable: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  reward: "0x1111111111111111111111111111111111111111",
  rotated1: "0x2222222222222222222222222222222222222222",
  rotated2: "0x3333333333333333333333333333333333333333",
};

function payment(id: string, asset: string, day: number): VaultPayment {
  return {
    id,
    projectId: "feed",
    network: "base-mainnet",
    month: "2026-10",
    asset,
    decimals: 6,
    net: 100_000_000n,
    tx: `0x${id.repeat(64)}`,
    indexedAt: `2026-11-0${day}T00:00:00.000Z`,
  };
}

function previous(assetAddress: string, anchor: string): ReceiptItem {
  return {
    anchor,
    url: `https://slop.cash/receipts#${anchor}`,
    projectId: "feed",
    project: "Feed",
    month: "2026-10",
    network: "base-mainnet",
    networkName: "Base",
    asset: "USDC",
    assetAddress,
    stable: false,
    contributors: 1,
    total: "100",
    fee: "2.04",
    feeExact: true,
    recipients: [],
    own: null,
    privateRecords: false,
    reserved: null,
    firstSentAt: "2026-11-03T00:00:00.000Z",
    lastSentAt: "2026-11-03T00:00:00.000Z",
    publishedAt: "2026-11-03T01:00:00.000Z",
    merges: null,
  };
}

describe("receipt anchors", () => {
  it(`keeps every receipt anchor unique when the project, network and symbol fallbacks are all taken (${citation})`, () => {
    const payments = [
      payment("a", assets.stable, 1),
      payment("b", assets.reward, 2),
      payment("c", assets.rotated1, 3),
      payment("d", assets.rotated2, 4),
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
            rewardAsset: { address: assets.reward, symbol: "USDC" },
          },
        ],
      ]),
      totals: new Map(
        payments.map((row) => [
          `feed|base-mainnet|${row.asset}`,
          { paid: 100_000_000n, fees: feeOn(100_000_000n), reserved: 0n },
        ]),
      ),
      confirmed: new Set(payments.map((row) => `base-mainnet:${row.tx}`)),
      previous: [
        previous(assets.rotated1, "feed-2026-10"),
        previous(assets.rotated2, "feed-2026-10-base-mainnet-usdc"),
      ],
      now: new Date("2026-11-10T00:00:00.000Z"),
      teamIds: [],
    });

    expect(items.map((item) => item.anchor)).toEqual([
      "feed-2026-10",
      "feed-2026-10-base-mainnet",
      "feed-2026-10-base-mainnet-usdc",
      "feed-2026-10-base-mainnet-usdc-2",
    ]);
    expect(new Set(items.map((item) => item.url)).size).toBe(items.length);
  });
});
