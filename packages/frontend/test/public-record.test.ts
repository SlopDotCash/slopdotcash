// spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPublicRecord } from "../src/reads/record.vibe";

const citation = 'spec/frontend/recordPages.md, "Story: Read the public record and published payout receipts without mistaking failure for an empty record"';

function validRecord() {
  return {
    schemaVersion: "1",
    generatedAt: "2027-01-01T00:00:00.000Z",
    projects: [{ id: "alpha", name: "Alpha", state: "live" }],
    money: {
      pools: [{ projectId: "alpha", month: "2027-01", state: "open", fundedMicro: 100, paidMicro: 0 }],
      settlements: [{ projectId: "alpha", month: "2027-01", status: "settled", totalMicro: 100 }],
    },
    months: [{
      month: "2027-01",
      pools: [{ projectId: "alpha", month: "2027-01", cycleNumber: 1, state: "open", startAt: "2027-01-01T00:00:00.000Z", endAt: "2027-02-01T00:00:00.000Z", fundedMicro: 100, paidMicro: 0 }],
    }],
    receipts: { items: [{ anchor: "r1", month: "2027-01", projectId: "alpha", title: "Receipt", text: "Paid" }] },
  };
}

function load(record: unknown) {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify(record), { status: 200 }))));
  return Effect.runPromise(loadPublicRecord());
}

describe("public record identities", () => {
  afterEach(() => vi.unstubAllGlobals());

  it(`accepts a record naming each project, pool, month and receipt once (${citation})`, async () => {
    await expect(load(validRecord())).resolves.toMatchObject({ projects: [{ id: "alpha" }] });
  });

  it(`refuses duplicate or empty identities (${citation})`, async () => {
    const mutations: Array<(record: ReturnType<typeof validRecord>) => void> = [
      (r) => r.projects.push({ ...r.projects[0]! }),
      (r) => { r.projects[0]!.id = ""; },
      (r) => { r.projects[0]!.id = " "; },
      (r) => { r.money.pools[0]!.month = " "; },
      (r) => r.money.pools.push({ ...r.money.pools[0]! }),
      (r) => r.money.settlements.push({ ...r.money.settlements[0]! }),
      (r) => r.months.push(structuredClone(r.months[0]!)),
      (r) => r.months[0]!.pools.push({ ...r.months[0]!.pools[0]! }),
      (r) => r.receipts.items.push({ ...r.receipts.items[0]! }),
      (r) => { r.receipts.items[0]!.anchor = ""; },
      (r) => { r.receipts.items[0]!.anchor = " "; },
    ];
    for (const mutate of mutations) {
      const record = validRecord();
      mutate(record);
      await expect(load(record)).rejects.toThrow();
    }
  });
});
