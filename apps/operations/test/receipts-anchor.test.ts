// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { keepPublished } from "../src/release/record/build.vibe";
import { feeOn, receiptsFrom, type ReceiptItem, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';

const assets = {
  stable: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  reward: "0x1111111111111111111111111111111111111111",
  rotated1: "0x2222222222222222222222222222222222222222",
  rotated2: "0x3333333333333333333333333333333333333333",
  rotated3: "0x4444444444444444444444444444444444444444",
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

function build(payments: VaultPayment[], prevItems: ReceiptItem[], rewardAsset: string) {
  return receiptsFrom({
    payments,
    recipients: new Map(payments.map((row, index) => [row.id, { actor: String(55_551 + index), login: `user${index}` }])),
    projects: new Map([
      [
        "feed",
        {
          id: "feed",
          name: "Feed",
          steward: { github: { type: "User", actorId: "99999" } },
          rewardAsset: { address: rewardAsset, symbol: "USDC" },
        },
      ],
    ]),
    totals: new Map(
      payments.map((row) => [
        `feed|${row.network}|${row.asset}`,
        { paid: 100_000_000n, fees: feeOn(100_000_000n), reserved: 0n },
      ]),
    ),
    confirmed: new Set(payments.map((row) => `${row.network}:${row.tx}`)),
    previous: prevItems,
    now: new Date("2026-11-10T00:00:00.000Z"),
    teamIds: [],
  });
}

describe("receipt anchors", () => {
  it(`groups one EVM asset reported checksummed and lowercase as one receipt (${citation})`, () => {
    const checksummed = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    const items = build([payment("a", checksummed, 1), payment("b", assets.stable, 2)], [], assets.stable);
    expect(items).toHaveLength(1);
    expect(items[0]?.assetAddress).toBe(assets.stable);
    expect(items[0]?.contributors).toBe(2);
    expect(items[0]?.total).toBe("200");
  });

  it(`publishes nothing when rows for one asset disagree on decimals (${citation})`, () => {
    const items = build(
      [payment("a", assets.stable, 1), { ...payment("b", assets.stable, 2), decimals: 18 }],
      [],
      assets.stable,
    );
    expect(items).toEqual([]);
  });

  it(`drops payments whose network is only an Object.prototype key (${citation})`, () => {
    const items = build([{ ...payment("a", assets.stable, 1), network: "constructor" }], [], assets.stable);
    expect(items).toEqual([]);
  });

  it(`keeps every receipt anchor unique when the project, network and symbol fallbacks are all taken (${citation})`, () => {
    const payments = [
      payment("a", assets.stable, 1),
      payment("b", assets.reward, 2),
      payment("c", assets.rotated1, 3),
      payment("d", assets.rotated2, 4),
    ];
    const items = build(
      payments,
      [
        previous(assets.rotated1, "feed-2026-10"),
        previous(assets.rotated2, "feed-2026-10-base-mainnet-usdc"),
      ],
      assets.reward,
    );

    expect(items.map((item) => item.anchor)).toEqual([
      "feed-2026-10-base-mainnet",
      "feed-2026-10-base-mainnet-usdc-2",
      "feed-2026-10",
      "feed-2026-10-base-mainnet-usdc",
    ]);
    expect(new Set(items.map((item) => item.url)).size).toBe(items.length);
  });

  it(`never reassigns an omitted receipt's anchor to a new group on rebuild (${citation})`, () => {
    const first = build(
      [
        payment("a", assets.stable, 1),
        payment("b", assets.reward, 2),
        payment("c", assets.rotated1, 3),
        payment("d", assets.rotated2, 4),
      ],
      [
        previous(assets.rotated1, "feed-2026-10"),
        previous(assets.rotated2, "feed-2026-10-base-mainnet-usdc"),
      ],
      assets.reward,
    );
    const omitted = first[1];
    expect(omitted.anchor).toBe("feed-2026-10-base-mainnet-usdc-2");

    const current = build(
      [
        payment("a", assets.stable, 1),
        payment("c", assets.rotated1, 3),
        payment("d", assets.rotated2, 4),
        payment("e", assets.rotated3, 5),
      ],
      [...first],
      assets.rotated3,
    );
    expect(current.map((item) => item.anchor)).toEqual([
      "feed-2026-10-base-mainnet",
      "feed-2026-10",
      "feed-2026-10-base-mainnet-usdc",
      "feed-2026-10-base-mainnet-usdc-3",
    ]);

    const published = keepPublished(first, current);
    const owner = published.find((item) => item.url === omitted.url);
    expect(owner?.assetAddress).toBe(omitted.assetAddress);
    expect(new Set(published.map((item) => item.url)).size).toBe(published.length);
  });

});
