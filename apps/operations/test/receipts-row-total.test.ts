// spec/operations/recordPublication.md, "A receipt's total is the sum of its recipients' amounts"
import { describe, expect, it } from "vitest";
import { feeOn, payment, receiptsFrom } from "../src/release/record/receipts.ts";

const citation = `spec/operations/recordPublication.md, "A receipt's total is the sum of its recipients' amounts"`;

const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const PROJECT = { id: "asi", name: "ASI", steward: { github: { type: "User", actorId: "99999" } } };

function rawPayment(id: string, netBase: string, tx: string, indexedAt: string) {
  return { id, projectId: "asi", network: "robinhood-mainnet", contributionMonth: "2026-10", assetAddress: USDG, assetDecimals: 6, netBase, transactionId: tx, indexedAt };
}

describe("Receipt total is the sum of its recipients' amounts", () => {
  it(`states the row sum as its total when per-row rounding splits from the exact total (${citation})`, () => {
    const rows = [
      { actor: "11111", login: "hermesagent270-commits", netBase: "118714000", tx: `0x${"11".repeat(32)}`, indexedAt: "2026-11-18T16:30:27.503Z" },
      { actor: "22222", login: "ss251", netBase: "9344000", tx: `0x${"22".repeat(32)}`, indexedAt: "2026-11-18T16:30:27.503Z" },
      { actor: "33333", login: "greatcodeeer", netBase: "8214000", tx: `0x${"33".repeat(32)}`, indexedAt: "2026-11-18T16:30:27.503Z" },
      { actor: "44444", login: "mashingaan", netBase: "3384000", tx: `0x${"44".repeat(32)}`, indexedAt: "2026-12-06T06:10:29.676Z" },
      { actor: "55555", login: "zzle1002", netBase: "3384000", tx: `0x${"55".repeat(32)}`, indexedAt: "2026-12-06T06:10:29.676Z" },
    ];
    const payments = rows.map((r) => payment(rawPayment(`pay-${r.actor}`, r.netBase, r.tx, r.indexedAt))).filter((p): p is NonNullable<typeof p> => p !== null);
    expect(payments).toHaveLength(5);
    const fees = payments.reduce((sum, p) => sum + feeOn(p.net), 0n);
    const items = receiptsFrom({
      payments,
      recipients: new Map(rows.map((r) => [`pay-${r.actor}`, { actor: r.actor, login: r.login }])),
      projects: new Map([["asi", PROJECT]]),
      totals: new Map([[`asi|robinhood-mainnet|${USDG}`, { paid: 143040000n, fees, reserved: 0n }]]),
      confirmed: new Set(rows.map((r) => `robinhood-mainnet:${r.tx}`)),
      now: new Date("2026-12-06T12:00:00.000Z"),
    });
    expect(items).toHaveLength(1);
    const [receipt] = items;
    expect(receipt).toBeDefined();
    if (receipt === undefined) throw new Error("expected one receipt");
    expect(receipt.recipients.map((r) => r.received)).toEqual(["118.71", "9.34", "8.21", "3.38", "3.38"]);
    expect(receipt.contributors).toBe(5);
    const rowSumCents = receipt.recipients.reduce((sum, r) => sum + Math.round(Number(r.received.replaceAll(",", "")) * 100), 0);
    expect(receipt.total).toBe("143.02");
    expect(rowSumCents).toBe(14302);
  });

  it(`keeps a single recipient receipt unchanged (${citation})`, () => {
    const tx = `0x${"ab".repeat(32)}`;
    const one = payment(rawPayment("pay-1", "100000000", tx, "2026-11-02T00:00:00.000Z"));
    expect(one).not.toBeNull();
    if (one === null) throw new Error("expected a parsed payment");
    const fee = feeOn(100000000n);
    const items = receiptsFrom({
      payments: [one],
      recipients: new Map([["pay-1", { actor: "11111", login: "alice" }]]),
      projects: new Map([["asi", PROJECT]]),
      totals: new Map([[`asi|robinhood-mainnet|${USDG}`, { paid: 100000000n, fees: fee, reserved: 0n }]]),
      confirmed: new Set([`robinhood-mainnet:${tx}`]),
      now: new Date("2026-11-02T01:00:00.000Z"),
    });
    expect(items).toHaveLength(1);
    const [single] = items;
    expect(single).toBeDefined();
    if (single === undefined) throw new Error("expected one receipt");
    expect(single.total).toBe("100");
    expect(single.recipients.map((r) => r.received)).toEqual(["100"]);
  });

  it(`preserves cents when a row or its total exceeds the exact number range (${citation})`, () => {
    const cases = [
      { nets: ["90071992547409930000"], displayed: ["90,071,992,547,409.93"] },
      { nets: ["90071992547409910000", "20000"], displayed: ["90,071,992,547,409.91", "0.02"] },
    ];
    for (const { nets, displayed } of cases) {
      const rows = nets.map((netBase, index) => ({
        id: `large-${index}`,
        actor: String(11111 + index),
        netBase,
        tx: `0x${(index + 1).toString(16).padStart(64, "0")}`,
      }));
      const payments = rows.map((r) => payment(rawPayment(r.id, r.netBase, r.tx, "2026-11-02T00:00:00.000Z")))
        .filter((p): p is NonNullable<typeof p> => p !== null);
      expect(payments).toHaveLength(nets.length);
      const fees = payments.reduce((sum, p) => sum + feeOn(p.net), 0n);
      const paid = payments.reduce((sum, p) => sum + p.net, 0n);
      const items = receiptsFrom({
        payments,
        recipients: new Map(rows.map((r) => [r.id, { actor: r.actor, login: null }])),
        projects: new Map([["asi", PROJECT]]),
        totals: new Map([[`asi|robinhood-mainnet|${USDG}`, { paid, fees, reserved: 0n }]]),
        confirmed: new Set(rows.map((r) => `robinhood-mainnet:${r.tx}`)),
        now: new Date("2026-11-02T01:00:00.000Z"),
        teamIds: [],
      });
      expect(items).toHaveLength(1);
      expect(items[0]?.recipients.map((r) => r.received)).toEqual(displayed);
      expect(items[0]?.total).toBe("90,071,992,547,409.93");
    }
  });
});
