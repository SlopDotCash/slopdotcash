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
  native: "0x0000000000000000000000000000000000000000",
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

function build(payments: VaultPayment[], prevItems: ReceiptItem[], rewardAsset: string, rewardNetwork?: string) {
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
          rewardAsset: { address: rewardAsset, symbol: "USDC", ...(rewardNetwork === undefined ? {} : { network: rewardNetwork }) },
        },
      ],
    ]),
    totals: new Map(
      payments.map((row) => [
        `feed|${row.network}|${row.asset}`,
        { paid: 100_000_000n, fees: feeOn(100_000_000n, "2026-10"), reserved: 0n },
      ]),
    ),
    confirmed: new Set(payments.map((row) => `${row.network}:${row.tx}`)),
    previous: prevItems,
    now: new Date("2026-11-10T00:00:00.000Z"),
    teamIds: [],
  });
}

describe("receipt anchors", () => {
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

  it('shows the fee of the month each award was earned in (spec/settlement/money.md, "The project pool fee follows the reward month: 2% through December 2026 and 10% from January 2027")', () => {
    const months = ["2026-12", "2027-01"];
    const items = build(months.map((month, index) => ({ ...payment(String(index), assets.reward, 1), month })), [], assets.reward);
    expect(new Map(items.map((item) => [item.month, [item.total, item.fee]]))).toEqual(new Map([["2026-12", ["100", "2.04"]], ["2027-01", ["100", "11.11"]]]));
    expect([null, ...months].map((month) => feeOn(90n, month))).toEqual([2n, 2n, 10n]);
  });

  it(`does not name another network's coin or token with the reward asset's symbol (${citation})`, () => {
    for (const address of [assets.native, assets.reward]) {
      const items = build([payment("a", address, 1), { ...payment("b", address, 2), network: "ethereum" }], [], address, "ethereum");
      expect(items.map((item) => [item.network, item.asset])).toEqual([["ethereum", "USDC"]]);
    }
  });

  it(`keeps the reward symbol when the record names this network in another spelling or not at all (${citation})`, () => {
    for (const named of [undefined, "", "base", "base-mainnet", "Base", " base "]) {
      const items = build([payment("a", assets.reward, 1)], [], assets.reward, named);
      expect(items.map((item) => [item.network, item.asset])).toEqual([["base-mainnet", "USDC"]]);
    }
  });
});
