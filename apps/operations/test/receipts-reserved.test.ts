// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { keepPublished } from "../src/release/record/build.vibe";
import { feeOn, receiptsFrom, type ReceiptItem, type VaultPayment } from "../src/release/record/receipts.ts";

const citation = 'spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"';
const USDC_SOL = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const pay = (id: string, month: string, net: bigint, tx: string, at: string): VaultPayment => ({
  id, projectId: "feed", network: "solana-mainnet", month, asset: USDC_SOL, decimals: 6, net, tx, indexedAt: at,
});

type MalformedPreviousReceipt = Omit<ReceiptItem, "assetAddress"> & { readonly assetAddress?: undefined };

const novemberReceipt = (): ReceiptItem => {
  const payments = [pay("p-nov", "2026-11", 375_840_000n, "sigNov", "2026-12-06T01:05:24.099Z")];
  const [november] = receiptsFrom({
    payments,
    recipients: new Map([["p-nov", { actor: "222", login: "bob" }]]),
    projects: new Map([["feed", { name: "Feed" }]]),
    totals: new Map([[`feed|solana-mainnet|${USDC_SOL}`, { paid: 483_400_000n, fees: 9_865_000n, reserved: 102_326_112n }]]),
    confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
    now: new Date("2026-12-07T01:48:02.661Z"),
  });
  if (november === undefined) throw new Error("November receipt missing");
  return november;
};

