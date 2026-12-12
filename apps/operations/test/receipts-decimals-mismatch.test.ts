// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { receiptsFrom, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const pay = (id: string, decimals: number, net: bigint, tx: string, at: string): VaultPayment => ({
  id, projectId: "feed", network: "solana-mainnet", month: "2026-11", asset: USDC_SOL, decimals, net, tx, indexedAt: at,
});

const run = (payments: VaultPayment[], previous: Parameters<typeof receiptsFrom>[0]["previous"] = []) =>
  receiptsFrom({
    payments,
    recipients: new Map(payments.map((p, i) => [p.id, { actor: String(111 + i), login: `user${i}` }])),
    projects: new Map([["feed", { name: "Feed" }]]),
    totals: new Map([[`feed|solana-mainnet|${USDC_SOL}`, { paid: 10_000_000n, fees: 0n, reserved: 0n }]]),
    confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
    previous,
    now: new Date("2026-12-07T01:48:02.661Z"),
  });

describe("Release receipt decimal scale", () => {
  it(`does not publish a group whose payments name two decimal scales (${citation})`, () => {
    const items = run([
      pay("p-six", 6, 5_000_000n, "sigSix", "2026-12-06T01:05:24.099Z"),
      pay("p-eighteen", 18, 5_000_000_000_000_000_000n, "sigEighteen", "2026-12-06T02:05:24.099Z"),
    ]);
    expect(items).toEqual([]);
  });

  it(`keeps a published receipt when a later row names another scale (${citation})`, () => {
    const first = run([
      pay("p-a", 6, 5_000_000n, "sigA", "2026-12-06T01:05:24.099Z"),
      pay("p-b", 6, 5_000_000n, "sigB", "2026-12-06T02:05:24.099Z"),
    ]);
    const second = run([
      pay("p-a", 6, 5_000_000n, "sigA", "2026-12-06T01:05:24.099Z"),
      pay("p-b", 6, 5_000_000n, "sigB", "2026-12-06T02:05:24.099Z"),
      pay("p-eighteen", 18, 5_000_000_000_000_000_000n, "sigEighteen", "2026-12-06T03:05:24.099Z"),
    ], first);
    expect(second).toEqual(first);
  });

  it(`still publishes a group on one decimal scale (${citation})`, () => {
    const items = run([
      pay("p-a", 6, 5_000_000n, "sigA", "2026-12-06T01:05:24.099Z"),
      pay("p-b", 6, 5_000_000n, "sigB", "2026-12-06T02:05:24.099Z"),
    ]);
    expect(items.map((r) => r.total)).toEqual(["10"]);
  });
});
