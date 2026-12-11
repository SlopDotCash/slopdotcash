// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { feeOn, groupKey, receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const lower = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const checksummed = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

describe("receipt asset address case", () => {
  it(`keeps one month's payments in one receipt when the EVM asset address case differs (${citation})`, () => {
    const pay = (id: string, asset: string, net: bigint, tx: string, at: string): VaultPayment => ({
      id, projectId: "feed", network: "base-mainnet", month: "2026-10", asset, decimals: 6, net, tx, indexedAt: at,
    });
    const payments = [
      pay("p1", checksummed, 107_560_000n, `0x${"a".repeat(64)}`, "2026-11-18T04:10:16.706Z"),
      pay("p2", lower, 92_440_000n, `0x${"b".repeat(64)}`, "2026-11-19T04:10:16.706Z"),
    ];
    const items = receiptsFrom({
      payments,
      recipients: new Map([
        ["p1", { actor: "111", login: "alice" }],
        ["p2", { actor: "222", login: "bob" }],
      ]),
      projects: new Map([["feed", { name: "Feed" }]]),
      totals: new Map([
        [`feed|base-mainnet|${lower}`, { paid: 200_000_000n, fees: feeOn(107_560_000n) + feeOn(92_440_000n), reserved: 0n }],
      ]),
      confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
      now: new Date("2026-12-07T01:48:02.661Z"),
      teamIds: [],
    });
    expect(items.map((r) => [r.anchor, r.total, r.contributors, r.privateRecords, r.feeExact])).toEqual([
      ["feed-2026-10", "200", 2, false, true],
    ]);
  });

  it(`folds EVM asset address case in the group key but keeps Solana case (${citation})`, () => {
    expect(groupKey("feed", "2026-10", "base-mainnet", checksummed)).toBe(
      groupKey("feed", "2026-10", "base-mainnet", lower),
    );
    expect(groupKey("feed", "2026-10", "solana-mainnet", "AbC")).not.toBe(
      groupKey("feed", "2026-10", "solana-mainnet", "aBc"),
    );
  });
});