describe("Release receipt reserved amount", () => {
  it(`shows the project-wide held amount only on the latest month receipt (${citation})`, () => {
    const payments = [
      pay("p-oct", "2026-10", 107_560_000n, "sigOct", "2026-11-18T04:10:16.706Z"),
      pay("p-nov", "2026-11", 375_840_000n, "sigNov", "2026-12-06T01:05:24.099Z"),
    ];
    const items = receiptsFrom({
      payments,
      recipients: new Map([
        ["p-oct", { actor: "111", login: "alice" }],
        ["p-nov", { actor: "222", login: "bob" }],
      ]),
      projects: new Map([["feed", { name: "Feed" }]]),
      totals: new Map([[`feed|solana-mainnet|${USDC_SOL}`, { paid: 483_400_000n, fees: 9_865_000n, reserved: 102_326_112n }]]),
      confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
      now: new Date("2026-12-07T01:48:02.661Z"),
    });
    expect(items.map((r) => [r.month, r.total, r.reserved])).toEqual([
      ["2026-10", "107.56", null],
      ["2026-11", "375.84", "102.33"],
    ]);
  });

  it(`treats a checksummed and a lowercase EVM asset address as one held amount (${citation})`, () => {
    const lower = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const checksummed = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    const evmPay = (id: string, month: string, asset: string, net: bigint, tx: string, at: string): VaultPayment => ({
      id, projectId: "feed", network: "base-mainnet", month, asset, decimals: 6, net, tx, indexedAt: at,
    });
    const payments = [
      evmPay("p-oct", "2026-10", checksummed, 107_560_000n, `0x${"a".repeat(64)}`, "2026-11-18T04:10:16.706Z"),
      evmPay("p-nov", "2026-11", lower, 375_840_000n, `0x${"b".repeat(64)}`, "2026-12-06T01:05:24.099Z"),
    ];
    const totals = new Map([
      [`feed|base-mainnet|${checksummed}`, { paid: 300_000_000n, fees: 5_000_000n, reserved: 60_000_000n }],
      [`feed|base-mainnet|${lower}`, { paid: 183_400_000n, fees: 4_865_000n, reserved: 42_326_112n }],
    ]);
    const items = receiptsFrom({
      payments,
      recipients: new Map([
        ["p-oct", { actor: "111", login: "alice" }],
        ["p-nov", { actor: "222", login: "bob" }],
      ]),
      projects: new Map([["feed", { name: "Feed" }]]),
      totals,
      confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
      now: new Date("2026-12-07T01:48:02.661Z"),
    });
    expect(items.map((r) => [r.month, r.total, r.reserved])).toEqual([
      ["2026-10", "107.56", null],
      ["2026-11", "375.84", "102.33"],
    ]);
  });

  it(`groups checksummed and lowercase EVM asset payments from one month into one receipt (${citation})`, () => {
    const lower = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const checksummed = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    const evmPay = (id: string, asset: string, net: bigint, tx: string, at: string): VaultPayment => ({
      id, projectId: "feed", network: "base-mainnet", month: "2026-10", asset, decimals: 6, net, tx, indexedAt: at,
    });
    const payments = [
      evmPay("p-checksummed", checksummed, 100_000_000n, `0x${"a".repeat(64)}`, "2026-11-18T04:10:16.706Z"),
      evmPay("p-lower", lower, 50_000_000n, `0x${"b".repeat(64)}`, "2026-11-19T04:10:16.706Z"),
    ];
    const items = receiptsFrom({
      payments,
      recipients: new Map([
        ["p-checksummed", { actor: "111", login: "alice" }],
        ["p-lower", { actor: "222", login: "bob" }],
      ]),
      projects: new Map([["feed", { name: "Feed" }]]),
      totals: new Map([
        [`feed|base-mainnet|${lower}`, { paid: 150_000_000n, fees: feeOn(100_000_000n) + feeOn(50_000_000n), reserved: 0n }],
      ]),
      confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
      now: new Date("2026-12-07T01:48:02.661Z"),
      teamIds: [],
    });
    expect(items.map((r) => [r.month, r.total, r.contributors, r.privateRecords, r.feeExact])).toEqual([
      ["2026-10", "150", 2, false, true],
    ]);
  });

  it(`sums totals split across lowercase and checksummed keys (${citation})`, () => {
    const lower = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    const checksummed = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    const evmPay = (id: string, asset: string, net: bigint, tx: string, at: string): VaultPayment => ({
      id, projectId: "feed", network: "base-mainnet", month: "2026-10", asset, decimals: 6, net, tx, indexedAt: at,
    });
    const payments = [
      evmPay("p-checksummed", checksummed, 100_000_000n, `0x${"a".repeat(64)}`, "2026-11-18T04:10:16.706Z"),
      evmPay("p-lower", lower, 50_000_000n, `0x${"b".repeat(64)}`, "2026-11-19T04:10:16.706Z"),
    ];
    const items = receiptsFrom({
      payments,
      recipients: new Map([
        ["p-checksummed", { actor: "111", login: "alice" }],
        ["p-lower", { actor: "222", login: "bob" }],
      ]),
      projects: new Map([[ "feed", { name: "Feed" } ]]),
      totals: new Map([
        [`feed|base-mainnet|${lower}`, { paid: 100_000_000n, fees: feeOn(100_000_000n), reserved: 10_000_000n }],
        [`feed|base-mainnet|${checksummed}`, { paid: 50_000_000n, fees: feeOn(50_000_000n), reserved: 5_000_000n }],
      ]),
      confirmed: new Set(payments.map((p) => `${p.network}:${p.tx}`)),
      now: new Date("2026-12-07T01:48:02.661Z"),
      teamIds: [],
    });
    // 100 + 50 = 150 paid across the two casings: nothing is dropped, so
    // privateRecords/feeExact see the full totals and reserved sums too.
    expect(items.map((r) => [r.month, r.total, r.reserved, r.privateRecords, r.feeExact])).toEqual([
      ["2026-10", "150", "15", false, true],
    ]);
  });

  it(`clears the held amount on a published receipt that is not regenerated once a later month exists (${citation})`, () => {
    const november = novemberReceipt();
    const october = { ...november, anchor: "feed-2026-10-solana-usdc", month: "2026-10", total: "107.56", reserved: "102.33" };
    const items = keepPublished([october], [november]);
    expect(items.map((r) => [r.month, r.total, r.reserved])).toEqual([
      ["2026-11", "375.84", "102.33"],
      ["2026-10", "107.56", null],
    ]);
  });

  it(`carries a malformed previous item forward unchanged instead of failing the rebuild (${citation})`, () => {
    const november = novemberReceipt();
    const october = { ...november, anchor: "feed-2026-10-solana-usdc", month: "2026-10", total: "107.56", reserved: "102.33" };
    const malformed: MalformedPreviousReceipt = {
      ...october,
      anchor: "feed-2026-09-base-usdc",
      month: "2026-09",
      network: "base-mainnet",
      assetAddress: undefined,
    };
    const items = keepPublished([malformed as unknown as ReceiptItem, october], [november]);
    expect(items.map((r) => [r.month, r.reserved])).toEqual([
      ["2026-11", "102.33"],
      ["2026-09", "102.33"],
      ["2026-10", null],
    ]);
  });
});
